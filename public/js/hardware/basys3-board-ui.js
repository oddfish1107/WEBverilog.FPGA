/**
 * WEBverilog.FPGA — Virtual Digilent Basys 3 (Rev C) Hardware Workbench
 * File: public/js/hardware/basys3-board-ui.js
 *
 * Authentic interactive Digilent Basys 3 (AMD Artix-7 XC7A35T-1CPG236C) PCB,
 * 60 FPS adaptive simulation loop, active-low 4-digit 7-segment persistence display,
 * analog-duty 16 SMD LEDs, click-and-drag 16 slide switches, hold & sticky-latch
 * 5-button tactile cross with optional 2.5ms mechanical bounce, live 256-sample
 * Virtual ILA waveform analyzer strip, and expansion mounts for VGA/UART/PMOD.
 */

import { exportIlaSamplesToVcd } from './hardware-debug-studio.js';

const SW_PINS = [
  'V17', 'V16', 'W16', 'W17', 'W15', 'V15', 'W14', 'W13',
  'V2',  'T3',  'T2',  'R3',  'W2',  'U1',  'T1',  'R2',
];

const LED_PINS = [
  'U16', 'E19', 'U19', 'V19', 'W18', 'U15', 'U14', 'V14',
  'V13', 'V3',  'W3',  'U3',  'P3',  'N3',  'P1',  'L1',
];

const AN_PINS = ['U2', 'U4', 'V4', 'W4']; // AN0..AN3 (active-low)

const SEG_INFO = [
  { idx: 0, label: 'CA', role: 'seg[0]', pin: 'W7' },
  { idx: 1, label: 'CB', role: 'seg[1]', pin: 'W6' },
  { idx: 2, label: 'CC', role: 'seg[2]', pin: 'U8' },
  { idx: 3, label: 'CD', role: 'seg[3]', pin: 'V8' },
  { idx: 4, label: 'CE', role: 'seg[4]', pin: 'U5' },
  { idx: 5, label: 'CF', role: 'seg[5]', pin: 'V5' },
  { idx: 6, label: 'CG', role: 'seg[6]', pin: 'U7' },
  { idx: 7, label: 'DP', role: 'dp',     pin: 'V7' },
];

const BUTTON_DEFS = [
  { role: 'btnU', label: 'BTNU', pin: 'T18', posClass: 'pos-u', key: 'ArrowUp',    bit: 0 },
  { role: 'btnL', label: 'BTNL', pin: 'W19', posClass: 'pos-l', key: 'ArrowLeft',  bit: 1 },
  { role: 'btnC', label: 'BTNC', pin: 'U18', posClass: 'pos-c', key: ' ',          bit: 2 },
  { role: 'btnR', label: 'BTNR', pin: 'T17', posClass: 'pos-r', key: 'ArrowRight', bit: 3 },
  { role: 'btnD', label: 'BTND', pin: 'U17', posClass: 'pos-d', key: 'ArrowDown',  bit: 4 },
];

const PMOD_HEADERS = {
  JXADC: { title: 'JXADC (Analog/GPIO)', pins: ['J3', 'L3', 'M2', 'N2', 'K3', 'M3', 'M1', 'N1'] },
  JA:    { title: 'JA (PMOD)',           pins: ['J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3'] },
  JB:    { title: 'JB (PMOD)',           pins: ['A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16'] },
  JC:    { title: 'JC (PMOD)',           pins: ['K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18'] },
};

const SPEED_PRESETS = {
  slow_1khz:  { label: 'Slow 1 kHz',        runLabel: '1 kHz',         hz: 1_000 },
  med_100khz: { label: '100 kHz',           runLabel: '100 kHz',       hz: 100_000 },
  fast_1mhz:  { label: '1 MHz',             runLabel: '1 MHz',         hz: 1_000_000 },
  max_rt:     { label: 'Max Real-Time MHz', runLabel: 'Max Real-Time', hz: null }, // adaptive 60fps ~9.5ms budget
};

// Slanted 7-segment polygon coordinates inside viewBox="0 0 56 84"
const SEVEN_SEG_POLYGONS = [
  '16,8 43,8 46,11 41,15 18,15 14,11',   // a (0)
  '47,12 49,15 46,39 42,42 39,39 42,16', // b (1)
  '42,44 45,47 42,71 38,74 35,71 38,47', // c (2)
  '11,72 34,72 37,75 33,78 9,78 7,75',   // d (3)
  '10,44 14,47 11,71 7,74 5,71 8,47',    // e (4)
  '13,12 17,16 14,39 10,42 8,39 11,15',  // f (5)
  '15,40 38,40 41,43 37,46 14,46 11,43', // g (6)
];

const ILA_CAPACITY = 256;
const MAX_ILA_CHANNELS = 8;

const MIN_BOARD_ZOOM = 0.4;
const MAX_BOARD_ZOOM = 2.8;
const STAGE_INTERACTIVE_SELECTOR = [
  'button',
  'input',
  'select',
  'textarea',
  'a',
  '[role="switch"]',
  '[role="button"]',
  '.vb3-zoom-controls',
  '.vb3-sw-housing',
  '.vb3-tactile-body',
  '.vb3-micro-usb',
  '.vb3-usb-cable-assembly',
  '.vb3-prog-btn',
  '.vb3-pmod-card',
  '.vb3-pmod-hole',
  '.vb3-pin-badge',
].join(', ');

const BUILTIN_ILA_CHANNELS = [
  { name: 'SW[15:0]',  width: 16, builtin: 'sw' },
  { name: 'LD[15:0]',  width: 16, builtin: 'led' },
  { name: 'AN[3:0]',   width: 4,  builtin: 'an' },
  { name: 'SEG[6:0]',  width: 7,  builtin: 'seg' },
  { name: 'BTN[4:0]',  width: 5,  builtin: 'btn' },
];

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function clamp01(v) {
  if (!(v > 0)) return 0;
  return v >= 1 ? 1 : v;
}

function formatSimTimeNs(ns) {
  if (!Number.isFinite(ns) || ns <= 0) return '0.000 ns';
  if (ns < 1_000) return `${ns.toFixed(1)} ns`;
  if (ns < 1_000_000) return `${(ns / 1_000).toFixed(3)} µs`;
  if (ns < 1_000_000_000) return `${(ns / 1_000_000).toFixed(3)} ms`;
  return `${(ns / 1_000_000_000).toFixed(4)} s`;
}

function formatFreqHz(hz) {
  if (!Number.isFinite(hz) || hz <= 0) return '0.00 MHz';
  if (hz < 1_000) return `${Math.round(hz)} Hz`;
  if (hz < 1_000_000) return `${(hz / 1_000).toFixed(2)} kHz`;
  return `${(hz / 1_000_000).toFixed(2)} MHz`;
}

function formatHex(val, widthBits = 16) {
  const digits = Math.max(1, Math.ceil(widthBits / 4));
  const unsigned = Number(val) >>> 0;
  return '0x' + unsigned.toString(16).toUpperCase().padStart(digits, '0');
}

function ensureStylesheetLoaded() {
  if (typeof document === 'undefined' || !document.head) return;
  const links = document.querySelectorAll('link[rel="stylesheet"]');
  for (const link of links) {
    const href = link.getAttribute('href') || '';
    if (href.includes('basys3-board.css')) return;
  }
  const linkEl = document.createElement('link');
  linkEl.rel = 'stylesheet';
  linkEl.href = './styles/basys3-board.css';
  linkEl.setAttribute('data-vb3-auto', '1');
  document.head.appendChild(linkEl);
}

export class VirtualBasys3Board {
  /**
   * @param {HTMLElement|null} containerEl
   * @param {object} [callbacks]
   * @param {(info: { role: string, pin: string }) => void} [callbacks.onPinClick]
   * @param {(state: object) => void} [callbacks.onStateChange]
   * @param {(connState: object) => void} [callbacks.onConnectionChange]
   * @param {(msg: string, level?: string) => void} [callbacks.onLog]
   * @param {(snapshot: object) => void} [callbacks.onSnapshot]
   * @param {(vcdText: string, name?: string) => void} [callbacks.onExportIlaVcd]
   * @param {(qspiInfo: { flashed: boolean, designName: string }) => void} [callbacks.onUsbReconnectedForQspiBoot]
   */
  constructor(containerEl, callbacks = {}) {
    this.containerEl = containerEl || null;
    this.callbacks = callbacks || {};

    // Attached simulator & peripherals
    this.sim = null;
    this.synthesisResult = null;
    this.peripherals = {
      vga: null,
      uart: null,
      pmod: null,
      debugStudio: null,
      virtualPmods: null,
      breadboard: null,
    };
    this.pmodLabView = 'breadboard';

    // Plug-and-play hardware connection state (Micro-USB unplugged & powered OFF by default)
    this.usbConnected = false;
    this.powerSwitchOn = true;
    this.powerOn = false;
    this.bitfileLoaded = false;
    this.pendingBitfile = null;
    this.designName = '';
    this.qspiFlashed = false;
    this.qspiDesignName = '';
    this.running = false;
    this.speedPreset = 'max_rt';
    this.turboMode = false;
    this.ecoMode = false;
    this.bounceEnabled = false;
    this.switchesWord = 0x0000;
    this._interactionBusy = false;
    this._workerUnsub = null;
    this._workerCompiledUnsub = null;
    this._lastIlaDrawMs = 0;
    this._lastTelemetryDrawMs = 0;
    this._ilaCssW = 0;
    this._ilaCssH = 0;

    // Stage viewport Zoom & Pan state
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this._hasInitialStageFit = false;
    this._isPanningStage = false;
    this._panPointerId = null;
    this._panStartClientX = 0;
    this._panStartClientY = 0;
    this._panOriginX = 0;
    this._panOriginY = 0;
    this._spacePanHeld = false;

    // Button states: momentary press + sticky latch
    this.buttonMomentary = { btnU: false, btnL: false, btnC: false, btnR: false, btnD: false };
    this.buttonLatched = { btnU: false, btnL: false, btnC: false, btnR: false, btnD: false };
    this.buttonActive = { btnU: false, btnL: false, btnC: false, btnR: false, btnD: false };
    this.pmodInputMask = { JA: 0, JB: 0, JC: 0, JXADC: 0 };

    // Simulation telemetry & adaptive 60 FPS loop state
    this.totalCycles = 0;
    this.simTimeNs = 0;
    this.measuredHz = 0;
    this.adaptiveCyclesPerFrame = 50_000;
    this.fractionalCycleCarry = 0;
    this._rafId = null;
    this._timerFallbackId = null;
    this._lastFrameMs = 0;
    this._rateAccumCycles = 0;
    this._rateAccumMs = 0;
    this._uartTxFlashFrames = 0;
    this._lastSnapshot = null;

    // Render caches to eliminate redundant DOM style writes at 60 FPS
    this._ledCache = new Float32Array(16).fill(-1);
    this._segCache = new Float32Array(32).fill(-1);
    this._pmodOutCache = { JA: -1, JB: -1, JC: -1, JXADC: -1 };

    // Switch drag-painting state
    this._isPaintingSwitches = false;
    this._paintSwitchTarget = false;
    this._lastPaintedSwitch = -1;

    // Virtual ILA logic analyzer state (ring buffer of 256 samples x up to 8 channels)
    this.ilaCapturedCount = 0;
    this.ilaWritePtr = 0;
    this.ilaPaused = false;
    this.ilaHoverSample = -1;
    this.availableSimProbes = []; // Array<{ name, width }>
    this.selectedSimProbeNames = [];
    this.ilaChannels = BUILTIN_ILA_CHANNELS.map((ch) => ({
      ...ch,
      buffer: new Float64Array(ILA_CAPACITY),
    }));
    this.ilaCycleStamps = new Float64Array(ILA_CAPACITY);

    // Mount element references for Hardware Debug Studio, Breadboard Lab, Virtual PMOD Rack, and Agent 06 peripherals
    this.debugStudioMount = null;
    this.breadboardMount = null;
    this.virtualPmodMount = null;
    this.vgaMount = null;
    this.uartMount = null;
    this.pmodMount = null;
    this.mounts = {
      vgaMount: null,
      uartMount: null,
      pmodMount: null,
      debugStudioMount: null,
      breadboardMount: null,
      virtualPmodMount: null,
    };

    // DOM references & cleanup registry
    this.dom = {};
    this._cleanupFns = [];
    this._resizeObserver = null;
    this._destroyed = false;

    if (this.containerEl && typeof document !== 'undefined') {
      ensureStylesheetLoaded();
      this._buildDom();
      this._bindEvents();
      this._syncAllControls();
      this._drawIlaCanvas({ force: true });
    }
  }

  /* ========================================================================
     Public Hardware Manager API (Section 2.5 Contract)
     ======================================================================== */

  _isWorkerSimActive() {
    return Boolean(this.sim && this.sim.isWorkerActive);
  }

  _detachWorkerListeners() {
    if (typeof this._workerUnsub === 'function') {
      try {
        this._workerUnsub();
      } catch (_err) {
        // ignore
      }
    }
    this._workerUnsub = null;

    if (typeof this._workerCompiledUnsub === 'function') {
      try {
        this._workerCompiledUnsub();
      } catch (_err) {
        // ignore
      }
    }
    this._workerCompiledUnsub = null;
  }

  /**
   * Attach a compiled Basys3JitSimulator or Basys3WorkerSimClient instance and optional synthesis result.
   */
  attachSimulator(jitSim, synthesisResult = null) {
    // Clean up any previous Worker subscriptions and pause old worker loop if replacing
    if (this.sim && this.sim !== jitSim && this.sim.isWorkerActive) {
      this.sim.pauseWorkerLoop?.();
    }
    this._detachWorkerListeners();

    this.sim = jitSim || null;
    this.synthesisResult = synthesisResult || null;

    if (synthesisResult && synthesisResult.topModule) {
      this.designName = synthesisResult.topModule;
    }

    if (this.sim) {
      // Subscribe once to off-thread Worker snapshots & async compile completion
      if (this.sim.isWorkerActive && typeof this.sim.onSnapshot === 'function') {
        this._workerUnsub = this.sim.onSnapshot((snapshot, meta) => {
          this._onWorkerSnapshot(snapshot, meta);
        });
      }
      if (this.sim.isWorkerActive && typeof this.sim.onCompiled === 'function') {
        this._workerCompiledUnsub = this.sim.onCompiled(() => {
          if (this._destroyed) return;
          this._refreshAvailableProbes();
          this._renderProbePopoverList();
          this._updateRibbonStatus();
        });
      }

      // Sync physical board switches, latched buttons, PMOD inputs, speed, turbo, and eco settings
      this._pushSwitchesToSim();
      for (const def of BUTTON_DEFS) {
        if (this.buttonActive[def.role]) {
          this.sim.setButton?.(def.role, true, { bounce: false });
        }
      }
      for (const hdr of Object.keys(this.pmodInputMask)) {
        const mask = this.pmodInputMask[hdr];
        for (let b = 0; b < 8; b++) {
          if ((mask >>> b) & 1) {
            this.sim.setPmodInput?.(hdr, b, 1);
          }
        }
      }
      const preset = SPEED_PRESETS[this.speedPreset] || SPEED_PRESETS.max_rt;
      this.sim.setSpeedPreset?.(this.speedPreset, preset.hz);
      this.sim.setTurboMode?.(this.turboMode, 1000);
      this.sim.setEcoMode?.(this.ecoMode);
      this._refreshAvailableProbes();
    } else {
      this.availableSimProbes = [];
      this.selectedSimProbeNames = [];
      this._rebuildIlaChannels();
    }

    this._resetTelemetryCounters();
    this._clearVisualOutputs();
    this._renderProbePopoverList();
    this._updateRibbonStatus();
    this._drawIlaCanvas({ force: true });
    this.peripherals.debugStudio?.setSimulator?.(this.sim);
    this.peripherals.breadboard?.attachSimulator?.(this.sim);
    this._syncDebugStudioConnection();
    this._pushHwStateToBreadboard();
    this._emitStateChange();
  }

  /**
   * Plug or unplug the top-left Micro-USB (J4 PROG / UART) cable.
   * Plugging immediately powers the board and enumerates JTAG; unplugging cuts power and clears volatile Artix-7 SRAM.
   */
  setUsbConnected(connected) {
    const nextUsb = Boolean(connected);
    const prevUsb = this.usbConnected;
    const prevPowered = this.isPoweredAndConnected();
    const prevBitfile = this.bitfileLoaded;

    this.usbConnected = nextUsb;
    const nextPowered = Boolean(this.usbConnected);
    this.powerOn = nextPowered;

    let triggerQspiAutoBoot = false;
    if (prevPowered && !nextPowered) {
      if (this.running) {
        this.pause();
      }
      this.bitfileLoaded = false;
      this.pendingBitfile = null;
      this._clearVisualOutputs();
      this._log(
        'Micro-USB (J4) disconnected — board power lost, Artix-7 SRAM bitstream cleared.',
        'warn'
      );
    } else if (!prevUsb && nextUsb) {
      this._syncInputsToSim();
      this._log(
        'Micro-USB (J4) connected — board powered ON, JTAG target enumerated: localhost:3121 / xc7a35t_0.',
        'info'
      );
      if (this.qspiFlashed) {
        triggerQspiAutoBoot = true;
        this._log(
          `QSPI Flash (S25FL032P) auto-boot detected (${this.qspiDesignName || this.designName || 'design'}.mcs) — loading bitstream to xc7a35t_0.`,
          'info'
        );
      }
    } else if (prevUsb && !nextUsb) {
      this._log('Micro-USB (J4) disconnected.', 'info');
    }

    this._syncHardwareConnectionDom();
    this._syncDebugStudioConnection();
    this._pushHwStateToBreadboard();
    if (prevUsb !== nextUsb || prevPowered !== nextPowered || prevBitfile !== this.bitfileLoaded) {
      this._emitConnectionChange();
    }
    this._emitStateChange();

    if (triggerQspiAutoBoot) {
      if (typeof this.callbacks.onUsbReconnectedForQspiBoot === 'function') {
        this.callbacks.onUsbReconnectedForQspiBoot({
          flashed: true,
          designName: this.qspiDesignName || this.designName || '',
        });
      } else if (this.sim) {
        this.setBitfileLoaded(true, this.qspiDesignName || this.designName || '');
      }
    }
    return this.usbConnected;
  }

  /**
   * Update Spansion S25FL032P QSPI Flash non-volatile auto-boot state.
   */
  setQspiState(flashed, designName = '', { silent = false } = {}) {
    const nextFlashed = Boolean(flashed);
    const nextDesignName = nextFlashed
      ? String(designName || this.designName || '')
      : '';
    const changed = this.qspiFlashed !== nextFlashed || this.qspiDesignName !== nextDesignName;
    this.qspiFlashed = nextFlashed;
    this.qspiDesignName = nextDesignName;
    this._syncDebugStudioConnection();
    if (!changed || silent) return this.qspiFlashed;
    this._log(
      this.qspiFlashed
        ? `QSPI Flash (S25FL032P) programmed with "${this.qspiDesignName || 'design'}.mcs" — auto-boot armed for Micro-USB J4 power-on.`
        : 'QSPI Flash (S25FL032P) erased — volatile JTAG boot restored.',
      'info'
    );
    this._emitConnectionChange();
    this._emitStateChange();
    return this.qspiFlashed;
  }

  isUsbConnected() {
    return Boolean(this.usbConnected);
  }

  /**
   * Backwards-compatible no-op: Basys 3 board power is controlled directly by Micro-USB (J4) plug-and-play.
   */
  setPowerSwitch(_on) {
    this.powerSwitchOn = true;
    return Boolean(this.usbConnected);
  }

  isPoweredAndConnected() {
    return Boolean(this.usbConnected);
  }

  getHardwareConnectionState() {
    const isPowered = this.isPoweredAndConnected();
    return {
      usbConnected: Boolean(this.usbConnected),
      powerSwitchOn: Boolean(this.powerSwitchOn),
      isPowered,
      bitfileLoaded: Boolean(isPowered && this.bitfileLoaded),
      qspiFlashed: Boolean(this.qspiFlashed),
      qspiDesignName: this.qspiDesignName,
      targetLabel: this._getTargetLabel(),
    };
  }

  /**
   * Light or extinguish the green DONE LED and update target programmed status.
   * Safe to call when disconnected/unpowered: stages pendingBitfile and keeps DONE low until powered.
   */
  setBitfileLoaded(loaded, designName = '') {
    const wantLoaded = Boolean(loaded);
    const prevBitfile = this.bitfileLoaded;

    if (designName) {
      this.designName = String(designName);
    } else if (!wantLoaded && !designName) {
      this.designName = '';
    }

    if (!wantLoaded) {
      this.bitfileLoaded = false;
      this.pendingBitfile = null;
      if (this.running) {
        this.pause();
      }
      this._clearVisualOutputs();
      this._syncHardwareConnectionDom();
      this._syncDebugStudioConnection();
      this._pushHwStateToBreadboard();
      this._log('Target xc7a35t_0 unprogrammed — DONE low.', 'info');
      if (prevBitfile !== this.bitfileLoaded) {
        this._emitConnectionChange();
      }
      this._emitStateChange();
      return false;
    }

    if (!this.isPoweredAndConnected()) {
      this.bitfileLoaded = false;
      this.pendingBitfile = { designName: this.designName || String(designName || '') };
      this._clearVisualOutputs();
      this._syncHardwareConnectionDom();
      this._syncDebugStudioConnection();
      this._pushHwStateToBreadboard();
      this._log(
        `Cannot program xc7a35t_0: Micro-USB (J4) is disconnected. Bitstream "${this.designName || 'design'}.bit" staged.`,
        'warn'
      );
      this._emitConnectionChange();
      this._emitStateChange();
      return false;
    }

    this.bitfileLoaded = true;
    this.pendingBitfile = null;
    this._syncInputsToSim();
    this._nudgeCombinationalPreview();

    this._syncHardwareConnectionDom();
    this._syncDebugStudioConnection();
    this._pushHwStateToBreadboard();
    this._log(
      `Bitstream programmed to xc7a35t_0${this.designName ? ` (${this.designName})` : ''} — DONE high.`,
      'info'
    );
    this._emitConnectionChange();
    this._emitStateChange();
    return true;
  }

  /**
   * Start 60 FPS continuous simulation loop (100 MHz target clock).
   * Respects physical Micro-USB (J4) cable — returns false if disconnected.
   */
  start() {
    if (this._destroyed) return false;
    if (!this.isPoweredAndConnected()) {
      this._log(
        'Cannot start clock: Plug Micro-USB (J4) cable first.',
        'warn'
      );
      this._syncHardwareConnectionDom();
      return false;
    }
    if (this.sim && !this.bitfileLoaded) {
      if (this.pendingBitfile?.designName) {
        this.designName = this.pendingBitfile.designName;
      }
      this.pendingBitfile = null;
      this.bitfileLoaded = true;
      this._syncInputsToSim();
      this._emitConnectionChange();
    }
    if (this.running) return true;

    this.running = true;
    this._lastFrameMs = nowMs();
    this._rateAccumCycles = 0;
    this._rateAccumMs = 0;
    this.fractionalCycleCarry = 0;

    this._syncHardwareConnectionDom();
    this._pushHwStateToBreadboard();
    if (this._isWorkerSimActive()) {
      const preset = SPEED_PRESETS[this.speedPreset] || SPEED_PRESETS.max_rt;
      this.sim.setSpeedPreset?.(this.speedPreset, preset.hz);
      this.sim.setTurboMode?.(this.turboMode, 1000);
      this.sim.setEcoMode?.(this.ecoMode);
      this.sim.startWorkerLoop?.({
        speedPreset: this.speedPreset,
        targetHz: preset.hz,
        turboMode: this.turboMode,
        ecoMode: this.ecoMode,
      });
      this._log('Hardware clock started (100.000 MHz oscillator W5 — Worker Multi-Core).', 'info');
    } else {
      this._scheduleNextFrame();
      this._log('Hardware clock started (100.000 MHz oscillator W5).', 'info');
    }
    this._emitStateChange();
    return true;
  }

  /**
   * Alias for start() to match run()/pause() transport semantics.
   */
  run() {
    return this.start();
  }

  /**
   * Pause continuous simulation loop.
   */
  pause() {
    if (this._isWorkerSimActive()) {
      this.sim.pauseWorkerLoop?.();
    }
    if (!this.running && this._rafId === null && this._timerFallbackId === null) return;
    this.running = false;
    this._cancelScheduledFrame();
    this.measuredHz = 0;
    this._updateRibbonStatus();
    this._updateTelemetryDom(this._lastSnapshot, { force: true });
    this._pushHwStateToBreadboard();
    this._emitStateChange();
  }

  /**
   * Assert Global Set/Reset (GSR) on attached simulator while preserving physical switch positions.
   */
  reset() {
    if (this.sim) {
      this.sim.reset?.();
      this._pushSwitchesToSim();
      for (const def of BUTTON_DEFS) {
        this.sim.setButton?.(def.role, this.buttonActive[def.role], { bounce: false });
      }
      this.sim.setTurboMode?.(this.turboMode, 1000);
      if (this.selectedSimProbeNames.length > 0) {
        this.sim.setWatchedProbes?.(this.selectedSimProbeNames);
      }
    }

    this.peripherals.vga?.reset?.();
    this.peripherals.uart?.reset?.();
    this.peripherals.virtualPmods?.reset?.();
    this.peripherals.breadboard?.reset?.();

    this._resetTelemetryCounters();
    this._clearIlaBuffer();
    this._clearVisualOutputs();

    // Perform 1 single evaluation cycle if powered, programmed, and paused so combinational outputs reflect switches
    if (
      this.sim &&
      !this.running &&
      this.isPoweredAndConnected() &&
      this.bitfileLoaded &&
      typeof this.sim.stepCycles === 'function'
    ) {
      const snap = this.sim.stepCycles(1);
      if (this._isWorkerSimActive()) {
        // Worker will post back the fresh post-reset snapshot via onSnapshot -> _onWorkerSnapshot
        this._updateTelemetryDom(this._lastSnapshot, { force: true });
        this._drawIlaCanvas({ force: true });
        this._pushHwStateToBreadboard();
      } else if (snap && typeof snap === 'object' && typeof snap.then !== 'function') {
        this._applySnapshot(snap);
      } else {
        this._updateTelemetryDom(this._lastSnapshot, { force: true });
        this._drawIlaCanvas({ force: true });
        this._pushHwStateToBreadboard();
      }
    } else {
      this._updateTelemetryDom(this._lastSnapshot, { force: true });
      this._drawIlaCanvas({ force: true });
      this._pushHwStateToBreadboard();
    }

    this._log(
      this.isPoweredAndConnected()
        ? 'Global Set/Reset (GSR) asserted on xc7a35t_0.'
        : 'Board is currently unpowered — GSR skipped until Micro-USB (J4) is connected.',
      this.isPoweredAndConnected() ? 'info' : 'warn'
    );
    this._emitStateChange();
  }

  /**
   * Advance the FPGA clock by an exact number of cycles.
   * @param {number} [cycles=1]
   */
  step(cycles = 1) {
    const count = Math.max(1, Math.floor(Number(cycles) || 1));
    if (this.running) {
      this.pause();
    }
    if (!this.isPoweredAndConnected()) {
      this._log(
        'Cannot step clock: Plug Micro-USB (J4) cable first.',
        'warn'
      );
      return null;
    }
    if (!this.sim || typeof this.sim.stepCycles !== 'function') {
      this._log(`Step +${count.toLocaleString()} clk requested (no compiled simulator attached).`, 'warn');
      return null;
    }
    if (!this.bitfileLoaded) {
      if (this.pendingBitfile?.designName) {
        this.designName = this.pendingBitfile.designName;
      }
      this.pendingBitfile = null;
      this.bitfileLoaded = true;
      this._syncInputsToSim();
      this._syncHardwareConnectionDom();
      this._emitConnectionChange();
    }

    if (this._isWorkerSimActive()) {
      // Worker steps asynchronously and delivers the fresh snapshot via onSnapshot -> _onWorkerSnapshot
      const snapshot = this.sim.stepCycles(count);
      this._emitStateChange();
      return snapshot ?? null;
    }

    const t0 = nowMs();
    const snapshot = this.sim.stepCycles(count);
    const dtMs = Math.max(0.05, nowMs() - t0);
    this.measuredHz = (count / dtMs) * 1000;

    this._applySnapshot(snapshot);
    this._emitStateChange(snapshot);
    return snapshot;
  }

  /**
   * Backwards-compatible single-cycle step alias.
   */
  stepSingleCycle() {
    return this.step(1);
  }

  /**
   * Return peripheral expansion mount containers for Debug Studio, Virtual PMOD Rack, and Agent 06 components.
   */
  getMounts() {
    return {
      vgaMount: this.vgaMount,
      uartMount: this.uartMount,
      pmodMount: this.pmodMount,
      debugStudioMount: this.debugStudioMount,
      breadboardMount: this.breadboardMount,
      virtualPmodMount: this.virtualPmodMount,
    };
  }

  /**
   * Alias exposing all Hardware Manager peripheral rack mounts.
   */
  getPeripheralMounts() {
    return this.getMounts();
  }

  /**
   * Backwards-compatible alias for getMounts().
   */
  getExpansionMounts() {
    return this.getMounts();
  }

  /**
   * Smoothly zoom the Basys 3 board stage viewport anchored at an optional client coordinate.
   * @param {number} nextZoom
   * @param {number} [anchorClientX]
   * @param {number} [anchorClientY]
   */
  setBoardZoom(nextZoom, anchorClientX, anchorClientY) {
    const clampedZoom = Math.min(MAX_BOARD_ZOOM, Math.max(MIN_BOARD_ZOOM, Number(nextZoom) || 1));
    const viewport = this.dom.stageViewport;

    if (viewport && typeof viewport.getBoundingClientRect === 'function') {
      const rect = viewport.getBoundingClientRect();
      const vw = rect.width || viewport.clientWidth || 960;
      const vh = rect.height || viewport.clientHeight || 560;
      const ax = Number.isFinite(anchorClientX) ? anchorClientX - rect.left : vw / 2;
      const ay = Number.isFinite(anchorClientY) ? anchorClientY - rect.top : vh / 2;

      const boardX = (ax - this.panX) / (this.zoom || 1);
      const boardY = (ay - this.panY) / (this.zoom || 1);

      this.zoom = clampedZoom;
      this.panX = ax - boardX * clampedZoom;
      this.panY = ay - boardY * clampedZoom;
      this._clampPanToViewport();
    } else {
      this.zoom = clampedZoom;
    }

    this._applyStageTransform();
    return this.zoom;
  }

  /**
   * Auto-scale and center the Basys 3 PCB cleanly inside the stage viewport.
   */
  fitBoardView() {
    const viewport = this.dom.stageViewport;
    const boardWrap = this.dom.boardWrap;
    if (!viewport || !boardWrap) {
      this.zoom = 1;
      this.panX = 0;
      this.panY = 0;
      this._applyStageTransform();
      return { zoom: this.zoom, panX: this.panX, panY: this.panY };
    }

    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    if (vw <= 0 || vh <= 0) {
      return { zoom: this.zoom, panX: this.panX, panY: this.panY };
    }

    const bw = boardWrap.offsetWidth || 976;
    const bh = boardWrap.offsetHeight || 660;
    const padX = 24;
    const padY = 20;

    const rawScale = Math.min((vw - padX) / bw, (vh - padY) / bh);
    const fitScale = Math.min(1.15, Math.max(MIN_BOARD_ZOOM, rawScale));

    this.zoom = fitScale;
    this.panX = Math.round((vw - bw * fitScale) / 2);
    this.panY = Math.round((vh - bh * fitScale) / 2);
    this._applyStageTransform();
    return { zoom: this.zoom, panX: this.panX, panY: this.panY };
  }

  /**
   * Reset stage zoom to 100% (1:1) centered inside the viewport.
   */
  resetBoardZoom() {
    const viewport = this.dom.stageViewport;
    const boardWrap = this.dom.boardWrap;
    this.zoom = 1;

    if (viewport && boardWrap && viewport.clientWidth > 0 && viewport.clientHeight > 0) {
      const vw = viewport.clientWidth;
      const vh = viewport.clientHeight;
      const bw = boardWrap.offsetWidth || 976;
      const bh = boardWrap.offsetHeight || 660;
      this.panX = Math.round((vw - bw) / 2);
      this.panY = Math.round(Math.max(8, (vh - bh) / 2));
    } else {
      this.panX = 0;
      this.panY = 0;
    }

    this._applyStageTransform();
    return { zoom: this.zoom, panX: this.panX, panY: this.panY };
  }

  /**
   * Optional direct peripheral binding so VirtualBasys3Board automatically streams
   * VGA pixel samples, UART TX transitions, PMOD outputs, Debug Studio snapshots,
   * and Virtual PMOD Rack snapshots every frame.
   */
  attachPeripherals(peripherals = {}) {
    this.peripherals.vga = peripherals.vgaMonitor || peripherals.vga || this.peripherals.vga;
    this.peripherals.uart = peripherals.uartTerminal || peripherals.uart || this.peripherals.uart;
    this.peripherals.pmod = peripherals.pmodInspector || peripherals.pmod || this.peripherals.pmod;
    this.peripherals.debugStudio =
      peripherals.debugStudio || peripherals.hardwareDebugStudio || this.peripherals.debugStudio;
    this.peripherals.virtualPmods =
      peripherals.virtualPmods || peripherals.virtualPmodRack || this.peripherals.virtualPmods;
    this.peripherals.breadboard =
      peripherals.breadboard || peripherals.breadboardStudio || this.peripherals.breadboard;

    if (this.peripherals.debugStudio) {
      if (this.sim) {
        this.peripherals.debugStudio.setSimulator?.(this.sim);
      }
      this._syncDebugStudioConnection();
    }
    if (this.peripherals.breadboard) {
      if (this.sim) {
        this.peripherals.breadboard.attachSimulator?.(this.sim);
      }
      this._pushHwStateToBreadboard();
    }
  }

  /**
   * Switch the full-width Breadboard & Quick Pmod expansion view.
   * In 'breadboard' mode (Unified Basys 3 + Breadboard Lab), collapse the duplicate
   * standalone board viewport above so only 1 Basys 3 PCB renders at 60 FPS.
   * @param {'breadboard'|'quick'|'both'} [mode='breadboard']
   */
  setPmodLabView(mode = 'breadboard') {
    const normalized = mode === 'quick' || mode === 'both' ? mode : 'breadboard';
    const prevMode = this.pmodLabView;
    this.pmodLabView = normalized;

    const showBreadboard = normalized === 'breadboard' || normalized === 'both';
    const showQuick = normalized === 'quick' || normalized === 'both';
    const hideStandaloneBoard = normalized === 'breadboard';

    if (this.dom.root) {
      this.dom.root.classList.toggle('is-unified-compact', hideStandaloneBoard);
    }
    if (this.dom.stageViewport) {
      this.dom.stageViewport.hidden = hideStandaloneBoard;
      this.dom.stageViewport.style.display = hideStandaloneBoard ? 'none' : '';
      this.dom.stageViewport.classList.toggle('is-unified-compact', hideStandaloneBoard);
    }
    if (this.dom.breadboardTabPanel) {
      this.dom.breadboardTabPanel.hidden = !showBreadboard;
    }
    if (this.dom.quickPmodTabPanel) {
      this.dom.quickPmodTabPanel.hidden = !showQuick;
    }

    const tabs = [
      [this.dom.pmodTabBreadboardBtn, normalized === 'breadboard'],
      [this.dom.pmodTabQuickBtn, normalized === 'quick'],
      [this.dom.pmodTabBothBtn, normalized === 'both'],
    ];
    for (const [btn, active] of tabs) {
      if (!btn) continue;
      btn.classList.toggle('is-active', active);
      btn.classList.toggle('vb3-btn-run', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }

    if (!hideStandaloneBoard) {
      this._syncSwitchesDom();
      this._syncHardwareConnectionDom();
      for (const def of BUTTON_DEFS) {
        const btnEl = this.dom.buttonBodies?.[def.role];
        if (btnEl) {
          btnEl.classList.toggle('is-pressed', Boolean(this.buttonActive[def.role]));
          btnEl.classList.toggle('is-latched', Boolean(this.buttonLatched[def.role]));
        }
      }
      if (this.powerOn && this.bitfileLoaded && this._lastSnapshot) {
        this._ledCache.fill(-1);
        this._segCache.fill(-1);
        this._pmodOutCache = { JA: -1, JB: -1, JC: -1, JXADC: -1 };
        this._renderLedsFromSnapshot(this._lastSnapshot);
        this._renderSevenSegFromSnapshot(this._lastSnapshot);
        this._renderPmodFromSnapshot(this._lastSnapshot);
        this._renderUartActivity(this._lastSnapshot);
      } else if (!this.powerOn || !this.bitfileLoaded) {
        this._clearVisualOutputs();
      }
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          if (this._destroyed || this.dom.stageViewport?.hidden) return;
          if (!this._hasInitialStageFit || prevMode === 'breadboard') {
            this._hasInitialStageFit = true;
            this.fitBoardView();
          }
        });
      }
    }

    if (showBreadboard) {
      this._pushHwStateToBreadboard();
    }

    return this.pmodLabView;
  }

  /**
   * Reset ONLY the Hardware Manager layout (Unified Basys 3 + Breadboard Lab view,
   * zoom/pan transforms, draggable breadboard/module positions, and any stuck drag/latch states)
   * without touching the rest of the Vivado IDE windows or user code.
   */
  resetHardwareLayout() {
    this.setPmodLabView('breadboard');

    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this._hasInitialStageFit = false;
    this._applyStageTransform();
    if (this.dom.stageViewport && !this.dom.stageViewport.hidden) {
      this._fitBoardToStage();
    }

    // Clear any stuck switch-painting or stage-panning drag flags
    this._isPaintingSwitches = false;
    this._lastPaintedSwitch = -1;
    this._isPanningStage = false;
    this._panPointerId = null;
    this._spacePanHeld = false;
    this.dom.stageViewport?.classList.remove('is-panning', 'is-space-pan');

    // Unlatch and release any stuck pushbuttons
    for (const def of BUTTON_DEFS) {
      const hadActive =
        this.buttonMomentary[def.role] ||
        this.buttonLatched[def.role] ||
        this.buttonActive[def.role];
      this.buttonMomentary[def.role] = false;
      this.buttonLatched[def.role] = false;
      if (hadActive) {
        this._recomputeButtonOutput(def.role);
      }
    }

    this.peripherals.breadboard?.resetLayout?.();
    this._pushHwStateToBreadboard();
    this._log('[HW Manager] Hardware Manager layout reset to defaults.', 'info');
    this._emitStateChange();
  }

  /**
   * Toggle Micro-USB (J4 PROG / UART) cable connection state.
   */
  toggleUsbCable() {
    return this.setUsbConnected(!this.usbConnected);
  }

  /**
   * Toggle a single slide switch SW[0..15].
   */
  toggleSwitch(idx) {
    const i = Number(idx);
    if (!Number.isInteger(i) || i < 0 || i > 15) return false;
    const currentlyOn = Boolean((this.switchesWord >>> i) & 1);
    this.setSwitch(i, !currentlyOn);
    return !currentlyOn;
  }

  /**
   * Interactive press/release for pushbuttons invoked from unified Basys 3 views.
   */
  setButtonInteractive(role, pressed) {
    if (!(role in this.buttonActive)) return false;
    const isPressed = Boolean(pressed);
    if (!isPressed && this.buttonLatched[role]) {
      this.buttonLatched[role] = false;
    }
    this.buttonMomentary[role] = isPressed;
    this._recomputeButtonOutput(role);
    return this.buttonActive[role];
  }

  /**
   * Export the built-in Virtual ILA ring buffer as an IEEE-1364 VCD string.
   */
  exportIlaVcd() {
    const n = this.ilaCapturedCount;
    const cycleStamps = new Array(n);
    const samples = this.ilaChannels.map(() => new Array(n));
    for (let i = 0; i < n; i++) {
      cycleStamps[i] = this._getIlaCycleAt(i);
      for (let c = 0; c < this.ilaChannels.length; c++) {
        samples[c][i] = this._getIlaSampleAt(this.ilaChannels[c], i);
      }
    }
    return exportIlaSamplesToVcd({
      channels: this.ilaChannels.map((ch) => ({ name: ch.name, width: ch.width })),
      samples,
      cycleStamps,
      timescale: '10ns',
      moduleName: this.designName ? `${this.designName}_ila` : 'basys3_ila',
    });
  }

  /**
   * Set all 16 slide switches via a 16-bit unsigned integer (0x0000 .. 0xFFFF).
   */
  setSwitchesWord(uint16) {
    const next = (Number(uint16) || 0) & 0xffff;
    this.switchesWord = next;
    if (this.isPoweredAndConnected()) {
      this._pushSwitchesToSim();
    }
    this._syncSwitchesDom();
    this._nudgeCombinationalPreview();
    this._pushHwStateToBreadboard();
    this._emitStateChange();
  }

  getSwitchesWord() {
    return this.switchesWord & 0xffff;
  }

  /**
   * Set an individual slide switch SW[0..15].
   */
  setSwitch(index, on) {
    const idx = Number(index);
    if (idx < 0 || idx > 15) return;
    const bit = 1 << idx;
    const isOn = Boolean(on);
    const next = isOn ? (this.switchesWord | bit) : (this.switchesWord & ~bit);
    this.switchesWord = next & 0xffff;

    if (this.sim && this.isPoweredAndConnected()) {
      if (typeof this.sim.setSwitch === 'function') {
        this.sim.setSwitch(idx, isOn);
      } else {
        this.sim.setSwitchesWord?.(this.switchesWord);
      }
    }

    this._syncSwitchesDom();
    this._nudgeCombinationalPreview();
    this._pushHwStateToBreadboard();
    this._emitStateChange();
  }

  /**
   * Programmatically press or release one of the 5 pushbuttons ('btnC'|'btnU'|'btnL'|'btnR'|'btnD').
   */
  setButton(role, pressed, { latched = null } = {}) {
    if (!(role in this.buttonActive)) return;
    if (latched !== null) {
      this.buttonLatched[role] = Boolean(latched);
    }
    this.buttonMomentary[role] = Boolean(pressed);
    this._recomputeButtonOutput(role);
  }

  setTurboMode(enabled) {
    this.turboMode = Boolean(enabled);
    this.sim?.setTurboMode?.(this.turboMode, 1000);
    if (this.dom.turboCheck) {
      this.dom.turboCheck.checked = this.turboMode;
      this.dom.turboLabel?.classList.toggle('is-turbo-active', this.turboMode);
    }
    this._log(
      this.turboMode
        ? 'Smart Prescaler Turbo enabled (long counter dividers accelerated for human-visible blinking).'
        : 'Smart Prescaler Turbo disabled (cycle-exact prescalers).',
      'info'
    );
    this._emitStateChange();
  }

  setBounceEnabled(enabled) {
    this.bounceEnabled = Boolean(enabled);
    if (this.dom.bounceCheck) {
      this.dom.bounceCheck.checked = this.bounceEnabled;
      this.dom.bounceLabel?.classList.toggle('is-bounce-active', this.bounceEnabled);
    }
    this._emitStateChange();
  }

  /**
   * Toggle Eco Mode for low-power laptops (forwards to Web Worker and throttles
   * ILA canvas & telemetry text redraws to ~10–12 FPS).
   */
  setEcoMode(enabled) {
    this.ecoMode = Boolean(enabled);
    this.sim?.setEcoMode?.(this.ecoMode);
    if (this.dom.ecoModeCheck) {
      this.dom.ecoModeCheck.checked = this.ecoMode;
    }
    if (this.dom.ecoModeLabel) {
      this.dom.ecoModeLabel.classList.toggle('is-eco-active', this.ecoMode);
      this.dom.ecoModeLabel.style.borderColor = this.ecoMode ? 'rgba(46, 229, 107, 0.65)' : '';
      this.dom.ecoModeLabel.style.background = this.ecoMode ? 'rgba(46, 229, 107, 0.14)' : '';
      this.dom.ecoModeLabel.style.color = this.ecoMode ? '#2ee56b' : '';
    }
    this._log(
      this.ecoMode
        ? 'Eco Mode enabled (low-power ~10–12 FPS ILA & telemetry refresh for laptops).'
        : 'Eco Mode disabled (standard interactive refresh rate).',
      'info'
    );
    this._emitStateChange();
    return this.ecoMode;
  }

  /**
   * Prioritize drag/pan smoothness while the user interacts with Breadboard or Stage.
   * When busy=true, skips heavy ILA canvas repaints and telemetry DOM writes while
   * keeping ILA sample ingestion in memory; flushes immediately on busy=false.
   */
  setInteractionBusy(busy) {
    const next = Boolean(busy);
    const prev = this._interactionBusy;
    this._interactionBusy = next;
    if (prev && !next) {
      this._updateTelemetryDom(this._lastSnapshot, { force: true });
      this._drawIlaCanvas({ force: true });
    }
    return this._interactionBusy;
  }

  _getRunButtonLabel() {
    if (this.running) return '⏸ Pause';
    const preset = SPEED_PRESETS[this.speedPreset] || SPEED_PRESETS.max_rt;
    return `▶ Run (${preset.runLabel || preset.label})`;
  }

  setSpeedPreset(presetKey) {
    if (!SPEED_PRESETS[presetKey]) return;
    this.speedPreset = presetKey;
    this.fractionalCycleCarry = 0;
    if (this.dom.speedSelect) {
      this.dom.speedSelect.value = presetKey;
    }
    const preset = SPEED_PRESETS[presetKey];
    if (this.dom.runBtn) {
      this.dom.runBtn.textContent = this._getRunButtonLabel();
      this.dom.runBtn.title = `Run FPGA simulation at ${preset.label} (board clock base 100 MHz)`;
    }
    this.sim?.setSpeedPreset?.(this.speedPreset, preset.hz);
    this._emitStateChange();
  }

  getState() {
    const isPowered = this.isPoweredAndConnected();
    return {
      usbConnected: Boolean(this.usbConnected),
      powerSwitchOn: Boolean(this.powerSwitchOn),
      isPowered,
      powerOn: isPowered,
      bitfileLoaded: Boolean(isPowered && this.bitfileLoaded),
      qspiFlashed: Boolean(this.qspiFlashed),
      qspiDesignName: this.qspiDesignName,
      targetLabel: this._getTargetLabel(),
      designName: this.designName,
      running: this.running,
      speedPreset: this.speedPreset,
      turboMode: this.turboMode,
      ecoMode: this.ecoMode,
      workerActive: this._isWorkerSimActive(),
      interactionBusy: this._interactionBusy,
      bounceEnabled: this.bounceEnabled,
      switchesWord: this.switchesWord,
      buttons: { ...this.buttonActive },
      latchedButtons: { ...this.buttonLatched },
      cycles: this.totalCycles,
      simTimeNs: this.simTimeNs,
      measuredHz: this.measuredHz,
      zoom: this.zoom,
      panX: this.panX,
      panY: this.panY,
    };
  }

  /**
   * Cleanly tear down animation loop, observers, global listeners, and DOM.
   */
  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this.pause();
    this._detachWorkerListeners();

    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }

    for (const fn of this._cleanupFns) {
      try {
        fn();
      } catch (_err) {
        // ignore teardown errors
      }
    }
    this._cleanupFns.length = 0;

    if (this.containerEl) {
      this.containerEl.innerHTML = '';
    }
    this.sim = null;
  }

  /* ========================================================================
     DOM Construction — Ribbon + Photorealistic Basys 3 PCB + ILA + Dock
     ======================================================================== */

  _buildDom() {
    this.containerEl.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'vb3-workbench';
    root.tabIndex = 0;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Virtual Digilent Basys 3 Hardware Workbench');
    this.dom.root = root;

    // 1. Control Ribbon
    root.appendChild(this._buildControlRibbon());

    // 2. Photorealistic Basys 3 Blue PCB Zoom & Pan Stage Viewport
    const stageViewport = document.createElement('div');
    stageViewport.className = 'vb3-board-stage vb3-stage-viewport';
    stageViewport.setAttribute('aria-label', 'Basys 3 PCB Viewport — scroll to zoom, drag background to pan');

    const stageTransform = document.createElement('div');
    stageTransform.className = 'vb3-stage-transform';

    const boardWrap = document.createElement('div');
    boardWrap.className = 'vb3-board-wrap';
    boardWrap.appendChild(this._buildBasys3Pcb());

    stageTransform.appendChild(boardWrap);
    stageViewport.appendChild(stageTransform);
    stageViewport.appendChild(this._buildZoomControls());

    const stageHint = document.createElement('div');
    stageHint.className = 'vb3-stage-hint';
    stageHint.textContent = 'Wheel: Zoom  |  Drag background / Middle-click / Space+Drag: Pan  |  Double-click: Fit';
    stageViewport.appendChild(stageHint);

    this.dom.stage = stageViewport;
    this.dom.stageViewport = stageViewport;
    this.dom.stageTransform = stageTransform;
    this.dom.boardWrap = boardWrap;
    root.appendChild(stageViewport);

    // 3. Built-in Virtual ILA Live Logic Analyzer Strip
    root.appendChild(this._buildIlaStrip());

    // 4. Integrated Live Peripheral Expansion Dock (Debug Studio, Breadboard & Quick PMOD Switcher, Agent 06 Mounts)
    const dock = document.createElement('div');
    dock.className = 'vb3-expansion-dock';

    const debugStudioMount = document.createElement('div');
    debugStudioMount.id = 'basys3-debug-studio-mount';
    debugStudioMount.className = 'vb3-peripheral-mount vb3-peripheral-mount-wide';
    debugStudioMount.style.gridColumn = '1 / -1';

    // Full-width Tinkercad Breadboard & Quick Pmod Switcher Section
    const pmodSwitcher = document.createElement('section');
    pmodSwitcher.id = 'vb3-pmod-switcher';
    pmodSwitcher.className = 'vb3-ila-panel vb3-pmod-switcher';
    pmodSwitcher.style.gridColumn = '1 / -1';

    const pmodSwitcherHeader = document.createElement('div');
    pmodSwitcherHeader.className = 'vb3-ila-header vb3-pmod-switcher-header';

    const pmodSwitcherTitle = document.createElement('div');
    pmodSwitcherTitle.className = 'vb3-ila-title';
    const pmodTitleText = document.createElement('span');
    pmodTitleText.textContent = 'External Breadboard & PMOD Hardware Lab';
    const pmodTitleBadge = document.createElement('span');
    pmodTitleBadge.className = 'vb3-ila-badge';
    pmodTitleBadge.textContent = 'JA • JB • JC • JXADC';
    pmodSwitcherTitle.append(pmodTitleText, pmodTitleBadge);

    const pmodTabBar = document.createElement('div');
    pmodTabBar.className = 'vb3-btn-group vb3-pmod-tab-bar';
    pmodTabBar.setAttribute('role', 'tablist');
    pmodTabBar.setAttribute('aria-label', 'Breadboard and Quick Pmod Lab Mode');

    const pmodTabBreadboardBtn = document.createElement('button');
    pmodTabBreadboardBtn.type = 'button';
    pmodTabBreadboardBtn.id = 'vb3-pmod-tab-breadboard';
    pmodTabBreadboardBtn.className = 'vb3-btn vb3-btn-run is-active';
    pmodTabBreadboardBtn.dataset.pmodView = 'breadboard';
    pmodTabBreadboardBtn.setAttribute('role', 'tab');
    pmodTabBreadboardBtn.setAttribute('aria-controls', 'vb3-tab-breadboard');
    pmodTabBreadboardBtn.setAttribute('aria-selected', 'true');
    pmodTabBreadboardBtn.textContent = 'Unified Basys 3 + Breadboard Lab';

    const pmodTabQuickBtn = document.createElement('button');
    pmodTabQuickBtn.type = 'button';
    pmodTabQuickBtn.id = 'vb3-pmod-tab-quick';
    pmodTabQuickBtn.className = 'vb3-btn';
    pmodTabQuickBtn.dataset.pmodView = 'quick';
    pmodTabQuickBtn.setAttribute('role', 'tab');
    pmodTabQuickBtn.setAttribute('aria-controls', 'vb3-tab-quick-pmods');
    pmodTabQuickBtn.setAttribute('aria-selected', 'false');
    pmodTabQuickBtn.textContent = 'Standalone Basys 3 + Quick Pmods';

    const pmodTabBothBtn = document.createElement('button');
    pmodTabBothBtn.type = 'button';
    pmodTabBothBtn.id = 'vb3-pmod-tab-both';
    pmodTabBothBtn.className = 'vb3-btn';
    pmodTabBothBtn.dataset.pmodView = 'both';
    pmodTabBothBtn.setAttribute('role', 'tab');
    pmodTabBothBtn.setAttribute('aria-selected', 'false');
    pmodTabBothBtn.textContent = 'Dual View (Both)';

    pmodTabBar.append(pmodTabBreadboardBtn, pmodTabQuickBtn, pmodTabBothBtn);
    pmodSwitcherHeader.append(pmodSwitcherTitle, pmodTabBar);

    const pmodSwitcherBody = document.createElement('div');
    pmodSwitcherBody.className = 'vb3-pmod-switcher-body';
    pmodSwitcherBody.style.display = 'flex';
    pmodSwitcherBody.style.flexDirection = 'column';
    pmodSwitcherBody.style.gap = '10px';
    pmodSwitcherBody.style.padding = '8px';
    pmodSwitcherBody.style.background = 'var(--vb3-bg)';

    const breadboardTabPanel = document.createElement('div');
    breadboardTabPanel.id = 'vb3-tab-breadboard';
    breadboardTabPanel.className = 'vb3-pmod-tab-panel';
    breadboardTabPanel.setAttribute('role', 'tabpanel');
    breadboardTabPanel.setAttribute('aria-labelledby', 'vb3-pmod-tab-breadboard');

    const breadboardMount = document.createElement('div');
    breadboardMount.id = 'basys3-breadboard-mount';
    breadboardMount.className = 'vb3-peripheral-mount vb3-peripheral-mount-wide';
    breadboardMount.style.gridColumn = '1 / -1';
    breadboardTabPanel.appendChild(breadboardMount);

    const quickPmodTabPanel = document.createElement('div');
    quickPmodTabPanel.id = 'vb3-tab-quick-pmods';
    quickPmodTabPanel.className = 'vb3-pmod-tab-panel';
    quickPmodTabPanel.setAttribute('role', 'tabpanel');
    quickPmodTabPanel.setAttribute('aria-labelledby', 'vb3-pmod-tab-quick');
    quickPmodTabPanel.hidden = true;

    const virtualPmodMount = document.createElement('div');
    virtualPmodMount.id = 'basys3-virtual-pmod-mount';
    virtualPmodMount.className = 'vb3-peripheral-mount vb3-peripheral-mount-wide';
    virtualPmodMount.style.gridColumn = '1 / -1';
    quickPmodTabPanel.appendChild(virtualPmodMount);

    pmodSwitcherBody.append(breadboardTabPanel, quickPmodTabPanel);
    pmodSwitcher.append(pmodSwitcherHeader, pmodSwitcherBody);

    this.dom.pmodSwitcher = pmodSwitcher;
    this.dom.pmodTabBreadboardBtn = pmodTabBreadboardBtn;
    this.dom.pmodTabQuickBtn = pmodTabQuickBtn;
    this.dom.pmodTabBothBtn = pmodTabBothBtn;
    this.dom.breadboardTabPanel = breadboardTabPanel;
    this.dom.quickPmodTabPanel = quickPmodTabPanel;

    const vgaMount = document.createElement('div');
    vgaMount.id = 'basys3-vga-mount';
    vgaMount.className = 'vb3-peripheral-mount';

    const uartMount = document.createElement('div');
    uartMount.id = 'basys3-uart-mount';
    uartMount.className = 'vb3-peripheral-mount';

    const pmodMount = document.createElement('div');
    pmodMount.id = 'basys3-pmod-mount';
    pmodMount.className = 'vb3-peripheral-mount';

    dock.append(debugStudioMount, pmodSwitcher, vgaMount, uartMount, pmodMount);
    root.appendChild(dock);

    this.debugStudioMount = debugStudioMount;
    this.breadboardMount = breadboardMount;
    this.virtualPmodMount = virtualPmodMount;
    this.vgaMount = vgaMount;
    this.uartMount = uartMount;
    this.pmodMount = pmodMount;
    this.mounts = {
      vgaMount,
      uartMount,
      pmodMount,
      debugStudioMount,
      breadboardMount,
      virtualPmodMount,
    };

    this.containerEl.appendChild(root);
  }

  _buildControlRibbon() {
    const ribbon = document.createElement('div');
    ribbon.className = 'vb3-ribbon';

    const topRow = document.createElement('div');
    topRow.className = 'vb3-ribbon-row';

    // Target connection status pill + green DONE LED
    const targetPill = document.createElement('div');
    targetPill.className = 'vb3-target-pill is-disconnected';
    const doneDot = document.createElement('span');
    doneDot.className = 'vb3-done-dot';
    const targetText = document.createElement('span');
    targetText.textContent = 'Target Disconnected (Plug Micro-USB J4)';
    const doneTag = document.createElement('span');
    doneTag.className = 'vb3-done-tag';
    doneTag.textContent = 'DONE';
    targetPill.append(doneDot, targetText, doneTag);
    this.dom.targetPill = targetPill;
    this.dom.ribbonDoneDot = doneDot;
    this.dom.targetText = targetText;
    this.dom.ribbonDoneTag = doneTag;

    // Compact Simulation Engine Status Badge (Worker Multi-Core vs Main Thread)
    const engineBadge = document.createElement('span');
    engineBadge.id = 'vb3-engine-badge';
    engineBadge.className = 'vb3-scan-badge is-idle vb3-engine-badge';
    engineBadge.textContent = 'Main Thread';
    engineBadge.title = 'FPGA simulation execution engine';
    this.dom.engineBadge = engineBadge;

    // Micro-USB Cable Plug / Unplug Toggle Button
    const usbToggleBtn = document.createElement('button');
    usbToggleBtn.type = 'button';
    usbToggleBtn.className = 'vb3-btn vb3-btn-usb';
    usbToggleBtn.title = 'Plug or unplug the Micro-USB cable at PROG / UART (J4)';
    usbToggleBtn.innerHTML = `
      <svg class="vb3-usb-btn-icon" viewBox="0 0 18 14" width="15" height="12" aria-hidden="true">
        <rect x="1" y="3.5" width="7" height="7" rx="1.4" fill="currentColor" opacity="0.9"/>
        <rect x="8" y="4.8" width="5.5" height="4.4" rx="0.6" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <line x1="13.5" y1="7" x2="17" y2="7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
      </svg>
      <span class="vb3-usb-btn-label">Plug Micro-USB</span>
    `;
    this.dom.usbToggleBtn = usbToggleBtn;
    this.dom.usbToggleLabel = usbToggleBtn.querySelector('.vb3-usb-btn-label');

    // Transport buttons: Run/Pause, Step +1, Step +1,000, Reset (GSR)
    const transportGroup = document.createElement('div');
    transportGroup.className = 'vb3-btn-group';

    const runBtn = document.createElement('button');
    runBtn.type = 'button';
    runBtn.className = 'vb3-btn vb3-btn-run';
    runBtn.textContent = this._getRunButtonLabel();
    runBtn.title = `Run FPGA simulation at ${(SPEED_PRESETS[this.speedPreset] || SPEED_PRESETS.max_rt).label} (board clock base 100 MHz)`;
    this.dom.runBtn = runBtn;

    const step1Btn = document.createElement('button');
    step1Btn.type = 'button';
    step1Btn.className = 'vb3-btn';
    step1Btn.textContent = '⏭ Step +1 clk';
    step1Btn.title = 'Advance 1 rising edge of 100 MHz clock (10 ns)';
    this.dom.step1Btn = step1Btn;

    const step1kBtn = document.createElement('button');
    step1kBtn.type = 'button';
    step1kBtn.className = 'vb3-btn';
    step1kBtn.textContent = '⏩ Step +1,000 clk';
    step1kBtn.title = 'Advance 1,000 clock cycles (10 µs)';
    this.dom.step1kBtn = step1kBtn;

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'vb3-btn vb3-btn-reset';
    resetBtn.textContent = '↻ Reset (GSR)';
    resetBtn.title = 'Pulse Global Set/Reset on all FPGA flip-flops';
    this.dom.resetBtn = resetBtn;

    const resetHwLayoutBtn = document.createElement('button');
    resetHwLayoutBtn.type = 'button';
    resetHwLayoutBtn.id = 'vb3-reset-hw-layout';
    resetHwLayoutBtn.className = 'vb3-btn';
    resetHwLayoutBtn.textContent = 'Reset HW Layout';
    resetHwLayoutBtn.title = 'Reset Hardware Manager layout (Unified Basys 3 + Breadboard zoom, pan, and module positions only)';
    this.dom.resetHwLayoutBtn = resetHwLayoutBtn;

    transportGroup.append(runBtn, step1Btn, step1kBtn, resetBtn, resetHwLayoutBtn);

    // Clock Batch / Speed Selector
    const speedSelect = document.createElement('select');
    speedSelect.className = 'vb3-select';
    speedSelect.title = 'Target simulation clock throughput';
    for (const [key, cfg] of Object.entries(SPEED_PRESETS)) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = cfg.label;
      if (key === this.speedPreset) opt.selected = true;
      speedSelect.appendChild(opt);
    }
    this.dom.speedSelect = speedSelect;

    // Smart Prescaler Turbo checkbox
    const turboLabel = document.createElement('label');
    turboLabel.className = 'vb3-toggle-check';
    turboLabel.title = 'Accelerates wide 24..32-bit clock divider chains so 1 Hz LED blinkers toggle visibly in real time';
    const turboCheck = document.createElement('input');
    turboCheck.type = 'checkbox';
    turboCheck.checked = this.turboMode;
    const turboSpan = document.createElement('span');
    turboSpan.textContent = '⚡ Smart Prescaler Turbo';
    turboLabel.append(turboCheck, turboSpan);
    this.dom.turboLabel = turboLabel;
    this.dom.turboCheck = turboCheck;

    // Realistic Button Bounce (2.5ms) checkbox
    const bounceLabel = document.createElement('label');
    bounceLabel.className = 'vb3-toggle-check';
    bounceLabel.title = 'Injects realistic 2.5ms mechanical switch chatter on pushbuttons to test student debounce circuits';
    const bounceCheck = document.createElement('input');
    bounceCheck.type = 'checkbox';
    bounceCheck.checked = this.bounceEnabled;
    const bounceSpan = document.createElement('span');
    bounceSpan.textContent = '🔘 Realistic Button Bounce (2.5ms)';
    bounceLabel.append(bounceCheck, bounceSpan);
    this.dom.bounceLabel = bounceLabel;
    this.dom.bounceCheck = bounceCheck;

    // Compact Eco Mode checkbox (low-power laptop mode)
    const ecoModeLabel = document.createElement('label');
    ecoModeLabel.className = 'vb3-toggle-check';
    ecoModeLabel.title = 'Low-power Eco Mode: reduces simulation budget & throttles ILA/telemetry redraws to ~10–12 FPS';
    const ecoModeCheck = document.createElement('input');
    ecoModeCheck.type = 'checkbox';
    ecoModeCheck.id = 'vb3-eco-mode-check';
    ecoModeCheck.checked = this.ecoMode;
    const ecoModeSpan = document.createElement('span');
    ecoModeSpan.textContent = 'Eco Mode';
    ecoModeLabel.append(ecoModeCheck, ecoModeSpan);
    this.dom.ecoModeLabel = ecoModeLabel;
    this.dom.ecoModeCheck = ecoModeCheck;

    // Quick Switch Hex/Bin Setter
    const hexGroup = document.createElement('div');
    hexGroup.className = 'vb3-hex-group';
    const hexLabel = document.createElement('span');
    hexLabel.className = 'vb3-hex-label';
    hexLabel.textContent = 'SW[15:0] =';
    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 'vb3-hex-input';
    hexInput.value = '0x0000';
    hexInput.spellcheck = false;
    hexInput.title = 'Enter hex (0x1234 or A5F0) or binary (0b1010...) and press Enter';
    this.dom.hexInput = hexInput;

    const all0Btn = document.createElement('button');
    all0Btn.type = 'button';
    all0Btn.className = 'vb3-btn';
    all0Btn.textContent = 'All 0';
    this.dom.all0Btn = all0Btn;

    const all1Btn = document.createElement('button');
    all1Btn.type = 'button';
    all1Btn.className = 'vb3-btn';
    all1Btn.textContent = 'All 1';
    this.dom.all1Btn = all1Btn;

    hexGroup.append(hexLabel, hexInput, all0Btn, all1Btn);

    topRow.append(
      targetPill,
      engineBadge,
      usbToggleBtn,
      this._makeDivider(),
      transportGroup,
      speedSelect,
      turboLabel,
      bounceLabel,
      ecoModeLabel,
      this._makeDivider(),
      hexGroup
    );

    // Live Telemetry Row
    const telemetryRow = document.createElement('div');
    telemetryRow.className = 'vb3-telemetry-row';

    const timeMetric = this._makeMetric('FPGA Time:', '0.000 ns');
    this.dom.metricTime = timeMetric.valEl;

    const cyclesMetric = this._makeMetric('Cycles:', '0');
    this.dom.metricCycles = cyclesMetric.valEl;

    const speedMetric = this._makeMetric('Sim Speed:', '0.00 MHz');
    this.dom.metricSpeed = speedMetric.valEl;

    const scanWrap = document.createElement('span');
    scanWrap.className = 'vb3-metric';
    const scanKey = document.createElement('span');
    scanKey.className = 'vb3-metric-key';
    scanKey.textContent = '7-Seg Scan:';
    const scanBadge = document.createElement('span');
    scanBadge.className = 'vb3-scan-badge is-idle';
    scanBadge.textContent = 'Idle (All AN High)';
    scanWrap.append(scanKey, scanBadge);
    this.dom.scanBadge = scanBadge;

    const kbdHint = document.createElement('span');
    kbdHint.className = 'vb3-kbd-hint';
    kbdHint.textContent = 'Shortcuts: Arrows = BTNU/D/L/R · Space = BTNC · Shift+Click / Right-Click = Latch Button · Drag = Paint Switches';

    telemetryRow.append(
      timeMetric.wrap,
      cyclesMetric.wrap,
      speedMetric.wrap,
      scanWrap,
      kbdHint
    );

    ribbon.append(topRow, telemetryRow);
    return ribbon;
  }

  _makeDivider() {
    const d = document.createElement('span');
    d.className = 'vb3-divider';
    return d;
  }

  _makeMetric(keyText, initialVal) {
    const wrap = document.createElement('span');
    wrap.className = 'vb3-metric';
    const keyEl = document.createElement('span');
    keyEl.className = 'vb3-metric-key';
    keyEl.textContent = keyText;
    const valEl = document.createElement('span');
    valEl.className = 'vb3-metric-val';
    valEl.textContent = initialVal;
    wrap.append(keyEl, valEl);
    return { wrap, valEl };
  }

  _makePinBadge(pin, role, labelOverride = '') {
    const badge = document.createElement('span');
    badge.className = 'vb3-pin-badge';
    badge.dataset.pin = pin;
    badge.dataset.role = role;
    badge.textContent = labelOverride || pin;
    badge.title = `FPGA Ball ${pin} (${role}, LVCMOS33) — Click to highlight in Pin Planner / Properties`;
    return badge;
  }

  _buildZoomControls() {
    const bar = document.createElement('div');
    bar.className = 'vb3-zoom-controls';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Board viewport zoom controls');

    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.className = 'vb3-zoom-btn';
    zoomOutBtn.textContent = '-';
    zoomOutBtn.title = 'Zoom Out';
    zoomOutBtn.setAttribute('aria-label', 'Zoom Out');

    const readout = document.createElement('span');
    readout.className = 'vb3-zoom-readout';
    readout.textContent = '100%';
    readout.title = 'Current board zoom level';

    const zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.className = 'vb3-zoom-btn';
    zoomInBtn.textContent = '+';
    zoomInBtn.title = 'Zoom In';
    zoomInBtn.setAttribute('aria-label', 'Zoom In');

    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.className = 'vb3-zoom-btn vb3-zoom-btn-text';
    fitBtn.textContent = 'Fit';
    fitBtn.title = 'Auto-scale and center Basys 3 board to fit viewport';

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'vb3-zoom-btn vb3-zoom-btn-text';
    resetBtn.textContent = '1:1';
    resetBtn.title = 'Reset zoom to 100% centered';

    bar.append(zoomOutBtn, readout, zoomInBtn, fitBtn, resetBtn);
    this.dom.zoomControls = bar;
    this.dom.zoomOutBtn = zoomOutBtn;
    this.dom.zoomReadout = readout;
    this.dom.zoomInBtn = zoomInBtn;
    this.dom.zoomFitBtn = fitBtn;
    this.dom.zoomResetBtn = resetBtn;
    return bar;
  }

  _buildBasys3Pcb() {
    const pcb = document.createElement('div');
    pcb.className = 'vb3-pcb is-powered-off';
    this.dom.pcb = pcb;

    // 4 Corner gold-plated mounting holes
    for (const corner of ['tl', 'tr', 'bl', 'br']) {
      const hole = document.createElement('span');
      hole.className = `vb3-mount-hole ${corner}`;
      pcb.appendChild(hole);
    }

    // Top Edge Connectors: Power + Micro-USB | VGA 15-pin D-Sub | USB Host + PROG + DONE LED
    pcb.appendChild(this._buildTopConnectors());

    // Middle Zone: Left PMODs (JXADC, JA) | Central Artix-7 BGA | Right PMODs (JB, JC)
    pcb.appendChild(this._buildMidPcb());

    // Lower-Mid Deck: 4-Digit 7-Segment Display (bottom-left) + 5 Tactile Pushbuttons Cross (bottom-right)
    const upperDeck = document.createElement('div');
    upperDeck.className = 'vb3-io-upper-deck';
    upperDeck.append(this._buildSevenSegmentModule(), this._buildPushbuttonsCross());
    pcb.appendChild(upperDeck);

    // Bottom Edge: 16 SMD LEDs (LD15..LD0) directly above 16 Slide Switches (SW15..SW0)
    pcb.appendChild(this._buildLedsAndSwitchesStrip());

    return pcb;
  }

  _buildTopConnectors() {
    const row = document.createElement('div');
    row.className = 'vb3-top-connectors';

    // Top-Left: LD20 POWER red LED + Micro-USB J4 PROG / UART port
    const topLeft = document.createElement('div');
    topLeft.className = 'vb3-top-left';

    const pwrCluster = document.createElement('div');
    pwrCluster.className = 'vb3-power-cluster';

    const pwrLedWrap = document.createElement('div');
    pwrLedWrap.className = 'vb3-smd-indicator';
    const pwrPip = document.createElement('span');
    pwrPip.className = 'vb3-smd-pip';
    const pwrText = document.createElement('span');
    pwrText.className = 'vb3-silk-tiny';
    pwrText.textContent = 'LD20 POWER';
    pwrLedWrap.append(pwrPip, pwrText);
    this.dom.pcbPwrPip = pwrPip;

    pwrCluster.append(pwrLedWrap);

    // Interactive Micro-USB J4 PROG / UART Port + Plug/Cable Assembly
    const usbBox = document.createElement('div');
    usbBox.className = 'vb3-micro-usb';
    this.dom.usbBox = usbBox;

    const usbCableAssembly = document.createElement('button');
    usbCableAssembly.type = 'button';
    usbCableAssembly.className = 'vb3-usb-cable-assembly';
    usbCableAssembly.setAttribute('aria-pressed', 'false');
    usbCableAssembly.setAttribute('aria-label', 'Micro-USB Cable J4 PROG UART');
    usbCableAssembly.title = 'Click to Plug Micro-USB Cable (J4 PROG / UART)';
    usbCableAssembly.innerHTML = `
      <svg class="vb3-usb-cable-svg" viewBox="0 0 68 72" width="68" height="72" aria-hidden="true">
        <defs>
          <linearGradient id="vb3-usb-plug-body" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#191d24"/>
            <stop offset="28%" stop-color="#323844"/>
            <stop offset="55%" stop-color="#222730"/>
            <stop offset="100%" stop-color="#111419"/>
          </linearGradient>
          <linearGradient id="vb3-usb-metal-tip" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#9ca6b4"/>
            <stop offset="35%" stop-color="#eef3f8"/>
            <stop offset="70%" stop-color="#aeb8c5"/>
            <stop offset="100%" stop-color="#7c8796"/>
          </linearGradient>
          <linearGradient id="vb3-usb-cord" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#14181f"/>
            <stop offset="50%" stop-color="#2f3642"/>
            <stop offset="100%" stop-color="#11141a"/>
          </linearGradient>
        </defs>
        <!-- Braided USB cable curving out from top-left -->
        <path d="M 14 0 C 14 14, 34 10, 34 24" fill="none" stroke="url(#vb3-usb-cord)" stroke-width="8.5" stroke-linecap="round"/>
        <path d="M 14 0 C 14 14, 34 10, 34 24" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="6.2" stroke-dasharray="2.2 3.2" stroke-linecap="round"/>
        <path d="M 14 0 C 14 14, 34 10, 34 24" fill="none" stroke="rgba(0,0,0,0.45)" stroke-width="6.2" stroke-dasharray="1.8 3.6" stroke-dashoffset="2.4" stroke-linecap="round"/>
        <!-- Flexible ribbed strain-relief boot -->
        <rect x="28.5" y="21" width="11" height="4.2" rx="1.4" fill="#1d222b" stroke="#3c4452" stroke-width="0.7"/>
        <rect x="27" y="25.2" width="14" height="4.2" rx="1.4" fill="#1a1f27" stroke="#3c4452" stroke-width="0.7"/>
        <rect x="25.5" y="29.4" width="17" height="4.6" rx="1.4" fill="#171b22" stroke="#3c4452" stroke-width="0.7"/>
        <!-- Molded matte-black Micro-USB plug housing -->
        <rect x="20" y="33.5" width="28" height="23.5" rx="3.2" fill="url(#vb3-usb-plug-body)" stroke="#4d5768" stroke-width="1"/>
        <!-- Side grip ribs -->
        <line x1="22.5" y1="38" x2="22.5" y2="52" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
        <line x1="45.5" y1="38" x2="45.5" y2="52" stroke="rgba(255,255,255,0.16)" stroke-width="1.2"/>
        <!-- Embossed USB trident emblem -->
        <g stroke="#92a0b5" stroke-width="1.15" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <line x1="34" y1="51.5" x2="34" y2="39.5"/>
          <polygon points="34,37.8 32.3,40.4 35.7,40.4" fill="#92a0b5" stroke="none"/>
          <path d="M 34 48.5 L 30.2 46.2 L 30.2 43.2"/>
          <circle cx="30.2" cy="42.4" r="1.2" fill="#92a0b5" stroke="none"/>
          <path d="M 34 46.5 L 37.8 44.3 L 37.8 41.8"/>
          <rect x="36.7" y="40.5" width="2.2" height="2.2" fill="#92a0b5" stroke="none"/>
          <circle cx="34" cy="52" r="1.5" fill="#92a0b5" stroke="none"/>
        </g>
        <!-- Brushed steel Micro-USB Type-B metal tip with retention hooks -->
        <rect x="26" y="57" width="16" height="12" rx="1.2" fill="url(#vb3-usb-metal-tip)" stroke="#4f5968" stroke-width="0.9"/>
        <rect x="28.5" y="61" width="3" height="2.6" rx="0.5" fill="#414b59"/>
        <rect x="36.5" y="61" width="3" height="2.6" rx="0.5" fill="#414b59"/>
      </svg>
      <span class="vb3-usb-cable-tag">PLUG J4</span>
    `;
    this.dom.usbCableAssembly = usbCableAssembly;

    const usbGuide = document.createElement('div');
    usbGuide.className = 'vb3-usb-guide';
    usbGuide.setAttribute('aria-hidden', 'true');
    this.dom.usbGuide = usbGuide;

    const usbShell = document.createElement('div');
    usbShell.className = 'vb3-usb-shell';
    usbShell.title = 'Click to Plug Micro-USB Cable (J4 PROG / UART)';
    usbShell.innerHTML = '<div class="vb3-usb-slot"></div>';
    this.dom.usbShell = usbShell;

    const usbLabel = document.createElement('span');
    usbLabel.className = 'vb3-silk-tiny';
    usbLabel.textContent = 'J4 PROG / UART';

    const uartPins = document.createElement('div');
    uartPins.className = 'vb3-uart-pins-row';

    const rxWrap = document.createElement('span');
    rxWrap.className = 'vb3-uart-led-item';
    const rxPip = document.createElement('span');
    rxPip.className = 'vb3-smd-pip';
    rxPip.title = 'UART RX Activity';
    this.dom.uartRxPip = rxPip;
    const rxLbl = document.createElement('span');
    rxLbl.className = 'vb3-silk-tiny';
    rxLbl.textContent = 'RX';
    rxWrap.append(rxPip, rxLbl);

    const txWrap = document.createElement('span');
    txWrap.className = 'vb3-uart-led-item';
    const txPip = document.createElement('span');
    txPip.className = 'vb3-smd-pip';
    txPip.title = 'UART TX Activity';
    this.dom.uartActivityPip = txPip;
    const txLbl = document.createElement('span');
    txLbl.className = 'vb3-silk-tiny';
    txLbl.textContent = 'TX';
    txWrap.append(txPip, txLbl);

    uartPins.append(
      rxWrap,
      txWrap,
      this._makePinBadge('A18', 'RsTx', 'TX:A18'),
      this._makePinBadge('B18', 'RsRx', 'RX:B18')
    );

    usbBox.append(usbCableAssembly, usbGuide, usbShell, usbLabel, uartPins);
    topLeft.append(pwrCluster, usbBox);

    // Top-Center: 15-Pin Blue VGA D-Sub Connector
    const vgaBox = document.createElement('div');
    vgaBox.className = 'vb3-vga-connector';

    const vgaMetal = document.createElement('div');
    vgaMetal.className = 'vb3-vga-metal';
    const dsub = document.createElement('div');
    dsub.className = 'vb3-vga-dsub';
    for (let r = 0; r < 3; r++) {
      const prow = document.createElement('div');
      prow.className = `vb3-vga-pinrow${r === 1 ? ' offset' : ''}`;
      for (let c = 0; c < 5; c++) {
        const hole = document.createElement('span');
        hole.className = 'vb3-vga-hole';
        prow.appendChild(hole);
      }
      dsub.appendChild(prow);
    }
    const screwL = document.createElement('span');
    screwL.className = 'vb3-vga-screw';
    const screwR = document.createElement('span');
    screwR.className = 'vb3-vga-screw';
    vgaMetal.append(screwL, dsub, screwR);

    const vgaLabel = document.createElement('span');
    vgaLabel.className = 'vb3-silk-tiny';
    vgaLabel.textContent = 'VGA 12-BIT RGB (640×480 @ 60Hz)';

    const vgaPins = document.createElement('div');
    vgaPins.className = 'vb3-vga-pins-summary';
    vgaPins.append(
      this._makePinBadge('N19', 'vgaRed[3]', 'R:G19..N19'),
      this._makePinBadge('D17', 'vgaGreen[3]', 'G:J17..D17'),
      this._makePinBadge('J18', 'vgaBlue[3]', 'B:N18..J18'),
      this._makePinBadge('P19', 'Hsync', 'HS:P19'),
      this._makePinBadge('R19', 'Vsync', 'VS:R19')
    );

    vgaBox.append(vgaMetal, vgaLabel, vgaPins);

    // Top-Right: USB Host HID + PROG Reset Button + DONE Green/Amber LED
    const topRight = document.createElement('div');
    topRight.className = 'vb3-top-right';

    const usbHost = document.createElement('div');
    usbHost.className = 'vb3-usb-host';
    usbHost.innerHTML = `
      <div class="vb3-usb-a-shell"><div class="vb3-usb-a-tongue"></div></div>
      <span class="vb3-silk-tiny">J2 USB HID (PS/2)</span>
    `;
    const hidPins = document.createElement('div');
    hidPins.className = 'vb3-uart-pins-row';
    hidPins.append(
      this._makePinBadge('C17', 'PS2Clk', 'CLK:C17'),
      this._makePinBadge('B17', 'PS2Data', 'DAT:B17')
    );
    usbHost.appendChild(hidPins);

    const cfgCluster = document.createElement('div');
    cfgCluster.className = 'vb3-config-cluster';

    const progWrap = document.createElement('div');
    progWrap.className = 'vb3-smd-indicator';
    const progBtn = document.createElement('button');
    progBtn.type = 'button';
    progBtn.className = 'vb3-prog-btn';
    progBtn.title = 'PROG / Global FPGA Reset Button';
    this.dom.pcbProgBtn = progBtn;
    const progText = document.createElement('span');
    progText.className = 'vb3-silk-tiny';
    progText.textContent = 'PROG';
    progWrap.append(progBtn, progText);

    const doneWrap = document.createElement('div');
    doneWrap.className = 'vb3-smd-indicator';
    const donePip = document.createElement('span');
    donePip.className = 'vb3-smd-pip';
    this.dom.pcbDonePip = donePip;
    const doneText = document.createElement('span');
    doneText.className = 'vb3-silk-tiny';
    doneText.textContent = 'LD19 DONE';
    doneWrap.append(donePip, doneText);

    cfgCluster.append(progWrap, doneWrap);
    topRight.append(usbHost, cfgCluster);

    row.append(topLeft, vgaBox, topRight);
    return row;
  }

  _buildMidPcb() {
    const mid = document.createElement('div');
    mid.className = 'vb3-mid-pcb';

    // Left PMOD Column: JXADC (top-left) & JA (mid-left)
    const leftCol = document.createElement('div');
    leftCol.className = 'vb3-pmod-column';
    this.dom.pmodHoles = { JA: [], JB: [], JC: [], JXADC: [] };
    leftCol.append(this._buildPmodHeader('JXADC'), this._buildPmodHeader('JA'));

    // Central Silkscreen + Artix-7 XC7A35T-1CPG236C BGA Package + 100 MHz Oscillator
    const center = document.createElement('div');
    center.className = 'vb3-center-core';

    const brandHeader = document.createElement('div');
    brandHeader.className = 'vb3-brand-header';
    brandHeader.innerHTML = `
      <div class="vb3-digilent-logo">
        <span class="vb3-digilent-glyph"></span>
        <span>DIGILENT</span>
      </div>
      <div class="vb3-board-title">BASYS 3™</div>
      <span class="vb3-board-rev">REV C</span>
    `;

    const chipsRow = document.createElement('div');
    chipsRow.className = 'vb3-core-chips-row';

    // Left Auxiliary ICs (FTDI USB-JTAG + 100 MHz Oscillator W5)
    const leftAux = document.createElement('div');
    leftAux.className = 'vb3-aux-stack';
    const ftdiChip = document.createElement('div');
    ftdiChip.className = 'vb3-ic-small';
    ftdiChip.innerHTML = 'FTDI<br/>FT2232HQ<br/>USB-JTAG';

    const xtal = document.createElement('div');
    xtal.className = 'vb3-xtal-can';
    const xtalText = document.createElement('span');
    xtalText.textContent = 'CLK100MHz (W5)';
    xtal.append(xtalText, this._makePinBadge('W5', 'clk', 'CLK:W5'));
    leftAux.append(ftdiChip, xtal);

    // Central Artix-7 BGA Socket & Heatsink Epoxy Texture
    const socket = document.createElement('div');
    socket.className = 'vb3-fpga-socket';
    socket.innerHTML = `
      <div class="vb3-fpga-bga" title="AMD/Xilinx Artix-7 XC7A35T-1CPG236C (20,800 LUT6 · 41,600 FF · 50 BRAM · 90 DSP48E1)">
        <span class="vb3-bga-fiducial"></span>
        <span class="vb3-bga-vendor">AMD · XILINX</span>
        <span class="vb3-bga-family">ARTIX-7™</span>
        <span class="vb3-bga-part">XC7A35T</span>
        <span class="vb3-bga-sub">1CPG236C · 3.3V</span>
      </div>
    `;

    // Right Auxiliary ICs (Spansion QSPI Flash + XADC Reference)
    const rightAux = document.createElement('div');
    rightAux.className = 'vb3-aux-stack';
    const qspiChip = document.createElement('div');
    qspiChip.className = 'vb3-ic-small';
    qspiChip.innerHTML = 'SPANSION<br/>S25FL032P<br/>32Mb QSPI';
    const pwrReg = document.createElement('div');
    pwrReg.className = 'vb3-ic-small';
    pwrReg.innerHTML = 'LTC3633<br/>1.0V / 1.8V<br/>3.3V PMIC';
    rightAux.append(qspiChip, pwrReg);

    chipsRow.append(leftAux, socket, rightAux);
    center.append(brandHeader, chipsRow);

    // Right PMOD Column: JB (top-right) & JC (mid-right)
    const rightCol = document.createElement('div');
    rightCol.className = 'vb3-pmod-column';
    rightCol.append(this._buildPmodHeader('JB'), this._buildPmodHeader('JC'));

    mid.append(leftCol, center, rightCol);
    return mid;
  }

  _buildPmodHeader(headerName) {
    const spec = PMOD_HEADERS[headerName];
    const card = document.createElement('div');
    card.className = 'vb3-pmod-card';

    const title = document.createElement('div');
    title.className = 'vb3-pmod-title';
    title.innerHTML = `<span>${headerName}</span><span style="opacity:0.7;font-size:8.5px">2×6</span>`;

    const socket = document.createElement('div');
    socket.className = 'vb3-pmod-header-socket';

    // Row 1: bit 0..3 + GND + VCC; Row 2: bit 4..7 + GND + VCC
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        const bit = row * 4 + col;
        const pin = spec.pins[bit];
        const role = `${headerName}[${bit}]`;
        const hole = document.createElement('div');
        hole.className = 'vb3-pmod-hole';
        hole.dataset.pin = pin;
        hole.dataset.role = role;
        hole.dataset.pmodHeader = headerName;
        hole.dataset.pmodBit = String(bit);
        hole.textContent = pin;
        hole.title = `${role} (Ball ${pin}) — Click to inspect pin · Shift+Click to toggle PMOD input High/Low`;
        socket.appendChild(hole);
        this.dom.pmodHoles[headerName][bit] = hole;
      }
      const gnd = document.createElement('div');
      gnd.className = 'vb3-pmod-hole is-gnd';
      gnd.textContent = 'GND';
      gnd.title = 'Ground (0V)';
      const vcc = document.createElement('div');
      vcc.className = 'vb3-pmod-hole is-pwr';
      vcc.textContent = '3V3';
      vcc.title = '3.3V Regulated Supply';
      socket.append(gnd, vcc);
    }

    card.append(title, socket);
    return card;
  }

  _buildSevenSegmentModule() {
    const panel = document.createElement('div');
    panel.className = 'vb3-sevenseg-panel';

    const header = document.createElement('div');
    header.className = 'vb3-sevenseg-header';

    const heading = document.createElement('span');
    heading.className = 'vb3-silk-heading';
    heading.textContent = '4-DIGIT 7-SEGMENT DISPLAY';

    const tip = document.createElement('span');
    tip.className = 'vb3-active-low-tip';
    tip.textContent = 'Common-Anode Active-Low: 0 = ON, 1 = OFF';
    tip.title = 'Basys 3 7-Segment digits are Common-Anode! Drive AN[3:0] = 0 to enable a digit and SEG[6:0]/DP = 0 to illuminate segments (0 = ON, 1 = OFF). Multiplex AN3..AN0 at ~250 Hz – 2 kHz.';

    header.append(heading, tip);

    // Anode silkscreen row: AN3(W4) AN2(V4) AN1(U4) AN0(U2)
    const anRow = document.createElement('div');
    anRow.className = 'vb3-an-row';
    for (let d = 3; d >= 0; d--) {
      const pin = AN_PINS[d];
      const lbl = document.createElement('span');
      lbl.className = 'vb3-an-label';
      const txt = document.createElement('span');
      txt.textContent = `AN${d}`;
      lbl.append(txt, this._makePinBadge(pin, `an[${d}]`));
      anRow.appendChild(lbl);
    }

    // 4 Slanted SVG 7-segment digits bezel (physical left-to-right = digit 3, 2, 1, 0)
    const bezel = document.createElement('div');
    bezel.className = 'vb3-sevenseg-bezel';
    this.dom.segLitEls = [[], [], [], []]; // [digit 0..3][seg 0..7]

    const svgNs = 'http://www.w3.org/2000/svg';
    for (let d = 3; d >= 0; d--) {
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('viewBox', '0 0 56 84');
      svg.setAttribute('class', 'vb3-digit-svg');
      svg.setAttribute('aria-label', `7-Segment Digit AN${d}`);

      // Unlit epoxy segments a..g + dp
      for (let s = 0; s < 7; s++) {
        const basePoly = document.createElementNS(svgNs, 'polygon');
        basePoly.setAttribute('points', SEVEN_SEG_POLYGONS[s]);
        basePoly.setAttribute('class', 'vb3-seg-poly');
        svg.appendChild(basePoly);
      }
      const baseDp = document.createElementNS(svgNs, 'circle');
      baseDp.setAttribute('cx', '48');
      baseDp.setAttribute('cy', '75');
      baseDp.setAttribute('r', '4.1');
      baseDp.setAttribute('class', 'vb3-seg-poly');
      svg.appendChild(baseDp);

      // Lit red-orange emitter overlays a..g + dp
      for (let s = 0; s < 7; s++) {
        const litPoly = document.createElementNS(svgNs, 'polygon');
        litPoly.setAttribute('points', SEVEN_SEG_POLYGONS[s]);
        litPoly.setAttribute('class', 'vb3-seg-lit');
        litPoly.style.opacity = '0';
        svg.appendChild(litPoly);
        this.dom.segLitEls[d][s] = litPoly;
      }
      const litDp = document.createElementNS(svgNs, 'circle');
      litDp.setAttribute('cx', '48');
      litDp.setAttribute('cy', '75');
      litDp.setAttribute('r', '4.1');
      litDp.setAttribute('class', 'vb3-seg-lit');
      litDp.style.opacity = '0';
      svg.appendChild(litDp);
      this.dom.segLitEls[d][7] = litDp;

      bezel.appendChild(svg);
    }

    // Cathode pinout silkscreen legend CA(W7)..CG(U7), DP(V7)
    const cathodes = document.createElement('div');
    cathodes.className = 'vb3-cathode-pins';
    for (const seg of SEG_INFO) {
      const item = document.createElement('span');
      item.className = 'vb3-cathode-item';
      const lbl = document.createElement('span');
      lbl.textContent = seg.label;
      item.append(lbl, this._makePinBadge(seg.pin, seg.role));
      cathodes.appendChild(item);
    }

    panel.append(header, anRow, bezel, cathodes);
    return panel;
  }

  _buildPushbuttonsCross() {
    const panel = document.createElement('div');
    panel.className = 'vb3-buttons-panel';

    const header = document.createElement('div');
    header.className = 'vb3-buttons-header';
    const heading = document.createElement('span');
    heading.className = 'vb3-silk-heading';
    heading.textContent = 'USER PUSHBUTTONS';
    const hint = document.createElement('span');
    hint.className = 'vb3-latch-hint';
    hint.textContent = 'Hold · Shift/Right-Click = Latch';
    header.append(heading, hint);

    const cross = document.createElement('div');
    cross.className = 'vb3-btn-cross';
    this.dom.buttonBodies = {};

    for (const def of BUTTON_DEFS) {
      const wrap = document.createElement('div');
      wrap.className = `vb3-tactile-wrap ${def.posClass}`;

      const meta = document.createElement('div');
      meta.className = 'vb3-tactile-meta';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = def.label;
      meta.append(nameSpan, this._makePinBadge(def.pin, def.role));

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vb3-tactile-body';
      btn.dataset.btnRole = def.role;
      btn.title = `${def.label} (${def.pin}, Active-High) — Hold to press · Shift+Click or Right-Click to sticky-latch`;
      const plunger = document.createElement('span');
      plunger.className = 'vb3-tactile-plunger';
      btn.appendChild(plunger);

      wrap.append(meta, btn);
      cross.appendChild(wrap);
      this.dom.buttonBodies[def.role] = btn;
    }

    panel.append(header, cross);
    return panel;
  }

  _buildLedsAndSwitchesStrip() {
    const strip = document.createElement('div');
    strip.className = 'vb3-led-sw-strip';

    const header = document.createElement('div');
    header.className = 'vb3-strip-header';
    header.innerHTML = `
      <span>16× SMD LEDs (LD15..LD0 — Analog PWM Duty Persistence)</span>
      <span>16× SLIDE SWITCHES (SW15..SW0 — Click or Drag Across Switches)</span>
    `;

    const grid = document.createElement('div');
    grid.className = 'vb3-16-grid';
    this.dom.swGrid = grid;
    this.dom.ledGlowEls = new Array(16);
    this.dom.swHousingEls = new Array(16);
    this.dom.swBitEls = new Array(16);

    for (let i = 15; i >= 0; i--) {
      const col = document.createElement('div');
      col.className = 'vb3-channel-col';

      // SMD LED LD[i]
      const ledUnit = document.createElement('div');
      ledUnit.className = 'vb3-led-unit';
      const ledName = document.createElement('span');
      ledName.className = 'vb3-led-name';
      ledName.textContent = `LD${i}`;
      const ledPin = this._makePinBadge(LED_PINS[i], `led[${i}]`);

      const ledLens = document.createElement('div');
      ledLens.className = 'vb3-led-lens';
      ledLens.title = `LD${i} (${LED_PINS[i]})`;
      const ledGlow = document.createElement('div');
      ledGlow.className = 'vb3-led-glow';
      ledLens.appendChild(ledGlow);
      this.dom.ledGlowEls[i] = ledGlow;

      ledUnit.append(ledName, ledPin, ledLens);

      // Slide Switch SW[i]
      const swUnit = document.createElement('div');
      swUnit.className = 'vb3-sw-unit';

      const swBit = document.createElement('span');
      swBit.className = 'vb3-sw-bit';
      swBit.textContent = '0';
      this.dom.swBitEls[i] = swBit;

      const swHousing = document.createElement('div');
      swHousing.className = 'vb3-sw-housing';
      swHousing.tabIndex = 0;
      swHousing.setAttribute('role', 'switch');
      swHousing.setAttribute('aria-checked', 'false');
      swHousing.setAttribute('aria-label', `Slide Switch SW${i} (${SW_PINS[i]})`);
      swHousing.dataset.swIndex = String(i);
      swHousing.title = `SW${i} (Ball ${SW_PINS[i]}) — Click or drag to toggle`;
      const actuator = document.createElement('div');
      actuator.className = 'vb3-sw-actuator';
      swHousing.appendChild(actuator);
      this.dom.swHousingEls[i] = swHousing;

      const swName = document.createElement('span');
      swName.className = 'vb3-sw-name';
      swName.textContent = `SW${i}`;
      const swPin = this._makePinBadge(SW_PINS[i], `sw[${i}]`);

      swUnit.append(swBit, swHousing, swName, swPin);

      col.append(ledUnit, swUnit);
      grid.appendChild(col);
    }

    strip.append(header, grid);
    return strip;
  }

  _buildIlaStrip() {
    const panel = document.createElement('div');
    panel.className = 'vb3-ila-panel';

    const header = document.createElement('div');
    header.className = 'vb3-ila-header';

    const title = document.createElement('div');
    title.className = 'vb3-ila-title';
    title.innerHTML = `
      <span>Virtual ILA — Live Logic Analyzer</span>
      <span class="vb3-ila-badge">256 Samples · Up to 8 Signals</span>
    `;

    const cursorReadout = document.createElement('span');
    cursorReadout.className = 'vb3-ila-cursor-readout';
    cursorReadout.textContent = 'Hover waveform to inspect sample values';
    this.dom.ilaCursorReadout = cursorReadout;

    const controls = document.createElement('div');
    controls.className = 'vb3-ila-controls';

    const ilaPauseBtn = document.createElement('button');
    ilaPauseBtn.type = 'button';
    ilaPauseBtn.className = 'vb3-btn';
    ilaPauseBtn.textContent = 'Freeze Capture';
    this.dom.ilaPauseBtn = ilaPauseBtn;

    const ilaClearBtn = document.createElement('button');
    ilaClearBtn.type = 'button';
    ilaClearBtn.className = 'vb3-btn';
    ilaClearBtn.textContent = 'Clear';
    this.dom.ilaClearBtn = ilaClearBtn;

    const ilaExportVcdBtn = document.createElement('button');
    ilaExportVcdBtn.type = 'button';
    ilaExportVcdBtn.className = 'vb3-btn';
    ilaExportVcdBtn.textContent = '〰 Open in Surfer / .vcd';
    ilaExportVcdBtn.title = 'Export captured ILA samples as IEEE-1364 .vcd and open in Surfer Waveform Viewer';
    this.dom.ilaExportVcdBtn = ilaExportVcdBtn;

    const probesBtn = document.createElement('button');
    probesBtn.type = 'button';
    probesBtn.className = 'vb3-btn';
    probesBtn.textContent = '⚙ Probes';
    this.dom.probesBtn = probesBtn;

    const popover = document.createElement('div');
    popover.className = 'vb3-probe-popover';
    this.dom.probePopover = popover;

    controls.append(ilaPauseBtn, ilaClearBtn, ilaExportVcdBtn, probesBtn, popover);
    header.append(title, cursorReadout, controls);

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'vb3-ila-canvas-wrap';
    const canvas = document.createElement('canvas');
    canvas.className = 'vb3-ila-canvas';
    canvasWrap.appendChild(canvas);
    this.dom.ilaCanvasWrap = canvasWrap;
    this.dom.ilaCanvas = canvas;

    panel.append(header, canvasWrap);
    return panel;
  }

  /* ========================================================================
     Interactive Event Listeners (Switches, Pushbuttons, Pins, Shortcuts, ILA)
     ======================================================================== */

  _on(target, eventName, handler, options) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(eventName, handler, options);
    this._cleanupFns.push(() => target.removeEventListener(eventName, handler, options));
  }

  _bindEvents() {
    // 1. Control Ribbon transport, USB connection & options
    this._on(this.dom.usbToggleBtn, 'click', () => {
      this.setUsbConnected(!this.usbConnected);
    });

    this._on(this.dom.runBtn, 'click', () => {
      if (this.running) this.pause();
      else this.start();
    });

    this._on(this.dom.step1Btn, 'click', () => this.step(1));
    this._on(this.dom.step1kBtn, 'click', () => this.step(1000));
    this._on(this.dom.resetBtn, 'click', () => this.reset());
    this._on(this.dom.resetHwLayoutBtn, 'click', () => this.resetHardwareLayout());
    this._on(this.dom.pcbProgBtn, 'click', () => this.reset());

    this._on(this.dom.speedSelect, 'change', (e) => {
      this.setSpeedPreset(e.target.value);
    });

    this._on(this.dom.turboCheck, 'change', (e) => {
      this.setTurboMode(e.target.checked);
    });

    this._on(this.dom.bounceCheck, 'change', (e) => {
      this.setBounceEnabled(e.target.checked);
    });

    this._on(this.dom.ecoModeCheck, 'change', (e) => {
      this.setEcoMode(e.target.checked);
    });

    // Breadboard & Quick Pmod Lab tab switcher
    this._on(this.dom.pmodTabBreadboardBtn, 'click', () => this.setPmodLabView('breadboard'));
    this._on(this.dom.pmodTabQuickBtn, 'click', () => this.setPmodLabView('quick'));
    this._on(this.dom.pmodTabBothBtn, 'click', () => this.setPmodLabView('both'));

    // Quick Switch Hex/Bin input + All 0 / All 1
    this._on(this.dom.all0Btn, 'click', () => this.setSwitchesWord(0x0000));
    this._on(this.dom.all1Btn, 'click', () => this.setSwitchesWord(0xffff));

    const commitHexInput = () => {
      const parsed = this._parseSwitchInput(this.dom.hexInput.value);
      if (parsed === null) {
        this.dom.hexInput.classList.add('is-invalid');
        return;
      }
      this.dom.hexInput.classList.remove('is-invalid');
      this.setSwitchesWord(parsed);
    };

    this._on(this.dom.hexInput, 'keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        commitHexInput();
        this.dom.hexInput.blur();
      } else if (e.key === 'Escape') {
        this.dom.hexInput.classList.remove('is-invalid');
        this.dom.hexInput.value = formatHex(this.switchesWord, 16);
        this.dom.hexInput.blur();
      }
    });
    this._on(this.dom.hexInput, 'change', commitHexInput);

    // 2. Interactive Micro-USB Cable (J4)
    const toggleUsbFromBoard = (e) => {
      e.stopPropagation();
      this.setUsbConnected(!this.usbConnected);
    };
    this._on(this.dom.usbCableAssembly, 'click', toggleUsbFromBoard);
    this._on(this.dom.usbShell, 'click', toggleUsbFromBoard);

    // 3. Universal Pin Badge & PMOD Hole Click Delegation
    this._on(this.dom.pcb, 'click', (e) => {
      const pinBadge = e.target.closest('.vb3-pin-badge');
      if (pinBadge) {
        e.stopPropagation();
        const pin = pinBadge.dataset.pin;
        const role = pinBadge.dataset.role;
        this.callbacks.onPinClick?.({ role, pin });
        return;
      }

      const pmodHole = e.target.closest('.vb3-pmod-hole[data-pin]');
      if (pmodHole) {
        e.stopPropagation();
        const pin = pmodHole.dataset.pin;
        const role = pmodHole.dataset.role;
        const header = pmodHole.dataset.pmodHeader;
        const bit = Number(pmodHole.dataset.pmodBit);
        if (e.shiftKey && header) {
          const nextBit = ((this.pmodInputMask[header] >>> bit) & 1) ^ 1;
          this.pmodInputMask[header] = nextBit
            ? (this.pmodInputMask[header] | (1 << bit))
            : (this.pmodInputMask[header] & ~(1 << bit));
          this.sim?.setPmodInput?.(header, bit, nextBit);
          pmodHole.classList.toggle('is-high', Boolean(nextBit));
        } else {
          this.callbacks.onPinClick?.({ role, pin });
        }
      }
    });

    // 4. 16 Slide Switches — Click-and-Drag Multi-Switch Painting + Keyboard Toggle
    this._on(this.dom.swGrid, 'pointerdown', (e) => {
      const swEl = e.target.closest('.vb3-sw-housing');
      if (!swEl) return;
      e.preventDefault();
      this.dom.root?.focus({ preventScroll: true });

      const idx = Number(swEl.dataset.swIndex);
      const currentlyOn = Boolean((this.switchesWord >>> idx) & 1);
      this._isPaintingSwitches = true;
      this._paintSwitchTarget = !currentlyOn;
      this._lastPaintedSwitch = idx;
      this.setSwitch(idx, this._paintSwitchTarget);
    });

    const winTarget = typeof window !== 'undefined' ? window : null;

    this._on(winTarget, 'pointermove', (e) => {
      if (!this._isPaintingSwitches || typeof document === 'undefined') return;
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const swEl = hit && hit.closest ? hit.closest('.vb3-sw-housing') : null;
      if (!swEl || !this.dom.swGrid?.contains(swEl)) return;
      const idx = Number(swEl.dataset.swIndex);
      if (idx !== this._lastPaintedSwitch) {
        this._lastPaintedSwitch = idx;
        const currentlyOn = Boolean((this.switchesWord >>> idx) & 1);
        if (currentlyOn !== this._paintSwitchTarget) {
          this.setSwitch(idx, this._paintSwitchTarget);
        }
      }
    });

    const endSwitchPaint = () => {
      this._isPaintingSwitches = false;
      this._lastPaintedSwitch = -1;
    };
    this._on(winTarget, 'pointerup', endSwitchPaint);
    this._on(winTarget, 'pointercancel', endSwitchPaint);

    this._on(this.dom.swGrid, 'keydown', (e) => {
      const swEl = e.target.closest('.vb3-sw-housing');
      if (!swEl) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const idx = Number(swEl.dataset.swIndex);
        const currentlyOn = Boolean((this.switchesWord >>> idx) & 1);
        this.setSwitch(idx, !currentlyOn);
      }
    });

    // 5. 5 Tactile Pushbuttons — Hold-to-Press + Shift+Click / Right-Click Sticky Latch
    for (const def of BUTTON_DEFS) {
      const btnEl = this.dom.buttonBodies[def.role];
      if (!btnEl) continue;

      this._on(btnEl, 'contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.buttonLatched[def.role] = !this.buttonLatched[def.role];
        this.buttonMomentary[def.role] = false;
        this._recomputeButtonOutput(def.role);
      });

      this._on(btnEl, 'pointerdown', (e) => {
        if (e.button === 2) return; // handled by contextmenu
        e.preventDefault();
        this.dom.root?.focus({ preventScroll: true });

        if (e.shiftKey) {
          this.buttonLatched[def.role] = !this.buttonLatched[def.role];
          this.buttonMomentary[def.role] = false;
          this._recomputeButtonOutput(def.role);
          return;
        }

        // If already latched, a plain click unlatches it on release
        if (this.buttonLatched[def.role]) {
          this.buttonLatched[def.role] = false;
          this.buttonMomentary[def.role] = false;
          this._recomputeButtonOutput(def.role);
          return;
        }

        try {
          btnEl.setPointerCapture?.(e.pointerId);
        } catch (_err) {
          // ignore if synthetic pointer event
        }
        this.buttonMomentary[def.role] = true;
        this._recomputeButtonOutput(def.role);
      });

      const releaseMomentary = (e) => {
        if (!this.buttonMomentary[def.role]) return;
        try {
          if (e && e.pointerId !== undefined) btnEl.releasePointerCapture?.(e.pointerId);
        } catch (_err) {
          // ignore
        }
        this.buttonMomentary[def.role] = false;
        this._recomputeButtonOutput(def.role);
      };

      this._on(btnEl, 'pointerup', releaseMomentary);
      this._on(btnEl, 'pointercancel', releaseMomentary);
      this._on(btnEl, 'lostpointercapture', releaseMomentary);
    }

    // 6. Keyboard Shortcuts when board is focused (Arrows = BTNU/D/L/R, Space = BTNC)
    const keyToRole = new Map(BUTTON_DEFS.map((d) => [d.key, d.role]));

    this._on(this.dom.root, 'keydown', (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const role = keyToRole.get(e.key);
      if (!role) return;
      e.preventDefault();
      if (e.repeat) return;
      if (e.shiftKey) {
        this.buttonLatched[role] = !this.buttonLatched[role];
        this._recomputeButtonOutput(role);
      } else {
        this.buttonMomentary[role] = true;
        this._recomputeButtonOutput(role);
      }
    });

    this._on(this.dom.root, 'keyup', (e) => {
      const role = keyToRole.get(e.key);
      if (!role) return;
      if (this.buttonMomentary[role]) {
        this.buttonMomentary[role] = false;
        this._recomputeButtonOutput(role);
      }
    });

    this._on(this.dom.root, 'blur', () => {
      // Release any held keyboard momentary buttons if focus leaves workbench
      for (const def of BUTTON_DEFS) {
        if (this.buttonMomentary[def.role]) {
          this.buttonMomentary[def.role] = false;
          this._recomputeButtonOutput(def.role);
        }
      }
    });

    // 7. Virtual ILA Controls & Hover Cursor
    this._on(this.dom.ilaPauseBtn, 'click', () => {
      this.ilaPaused = !this.ilaPaused;
      this.dom.ilaPauseBtn.textContent = this.ilaPaused ? '▶ Resume Capture' : 'Freeze Capture';
    });

    this._on(this.dom.ilaClearBtn, 'click', () => {
      this._clearIlaBuffer();
      this._drawIlaCanvas({ force: true });
    });

    this._on(this.dom.ilaExportVcdBtn, 'click', () => {
      const vcdText = this.exportIlaVcd();
      const fileName = `${this.designName || 'basys3'}_hw_ila.vcd`;
      if (typeof this.callbacks.onExportIlaVcd === 'function') {
        this.callbacks.onExportIlaVcd(vcdText, fileName);
      } else if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        try {
          const blob = new Blob([vcdText], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
        } catch (_err) {
          // ignore
        }
      }
    });

    this._on(this.dom.probesBtn, 'click', (e) => {
      e.stopPropagation();
      this._renderProbePopoverList();
      this.dom.probePopover.classList.toggle('is-open');
    });

    if (typeof document !== 'undefined') {
      this._on(document, 'click', (e) => {
        if (
          this.dom.probePopover?.classList.contains('is-open') &&
          !this.dom.probePopover.contains(e.target) &&
          e.target !== this.dom.probesBtn
        ) {
          this.dom.probePopover.classList.remove('is-open');
        }
      });
    }

    this._on(this.dom.ilaCanvas, 'pointermove', (e) => {
      const rect = this.dom.ilaCanvas.getBoundingClientRect();
      const labelColW = 108;
      const plotW = Math.max(1, rect.width - labelColW - 10);
      const relX = e.clientX - rect.left - labelColW;
      if (relX < 0 || this.ilaCapturedCount === 0) {
        this.ilaHoverSample = -1;
      } else {
        const frac = Math.min(0.9999, Math.max(0, relX / plotW));
        this.ilaHoverSample = Math.floor(frac * this.ilaCapturedCount);
      }
      this._drawIlaCanvas({ force: true });
    });

    this._on(this.dom.ilaCanvas, 'pointerleave', () => {
      this.ilaHoverSample = -1;
      if (this.dom.ilaCursorReadout) {
        this.dom.ilaCursorReadout.textContent = 'Hover waveform to inspect sample values';
      }
      this._drawIlaCanvas({ force: true });
    });

    // 8. Stage Viewport Zoom & Pan (Wheel zoom-to-cursor, Drag Pan, Floating Controls, Auto-Fit)
    this._bindStageZoomPanEvents();

    // High-DPI ResizeObserver for ILA Canvas + Auto-Fit Stage Viewport on First Visible Mount
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === this.dom.ilaCanvasWrap) {
            const boxW = entry.contentRect?.width;
            const boxH = entry.contentRect?.height;
            if (boxW > 0) this._ilaCssW = Math.round(boxW);
            if (boxH > 0) this._ilaCssH = Math.round(boxH);
            this._drawIlaCanvas({ force: true });
          } else if (entry.target === this.dom.stageViewport) {
            const w = this.dom.stageViewport?.clientWidth || 0;
            const h = this.dom.stageViewport?.clientHeight || 0;
            if (!this._hasInitialStageFit && w > 0 && h > 0) {
              this._hasInitialStageFit = true;
              this.fitBoardView();
            } else if (w > 0 && h > 0) {
              this._clampPanToViewport();
              this._applyStageTransform();
            }
          }
        }
      });
      if (this.dom.ilaCanvasWrap) {
        this._resizeObserver.observe(this.dom.ilaCanvasWrap);
      }
      if (this.dom.stageViewport) {
        this._resizeObserver.observe(this.dom.stageViewport);
      }
    }

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (this._destroyed || this._hasInitialStageFit) return;
        const vw = this.dom.stageViewport?.clientWidth || 0;
        const vh = this.dom.stageViewport?.clientHeight || 0;
        if (vw > 0 && vh > 0) {
          this._hasInitialStageFit = true;
          this.fitBoardView();
        }
      });
    }
  }

  _bindStageZoomPanEvents() {
    const viewport = this.dom.stageViewport;
    if (!viewport) return;

    // Floating zoom bar controls
    this._on(this.dom.zoomOutBtn, 'click', (e) => {
      e.stopPropagation();
      this.setBoardZoom(this.zoom / 1.18);
    });
    this._on(this.dom.zoomInBtn, 'click', (e) => {
      e.stopPropagation();
      this.setBoardZoom(this.zoom * 1.18);
    });
    this._on(this.dom.zoomFitBtn, 'click', (e) => {
      e.stopPropagation();
      this.fitBoardView();
    });
    this._on(this.dom.zoomResetBtn, 'click', (e) => {
      e.stopPropagation();
      this.resetBoardZoom();
    });

    // Smooth mouse-wheel zoom anchored at cursor
    this._on(
      viewport,
      'wheel',
      (e) => {
        e.preventDefault();
        let deltaY = e.deltaY;
        if (e.deltaMode === 1) deltaY *= 16;
        else if (e.deltaMode === 2) deltaY *= 120;
        const clampedDelta = Math.max(-240, Math.min(240, deltaY));
        const factor = Math.exp(-clampedDelta * 0.0016);
        this.setBoardZoom(this.zoom * factor, e.clientX, e.clientY);
      },
      { passive: false }
    );

    // Prevent browser middle-click autoscroll icon on viewport
    this._on(viewport, 'mousedown', (e) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    });
    this._on(viewport, 'auxclick', (e) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    });

    // Double-click on empty stage background calls fitBoardView()
    this._on(viewport, 'dblclick', (e) => {
      if (e.target && typeof e.target.closest === 'function' && e.target.closest(STAGE_INTERACTIVE_SELECTOR)) {
        return;
      }
      e.preventDefault();
      this.fitBoardView();
    });

    // Spacebar hold detection for Space + Left-drag panning anywhere on the stage
    this._pointerInStage = false;
    this._on(viewport, 'pointerenter', () => {
      this._pointerInStage = true;
    });
    this._on(viewport, 'pointerleave', () => {
      this._pointerInStage = false;
    });

    const winTarget = typeof window !== 'undefined' ? window : null;
    this._on(winTarget, 'keydown', (e) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (this._pointerInStage) {
        e.preventDefault();
      }
      this._spacePanHeld = true;
      viewport.classList.add('is-space-pan');
    });

    const releaseSpacePan = () => {
      if (!this._spacePanHeld) return;
      this._spacePanHeld = false;
      viewport.classList.remove('is-space-pan');
    };
    this._on(winTarget, 'keyup', (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        releaseSpacePan();
      }
    });
    this._on(winTarget, 'blur', releaseSpacePan);

    // Drag pan start (capture phase so Space+Left-drag and Middle-drag work anywhere without triggering controls)
    this._on(
      viewport,
      'pointerdown',
      (e) => {
        const target = e.target;
        const inZoomBar = Boolean(target && typeof target.closest === 'function' && target.closest('.vb3-zoom-controls'));
        if (inZoomBar) return;

        const isMiddleDrag = e.button === 1;
        const isSpaceLeftDrag = e.button === 0 && this._spacePanHeld;
        const isInteractiveHit = Boolean(
          target && typeof target.closest === 'function' && target.closest(STAGE_INTERACTIVE_SELECTOR)
        );
        const isEmptyBgLeftDrag = e.button === 0 && !isInteractiveHit;

        if (!isMiddleDrag && !isSpaceLeftDrag && !isEmptyBgLeftDrag) {
          return;
        }

        e.preventDefault();
        if (isSpaceLeftDrag || isMiddleDrag) {
          e.stopPropagation();
        }
        // Release momentary BTNC if Space was used to initiate stage pan
        if (isSpaceLeftDrag && this.buttonMomentary.btnC) {
          this.buttonMomentary.btnC = false;
          this._recomputeButtonOutput('btnC');
        }

        this._isPanningStage = true;
        this._panPointerId = e.pointerId;
        this._panStartClientX = e.clientX;
        this._panStartClientY = e.clientY;
        this._panOriginX = this.panX;
        this._panOriginY = this.panY;
        viewport.classList.add('is-panning');
        try {
          viewport.setPointerCapture?.(e.pointerId);
        } catch (_err) {
          // ignore if synthetic pointer event
        }
      },
      { capture: true }
    );

    this._on(winTarget, 'pointermove', (e) => {
      if (!this._isPanningStage) return;
      if (this._panPointerId !== null && e.pointerId !== this._panPointerId) return;
      const dx = e.clientX - this._panStartClientX;
      const dy = e.clientY - this._panStartClientY;
      this.panX = this._panOriginX + dx;
      this.panY = this._panOriginY + dy;
      this._clampPanToViewport();
      this._applyStageTransform();
    });

    const endStagePan = (e) => {
      if (!this._isPanningStage) return;
      if (e && this._panPointerId !== null && e.pointerId !== undefined && e.pointerId !== this._panPointerId) {
        return;
      }
      this._isPanningStage = false;
      try {
        if (this._panPointerId !== null) {
          viewport.releasePointerCapture?.(this._panPointerId);
        }
      } catch (_err) {
        // ignore
      }
      this._panPointerId = null;
      viewport.classList.remove('is-panning');
    };
    this._on(winTarget, 'pointerup', endStagePan);
    this._on(winTarget, 'pointercancel', endStagePan);
    this._on(viewport, 'lostpointercapture', endStagePan);
  }

  /* ========================================================================
     Adaptive 60 FPS Simulation Frame Loop (16ms Frame / ~9.5ms Compute Target)
     ======================================================================== */

  _scheduleNextFrame() {
    this._cancelScheduledFrame();
    if (!this.running || this._destroyed) return;

    if (typeof requestAnimationFrame === 'function') {
      this._rafId = requestAnimationFrame((ts) => this._onAnimationFrame(ts));
    } else {
      this._timerFallbackId = setTimeout(() => this._onAnimationFrame(nowMs()), 16);
    }
  }

  _cancelScheduledFrame() {
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._timerFallbackId !== null) {
      clearTimeout(this._timerFallbackId);
      this._timerFallbackId = null;
    }
  }

  _onWorkerSnapshot(snapshot, meta) {
    if (this._destroyed || !snapshot) return;
    if (meta && typeof meta.measuredHz === 'number' && Number.isFinite(meta.measuredHz)) {
      this.measuredHz = meta.measuredHz;
    } else if (typeof snapshot.measuredHz === 'number' && Number.isFinite(snapshot.measuredHz)) {
      this.measuredHz = snapshot.measuredHz;
    }
    if (meta && meta.breadboardTelemetry !== undefined) {
      snapshot.breadboardTelemetry = meta.breadboardTelemetry;
    }
    this._applySnapshot(snapshot);
  }

  _onAnimationFrame(timestamp) {
    this._rafId = null;
    this._timerFallbackId = null;
    if (!this.running || this._destroyed || this._isWorkerSimActive()) return;

    if (!this.isPoweredAndConnected()) {
      this.pause();
      return;
    }

    if (!this.sim || typeof this.sim.stepCycles !== 'function') {
      this._scheduleNextFrame();
      return;
    }

    const frameNow = typeof timestamp === 'number' && timestamp > 0 ? timestamp : nowMs();
    const wallDtMs = Math.min(100, Math.max(1, frameNow - (this._lastFrameMs || frameNow - 16.67)));
    this._lastFrameMs = frameNow;

    let cyclesToRun = 0;
    const preset = SPEED_PRESETS[this.speedPreset] || SPEED_PRESETS.max_rt;

    if (preset.hz !== null) {
      this.fractionalCycleCarry += (preset.hz * wallDtMs) / 1000;
      cyclesToRun = Math.floor(this.fractionalCycleCarry);
      this.fractionalCycleCarry -= cyclesToRun;
    } else {
      cyclesToRun = this.adaptiveCyclesPerFrame;
    }

    if (cyclesToRun > 0) {
      const t0 = nowMs();
      const snapshot = this.sim.stepCycles(cyclesToRun);
      const computeMs = Math.max(0.05, nowMs() - t0);

      // Dynamic 60 FPS budget controller (4.5ms normal, 2.5ms Eco, 1.5ms during drag/pan)
      if (preset.hz === null) {
        const TARGET_BUDGET_MS = this._interactionBusy
          ? 1.5
          : this.ecoMode
            ? 2.5
            : 4.5;
        if (computeMs > 24) {
          this.adaptiveCyclesPerFrame = Math.max(1_000, Math.floor(this.adaptiveCyclesPerFrame * 0.48));
        } else if (computeMs < 0.25) {
          this.adaptiveCyclesPerFrame = Math.min(2_500_000, Math.floor(this.adaptiveCyclesPerFrame * 1.55));
        } else {
          const ratio = Math.min(1.35, Math.max(0.45, TARGET_BUDGET_MS / computeMs));
          const targetNext = this.adaptiveCyclesPerFrame * ratio;
          this.adaptiveCyclesPerFrame = Math.min(
            2_500_000,
            Math.max(1_000, Math.round(this.adaptiveCyclesPerFrame * 0.72 + targetNext * 0.28))
          );
        }
      }

      // Smooth MHz throughput EMA every ~120 ms
      this._rateAccumCycles += cyclesToRun;
      this._rateAccumMs += wallDtMs;
      if (this._rateAccumMs >= 110) {
        const instHz = (this._rateAccumCycles / this._rateAccumMs) * 1000;
        this.measuredHz = this.measuredHz > 0 ? this.measuredHz * 0.68 + instHz * 0.32 : instHz;
        this._rateAccumCycles = 0;
        this._rateAccumMs = 0;
      }

      this._applySnapshot(snapshot);
    }

    this._scheduleNextFrame();
  }

  /* ========================================================================
     Hardware Physics Rendering — LEDs, 7-Segment Persistence, Peripherals, ILA
     ======================================================================== */

  _applySnapshot(snapshot) {
    if (!snapshot) return;
    this._lastSnapshot = snapshot;

    if (typeof snapshot.cycles === 'number') {
      this.totalCycles = snapshot.cycles;
    }
    if (typeof snapshot.simTimeNs === 'number') {
      this.simTimeNs = snapshot.simTimeNs;
    } else {
      this.simTimeNs = this.totalCycles * 10;
    }

    if (this.powerOn && this.dom.root) {
      const renderStandaloneBoard =
        this.pmodLabView !== 'breadboard' && !this.dom.stageViewport?.hidden;
      if (renderStandaloneBoard) {
        this._renderLedsFromSnapshot(snapshot);
        this._renderSevenSegFromSnapshot(snapshot);
        this._renderPmodFromSnapshot(snapshot);
        this._renderUartActivity(snapshot);
      }
      if (!this._interactionBusy) {
        this._updateTelemetryDom(snapshot);
      }
    }

    // Record Virtual ILA samples & redraw waveform strip (skip canvas paint while dragging/panning)
    if (!this.ilaPaused) {
      this._ingestIlaFromSnapshot(snapshot);
      if (this.dom.ilaCanvas && !this._interactionBusy) {
        this._drawIlaCanvas();
      }
    }

    // Stream peripheral outputs to Agent 06 components (if attached) and snapshot callback
    if (snapshot.vgaSamples && snapshot.vgaSamples.length > 0) {
      this.peripherals.vga?.feedPackedSamples?.(snapshot.vgaSamples);
    }
    if (snapshot.uartTxTransitions && snapshot.uartTxTransitions.length > 0) {
      this.peripherals.uart?.feedTxTransitions?.(snapshot.uartTxTransitions, this.totalCycles, 100_000_000);
    }
    if (snapshot.pmod) {
      this.peripherals.pmod?.updateOutputs?.(snapshot.pmod);
    }

    // Stream live snapshots to Vivado Hardware Debug Studio & Virtual PMOD Rack
    if (this.peripherals.debugStudio?.ingestSnapshot) {
      this.peripherals.debugStudio.ingestSnapshot({
        ...snapshot,
        swMask: this.switchesWord & 0xffff,
        btnMask: this._currentButtonsMask(),
      });
    }
    if (this.peripherals.virtualPmods?.ingestSnapshot) {
      this.peripherals.virtualPmods.ingestSnapshot(snapshot);
    }
    if (this.peripherals.breadboard?.ingestSnapshot) {
      this.peripherals.breadboard.ingestSnapshot(snapshot, this._getHwStateForBreadboard());
    }

    this.callbacks.onSnapshot?.(snapshot);
  }

  _renderLedsFromSnapshot(snapshot) {
    const glowEls = this.dom.ledGlowEls;
    if (!glowEls) return;
    const dutyArr = snapshot.ledDuty;
    const mask = snapshot.ledMask >>> 0;

    for (let i = 0; i < 16; i++) {
      const raw = dutyArr ? clamp01(dutyArr[i]) : ((mask >>> i) & 1);
      // Slight gamma curve (0.72) for realistic human-eye PWM LED brightness perception
      const perceived = raw > 0 ? Math.pow(raw, 0.72) : 0;
      const quantized = Math.round(perceived * 200) / 200;
      if (quantized === this._ledCache[i]) continue;
      this._ledCache[i] = quantized;

      const el = glowEls[i];
      if (!el) continue;
      el.style.opacity = quantized.toFixed(3);
      if (quantized > 0.02) {
        const radius = (4 + quantized * 11).toFixed(1);
        const halo = (8 + quantized * 18).toFixed(1);
        el.style.boxShadow = `0 0 ${radius}px rgba(61, 255, 110, ${quantized.toFixed(2)}), 0 0 ${halo}px rgba(46, 229, 107, ${(quantized * 0.75).toFixed(2)})`;
      } else {
        el.style.boxShadow = 'none';
      }
    }
  }

  _renderSevenSegFromSnapshot(snapshot) {
    const segEls = this.dom.segLitEls;
    if (!segEls) return;
    const sevenSeg = snapshot.sevenSeg;

    for (let d = 0; d < 4; d++) {
      const digitArr = sevenSeg?.digits?.[d];
      const fallbackAnOn = sevenSeg && typeof sevenSeg.rawAn === 'number'
        ? (((sevenSeg.rawAn >>> d) & 1) === 0)
        : false;

      for (let s = 0; s < 8; s++) {
        let raw = 0;
        if (digitArr) {
          raw = clamp01(digitArr[s]);
        } else if (fallbackAnOn && typeof sevenSeg?.rawSeg === 'number') {
          raw = (((sevenSeg.rawSeg >>> s) & 1) === 0) ? 1 : 0;
        }

        const perceived = raw > 0 ? Math.pow(raw, 0.74) : 0;
        const quantized = Math.round(perceived * 200) / 200;
        const cacheIdx = d * 8 + s;
        if (quantized === this._segCache[cacheIdx]) continue;
        this._segCache[cacheIdx] = quantized;

        const poly = segEls[d][s];
        if (!poly) continue;
        poly.style.opacity = quantized.toFixed(3);
        if (quantized > 0.08) {
          const glowPx = (2 + quantized * 5.5).toFixed(1);
          poly.style.filter = `drop-shadow(0 0 ${glowPx}px rgba(255, 59, 24, ${(quantized * 0.9).toFixed(2)}))`;
        } else {
          poly.style.filter = 'none';
        }
      }
    }
  }

  _renderPmodFromSnapshot(snapshot) {
    if (!snapshot.pmod || !this.dom.pmodHoles) return;
    for (const hdr of ['JA', 'JB', 'JC', 'JXADC']) {
      const val = (snapshot.pmod[hdr] ?? 0) & 0xff;
      if (val === this._pmodOutCache[hdr]) continue;
      this._pmodOutCache[hdr] = val;
      const holes = this.dom.pmodHoles[hdr];
      if (!holes) continue;
      for (let b = 0; b < 8; b++) {
        holes[b]?.classList.toggle('is-high', Boolean((val >>> b) & 1));
      }
    }
  }

  _renderUartActivity(snapshot) {
    if (!this.dom.uartActivityPip) return;
    if (snapshot.uartTxTransitions && snapshot.uartTxTransitions.length > 0) {
      this._uartTxFlashFrames = 6;
    }
    if (this._uartTxFlashFrames > 0) {
      this._uartTxFlashFrames--;
      this.dom.uartActivityPip.classList.add('txrx-on');
    } else {
      this.dom.uartActivityPip.classList.remove('txrx-on');
    }
  }

  _updateTelemetryDom(snapshot = this._lastSnapshot, { force = false } = {}) {
    if (!this.dom.metricTime) return;
    if (!force && this._interactionBusy) return;
    if (!force && this.ecoMode) {
      const now = nowMs();
      if (this._lastTelemetryDrawMs > 0 && (now - this._lastTelemetryDrawMs) < 85) {
        return;
      }
      this._lastTelemetryDrawMs = now;
    } else if (force) {
      this._lastTelemetryDrawMs = nowMs();
    }
    this.dom.metricTime.textContent = formatSimTimeNs(this.simTimeNs);
    this.dom.metricCycles.textContent = Math.floor(this.totalCycles).toLocaleString('en-US');
    this.dom.metricSpeed.textContent = formatFreqHz(this.measuredHz);

    const badge = this.dom.scanBadge;
    if (!badge) return;

    const sevenSeg = snapshot?.sevenSeg;
    if (sevenSeg?.ghostingWarning) {
      badge.className = 'vb3-scan-badge is-ghosting';
      badge.textContent = '⚠ 7-SEG GHOSTING: Multiple AN Low!';
    } else if (sevenSeg && sevenSeg.multiplexHz > 0) {
      badge.className = 'vb3-scan-badge';
      badge.textContent = `${Math.round(sevenSeg.multiplexHz).toLocaleString('en-US')} Hz (Active-Low OK)`;
    } else if (sevenSeg && typeof sevenSeg.rawAn === 'number' && (sevenSeg.rawAn & 0x0f) !== 0x0f) {
      badge.className = 'vb3-scan-badge';
      badge.textContent = 'Static Digit (Active-Low OK)';
    } else {
      badge.className = 'vb3-scan-badge is-idle';
      badge.textContent = 'Idle (All AN High)';
    }
  }

  /* ========================================================================
     Virtual ILA Live Logic Analyzer (256-Sample Ring Buffer + High-DPI Canvas)
     ======================================================================== */

  _refreshAvailableProbes() {
    const rawList = this.sim?.listProbes?.() || [];
    const normalized = [];
    for (const item of rawList) {
      if (typeof item === 'string') {
        normalized.push({ name: item, width: 1 });
      } else if (item && typeof item.name === 'string') {
        normalized.push({ name: item.name, width: Number(item.width) || 1 });
      }
    }
    this.availableSimProbes = normalized;

    // Pick up to 3 interesting internal probes by default alongside built-in board buses
    const builtinsLower = new Set(['clk', 'sw', 'led', 'seg', 'an', 'dp', 'btnc', 'btnu', 'btnl', 'btnr', 'btnd']);
    const autoPicks = [];
    for (const p of normalized) {
      const base = p.name.replace(/\[.*\]$/, '').toLowerCase();
      if (!builtinsLower.has(base) && autoPicks.length < 3) {
        autoPicks.push(p.name);
      }
    }
    this.selectedSimProbeNames = autoPicks;
    if (this.selectedSimProbeNames.length > 0) {
      this.sim?.setWatchedProbes?.(this.selectedSimProbeNames);
    }
    this._rebuildIlaChannels();
  }

  _rebuildIlaChannels() {
    const channels = BUILTIN_ILA_CHANNELS.map((ch) => ({
      ...ch,
      buffer: new Float64Array(ILA_CAPACITY),
    }));

    const probeMap = new Map(this.availableSimProbes.map((p) => [p.name, p.width]));
    for (const name of this.selectedSimProbeNames) {
      if (channels.length >= MAX_ILA_CHANNELS) break;
      channels.push({
        name,
        width: probeMap.get(name) || 1,
        builtin: null,
        buffer: new Float64Array(ILA_CAPACITY),
      });
    }

    this.ilaChannels = channels.slice(0, MAX_ILA_CHANNELS);
    this._clearIlaBuffer();
  }

  _clearIlaBuffer() {
    this.ilaCapturedCount = 0;
    this.ilaWritePtr = 0;
    this.ilaCycleStamps.fill(0);
    for (const ch of this.ilaChannels) {
      ch.buffer.fill(0);
    }
  }

  _currentButtonsMask() {
    let mask = 0;
    for (const def of BUTTON_DEFS) {
      if (this.buttonActive[def.role]) mask |= (1 << def.bit);
    }
    return mask;
  }

  _pushIlaFrame(cycleStamp, probeValuesByName) {
    const idx = this.ilaWritePtr;
    this.ilaCycleStamps[idx] = cycleStamp;

    const snap = this._lastSnapshot;
    const rawAn = snap?.sevenSeg && typeof snap.sevenSeg.rawAn === 'number' ? (snap.sevenSeg.rawAn & 0x0f) : 0x0f;
    const rawSeg = snap?.sevenSeg && typeof snap.sevenSeg.rawSeg === 'number' ? (snap.sevenSeg.rawSeg & 0x7f) : 0x7f;
    const ledMask = snap && typeof snap.ledMask === 'number' ? (snap.ledMask & 0xffff) : 0;
    const btnMask = this._currentButtonsMask();

    for (const ch of this.ilaChannels) {
      let val = 0;
      if (ch.builtin === 'sw') val = this.switchesWord & 0xffff;
      else if (ch.builtin === 'led') val = ledMask;
      else if (ch.builtin === 'an') val = rawAn;
      else if (ch.builtin === 'seg') val = rawSeg;
      else if (ch.builtin === 'btn') val = btnMask;
      else if (probeValuesByName && ch.name in probeValuesByName) {
        const rawV = Number(probeValuesByName[ch.name]);
        val = Number.isFinite(rawV) ? rawV : 0;
        if (val > 1 && ch.width === 1) {
          ch.width = Math.max(4, 32 - Math.clz32(val >>> 0));
        }
      }
      ch.buffer[idx] = val;
    }

    this.ilaWritePtr = (idx + 1) % ILA_CAPACITY;
    if (this.ilaCapturedCount < ILA_CAPACITY) {
      this.ilaCapturedCount++;
    }
  }

  _ingestIlaFromSnapshot(snapshot) {
    const raw = snapshot?.ilaSamples;

    // Case 1: Signal-major array [{ name, width?, samples/values/value }, ...]
    if (Array.isArray(raw) && raw.length > 0 && raw[0] && typeof raw[0] === 'object' && typeof raw[0].name === 'string') {
      const seriesLen = Array.isArray(raw[0].samples)
        ? raw[0].samples.length
        : Array.isArray(raw[0].values)
          ? raw[0].values.length
          : 1;
      const stride = Math.max(1, Math.ceil(seriesLen / 16));
      for (let s = 0; s < seriesLen; s += stride) {
        const map = {};
        for (const entry of raw) {
          const arr = entry.samples || entry.values;
          map[entry.name] = Array.isArray(arr) ? arr[s] : (entry.value ?? 0);
        }
        this._pushIlaFrame(this.totalCycles, map);
      }
      return;
    }

    // Case 2: Time-major array of objects [{ sigA: 1, sigB: 4 }, ...] or row arrays [[1, 4], ...]
    if (Array.isArray(raw) && raw.length > 0) {
      if (Array.isArray(raw[0])) {
        const stride = Math.max(1, Math.ceil(raw.length / 16));
        for (let s = 0; s < raw.length; s += stride) {
          const row = raw[s];
          const map = {};
          for (let j = 0; j < this.selectedSimProbeNames.length; j++) {
            map[this.selectedSimProbeNames[j]] = row[j] ?? 0;
          }
          this._pushIlaFrame(this.totalCycles, map);
        }
        return;
      }
      if (typeof raw[0] === 'object' && raw[0] !== null) {
        const stride = Math.max(1, Math.ceil(raw.length / 16));
        for (let s = 0; s < raw.length; s += stride) {
          const item = raw[s];
          this._pushIlaFrame(item.cycle ?? this.totalCycles, item.values || item);
        }
        return;
      }
      if (typeof raw[0] === 'number') {
        const map = {};
        for (let j = 0; j < this.selectedSimProbeNames.length; j++) {
          map[this.selectedSimProbeNames[j]] = raw[j] ?? 0;
        }
        this._pushIlaFrame(this.totalCycles, map);
        return;
      }
    }

    // Case 3: Plain object map { sigName: value } or default built-in hardware bus capture
    const map = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    this._pushIlaFrame(this.totalCycles, map);
  }

  _getIlaSampleAt(channel, chronologicalIdx) {
    const start = this.ilaCapturedCount < ILA_CAPACITY ? 0 : this.ilaWritePtr;
    const ringIdx = (start + chronologicalIdx) % ILA_CAPACITY;
    return channel.buffer[ringIdx];
  }

  _getIlaCycleAt(chronologicalIdx) {
    const start = this.ilaCapturedCount < ILA_CAPACITY ? 0 : this.ilaWritePtr;
    const ringIdx = (start + chronologicalIdx) % ILA_CAPACITY;
    return this.ilaCycleStamps[ringIdx];
  }

  _drawIlaCanvas({ force = false } = {}) {
    if (!force && this._interactionBusy) return;
    const canvas = this.dom.ilaCanvas;
    const wrap = this.dom.ilaCanvasWrap;
    if (!canvas || !wrap) return;

    const now = nowMs();
    const minIntervalMs = this.ecoMode ? 100 : 50;
    if (!force && this._lastIlaDrawMs > 0 && (now - this._lastIlaDrawMs) < minIntervalMs) {
      return;
    }
    this._lastIlaDrawMs = now;

    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    // Use ResizeObserver-cached CSS dimensions to eliminate forced layout reflow every frame
    if (!(this._ilaCssW > 0) || !(this._ilaCssH > 0)) {
      const measuredW = wrap.clientWidth || 0;
      const measuredH = wrap.clientHeight || 0;
      if (measuredW > 0) this._ilaCssW = measuredW;
      if (measuredH > 0) this._ilaCssH = measuredH;
    }
    const cssW = Math.max(300, this._ilaCssW || 760);
    const cssH = Math.max(120, this._ilaCssH || 156);
    const targetW = Math.floor(cssW * dpr);
    const targetH = Math.floor(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Dark logic analyzer background
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, cssW, cssH);

    const labelColW = 108;
    const plotX = labelColW;
    const plotW = Math.max(40, cssW - labelColW - 10);
    const chCount = Math.max(1, this.ilaChannels.length);
    const laneH = cssH / chCount;

    // Vertical time grid lines
    ctx.strokeStyle = 'rgba(72, 87, 112, 0.22)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 8; g++) {
      const gx = Math.round(plotX + (plotW * g) / 8) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, cssH);
      ctx.stroke();
    }

    // Label column separator
    ctx.fillStyle = '#131923';
    ctx.fillRect(0, 0, labelColW - 2, cssH);
    ctx.strokeStyle = '#2a3345';
    ctx.beginPath();
    ctx.moveTo(labelColW - 1.5, 0);
    ctx.lineTo(labelColW - 1.5, cssH);
    ctx.stroke();

    const n = this.ilaCapturedCount;
    const stepX = plotW / Math.max(1, ILA_CAPACITY - 1);

    for (let c = 0; c < this.ilaChannels.length; c++) {
      const ch = this.ilaChannels[c];
      const laneTop = c * laneH;
      const laneMid = laneTop + laneH * 0.5;
      const highY = laneTop + 4;
      const lowY = laneTop + laneH - 4;

      // Horizontal lane divider
      ctx.strokeStyle = 'rgba(55, 66, 86, 0.4)';
      ctx.beginPath();
      ctx.moveTo(0, Math.round(laneTop + laneH) + 0.5);
      ctx.lineTo(cssW, Math.round(laneTop + laneH) + 0.5);
      ctx.stroke();

      // Signal name label
      ctx.fillStyle = '#c8d6eb';
      ctx.font = '600 10px "Cascadia Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch.name.slice(0, 14), 6, laneMid);

      if (n === 0) continue;

      if (ch.width <= 1) {
        // 1-bit digital logic square wave
        ctx.strokeStyle = '#2ee56b';
        ctx.fillStyle = 'rgba(46, 229, 107, 0.11)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let prevY = null;
        for (let i = 0; i < n; i++) {
          const val = this._getIlaSampleAt(ch, i) ? 1 : 0;
          const x = plotX + i * stepX;
          const y = val ? highY : lowY;
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            if (prevY !== y) ctx.lineTo(x, prevY);
            ctx.lineTo(x, y);
          }
          if (val) {
            ctx.fillRect(x, highY, Math.max(1, stepX), lowY - highY);
          }
          prevY = y;
        }
        ctx.stroke();
      } else {
        // Multi-bit vector bus envelope with transition crossovers & hex annotations
        ctx.strokeStyle = '#4ca3ff';
        ctx.lineWidth = 1.25;
        let segStartIdx = 0;
        let segVal = this._getIlaSampleAt(ch, 0);

        for (let i = 1; i <= n; i++) {
          const curVal = i < n ? this._getIlaSampleAt(ch, i) : null;
          if (i === n || curVal !== segVal) {
            const x0 = plotX + segStartIdx * stepX;
            const x1 = plotX + (i - 1) * stepX + Math.max(stepX, 2);
            const bevel = Math.min(3, (x1 - x0) * 0.35);

            ctx.fillStyle = 'rgba(43, 140, 255, 0.12)';
            ctx.beginPath();
            ctx.moveTo(x0, laneMid);
            ctx.lineTo(x0 + bevel, highY);
            ctx.lineTo(x1 - bevel, highY);
            ctx.lineTo(x1, laneMid);
            ctx.lineTo(x1 - bevel, lowY);
            ctx.lineTo(x0 + bevel, lowY);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            if (x1 - x0 > 44) {
              ctx.fillStyle = '#dbeafe';
              ctx.font = '10px "Cascadia Mono", Consolas, monospace';
              ctx.fillText(formatHex(segVal, ch.width), x0 + bevel + 4, laneMid + 0.5);
            }

            segStartIdx = i;
            segVal = curVal;
          }
        }
      }
    }

    // Empty state watermark
    if (n === 0) {
      ctx.fillStyle = '#6f7e96';
      ctx.font = '11px "Cascadia Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText('Run or Step clock to capture live Basys 3 ILA logic traces...', plotX + 16, cssH / 2);
    }

    // Hover cursor & live sample readout
    if (this.ilaHoverSample >= 0 && this.ilaHoverSample < n) {
      const sIdx = this.ilaHoverSample;
      const cx = Math.round(plotX + sIdx * stepX) + 0.5;
      ctx.strokeStyle = '#ffb020';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, cssH);
      ctx.stroke();

      if (this.dom.ilaCursorReadout) {
        const cyc = Math.floor(this._getIlaCycleAt(sIdx));
        const parts = [`Sample #${sIdx} (clk ${cyc.toLocaleString('en-US')})`];
        for (let c = 0; c < Math.min(4, this.ilaChannels.length); c++) {
          const ch = this.ilaChannels[c];
          const v = this._getIlaSampleAt(ch, sIdx);
          parts.push(`${ch.name}=${ch.width <= 1 ? (v ? '1' : '0') : formatHex(v, ch.width)}`);
        }
        this.dom.ilaCursorReadout.textContent = parts.join(' · ');
      }
    }

    ctx.restore();
  }

  _renderProbePopoverList() {
    const pop = this.dom.probePopover;
    if (!pop) return;
    pop.innerHTML = '';

    const title = document.createElement('div');
    title.style.fontWeight = '700';
    title.style.fontSize = '11px';
    title.style.marginBottom = '4px';
    title.textContent = 'Internal / Port Watch Probes (max 3 extra):';
    pop.appendChild(title);

    if (this.availableSimProbes.length === 0) {
      const empty = document.createElement('div');
      empty.style.color = 'var(--vb3-text-muted)';
      empty.style.fontSize = '10.5px';
      empty.textContent = 'Synthesize & program design to browse internal net probes. Built-in SW, LD, AN, SEG, BTN buses are always captured.';
      pop.appendChild(empty);
      return;
    }

    for (const probe of this.availableSimProbes.slice(0, 48)) {
      const lbl = document.createElement('label');
      lbl.className = 'vb3-probe-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = this.selectedSimProbeNames.includes(probe.name);
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (this.selectedSimProbeNames.length >= MAX_ILA_CHANNELS - BUILTIN_ILA_CHANNELS.length) {
            cb.checked = false;
            return;
          }
          this.selectedSimProbeNames.push(probe.name);
        } else {
          this.selectedSimProbeNames = this.selectedSimProbeNames.filter((n) => n !== probe.name);
        }
        this.sim?.setWatchedProbes?.(this.selectedSimProbeNames);
        this._rebuildIlaChannels();
        this._drawIlaCanvas({ force: true });
      });
      const txt = document.createElement('span');
      txt.textContent = probe.width > 1 ? `${probe.name} [${probe.width}b]` : probe.name;
      lbl.append(cb, txt);
      pop.appendChild(lbl);
    }
  }

  /* ========================================================================
     Internal Helpers & State Synchronization
     ======================================================================== */

  _parseSwitchInput(rawText) {
    const clean = String(rawText || '').trim().replace(/_/g, '');
    if (!clean) return null;
    if (/^0b[01]{1,16}$/i.test(clean)) {
      return parseInt(clean.slice(2), 2) & 0xffff;
    }
    if (/^[01]{8,16}$/.test(clean)) {
      return parseInt(clean, 2) & 0xffff;
    }
    const hexBody = clean.replace(/^0x/i, '');
    if (/^[0-9a-fA-F]{1,4}$/.test(hexBody)) {
      return parseInt(hexBody, 16) & 0xffff;
    }
    return null;
  }

  _setPowerState(on) {
    return this.setPowerSwitch(on);
  }

  _syncInputsToSim() {
    if (!this.sim) return;
    this._pushSwitchesToSim();
    for (const def of BUTTON_DEFS) {
      this.sim.setButton?.(def.role, this.buttonActive[def.role], { bounce: false });
    }
    for (const hdr of Object.keys(this.pmodInputMask)) {
      const mask = this.pmodInputMask[hdr];
      for (let b = 0; b < 8; b++) {
        this.sim.setPmodInput?.(hdr, b, (mask >>> b) & 1);
      }
    }
    this.sim.setTurboMode?.(this.turboMode, 1000);
  }

  _getTargetLabel() {
    if (!this.usbConnected) {
      return 'Target Disconnected (Plug Micro-USB J4)';
    }
    if (this.bitfileLoaded) {
      const suffix = this.designName ? ` [${this.designName}.bit]` : '';
      return `Connected: localhost:3121 / xc7a35t_0 — Programmed${suffix}`;
    }
    return 'Connected: localhost:3121 / xc7a35t_0';
  }

  _syncHardwareConnectionDom() {
    const isPowered = this.isPoweredAndConnected();
    this.powerOn = isPowered;

    // Micro-USB Cable + J4 Port DOM
    if (this.dom.usbBox) {
      this.dom.usbBox.classList.toggle('is-usb-connected', this.usbConnected);
    }
    const cableTooltip = this.usbConnected
      ? 'Micro-USB Connected (J4) — Click to Unplug'
      : 'Click to Plug Micro-USB Cable (J4 PROG / UART)';
    if (this.dom.usbCableAssembly) {
      this.dom.usbCableAssembly.classList.toggle('is-connected', this.usbConnected);
      this.dom.usbCableAssembly.setAttribute('aria-pressed', this.usbConnected ? 'true' : 'false');
      this.dom.usbCableAssembly.title = cableTooltip;
    }
    if (this.dom.usbShell) {
      this.dom.usbShell.title = cableTooltip;
    }

    // LD20 POWER Red LED & Board Power State
    this.dom.pcbPwrPip?.classList.toggle('pwr-on', isPowered);
    this.dom.pcb?.classList.toggle('is-powered-off', !isPowered);

    // Top bar Plug / Unplug Micro-USB toggle button
    if (this.dom.usbToggleBtn) {
      this.dom.usbToggleBtn.classList.toggle('is-connected', this.usbConnected);
      this.dom.usbToggleBtn.title = cableTooltip;
    }
    if (this.dom.usbToggleLabel) {
      this.dom.usbToggleLabel.textContent = this.usbConnected ? 'Unplug Micro-USB' : 'Plug Micro-USB';
    }

    this._updateRibbonStatus();
  }

  _clampPanToViewport() {
    const viewport = this.dom.stageViewport;
    const boardWrap = this.dom.boardWrap;
    if (!viewport || !boardWrap) return;
    const vw = viewport.clientWidth || 0;
    const vh = viewport.clientHeight || 0;
    if (vw <= 0 || vh <= 0) return;

    const scaledW = (boardWrap.offsetWidth || 976) * this.zoom;
    const scaledH = (boardWrap.offsetHeight || 660) * this.zoom;
    const margin = 80;

    const minPanX = margin - scaledW;
    const maxPanX = vw - margin;
    const minPanY = margin - scaledH;
    const maxPanY = vh - margin;

    if (this.panX < minPanX) this.panX = minPanX;
    if (this.panX > maxPanX) this.panX = maxPanX;
    if (this.panY < minPanY) this.panY = minPanY;
    if (this.panY > maxPanY) this.panY = maxPanY;
  }

  _applyStageTransform() {
    if (this.dom.stageTransform) {
      this.dom.stageTransform.style.transform = `translate(${this.panX.toFixed(1)}px, ${this.panY.toFixed(1)}px) scale(${this.zoom.toFixed(4)})`;
    }
    if (this.dom.zoomReadout) {
      this.dom.zoomReadout.textContent = `${Math.round(this.zoom * 100)}%`;
    }
  }

  _recomputeButtonOutput(role) {
    const nextActive = Boolean(this.buttonMomentary[role] || this.buttonLatched[role]);
    const prevActive = this.buttonActive[role];
    this.buttonActive[role] = nextActive;

    const btnEl = this.dom.buttonBodies?.[role];
    if (btnEl) {
      btnEl.classList.toggle('is-pressed', nextActive);
      btnEl.classList.toggle('is-latched', Boolean(this.buttonLatched[role]));
    }

    if (nextActive !== prevActive && this.sim && this.isPoweredAndConnected()) {
      this.sim.setButton?.(role, nextActive, { bounce: this.bounceEnabled });
      this._nudgeCombinationalPreview();
    }
    this._pushHwStateToBreadboard();
    this._emitStateChange();
  }

  _pushSwitchesToSim() {
    if (!this.sim) return;
    if (typeof this.sim.setSwitchesWord === 'function') {
      this.sim.setSwitchesWord(this.switchesWord & 0xffff);
    } else if (typeof this.sim.setSwitch === 'function') {
      for (let i = 0; i < 16; i++) {
        this.sim.setSwitch(i, Boolean((this.switchesWord >>> i) & 1));
      }
    }
  }

  _nudgeCombinationalPreview() {
    // If simulator provides a non-clock combinational peek while paused, refresh LEDs/7-seg immediately
    if (!this.running && this.isPoweredAndConnected() && this.bitfileLoaded && this.sim) {
      const previewFn = this.sim.peekSnapshot || this.sim.evalCombinational;
      if (typeof previewFn === 'function') {
        const snap = previewFn.call(this.sim);
        if (!this._isWorkerSimActive() && snap && typeof snap === 'object' && typeof snap.then !== 'function') {
          this._applySnapshot(snap);
        }
      }
    }
  }

  _syncSwitchesDom() {
    if (this.dom.hexInput) {
      this.dom.hexInput.classList.remove('is-invalid');
      this.dom.hexInput.value = formatHex(this.switchesWord, 16);
    }
    if (!this.dom.swHousingEls) return;
    for (let i = 0; i < 16; i++) {
      const isOn = Boolean((this.switchesWord >>> i) & 1);
      const swEl = this.dom.swHousingEls[i];
      const bitEl = this.dom.swBitEls[i];
      if (swEl) {
        swEl.classList.toggle('is-on', isOn);
        swEl.setAttribute('aria-checked', isOn ? 'true' : 'false');
      }
      if (bitEl) {
        bitEl.textContent = isOn ? '1' : '0';
        bitEl.classList.toggle('is-on', isOn);
      }
    }
  }

  _updateRibbonStatus() {
    const isPowered = this.isPoweredAndConnected();
    const doneLit = Boolean(isPowered && this.bitfileLoaded);

    if (this.dom.targetPill) {
      this.dom.targetPill.classList.toggle('is-disconnected', !this.usbConnected);
      this.dom.targetPill.classList.toggle('is-connected', isPowered && !doneLit);
      this.dom.targetPill.classList.toggle('is-programmed', doneLit);
    }
    this.dom.ribbonDoneDot?.classList.toggle('is-lit', doneLit);
    this.dom.ribbonDoneTag?.classList.toggle('is-lit', doneLit);
    this.dom.pcbDonePip?.classList.toggle('done-on', doneLit);

    if (this.dom.targetText) {
      this.dom.targetText.textContent = this._getTargetLabel();
    }

    if (this.dom.engineBadge) {
      const isWorker = this._isWorkerSimActive();
      this.dom.engineBadge.textContent = isWorker ? 'Worker Multi-Core' : 'Main Thread';
      this.dom.engineBadge.classList.toggle('is-idle', !isWorker);
      this.dom.engineBadge.classList.toggle('is-worker-active', isWorker);
      this.dom.engineBadge.title = isWorker
        ? 'FPGA simulation running off-thread in dedicated Web Worker (zero main-thread lag)'
        : 'FPGA simulation running on Main Thread (adaptive fallback mode)';
    }

    if (this.dom.runBtn) {
      this.dom.runBtn.classList.toggle('is-running', this.running);
      this.dom.runBtn.classList.toggle('is-board-offline', !isPowered);
      this.dom.runBtn.textContent = this._getRunButtonLabel();
    }
    this.dom.step1Btn?.classList.toggle('is-board-offline', !isPowered);
    this.dom.step1kBtn?.classList.toggle('is-board-offline', !isPowered);
  }

  _syncAllControls() {
    this._syncSwitchesDom();
    this._syncHardwareConnectionDom();
    this._applyStageTransform();
    this._updateTelemetryDom(null);
    this.setPmodLabView(this.pmodLabView);
  }

  _resetTelemetryCounters() {
    this.totalCycles = 0;
    this.simTimeNs = 0;
    this.measuredHz = 0;
    this._rateAccumCycles = 0;
    this._rateAccumMs = 0;
    this.fractionalCycleCarry = 0;
    this._lastSnapshot = null;
  }

  _clearVisualOutputs() {
    this._ledCache.fill(-1);
    this._segCache.fill(-1);
    this._pmodOutCache = { JA: -1, JB: -1, JC: -1, JXADC: -1 };

    if (this.dom.ledGlowEls) {
      for (const el of this.dom.ledGlowEls) {
        if (!el) continue;
        el.style.opacity = '0';
        el.style.boxShadow = 'none';
      }
    }
    if (this.dom.segLitEls) {
      for (let d = 0; d < 4; d++) {
        for (let s = 0; s < 8; s++) {
          const poly = this.dom.segLitEls[d]?.[s];
          if (!poly) continue;
          poly.style.opacity = '0';
          poly.style.filter = 'none';
        }
      }
    }
    if (this.dom.pmodHoles) {
      for (const hdr of ['JA', 'JB', 'JC', 'JXADC']) {
        for (const hole of this.dom.pmodHoles[hdr] || []) {
          hole?.classList.remove('is-high');
        }
      }
    }
    this.dom.uartActivityPip?.classList.remove('txrx-on');
  }

  _fitBoardToStage() {
    return this.fitBoardView();
  }

  _getHwStateForBreadboard() {
    return {
      usbConnected: Boolean(this.usbConnected),
      powerOn: Boolean(this.powerOn),
      bitfileLoaded: Boolean(this.isPoweredAndConnected() && this.bitfileLoaded),
      running: Boolean(this.running),
      designName: this.designName || '',
      switchesWord: this.switchesWord & 0xffff,
      buttonActive: { ...this.buttonActive },
    };
  }

  _pushHwStateToBreadboard(snapshotOverride = null) {
    if (!this.peripherals.breadboard?.ingestSnapshot) return;
    const snap =
      snapshotOverride ||
      (this.powerOn && this.bitfileLoaded ? (this._lastSnapshot || {}) : {});
    this.peripherals.breadboard.ingestSnapshot(snap, this._getHwStateForBreadboard());
  }

  _syncDebugStudioConnection() {
    this.peripherals.debugStudio?.setConnectionState?.({
      usbConnected: Boolean(this.usbConnected),
      bitfileLoaded: Boolean(this.isPoweredAndConnected() && this.bitfileLoaded),
      designName: this.designName,
      qspiFlashed: Boolean(this.qspiFlashed),
      qspiDesignName: this.qspiDesignName,
    });
  }

  _log(message, level = 'info') {
    this.callbacks.onLog?.(message, level);
  }

  _emitConnectionChange() {
    this.callbacks.onConnectionChange?.(this.getHardwareConnectionState());
  }

  _emitStateChange(snapshot = null) {
    this.callbacks.onStateChange?.({
      ...this.getState(),
      snapshot: snapshot || this._lastSnapshot,
    });
  }
}

export default VirtualBasys3Board;
