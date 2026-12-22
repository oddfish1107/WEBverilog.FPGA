/**
 * WEBverilog.FPGA — Drop-In Web Worker Client for Basys3JitSimulator + Breadboard Runtime
 * File: public/js/core/fpga-worker-client.js
 * Patch v2025.10.0
 *
 * 100% Drop-In Compatible with `Basys3JitSimulator`:
 *  - In Browser (non-file: protocol): spawns `fpga-sim-worker.js` as an ES Module Web Worker,
 *    keeping the Main UI Thread at <0.5 ms/frame while running full-speed FPGA + I2S/I2C audio.
 *  - In Headless Node.js / restricted environments / `preferWorker: false`: transparently falls
 *    back to local synchronous `Basys3JitSimulator` + `BreadboardDeviceRuntime`.
 */

import { Basys3JitSimulator } from './jit-sim-engine.js';
import { BreadboardCircuit, BreadboardDeviceRuntime } from '../hardware/breadboard-engine.js';

const SPK_CLIENT_RING_CAPACITY = 32768; // power of 2 for bitmask wrapping
const SPK_CLIENT_RING_MASK = SPK_CLIENT_RING_CAPACITY - 1;
const NS_PER_CYCLE = 10;

const PMOD_BALLS_SET = new Set([
  // JA
  'J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3',
  // JB
  'A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16',
  // JC
  'K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18',
  // JXADC
  'J3', 'L3', 'M2', 'N2', 'K3', 'M3', 'M1', 'N1',
]);

function isInternalYosysName(rawName) {
  if (!rawName) return true;
  const n = rawName.startsWith('\\') ? rawName.slice(1) : rawName;
  if (!n) return true;
  if (
    n.startsWith('$') ||
    n.includes('$auto$') ||
    n.includes('$abc$') ||
    n.includes('$techmap') ||
    n.includes('$procdff')
  ) {
    return true;
  }
  if (/^_\d+_$/.test(n)) return true;
  const lastSeg = n.split('.').pop();
  if (!lastSeg || lastSeg.startsWith('$') || /^_\d+_$/.test(lastSeg)) return true;
  return false;
}

function resolveTopModuleName(json, requestedTop) {
  if (!json || !json.modules || typeof json.modules !== 'object') return '';
  const modNames = Object.keys(json.modules);
  if (modNames.length === 0) return '';
  if (requestedTop && json.modules[requestedTop]) return requestedTop;
  for (const name of modNames) {
    const topAttr = json.modules[name]?.attributes?.top;
    if (topAttr && (topAttr === 1 || String(topAttr).endsWith('1'))) {
      return name;
    }
  }
  return modNames[0];
}

function createDefaultXadcState() {
  return {
    tempC: 36.4,
    vccint: 1.002,
    vccaux: 1.801,
    vccbram: 1.001,
    auxVoltages: [0.25, 0.5, 0.75, 0.1],
  };
}

function createDefaultBreadboardTelemetry() {
  return {
    micSource: 'voice_burst',
    liveMicActive: false,
    liveMicPeak: 0,
    micLevel: 0,
    micChannel: 'OFF',
    micSampleHex: '0x000000',
    micFrameCount: 0,
    spkLevel: 0,
    spkSampleHex: '0x000000',
    spkFrameCount: 0,
    spkBufferedSamples: 0,
    sampleRate: 48000,
    spkWaveform: new Float32Array(128),
    psuCurrentMa: 0,
    lcdLines: ['                ', '                '],
    lcdFrames: 0,
    lcdBacklight: false,
    lcdContrast: 0.8,
  };
}

function detectPmodFromJsonAndPins(mod, pinAssignments) {
  if (mod && mod.ports) {
    for (const rawName of Object.keys(mod.ports)) {
      const clean = rawName.startsWith('\\') ? rawName.slice(1) : rawName;
      if (/^(i_|o_|io_|in_|out_)?(ja|jb|jc|jxadc|pmod_?j[abc]|pmod_?jxadc)\b/i.test(clean)) {
        return true;
      }
    }
  }
  const rawMap = (pinAssignments && typeof pinAssignments === 'object' && pinAssignments.ports && !(pinAssignments instanceof Map))
    ? pinAssignments.ports
    : pinAssignments;
  const entries = rawMap instanceof Map
    ? Array.from(rawMap.entries())
    : (rawMap && typeof rawMap === 'object' ? Object.entries(rawMap) : []);
  for (const [k, v] of entries) {
    if (PMOD_BALLS_SET.has(String(k || '').trim().toUpperCase())) return true;
    if (typeof v === 'string' && PMOD_BALLS_SET.has(v.trim().toUpperCase())) return true;
    if (v && typeof v === 'object') {
      const pin = String(v.pin || v.packagePin || '').trim().toUpperCase();
      if (PMOD_BALLS_SET.has(pin)) return true;
    }
  }
  return false;
}

export class Basys3WorkerSimClient {
  /**
   * @param {{ preferWorker?: boolean, workerFactory?: () => Worker }} [options]
   */
  constructor({ preferWorker = true, workerFactory = null } = {}) {
    this.isWorkerActive = false;
    this.compiled = false;
    this.topModule = '';
    this.cellCount = 0;
    this.hasPmod = false;
    this.info = null;
    this.totalCycles = 0;
    this.switchesWord = 0;
    this.turboMode = false;
    this.turboFactor = 1000;
    this.running = false;
    this.speedPreset = 'max_rt';
    this.ecoMode = false;
    this.measuredHz = 0;

    // Cached state for synchronous reads in Worker mode
    this._cachedProbes = [];
    this._cachedVioProbes = [];
    this._cachedXadcState = createDefaultXadcState();
    this._lastSnapshot = this._makeEmptySnapshot();
    this._lastBreadboardTelemetry = createDefaultBreadboardTelemetry();
    this._watchedProbeNames = [];
    this._breadboardEnabled = false;
    this._breadboardBridgeManaged = false;
    this._userPmodCycleCallback = null;
    this._destroyed = false;

    // Speaker PCM ring buffer populated by Worker's transferred speakerPcm chunks
    this._spkRing = new Float32Array(SPK_CLIENT_RING_CAPACITY);
    this._spkRingRead = 0;
    this._spkRingWrite = 0;
    this._spkRingCount = 0;

    // Event listeners
    this._snapshotListeners = new Set();
    this._compiledListeners = new Set();
    this._errorListeners = new Set();
    this._spkListeners = new Set();

    // Worker vs Local Fallback initialization
    this._worker = null;
    this._localSim = null;
    this._localBbCircuit = null;
    this._localBbRuntime = null;

    let workerStarted = false;
    if (preferWorker) {
      if (typeof workerFactory === 'function') {
        try {
          this._worker = workerFactory();
          workerStarted = Boolean(this._worker && typeof this._worker.postMessage === 'function');
        } catch {
          this._worker = null;
          workerStarted = false;
        }
      } else if (
        typeof Worker !== 'undefined' &&
        typeof window !== 'undefined' &&
        window.location?.protocol !== 'file:'
      ) {
        try {
          this._worker = new Worker(new URL('./fpga-sim-worker.js', import.meta.url), {
            type: 'module',
          });
          workerStarted = true;
        } catch {
          this._worker = null;
          workerStarted = false;
        }
      }
    }

    if (workerStarted && this._worker) {
      this.isWorkerActive = true;
      this._bindWorkerEvents();
    } else {
      this._initLocalFallback();
    }
  }

  _initLocalFallback() {
    this.isWorkerActive = false;
    this._localSim = new Basys3JitSimulator();
    this._localBbCircuit = new BreadboardCircuit();
    this._localBbRuntime = new BreadboardDeviceRuntime(this._localBbCircuit);

    this._localSim.setPmodCycleCallback((masks, setBit, cycle) => {
      if (this._breadboardEnabled && this._breadboardBridgeManaged) {
        this._localBbRuntime.onPmodEdge(masks, setBit, cycle);
      }
      if (typeof this._userPmodCycleCallback === 'function') {
        this._userPmodCycleCallback(masks, setBit, cycle);
      }
    });
  }

  _bindWorkerEvents() {
    if (!this._worker) return;

    this._worker.onmessage = (ev) => {
      if (this._destroyed) return;
      const msg = ev && typeof ev === 'object' && 'data' in ev ? ev.data : ev;
      if (!msg || typeof msg !== 'object') return;

      switch (msg.type) {
        case 'compiled': {
          this.compiled = Boolean(msg.ok !== false);
          if (msg.topModule) this.topModule = msg.topModule;
          if (msg.info) this.info = msg.info;
          if (typeof msg.cellCount === 'number') this.cellCount = msg.cellCount;
          if (msg.hasPmod !== undefined) this.hasPmod = Boolean(msg.hasPmod);
          if (Array.isArray(msg.probes)) this._cachedProbes = msg.probes;
          if (Array.isArray(msg.vioProbes)) this._cachedVioProbes = msg.vioProbes;
          if (msg.xadcState) this._cachedXadcState = msg.xadcState;
          if (msg.breadboardTelemetry) this._lastBreadboardTelemetry = msg.breadboardTelemetry;
          if (msg.snapshot) {
            this._lastSnapshot = msg.snapshot;
            this.totalCycles = msg.snapshot.cycles || 0;
          }
          for (const cb of this._compiledListeners) {
            try {
              cb(msg);
            } catch {
              /* isolate listener errors */
            }
          }
          break;
        }

        case 'snapshot': {
          if (typeof msg.measuredHz === 'number' && Number.isFinite(msg.measuredHz)) {
            this.measuredHz = msg.measuredHz;
          }
          if (msg.breadboardTelemetry) {
            this._lastBreadboardTelemetry = msg.breadboardTelemetry;
          }
          if (Array.isArray(msg.vioProbes)) {
            this._cachedVioProbes = msg.vioProbes;
          }
          if (msg.xadcState) {
            this._cachedXadcState = msg.xadcState;
          }
          if (msg.speakerPcm && msg.speakerPcm.length > 0) {
            this._pushSpeakerRing(msg.speakerPcm);
            for (const cb of this._spkListeners) {
              try {
                cb(msg.speakerPcm);
              } catch {
                /* isolate listener errors */
              }
            }
          }
          if (msg.snapshot) {
            this._lastSnapshot = msg.snapshot;
            this.totalCycles = msg.snapshot.cycles || 0;
            if (!msg.xadcState && msg.snapshot.xadc) {
              this._cachedXadcState = msg.snapshot.xadc;
            }
            const meta = {
              measuredHz: this.measuredHz,
              breadboardTelemetry: this._lastBreadboardTelemetry,
              vioProbes: msg.vioProbes || null,
              xadcState: msg.xadcState || null,
            };
            for (const cb of this._snapshotListeners) {
              try {
                cb(msg.snapshot, meta);
              } catch {
                /* isolate listener errors */
              }
            }
          }
          break;
        }

        case 'breadboardTelemetry': {
          if (msg.breadboardTelemetry) {
            this._lastBreadboardTelemetry = msg.breadboardTelemetry;
          }
          break;
        }

        case 'error': {
          const errMsg = msg.message || 'FPGA Simulation Worker error';
          if (this._errorListeners.size > 0) {
            for (const cb of this._errorListeners) {
              try {
                cb(new Error(errMsg));
              } catch {
                /* isolate listener errors */
              }
            }
          } else if (typeof console !== 'undefined' && typeof console.error === 'function') {
            console.error('[Basys3WorkerSimClient]', errMsg);
          }
          break;
        }

        default:
          break;
      }
    };

    this._worker.onerror = (errEv) => {
      if (this._destroyed) return;
      const errMsg = errEv?.message || 'Worker runtime error';
      if (this._errorListeners.size > 0) {
        for (const cb of this._errorListeners) {
          try {
            cb(new Error(errMsg));
          } catch {
            /* isolate listener errors */
          }
        }
      } else if (typeof console !== 'undefined' && typeof console.error === 'function') {
        console.error('[Basys3WorkerSimClient] Worker error:', errMsg);
      }
    };
  }

  _post(msg, transferables) {
    if (!this.isWorkerActive || !this._worker || this._destroyed) return;
    if (transferables && transferables.length > 0) {
      this._worker.postMessage(msg, transferables);
    } else {
      this._worker.postMessage(msg);
    }
  }

  _pushSpeakerRing(samples) {
    const ring = this._spkRing;
    let w = this._spkRingWrite;
    let count = this._spkRingCount;
    for (let i = 0; i < samples.length; i++) {
      ring[w] = samples[i];
      w = (w + 1) & SPK_CLIENT_RING_MASK;
      if (count < SPK_CLIENT_RING_CAPACITY) {
        count++;
      } else {
        this._spkRingRead = (this._spkRingRead + 1) & SPK_CLIENT_RING_MASK;
      }
    }
    this._spkRingWrite = w;
    this._spkRingCount = count;
  }

  _clearSpeakerRing() {
    this._spkRingRead = 0;
    this._spkRingWrite = 0;
    this._spkRingCount = 0;
  }

  _makeEmptySnapshot() {
    return {
      cycles: this.totalCycles || 0,
      simTimeNs: (this.totalCycles || 0) * NS_PER_CYCLE,
      ledDuty: new Float32Array(16),
      ledMask: 0,
      sevenSeg: {
        digits: [
          new Float32Array(8),
          new Float32Array(8),
          new Float32Array(8),
          new Float32Array(8),
        ],
        rawAn: 0x0f,
        rawSeg: 0xff,
        multiplexHz: 0,
        ghostingWarning: false,
      },
      vgaSamples: null,
      uartTxTransitions: [],
      pmod: { JA: 0, JB: 0, JC: 0, JXADC: 0 },
      xadc: {
        ...this._cachedXadcState,
        auxVoltages: [...(this._cachedXadcState?.auxVoltages || [0.25, 0.5, 0.75, 0.1])],
      },
      ilaSamples: null,
    };
  }

  _prepopulateMetadataFromJson(json, resolvedTop, pinAssignments) {
    const mod = json?.modules?.[resolvedTop];
    const probes = [];
    const seen = new Set();
    const vioPorts = [];
    const vioInternals = [];
    const portsList = [];

    if (mod && typeof mod === 'object') {
      const portsObj = mod.ports || {};
      const netnamesObj = mod.netnames || {};
      const cellsObj = mod.cells || {};

      for (const [rawName, pInfo] of Object.entries(portsObj)) {
        const cleanName = rawName.startsWith('\\') ? rawName.slice(1) : rawName;
        const width = Array.isArray(pInfo?.bits) ? pInfo.bits.length : 0;
        const direction = String(pInfo?.direction || 'input').toLowerCase();
        seen.add(cleanName);
        probes.push({ name: cleanName, width, isPort: true, direction });
        portsList.push({ name: cleanName, direction, width });
        if (width > 0) {
          vioPorts.push({ name: cleanName, width, value: 0, isPort: true, writable: true });
        }
      }

      for (const [rawName, nInfo] of Object.entries(netnamesObj)) {
        const cleanName = rawName.startsWith('\\') ? rawName.slice(1) : rawName;
        const width = Array.isArray(nInfo?.bits) ? nInfo.bits.length : 0;
        if (seen.has(cleanName) || width === 0 || isInternalYosysName(cleanName)) continue;
        seen.add(cleanName);
        probes.push({ name: cleanName, width, isPort: false, direction: 'internal' });
        vioInternals.push({ name: cleanName, width, value: 0, isPort: false, writable: true });
      }

      const totalCells = Object.keys(cellsObj).length;
      let estFfs = 0;
      for (const cell of Object.values(cellsObj)) {
        const t = String(cell?.type || '');
        if (/DFF|FDRE|FDSE|FDCE|FDPE|ODDR|IDDR/i.test(t)) estFfs++;
      }

      this.cellCount = totalCells;
      this.hasPmod = detectPmodFromJsonAndPins(mod, pinAssignments);
      this.info = {
        topModule: resolvedTop,
        numCombCells: Math.max(0, totalCells - estFfs),
        numFfCells: estFfs,
        cells: totalCells,
        ffs: estFfs,
        ports: portsList,
        bindings: { pmod: this.hasPmod },
        workerPending: this.isWorkerActive,
      };
    } else {
      this.cellCount = 0;
      this.hasPmod = false;
      this.info = {
        topModule: resolvedTop,
        numCombCells: 0,
        numFfCells: 0,
        ports: [],
      };
    }

    this._cachedProbes = probes;
    this._cachedVioProbes = [...vioPorts, ...vioInternals].slice(0, 24);
  }

  /* ========================================================================
   * Compilation & Lifecycle
   * ====================================================================== */

  compile(simJson, topModule = null, pinAssignments = {}) {
    const json = typeof simJson === 'string' ? JSON.parse(simJson) : simJson;
    if (!json || !json.modules || typeof json.modules !== 'object') {
      throw new Error('Basys3WorkerSimClient.compile: invalid Yosys JSON (missing modules object).');
    }

    const resolvedTop = resolveTopModuleName(json, topModule);
    if (!resolvedTop) {
      throw new Error('Basys3WorkerSimClient.compile: Yosys JSON contains no modules.');
    }

    this.topModule = resolvedTop;
    this.totalCycles = 0;
    this.measuredHz = 0;
    this._clearSpeakerRing();
    this._prepopulateMetadataFromJson(json, resolvedTop, pinAssignments);
    this._lastSnapshot = this._makeEmptySnapshot();
    this.compiled = true;

    if (this.isWorkerActive) {
      this._post({
        type: 'compile',
        simJson: json,
        topModule: resolvedTop,
        pinAssignments: pinAssignments || {},
      });
      return {
        ok: true,
        topModule: resolvedTop,
        workerAsync: true,
        cellCount: this.cellCount,
        hasPmod: this.hasPmod,
      };
    }

    // Synchronous local fallback
    const info = this._localSim.compile(json, resolvedTop, pinAssignments);
    this._localBbRuntime.reset();

    this.topModule = this._localSim.topModule;
    this.info = info;
    this.cellCount = (info?.numCombCells || 0) + (info?.numFfCells || 0);
    this.hasPmod = Boolean(this._localSim.hasPmod);
    this._cachedProbes = this._localSim.listProbes();
    this._cachedVioProbes = this._localSim.getVioProbes();
    this._cachedXadcState = this._localSim.getXadcState();
    this._lastSnapshot = this._localSim.stepCycles(0);
    this._lastBreadboardTelemetry = this._localBbRuntime.getTelemetry();

    const compiledPayload = {
      type: 'compiled',
      ok: true,
      topModule: this.topModule,
      info,
      cellCount: this.cellCount,
      hasPmod: this.hasPmod,
      probes: this._cachedProbes,
      vioProbes: this._cachedVioProbes,
      xadcState: this._cachedXadcState,
      breadboardTelemetry: this._lastBreadboardTelemetry,
      snapshot: this._lastSnapshot,
    };
    for (const cb of this._compiledListeners) {
      try {
        cb(compiledPayload);
      } catch {
        /* isolate listener errors */
      }
    }

    return {
      ...info,
      ok: true,
      topModule: this.topModule,
      workerAsync: false,
    };
  }

  reset() {
    this.totalCycles = 0;
    this.measuredHz = 0;
    this._clearSpeakerRing();

    if (this.isWorkerActive) {
      this._post({ type: 'reset' });
      this._lastSnapshot = this._makeEmptySnapshot();
      return;
    }

    this._localSim.reset();
    this._localBbRuntime.reset();
    this._lastSnapshot = this._localSim.stepCycles(0);
    this._lastBreadboardTelemetry = this._localBbRuntime.getTelemetry();
    this._cachedXadcState = this._localSim.getXadcState();
  }

  stepCycles(count = 1, options = {}) {
    if (this.isWorkerActive) {
      this._post({ type: 'step', count, options });
      return this._lastSnapshot || this._makeEmptySnapshot();
    }

    const snap = this._localSim.stepCycles(count, options);
    this.totalCycles = snap.cycles || 0;
    this._lastSnapshot = snap;
    this._lastBreadboardTelemetry = this._localBbRuntime.getTelemetry();
    if (snap.xadc) this._cachedXadcState = snap.xadc;
    return snap;
  }

  peekSnapshot() {
    if (this.isWorkerActive) {
      if (!this.running && this.compiled) {
        this._post({ type: 'peekSnapshot' });
      }
      return this._lastSnapshot || this._makeEmptySnapshot();
    }
    const snap = this._localSim.peekSnapshot();
    this._lastSnapshot = snap;
    return snap;
  }

  evalCombinational() {
    return this.peekSnapshot();
  }

  /* ========================================================================
   * Worker Execution Loop & Event Subscriptions
   * ====================================================================== */

  startWorkerLoop({ speedPreset, turboMode, ecoMode } = {}) {
    if (speedPreset !== undefined) this.speedPreset = String(speedPreset);
    if (turboMode !== undefined) this.turboMode = Boolean(turboMode);
    if (ecoMode !== undefined) this.ecoMode = Boolean(ecoMode);
    this.running = true;

    if (this.isWorkerActive) {
      this._post({
        type: 'start',
        speedPreset: this.speedPreset,
        turboMode: this.turboMode,
        ecoMode: this.ecoMode,
      });
    } else if (turboMode !== undefined && this._localSim) {
      this._localSim.setTurboMode(this.turboMode, this.turboFactor);
    }
  }

  pauseWorkerLoop() {
    this.running = false;
    this.measuredHz = 0;
    if (this.isWorkerActive) {
      this._post({ type: 'pause' });
    }
  }

  setSpeedPreset(preset, hz = undefined) {
    if (preset !== undefined) this.speedPreset = String(preset);
    if (this.isWorkerActive) {
      this._post({ type: 'setSpeedPreset', speedPreset: this.speedPreset, hz });
    }
  }

  setEcoMode(enabled) {
    this.ecoMode = Boolean(enabled);
    if (this.isWorkerActive) {
      this._post({ type: 'setEcoMode', enabled: this.ecoMode });
    }
  }

  onSnapshot(cb) {
    if (typeof cb !== 'function') return () => {};
    this._snapshotListeners.add(cb);
    return () => {
      this._snapshotListeners.delete(cb);
    };
  }

  onCompiled(cb) {
    if (typeof cb !== 'function') return () => {};
    this._compiledListeners.add(cb);
    return () => {
      this._compiledListeners.delete(cb);
    };
  }

  onError(cb) {
    if (typeof cb !== 'function') return () => {};
    this._errorListeners.add(cb);
    return () => {
      this._errorListeners.delete(cb);
    };
  }

  onSpeakerPcm(cb) {
    if (typeof cb !== 'function') return () => {};
    this._spkListeners.add(cb);
    return () => {
      this._spkListeners.delete(cb);
    };
  }

  /* ========================================================================
   * Basys 3 Hardware Controls & Probes (Drop-In Basys3JitSimulator API)
   * ====================================================================== */

  setSwitch(index, on) {
    const idx = Number(index);
    if (!Number.isInteger(idx) || idx < 0 || idx > 15) return;
    const bitVal = on ? 1 : 0;
    if (bitVal) this.switchesWord = (this.switchesWord | (1 << idx)) & 0xffff;
    else this.switchesWord = (this.switchesWord & ~(1 << idx)) & 0xffff;

    if (this.isWorkerActive) {
      this._post({ type: 'setSwitch', index: idx, on: Boolean(on) });
    } else {
      this._localSim.setSwitch(idx, on);
    }
  }

  setSwitchesWord(uint16) {
    this.switchesWord = (Number(uint16) || 0) & 0xffff;
    if (this.isWorkerActive) {
      this._post({ type: 'setSwitchesWord', uint16: this.switchesWord });
    } else {
      this._localSim.setSwitchesWord(this.switchesWord);
    }
  }

  getSwitchesWord() {
    if (!this.isWorkerActive && this._localSim) {
      return this._localSim.getSwitchesWord();
    }
    return this.switchesWord & 0xffff;
  }

  setButton(name, pressed, opts = {}) {
    if (this.isWorkerActive) {
      this._post({ type: 'setButton', name, pressed: Boolean(pressed), opts: opts || {} });
    } else {
      this._localSim.setButton(name, pressed, opts);
    }
  }

  setPmodInput(hdr, bit, val) {
    if (this.isWorkerActive) {
      this._post({ type: 'setPmodInput', header: hdr, bit, val: val ? 1 : 0 });
    } else {
      this._localSim.setPmodInput(hdr, bit, val);
    }
  }

  setPmodInputMask(hdr, mask) {
    if (this.isWorkerActive) {
      this._post({ type: 'setPmodInputMask', header: hdr, mask: (Number(mask) || 0) & 0xff });
    } else {
      this._localSim.setPmodInputMask(hdr, mask);
    }
  }

  setPmodCycleCallback(cb) {
    // Active in local fallback mode; in Worker mode the breadboard hook runs directly in the Worker!
    this._userPmodCycleCallback = typeof cb === 'function' ? cb : null;
  }

  getPmodOutputMask(header) {
    if (!this.isWorkerActive && this._localSim) {
      return this._localSim.getPmodOutputMask(header);
    }
    const hdr = String(header || '').toUpperCase();
    return this._lastSnapshot?.pmod?.[hdr] ?? 0;
  }

  sendPs2Scancode(b, h = 128) {
    if (this.isWorkerActive) {
      const payload = b instanceof Uint8Array ? Array.from(b) : b;
      this._post({ type: 'sendPs2Scancode', byteVal: payload, halfBitCycles: h });
      return Array.isArray(payload) ? payload.length : 1;
    }
    return this._localSim.sendPs2Scancode(b, h);
  }

  setXadcVoltage(ch, v) {
    const channelIdx = Number(ch);
    const raw = Number(v);
    const clamped = Number.isFinite(raw) ? Number(Math.max(0, Math.min(1.0, raw)).toFixed(4)) : 0;

    if (
      Number.isInteger(channelIdx) &&
      channelIdx >= 0 &&
      channelIdx < this._cachedXadcState.auxVoltages.length
    ) {
      this._cachedXadcState.auxVoltages[channelIdx] = clamped;
    }

    if (this.isWorkerActive) {
      this._post({ type: 'setXadcVoltage', channelIdx, volts: clamped });
      return clamped;
    }
    return this._localSim.setXadcVoltage(channelIdx, clamped);
  }

  getXadcState() {
    if (!this.isWorkerActive && this._localSim) {
      return this._localSim.getXadcState();
    }
    return {
      ...this._cachedXadcState,
      auxVoltages: [...(this._cachedXadcState.auxVoltages || [0.25, 0.5, 0.75, 0.1])],
    };
  }

  getVioProbes(limit = 24) {
    if (!this.isWorkerActive && this._localSim) {
      return this._localSim.getVioProbes(limit);
    }
    const maxProbes = Math.max(1, Math.min(64, Number(limit) || 24));
    return this._cachedVioProbes.slice(0, maxProbes).map((p) => ({ ...p }));
  }

  setVioProbeValue(sig, val) {
    if (!sig) return false;
    const name = String(sig).trim();
    const numericVal = typeof val === 'bigint' ? Number(val & 0xffffffffn) : (Number(val) || 0);

    // Optimistic cache update for responsive VIO UI
    for (let i = 0; i < this._cachedVioProbes.length; i++) {
      if (this._cachedVioProbes[i].name === name) {
        this._cachedVioProbes[i] = { ...this._cachedVioProbes[i], value: numericVal };
        break;
      }
    }

    if (this.isWorkerActive) {
      this._post({ type: 'setVioProbeValue', signalName: name, intVal: numericVal });
      return true;
    }
    return this._localSim.setVioProbeValue(name, val);
  }

  enqueueUartRxBytes(bytes, baud = 115200, clk = 100_000_000) {
    if (this.isWorkerActive) {
      const safeBytes = bytes instanceof Uint8Array ? new Uint8Array(bytes) : bytes;
      this._post({ type: 'enqueueUartRxBytes', bytes: safeBytes, baudRate: baud, clockHz: clk });
      return;
    }
    this._localSim.enqueueUartRxBytes(bytes, baud, clk);
  }

  setTurboMode(en, fac = 1000) {
    this.turboMode = Boolean(en);
    const f = Number(fac);
    if (Number.isFinite(f) && f >= 2) {
      this.turboFactor = Math.min(100_000, Math.max(2, Math.floor(f)));
    }
    if (this.isWorkerActive) {
      this._post({ type: 'setTurboMode', enabled: this.turboMode, prescaleFactor: this.turboFactor });
    } else {
      this._localSim.setTurboMode(this.turboMode, this.turboFactor);
    }
  }

  listProbes() {
    if (!this.isWorkerActive && this._localSim) {
      return this._localSim.listProbes();
    }
    return this._cachedProbes.map((p) => ({ ...p }));
  }

  setWatchedProbes(names = []) {
    this._watchedProbeNames = Array.isArray(names) ? names.map((n) => String(n)) : [];
    if (this.isWorkerActive) {
      this._post({ type: 'setWatchedProbes', names: this._watchedProbeNames });
    } else {
      this._localSim.setWatchedProbes(this._watchedProbeNames);
    }
  }

  setPort(name, value) {
    if (this.isWorkerActive) {
      const safeVal = typeof value === 'bigint' ? Number(value & 0xffffffffn) : value;
      this._post({ type: 'setPort', name, value: safeVal });
      return true;
    }
    return this._localSim.setPort(name, value);
  }

  getPortNames() {
    if (!this.isWorkerActive && this._localSim) {
      return this._localSim.getPortNames();
    }
    return this._cachedProbes.filter((p) => p.isPort).map((p) => p.name);
  }

  getSignal(name) {
    if (!this.isWorkerActive && this._localSim) {
      return this._localSim.getSignal(name);
    }
    const hit = this._cachedVioProbes.find((p) => p.name === name);
    return hit ? hit.value : undefined;
  }

  /* ========================================================================
   * Breadboard Worker Bridge API
   * ====================================================================== */

  syncBreadboardState(serializedCircuit, enabled = true) {
    this._breadboardEnabled = Boolean(enabled);
    this._breadboardBridgeManaged = true;

    if (this.isWorkerActive) {
      this._post({
        type: 'syncBreadboard',
        state: serializedCircuit,
        enabled: this._breadboardEnabled,
      });
      return;
    }

    this._localBbCircuit.deserialize(serializedCircuit);
    this._localBbRuntime.refreshCircuit();
    this._lastBreadboardTelemetry = this._localBbRuntime.getTelemetry();
  }

  setBreadboardEnabled(enabled) {
    this._breadboardEnabled = Boolean(enabled);
    if (this.isWorkerActive) {
      this._post({ type: 'setBreadboardEnabled', enabled: this._breadboardEnabled });
    }
  }

  setMicSource(source) {
    if (this.isWorkerActive) {
      this._post({ type: 'setMicSource', source });
    } else {
      this._localBbRuntime.setMicSource(source);
    }
  }

  writeHostLcdText(line0 = '', line1 = '') {
    if (this.isWorkerActive) {
      this._post({ type: 'writeHostLcdText', line0: String(line0 ?? ''), line1: String(line1 ?? '') });
      return true;
    }
    const ok = this._localBbRuntime.writeHostLcdText(line0, line1);
    this._lastBreadboardTelemetry = this._localBbRuntime.getTelemetry();
    return ok;
  }

  pushExternalMicSamples(samples, sampleRate = 48000, mode = null) {
    if (!samples || samples.length === 0) return;

    if (this.isWorkerActive) {
      // Copy into an owned Float32Array and transfer its ArrayBuffer zero-copy to Worker
      const copy = new Float32Array(samples.length);
      copy.set(samples);
      this._post(
        { type: 'pushExternalMicSamples', samples: copy, sampleRate, mode },
        [copy.buffer]
      );
      return;
    }

    this._localBbRuntime.pushExternalMicSamples(samples, mode);
  }

  getSpeakerBufferedCount() {
    if (this.isWorkerActive) {
      return this._spkRingCount;
    }
    return this._localBbRuntime?.getTelemetry?.().spkBufferedSamples ?? 0;
  }

  getBreadboardTelemetry() {
    if (!this.isWorkerActive && this._localBbRuntime) {
      this._lastBreadboardTelemetry = this._localBbRuntime.getTelemetry();
    }
    return this._lastBreadboardTelemetry;
  }

  popSpeakerAudioBuffer(maxSamples = 2048) {
    if (!this.isWorkerActive && this._localBbRuntime) {
      return this._localBbRuntime.popSpeakerAudioBuffer(maxSamples);
    }

    const n = Math.min(this._spkRingCount, Math.max(0, maxSamples | 0));
    const out = new Float32Array(n);
    if (n === 0) return out;

    const ring = this._spkRing;
    let r = this._spkRingRead;
    for (let i = 0; i < n; i++) {
      out[i] = ring[r];
      r = (r + 1) & SPK_CLIENT_RING_MASK;
    }
    this._spkRingRead = r;
    this._spkRingCount -= n;
    return out;
  }

  /* ========================================================================
   * Cleanup & Teardown
   * ====================================================================== */

  terminate() {
    this._destroyed = true;
    this.running = false;
    this.measuredHz = 0;

    if (this._worker) {
      try {
        this._worker.onmessage = null;
        this._worker.onerror = null;
        this._worker.terminate?.();
      } catch {
        /* ignore teardown errors */
      }
      this._worker = null;
    }

    this.isWorkerActive = false;
    this._snapshotListeners.clear();
    this._compiledListeners.clear();
    this._errorListeners.clear();
    this._spkListeners.clear();
    this._clearSpeakerRing();
    this._userPmodCycleCallback = null;
  }

  destroy() {
    this.terminate();
  }
}
