/**
 * WEBverilog.FPGA — Icarus Verilog WebAssembly Simulation Web Worker
 * File: public/js/core/iverilog-worker.js
 *
 * Runs `ivlpp.wasm` -> `ivl.wasm` -> `vvp.wasm` off the main UI thread so
 * heavy simulations or infinite testbench loops never freeze the browser
 * and can be cleanly terminated via `worker.terminate()`.
 */

import { runIcarusWasmDirect } from './iverilog-sim.js';

self.onmessage = async (event) => {
  const msg = event?.data;
  if (!msg || msg.type !== 'run') return;

  try {
    const result = await runIcarusWasmDirect({
      files: msg.files || [],
      simTop: msg.simTop || '',
      maxTimeNs: msg.maxTimeNs,
      onProgress: (ev) => {
        self.postMessage({
          type: 'progress',
          stage: ev?.stage || 'simulate',
          engine: 'iverilog-wasm',
          message: ev?.message || ''
        });
      }
    });

    self.postMessage({
      type: 'result',
      result
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      error: err?.message || String(err),
      wasmLoadFailed: Boolean(err?.wasmLoadFailed)
    });
  }
};
