/* ============================================================================
 * WEBverilog.FPGA — Dedicated Web Worker for @yowasp/yosys WASM Execution
 * Prevents main-thread UI freezes during the 79 MB WASM download & synthesis.
 * ============================================================================ */

const YOSYS_CDN_URL = 'https://cdn.jsdelivr.net/npm/@yowasp/yosys@0.71.188-dev.1267/gen/bundle.js';
let _yosysModPromise = null;

async function loadYosysInWorker(localBundleUrl) {
  if (_yosysModPromise) return _yosysModPromise;
  _yosysModPromise = (async () => {
    try {
      return await import(/* @vite-ignore */ localBundleUrl);
    } catch (localErr) {
      try {
        return await import(/* @vite-ignore */ YOSYS_CDN_URL);
      } catch (cdnErr) {
        throw new Error(
          `Unable to load @yowasp/yosys WASM bundle (local: ${localErr?.message || localErr}; CDN: ${cdnErr?.message || cdnErr})`
        );
      }
    }
  })().catch((err) => {
    _yosysModPromise = null;
    throw err;
  });
  return _yosysModPromise;
}

self.onmessage = async (event) => {
  const { id, script, filesTree, localBundleUrl } = event.data || {};
  const decoder = new TextDecoder('utf-8');
  let stdoutText = '';
  let stderrText = '';

  try {
    if (typeof WebAssembly === 'undefined' || typeof WebAssembly.Suspending !== 'function') {
      throw new Error(
        'Trình duyệt hiện tại chưa hỗ trợ WebAssembly JSPI (cần Chrome/Edge >= 137). ' +
        'Hãy cập nhật Chrome/Edge hoặc mở bản GitHub Codespaces / 1_CLICK_VIVADO_WEB.bat (chạy Yosys phía server, hỗ trợ mọi trình duyệt).'
      );
    }

    self.postMessage({ id, type: 'progress', stage: 'load', message: 'Loading @yowasp/yosys WASM engine...' });
    const mod = await loadYosysInWorker(localBundleUrl);
    const runYosys = mod.runYosys || mod.default?.runYosys;
    if (typeof runYosys !== 'function') {
      throw new Error('@yowasp/yosys bundle does not export runYosys().');
    }

    let lastPct = -1;
    const onStream = (isErr) => (bytes) => {
      if (!bytes) return;
      const chunk = typeof bytes === 'string' ? bytes : decoder.decode(bytes, { stream: true });
      if (isErr) stderrText += chunk;
      else stdoutText += chunk;
      for (const line of chunk.split(/\r?\n/)) {
        const t = line.trim();
        if (/^(\d+\.|Executing|Warning:|ERROR:|Latest arrival|Longest topological)/i.test(t)) {
          self.postMessage({ id, type: 'progress', stage: 'yosys', message: t });
        }
      }
    };

    const outputFiles = await runYosys(['-p', script], filesTree, {
      stdout: onStream(false),
      stderr: onStream(true),
      fetchProgress: (ev) => {
        if (!ev || !ev.totalLength) return;
        const pct = Math.min(100, Math.floor((ev.doneLength / ev.totalLength) * 100));
        if (pct !== lastPct && (pct % 5 === 0 || pct === 100)) {
          lastPct = pct;
          const mbDone = (ev.doneLength / (1024 * 1024)).toFixed(1);
          const mbTot = (ev.totalLength / (1024 * 1024)).toFixed(1);
          self.postMessage({
            id,
            type: 'progress',
            stage: 'fetch',
            percent: pct,
            message: `Downloading Yosys Artix-7 WASM: ${pct}% (${mbDone} / ${mbTot} MB)...`,
          });
        }
      },
    });

    self.postMessage({
      id,
      type: 'done',
      ok: true,
      exitCode: 0,
      stdout: stdoutText,
      stderr: stderrText,
      outputFiles: outputFiles || {},
    });
  } catch (err) {
    const isExit = err && (typeof err.code === 'number' || err.name === 'Exit');
    self.postMessage({
      id,
      type: 'done',
      ok: false,
      exitCode: isExit ? (err.code || 1) : 1,
      stdout: stdoutText,
      stderr: stderrText || String(err?.message || err),
      outputFiles: (err && err.files) || {},
      error: String(err?.message || err),
    });
  }
};
