/**
 * WEBverilog.FPGA — Dedicated ES Module Web Worker for Cycle-Exact FPGA + Breadboard Simulation
 * File: public/js/core/fpga-sim-worker.js
 * Patch v2025.10.0
 *
 * Offloads both `Basys3JitSimulator` and `BreadboardDeviceRuntime` (INMP441 I2S Mic,
 * MAX98357A Class-D Amp, 8Ω Speaker PCM, PCF8574 LCD1602 I2C) off the Browser Main Thread
 * so the UI stays locked at 60–144 FPS (<0.5 ms/frame main-thread overhead).
 *
 * Universal ES Module:
 *  - Auto-binds `self.onmessage` when loaded as a Browser ES Module Web Worker.
 *  - Exports `createFpgaWorkerController(postMessageFn)` for headless Node.js ESM verification.
 */

import { Basys3JitSimulator } from './jit-sim-engine.js';
import { BreadboardCircuit, BreadboardDeviceRuntime } from '../hardware/breadboard-engine.js';

const TICK_PERIOD_MS = 16;
const NORMAL_COMPUTE_BUDGET_MS = 12;
const ECO_COMPUTE_BUDGET_MS = 6;
const NORMAL_SNAPSHOT_INTERVAL_MS = 25; // ~30–40 Hz
const ECO_SNAPSHOT_INTERVAL_MS = 75;    // ~13 Hz
const VIO_XADC_INTERVAL_MS = 200;       // ~5 Hz
const MAX_SPEAKER_POP_SAMPLES = 4096;
const MAX_PENDING_UART_TRANSITIONS = 65536;
const MAX_PENDING_VGA_SAMPLES = 450000;
const MAX_PENDING_ILA_SAMPLES = 64;

const SPEED_PRESET_HZ = Object.freeze({
  max_rt: null,
  '10mhz': 10_000_000,
  '1mhz': 1_000_000,
  fast_1mhz: 1_000_000,
  '100khz': 100_000,
  med_100khz: 100_000,
  '10khz': 10_000,
  '1khz': 1_000,
  slow_1khz: 1_000,
  '100hz': 100,
  '10hz': 10,
  '1hz': 1,
});

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function resolveSpeedHz(preset, explicitHz) {
  if (explicitHz === null) return null;
  if (typeof explicitHz === 'number' && Number.isFinite(explicitHz) && explicitHz > 0) {
    return explicitHz;
  }
  const key = String(preset || 'max_rt').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(SPEED_PRESET_HZ, key)) {
    return SPEED_PRESET_HZ[key];
  }
  return null;
}

function concatUint32Chunks(chunks, totalLen) {
  if (!chunks || chunks.length === 0 || totalLen <= 0) return null;
  if (chunks.length === 1) {
    const single = chunks[0];
    // Ensure tight owned buffer if subarray is only a slice of a much larger buffer
    if (single.byteOffset === 0 && single.buffer.byteLength === single.byteLength) {
      return single;
    }
    return new Uint32Array(single);
  }
  const merged = new Uint32Array(totalLen);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

function collectTransferables(speakerPcm, snapshot) {
  const seen = new Set();
  const list = [];
  const addBuf = (typedArr) => {
    if (typedArr && ArrayBuffer.isView(typedArr) && typedArr.buffer instanceof ArrayBuffer) {
      if (typedArr.buffer.byteLength > 0 && !seen.has(typedArr.buffer)) {
        seen.add(typedArr.buffer);
        list.push(typedArr.buffer);
      }
    }
  };
  addBuf(speakerPcm);
  if (snapshot && snapshot.vgaSamples) {
    addBuf(snapshot.vgaSamples);
  }
  return list;
}

/**
 * Creates a self-contained FPGA + Breadboard Worker controller.
 * Used automatically by the Worker global scope and directly by Node.js ESM tests.
 *
 * @param {(msg: object, transfer?: Transferable[]) => void} postMessageFn
 */
export function createFpgaWorkerController(postMessageFn) {
  const sim = new Basys3JitSimulator();
  const bbCircuit = new BreadboardCircuit();
  const bbRuntime = new BreadboardDeviceRuntime(bbCircuit);

  let breadboardEnabled = false;
  let running = false;
  let speedPreset = 'max_rt';
  let targetHz = null;
  let ecoMode = false;

  // Adaptive loop & rate measurement state
  let loopTimerId = null;
  let yieldPending = false;
  let yieldBurstCount = 0;
  let yieldChannel = null;
  if (typeof MessageChannel !== 'undefined') {
    yieldChannel = new MessageChannel();
    yieldChannel.port1.onmessage = () => {
      yieldPending = false;
      tick();
    };
    yieldChannel.port1.unref?.();
    yieldChannel.port2.unref?.();
  }
  let adaptiveBatchCycles = 1_500;
  let estimatedCyclesPerMs = 4_000;
  let fractionalCycleCarry = 0;
  let lastTickMs = 0;
  let measuredHz = 0;
  let rateAccumCycles = 0;
  let rateAccumMs = 0;

  // Snapshot streaming & throttling state
  let lastSnapshotPostMs = 0;
  let lastVioXadcPostMs = 0;
  let latestSnapshot = null;
  let hasUnpostedProgress = false;

  // Lossless accumulation across ticks between snapshot posts
  let pendingUartTx = [];
  let pendingVgaChunks = [];
  let pendingVgaLength = 0;
  let pendingIlaSamples = [];

  sim.setPmodCycleCallback((masks, setBit, cycle) => {
    if (breadboardEnabled) {
      bbRuntime.onPmodEdge(masks, setBit, cycle);
    }
  });

  function clearAccumulators() {
    pendingUartTx = [];
    pendingVgaChunks = [];
    pendingVgaLength = 0;
    pendingIlaSamples = [];
    latestSnapshot = null;
    hasUnpostedProgress = false;
  }

  function accumulateStepSnapshot(snap) {
    if (!snap) return;
    latestSnapshot = snap;
    hasUnpostedProgress = true;

    if (Array.isArray(snap.uartTxTransitions) && snap.uartTxTransitions.length > 0) {
      if (pendingUartTx.length < MAX_PENDING_UART_TRANSITIONS) {
        const remaining = MAX_PENDING_UART_TRANSITIONS - pendingUartTx.length;
        const src = snap.uartTxTransitions;
        const count = Math.min(src.length, remaining);
        for (let i = 0; i < count; i++) {
          pendingUartTx.push(src[i]);
        }
      }
    }

    if (snap.vgaSamples && snap.vgaSamples.length > 0) {
      if (pendingVgaLength < MAX_PENDING_VGA_SAMPLES) {
        const remaining = MAX_PENDING_VGA_SAMPLES - pendingVgaLength;
        const chunk = snap.vgaSamples.length > remaining
          ? snap.vgaSamples.subarray(0, remaining)
          : snap.vgaSamples;
        pendingVgaChunks.push(chunk);
        pendingVgaLength += chunk.length;
      }
    }

    if (Array.isArray(snap.ilaSamples) && snap.ilaSamples.length > 0) {
      for (let i = 0; i < snap.ilaSamples.length; i++) {
        pendingIlaSamples.push(snap.ilaSamples[i]);
      }
      if (pendingIlaSamples.length > MAX_PENDING_ILA_SAMPLES) {
        pendingIlaSamples = pendingIlaSamples.slice(-MAX_PENDING_ILA_SAMPLES);
      }
    }
  }

  function emitSnapshot({ force = false, includeVioXadc = false, baseSnapshot = null } = {}) {
    const now = nowMs();
    const minInterval = ecoMode ? ECO_SNAPSHOT_INTERVAL_MS : NORMAL_SNAPSHOT_INTERVAL_MS;
    if (!force && (now - lastSnapshotPostMs) < minInterval) {
      return false;
    }

    const rawSnap = baseSnapshot || latestSnapshot || (sim.compiled ? sim.stepCycles(0) : sim.peekSnapshot());
    const mergedVga = pendingVgaLength > 0
      ? concatUint32Chunks(pendingVgaChunks, pendingVgaLength)
      : (rawSnap.vgaSamples && rawSnap.vgaSamples.length > 0 ? new Uint32Array(rawSnap.vgaSamples) : null);

    const uartOut = pendingUartTx.length > 0
      ? pendingUartTx
      : (Array.isArray(rawSnap.uartTxTransitions) ? rawSnap.uartTxTransitions : []);

    const ilaOut = pendingIlaSamples.length > 0
      ? pendingIlaSamples
      : (rawSnap.ilaSamples || null);

    const snapshot = {
      ...rawSnap,
      vgaSamples: mergedVga,
      uartTxTransitions: uartOut,
      ilaSamples: ilaOut,
    };

    // Reset pending buffers now that they are being flushed
    pendingUartTx = [];
    pendingVgaChunks = [];
    pendingVgaLength = 0;
    pendingIlaSamples = [];
    latestSnapshot = null;
    hasUnpostedProgress = false;

    const poppedAudio = bbRuntime.popSpeakerAudioBuffer(MAX_SPEAKER_POP_SAMPLES);
    const speakerPcm = poppedAudio && poppedAudio.length > 0 ? poppedAudio : null;
    const breadboardTelemetry = bbRuntime.getTelemetry();

    const shouldSendVioXadc = includeVioXadc || (now - lastVioXadcPostMs) >= VIO_XADC_INTERVAL_MS;
    let vioProbes = null;
    let xadcState = null;
    if (shouldSendVioXadc) {
      vioProbes = sim.compiled ? sim.getVioProbes() : [];
      xadcState = sim.getXadcState();
      lastVioXadcPostMs = now;
    }

    const transferables = collectTransferables(speakerPcm, snapshot);
    lastSnapshotPostMs = now;

    postMessageFn(
      {
        type: 'snapshot',
        snapshot,
        measuredHz,
        breadboardTelemetry,
        speakerPcm,
        vioProbes,
        xadcState,
      },
      transferables
    );
    return true;
  }

  function stopLoop() {
    running = false;
    yieldPending = false;
    if (loopTimerId !== null) {
      clearTimeout(loopTimerId);
      loopTimerId = null;
    }
    measuredHz = 0;
    rateAccumCycles = 0;
    rateAccumMs = 0;
  }

  function scheduleNextTick(delayMs) {
    if (!running) return;
    if (loopTimerId !== null) {
      clearTimeout(loopTimerId);
      loopTimerId = null;
    }
    if (delayMs <= 0 && yieldChannel) {
      if (!yieldPending) {
        yieldPending = true;
        yieldChannel.port2.postMessage(0);
      }
      return;
    }
    loopTimerId = setTimeout(tick, delayMs);
  }

  function tick() {
    loopTimerId = null;
    if (!running) return;

    try {
      const tickStart = nowMs();
      const realDtMs = lastTickMs > 0 ? Math.max(1, tickStart - lastTickMs) : TICK_PERIOD_MS;
      const dtMs = Math.min(200, realDtMs);
      lastTickMs = tickStart;

      if (!sim.compiled) {
        scheduleNextTick(TICK_PERIOD_MS);
        return;
      }

      const budgetMs = ecoMode ? ECO_COMPUTE_BUDGET_MS : NORMAL_COMPUTE_BUDGET_MS;
      let cyclesExecuted = 0;

      if (targetHz === null) {
        // Max Real-Time adaptive mode: target ~10-12 ms (6 ms in eco) per 16 ms tick
        const batch = Math.max(64, Math.min(2_000_000, Math.floor(adaptiveBatchCycles)));
        const snap = sim.stepCycles(batch);
        accumulateStepSnapshot(snap);
        cyclesExecuted = batch;

        const computeMs = Math.max(0.15, nowMs() - tickStart);
        const instRate = batch / computeMs;
        estimatedCyclesPerMs = estimatedCyclesPerMs * 0.75 + instRate * 0.25;

        // Smoothly converge batch size toward compute budget without wild oscillation
        const ratio = budgetMs / computeMs;
        const clampedRatio = Math.max(0.45, Math.min(1.65, ratio));
        adaptiveBatchCycles = Math.max(
          64,
          Math.min(2_000_000, Math.round(adaptiveBatchCycles * (0.65 + 0.35 * clampedRatio)))
        );
      } else {
        // Fixed frequency mode (1 Hz .. 10 MHz)
        const desiredExact = (targetHz * dtMs) / 1000 + fractionalCycleCarry;
        let cyclesToRun = Math.floor(desiredExact);
        fractionalCycleCarry = desiredExact - cyclesToRun;

        // Guard against falling behind / freezing worker event loop on high presets
        const maxBudgetCycles = Math.max(256, Math.round(estimatedCyclesPerMs * budgetMs));
        if (cyclesToRun > maxBudgetCycles) {
          cyclesToRun = maxBudgetCycles;
          fractionalCycleCarry = 0;
        }

        if (cyclesToRun > 0) {
          const snap = sim.stepCycles(cyclesToRun);
          accumulateStepSnapshot(snap);
          cyclesExecuted = cyclesToRun;

          const computeMs = Math.max(0.05, nowMs() - tickStart);
          if (cyclesToRun >= 1000 && computeMs >= 0.5) {
            estimatedCyclesPerMs = estimatedCyclesPerMs * 0.8 + (cyclesToRun / computeMs) * 0.2;
          }
        }
      }

      // Smooth EMA measuredHz using unclamped real wall-clock elapsed ms
      rateAccumCycles += cyclesExecuted;
      rateAccumMs += realDtMs;
      if (rateAccumMs >= 100) {
        const instHz = (rateAccumCycles * 1000) / rateAccumMs;
        measuredHz = measuredHz > 0 ? (measuredHz * 0.65 + instHz * 0.35) : instHz;
        rateAccumCycles = 0;
        rateAccumMs = 0;
      }

      // Stream snapshot back at ~30-40 Hz (or ~13 Hz in ecoMode)
      if (hasUnpostedProgress) {
        emitSnapshot({ force: false, includeVioXadc: false });
      }

      const elapsedComputeMs = nowMs() - tickStart;
      // In Max Real-Time non-Eco mode, burst 3 zero-delay MessageChannel ticks (~36 ms) then yield
      // once via setTimeout(0) so incoming postMessage & timers never starve while keeping ~85-95% throughput.
      if (!ecoMode && targetHz === null) {
        yieldBurstCount++;
        if (yieldBurstCount >= 8) {
          yieldBurstCount = 0;
          scheduleNextTick(1);
        } else {
          scheduleNextTick(0);
        }
      } else {
        yieldBurstCount = 0;
        const minIdleMs = ecoMode ? 8 : 4;
        const delay = Math.max(minIdleMs, Math.min(TICK_PERIOD_MS, Math.round(TICK_PERIOD_MS - elapsedComputeMs)));
        scheduleNextTick(delay);
      }
    } catch (err) {
      stopLoop();
      postMessageFn({
        type: 'error',
        message: err && err.message ? err.message : String(err),
      });
    }
  }

  function handleMessage(ev) {
    try {
      const data = ev && typeof ev === 'object' && 'data' in ev ? ev.data : ev;
      if (!data || typeof data !== 'object') return;

      switch (data.type) {
        case 'compile': {
          clearAccumulators();
          adaptiveBatchCycles = 1_500;
          fractionalCycleCarry = 0;
          measuredHz = 0;
          rateAccumCycles = 0;
          rateAccumMs = 0;
          lastVioXadcPostMs = 0;
          lastSnapshotPostMs = 0;

          const info = sim.compile(data.simJson, data.topModule ?? null, data.pinAssignments ?? {});
          bbRuntime.reset();

          const snapshot = sim.stepCycles(0);
          const vioProbes = sim.getVioProbes();
          const xadcState = sim.getXadcState();
          const breadboardTelemetry = bbRuntime.getTelemetry();
          const probes = sim.listProbes();
          lastVioXadcPostMs = nowMs();
          lastSnapshotPostMs = lastVioXadcPostMs;

          postMessageFn({
            type: 'compiled',
            ok: true,
            topModule: sim.topModule,
            info,
            cellCount: (info?.numCombCells || 0) + (info?.numFfCells || 0),
            hasPmod: Boolean(sim.hasPmod),
            probes,
            vioProbes,
            xadcState,
            breadboardTelemetry,
            snapshot,
          });
          break;
        }

        case 'start': {
          if (data.speedPreset !== undefined || data.hz !== undefined) {
            if (data.speedPreset !== undefined) speedPreset = String(data.speedPreset);
            targetHz = resolveSpeedHz(speedPreset, data.hz);
          }
          if (data.turboMode !== undefined) {
            sim.setTurboMode(Boolean(data.turboMode), data.prescaleFactor ?? 1000);
          }
          if (data.ecoMode !== undefined) {
            ecoMode = Boolean(data.ecoMode);
          }
          if (!running) {
            running = true;
            lastTickMs = nowMs();
            fractionalCycleCarry = 0;
            rateAccumCycles = 0;
            rateAccumMs = 0;
            scheduleNextTick(0);
          }
          break;
        }

        case 'pause': {
          const hadProgress = hasUnpostedProgress;
          stopLoop();
          if (hadProgress && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: true });
          }
          break;
        }

        case 'step': {
          const count = Math.max(0, Math.floor(Number(data.count ?? 1) || 0));
          const snap = sim.stepCycles(count, data.options || {});
          accumulateStepSnapshot(snap);
          emitSnapshot({ force: true, includeVioXadc: true });
          break;
        }

        case 'reset': {
          clearAccumulators();
          adaptiveBatchCycles = 1_500;
          fractionalCycleCarry = 0;
          measuredHz = 0;
          rateAccumCycles = 0;
          rateAccumMs = 0;
          sim.reset();
          bbRuntime.reset();
          const snap = sim.stepCycles(0);
          emitSnapshot({ force: true, includeVioXadc: true, baseSnapshot: snap });
          break;
        }

        case 'setSpeedPreset': {
          if (data.speedPreset !== undefined) {
            speedPreset = String(data.speedPreset);
          }
          targetHz = resolveSpeedHz(speedPreset, data.hz);
          fractionalCycleCarry = 0;
          break;
        }

        case 'setTurboMode': {
          sim.setTurboMode(Boolean(data.enabled), data.prescaleFactor ?? 1000);
          break;
        }

        case 'setEcoMode': {
          ecoMode = Boolean(data.enabled);
          break;
        }

        case 'setSwitch': {
          sim.setSwitch(data.index, data.on);
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: false, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'setSwitchesWord': {
          sim.setSwitchesWord(data.uint16);
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: false, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'setButton': {
          sim.setButton(data.name ?? data.nameOrIndex, data.pressed, data.opts || data.options || {});
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: false, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'setPmodInput': {
          sim.setPmodInput(data.header, data.bit ?? data.bitIndex, data.val);
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: false, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'setPmodInputMask': {
          sim.setPmodInputMask(data.header, data.mask);
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: false, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'sendPs2Scancode': {
          sim.sendPs2Scancode(data.byteVal, data.halfBitCycles);
          break;
        }

        case 'setXadcVoltage': {
          sim.setXadcVoltage(data.channelIdx, data.volts);
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: true, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'setVioProbeValue': {
          sim.setVioProbeValue(data.signalName, data.intVal);
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: true, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'setWatchedProbes': {
          sim.setWatchedProbes(data.names ?? data.signalNames ?? []);
          break;
        }

        case 'enqueueUartRxBytes': {
          sim.enqueueUartRxBytes(data.bytes ?? data.bytesOrStr, data.baudRate, data.clockHz);
          break;
        }

        case 'setPort': {
          sim.setPort(data.name, data.value);
          if (!running && sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: false, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'peekSnapshot': {
          if (sim.compiled) {
            emitSnapshot({ force: true, includeVioXadc: false, baseSnapshot: sim.stepCycles(0) });
          }
          break;
        }

        case 'syncBreadboard': {
          bbCircuit.deserialize(data.state);
          bbRuntime.refreshCircuit();
          breadboardEnabled = data.enabled !== undefined ? Boolean(data.enabled) : true;
          postMessageFn({
            type: 'breadboardTelemetry',
            breadboardTelemetry: bbRuntime.getTelemetry(),
          });
          break;
        }

        case 'setMicSource': {
          bbRuntime.setMicSource(data.source);
          break;
        }

        case 'pushExternalMicSamples': {
          const mode = (data.mode === 'live_mic' || data.mode === 'custom_pcm') ? data.mode : null;
          bbRuntime.pushExternalMicSamples(data.samples, mode);
          if (mode === 'custom_pcm') {
            emitSnapshot({ force: true, includeVioXadc: false });
          }
          break;
        }

        case 'setBreadboardEnabled': {
          breadboardEnabled = Boolean(data.enabled);
          break;
        }

        case 'writeHostLcdText': {
          bbRuntime.writeHostLcdText(data.line0 || '', data.line1 || '');
          postMessageFn({
            type: 'breadboardTelemetry',
            breadboardTelemetry: bbRuntime.getTelemetry(),
          });
          break;
        }

        default:
          break;
      }
    } catch (err) {
      postMessageFn({
        type: 'error',
        message: err && err.message ? err.message : String(err),
      });
    }
  }

  return {
    handleMessage,
    stopLoop,
    sim,
    bbCircuit,
    bbRuntime,
  };
}

// Auto-wire when executed inside a Browser Dedicated ES Module Web Worker
if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  const controller = createFpgaWorkerController((msg, transfer) => {
    if (transfer && transfer.length > 0) {
      self.postMessage(msg, transfer);
    } else {
      self.postMessage(msg);
    }
  });
  self.onmessage = controller.handleMessage;
}
