/* ============================================================================
 * WEBverilog.FPGA — Self-Hosted Surfer WASM Waveform Viewer Bridge
 * File: public/js/ui/surfer-waveform-viewer.js
 * Embeds the local self-hosted Surfer WASM viewer (public/vendor/surfer/)
 * with lazy WASM loading, same-origin VCD Blob URL transport, theme sync,
 * and automatic WebGL2 capability detection & fallback hooks.
 * ============================================================================ */

const STYLE_ELEMENT_ID = 'surfer-waveform-viewer-styles';
const LOAD_GUARD_TIMEOUT_MS = 25000;
const BLOB_REVOKE_DELAY_MS = 5000;

/**
 * Safely tests whether WebGL2 is available in the current runtime.
 * Never throws in headless, SSR, or Node environments.
 * @returns {boolean}
 */
export function detectWebGL2Support() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    try {
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    } catch (_) {
      // Ignore context cleanup errors
    }
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Sanitizes a VCD scope identifier for safe use inside Surfer startup commands.
 * @param {string} scopeName
 * @returns {string}
 */
function sanitizeScopeName(scopeName) {
  if (typeof scopeName !== 'string') return '';
  return scopeName.trim().replace(/[^a-zA-Z0-9_.$[\]]/g, '');
}

/**
 * Extracts top-level scope names from VCD header definitions.
 * @param {string} vcdText
 * @returns {{ topScope: string, scopes: string[] }}
 */
function parseScopesFromVcd(vcdText) {
  if (typeof vcdText !== 'string' || !vcdText) {
    return { topScope: '', scopes: [] };
  }

  const endDefIdx = vcdText.indexOf('$enddefinitions');
  const header = endDefIdx !== -1 ? vcdText.slice(0, endDefIdx) : vcdText.slice(0, 32768);

  const tokenRe = /\$(scope|upscope)\b([^$]*)\$end/gi;
  const topLevelScopes = [];
  let depth = 0;
  let match;

  while ((match = tokenRe.exec(header)) !== null) {
    const keyword = match[1].toLowerCase();
    if (keyword === 'scope') {
      const parts = match[2].trim().split(/\s+/).filter(Boolean);
      // Format: $scope <scope_type> <scope_identifier> $end
      const rawName = parts.length >= 2 ? parts[1] : (parts[0] || '');
      const cleanName = sanitizeScopeName(rawName);
      if (depth === 0 && cleanName && !topLevelScopes.includes(cleanName)) {
        topLevelScopes.push(cleanName);
      }
      depth += 1;
    } else if (keyword === 'upscope') {
      depth = Math.max(0, depth - 1);
    }
  }

  return {
    topScope: topLevelScopes[0] || '',
    scopes: topLevelScopes
  };
}

/**
 * Injects minimal, Vivado-themed scoped styles once per document.
 */
function ensureViewerStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .surfer-viewer-root {
      position: relative;
      width: 100%;
      height: 100%;
      min-height: 180px;
      overflow: hidden;
      background: var(--viv-bg-panel, #1b2027);
      color: var(--viv-text-primary, #e6edf5);
      font-family: var(--viv-font-sans, "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif);
    }

    .surfer-iframe-host {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      background: var(--viv-bg-panel, #1b2027);
    }

    .surfer-iframe-host.is-hidden {
      visibility: hidden;
      pointer-events: none;
    }

    .surfer-iframe {
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
      background: transparent;
    }

    .surfer-overlay {
      position: absolute;
      inset: 0;
      z-index: 5;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 24px;
      box-sizing: border-box;
      text-align: center;
      background: var(--viv-bg-panel, #1b2027);
      color: var(--viv-text-primary, #e6edf5);
      transition: opacity 0.2s ease;
    }

    .surfer-overlay.is-hidden {
      display: none;
    }

    .surfer-empty-icon {
      width: 40px;
      height: 40px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      border: 1px solid var(--viv-border, #343d4b);
      background: var(--viv-bg-panel-alt, #20262f);
      color: var(--viv-accent, #3b82f6);
      font-family: var(--viv-font-mono, monospace);
      font-size: 16px;
      font-weight: 700;
      letter-spacing: -0.04em;
    }

    .surfer-empty-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--viv-text-primary, #e6edf5);
      max-width: 420px;
    }

    .surfer-empty-sub {
      font-size: 12px;
      color: var(--viv-text-muted, #8695a8);
      max-width: 440px;
      line-height: 1.45;
    }

    .surfer-loading-bar-track {
      width: min(300px, 76%);
      height: 4px;
      border-radius: 999px;
      overflow: hidden;
      background: var(--viv-border-subtle, #28303c);
      border: 1px solid var(--viv-border, #343d4b);
    }

    .surfer-loading-bar-fill {
      width: 42%;
      height: 100%;
      border-radius: 999px;
      background: var(--viv-accent, #3b82f6);
      animation: surfer-progress-slide 1.25s ease-in-out infinite;
    }

    @keyframes surfer-progress-slide {
      0% {
        transform: translateX(-110%);
      }
      100% {
        transform: translateX(260%);
      }
    }

    .surfer-error-box {
      max-width: 480px;
      width: 100%;
      padding: 16px 18px;
      border-radius: 6px;
      border: 1px solid var(--viv-border, #343d4b);
      background: var(--viv-bg-panel-alt, #20262f);
      text-align: left;
    }

    .surfer-error-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--viv-red-err, #f87171);
      margin-bottom: 6px;
    }

    .surfer-error-detail {
      font-family: var(--viv-font-mono, monospace);
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--viv-text-secondary, #b2becd);
      background: var(--viv-bg-input, #14181e);
      border: 1px solid var(--viv-border-subtle, #28303c);
      border-radius: 4px;
      padding: 8px 10px;
      margin: 0 0 12px 0;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 140px;
      overflow: auto;
    }

    .surfer-action-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: flex-end;
    }

    .surfer-btn {
      appearance: none;
      border: 1px solid var(--viv-border-strong, #455163);
      background: var(--viv-bg-toolbar, #222831);
      color: var(--viv-text-primary, #e6edf5);
      border-radius: 4px;
      padding: 5px 11px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .surfer-btn:hover {
      border-color: var(--viv-accent, #3b82f6);
    }

    .surfer-btn-primary {
      background: var(--viv-accent, #3b82f6);
      border-color: var(--viv-accent, #3b82f6);
      color: #ffffff;
    }

    .surfer-btn-primary:hover {
      filter: brightness(1.08);
    }
  `;
  document.head.appendChild(style);
}

/**
 * Self-hosted Surfer WASM waveform viewer controller.
 */
export class SurferWaveformViewer {
  /**
   * @param {HTMLElement} containerEl
   * @param {Object} [options]
   * @param {string} [options.surferUrl='vendor/surfer/index.html']
   * @param {boolean} [options.isDark=true]
   * @param {Function|null} [options.onReady=null]
   * @param {Function|null} [options.onError=null]
   * @param {Function|null} [options.onFallbackRequested=null]
   */
  constructor(
    containerEl,
    {
      surferUrl = 'vendor/surfer/index.html',
      isDark = true,
      onReady = null,
      onError = null,
      onFallbackRequested = null
    } = {}
  ) {
    this.container = containerEl || null;
    this.surferUrl = surferUrl;
    this.isDark = Boolean(isDark);
    this.onReady = typeof onReady === 'function' ? onReady : null;
    this.onError = typeof onError === 'function' ? onError : null;
    this.onFallbackRequested = typeof onFallbackRequested === 'function' ? onFallbackRequested : null;

    this.iframe = null;
    this.isMounted = false;
    this.isReady = false;
    this.lastVcdText = '';
    this.lastFilename = 'simulation.vcd';
    this.lastTopScope = '';
    this.lastScopes = [];

    this._blobUrl = null;
    this._revokeTimers = new Set();
    this._pendingCommands = [];
    this._loadGuardTimer = null;
    this._webgl2Supported = detectWebGL2Support();
    this._destroyed = false;

    this._rootEl = null;
    this._iframeHostEl = null;
    this._emptyEl = null;
    this._loadingEl = null;
    this._loadingLabelEl = null;
    this._errorEl = null;
    this._errorDetailEl = null;

    this._handleWindowMessage = this._handleWindowMessage.bind(this);

    if (this.container && typeof document !== 'undefined') {
      ensureViewerStyles();
      this._buildShell();
      window.addEventListener('message', this._handleWindowMessage);
    }
  }

  /**
   * Returns whether WebGL2 is supported in this environment.
   * @returns {boolean}
   */
  isWebGL2Supported() {
    return Boolean(this._webgl2Supported);
  }

  /**
   * Lazily mounts the Surfer WASM iframe into the container.
   * Does not download surfer_bg.wasm until called explicitly or via loadVcd().
   * @param {Object} [options]
   * @param {string} [options.loadUrl='']
   * @param {string} [options.startupCommands='']
   * @param {boolean} [options.reload=false]
   * @returns {boolean}
   */
  ensureMounted({ loadUrl = '', startupCommands = '', reload = false } = {}) {
    if (this._destroyed || !this._iframeHostEl) return false;

    if (!this._webgl2Supported) {
      const msg = 'WebGL2 is unavailable in this browser/GPU context. Surfer WASM requires WebGL2.';
      this._showError(msg);
      if (this.onError) this.onError(msg);
      return false;
    }

    if (this.isMounted && this.iframe && !reload) {
      this._iframeHostEl.classList.remove('is-hidden');
      return true;
    }

    this._teardownIframe();

    const iframeUrl = this._buildSurferUrl({ loadUrl, startupCommands });
    const iframe = document.createElement('iframe');
    iframe.className = 'surfer-iframe';
    iframe.title = 'Surfer WASM Waveform Viewer';
    iframe.setAttribute('allow', 'clipboard-read; clipboard-write');
    iframe.src = iframeUrl;

    this.iframe = iframe;
    this.isMounted = true;
    this.isReady = false;

    this._hideEmpty();
    this._hideError();
    this._iframeHostEl.classList.remove('is-hidden');
    this._showLoading('Initializing Surfer WASM Waveform Engine…');

    iframe.addEventListener('load', () => {
      if (this._destroyed || this.iframe !== iframe || this.isReady) return;
      if (this._loadingLabelEl) {
        this._loadingLabelEl.textContent = 'Starting Surfer WebGL2 Renderer…';
      }
    });

    iframe.addEventListener('error', () => {
      if (this._destroyed || this.iframe !== iframe) return;
      const errMsg = `Failed to load Surfer WASM frame (${this.surferUrl}).`;
      this._clearLoadGuard();
      this._hideLoading();
      this._showError(errMsg);
      if (this.onError) this.onError(errMsg);
    });

    this._iframeHostEl.appendChild(iframe);
    this._startLoadGuard();
    return true;
  }

  /**
   * Loads VCD waveform text into the Surfer WASM viewer.
   * On first load, mounts the iframe with native ?load_url & ?startup_commands.
   * On subsequent loads, sends a zero-reload postMessage('LoadVcd') command.
   *
   * @param {string} vcdText
   * @param {Object} [options]
   * @param {string} [options.topScope='']
   * @param {string[]} [options.scopes=[]]
   * @param {string} [options.filename='simulation.vcd']
   * @param {boolean|null} [options.isDark=null]
   * @param {boolean} [options.reload=false]
   * @returns {boolean}
   */
  loadVcd(
    vcdText,
    {
      topScope = '',
      scopes = [],
      filename = 'simulation.vcd',
      isDark = null,
      reload = false
    } = {}
  ) {
    if (this._destroyed) return false;

    if (typeof vcdText !== 'string' || !vcdText.trim()) {
      this.clear();
      return false;
    }

    if (typeof isDark === 'boolean') {
      this.isDark = isDark;
      this._syncRootThemeAttr();
    }

    const parsed = parseScopesFromVcd(vcdText);
    const providedScopes = Array.isArray(scopes)
      ? scopes.map(sanitizeScopeName).filter(Boolean)
      : [];
    const resolvedTopScope =
      sanitizeScopeName(topScope) || providedScopes[0] || parsed.topScope || '';
    const resolvedScopes = providedScopes.length > 0 ? providedScopes : parsed.scopes;

    this.lastVcdText = vcdText;
    this.lastFilename = filename || 'simulation.vcd';
    this.lastTopScope = resolvedTopScope;
    this.lastScopes = resolvedScopes;

    if (!this._webgl2Supported) {
      const msg = 'WebGL2 is unavailable in this browser/GPU context. Surfer WASM requires WebGL2.';
      this._showError(msg);
      if (this.onError) this.onError(msg);
      return false;
    }

    this._hideEmpty();
    this._hideError();

    const themeName = this.isDark ? 'dark+' : 'light+';

    // First load (or explicit reload): mount iframe with same-origin Blob URL + startup_commands
    // so Surfer natively opens the VCD, adds all signals of topScope, and zooms to fit on first paint.
    if (!this.isMounted || !this.iframe || reload) {
      const blobUrl = this._createVcdBlobUrl(vcdText);
      const startupParts = [`theme_select ${themeName}`];
      if (resolvedTopScope) {
        startupParts.push(`scope_add_recursive ${resolvedTopScope}`);
      }
      startupParts.push('zoom_fit');
      const startupCommands = startupParts.join('; ');

      return this.ensureMounted({
        loadUrl: blobUrl,
        startupCommands,
        reload
      });
    }

    // Subsequent loads: reuse live Surfer WASM instance via postMessage
    this._iframeHostEl?.classList.remove('is-hidden');
    this._postCommand({
      command: 'LoadVcd',
      vcdText,
      filename: this.lastFilename,
      topScope: resolvedTopScope,
      scopes: resolvedScopes,
      theme: themeName
    });
    return true;
  }

  /**
   * Synchronizes Surfer theme ('dark+' or 'light+') with the IDE theme.
   * @param {boolean} isDark
   */
  setTheme(isDark) {
    this.isDark = Boolean(isDark);
    this._syncRootThemeAttr();
    if (this.isMounted && this.iframe) {
      this._postCommand({
        command: 'SetTheme',
        dark: this.isDark
      });
    }
  }

  /**
   * Zooms the active Surfer viewport to fit the full waveform timeline.
   */
  zoomToFit() {
    if (!this.isMounted || !this.iframe) return;
    this._postCommand({ command: 'ZoomToFit' });
  }

  /**
   * Toggles Surfer's built-in top menu bar.
   */
  toggleMenu() {
    if (!this.isMounted || !this.iframe) return;
    this._postCommand({ command: 'ToggleMenu' });
  }

  /**
   * Sends a raw surfer::Message JSON string or object to the Surfer iframe.
   * @param {string|object} message
   */
  injectMessage(message) {
    if (!this.isMounted || !this.iframe) return;
    this._postCommand({ command: 'InjectMessage', message });
  }

  /**
   * Triggers a browser download of the most recently loaded VCD file.
   * @param {string} [filename]
   * @returns {boolean}
   */
  downloadVcd(filename) {
    if (!this.lastVcdText || typeof document === 'undefined') return false;
    const outName = (filename || this.lastFilename || 'simulation.vcd').trim();
    const safeName = outName.toLowerCase().endsWith('.vcd') ? outName : `${outName}.vcd`;

    try {
      const blob = new Blob([this.lastVcdText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = safeName;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch (_) {
          // Ignore revocation errors
        }
      }, 2000);
      return true;
    } catch (err) {
      console.warn('[SurferWaveformViewer] Failed to download VCD:', err);
      return false;
    }
  }

  /**
   * Clears active VCD state and restores the empty state overlay.
   * Keeps the warmed WASM iframe intact so future simulations open immediately.
   */
  clear() {
    this.lastVcdText = '';
    this.lastTopScope = '';
    this.lastScopes = [];
    this._clearLoadGuard();
    this._hideLoading();
    this._hideError();
    if (this._iframeHostEl) {
      this._iframeHostEl.classList.add('is-hidden');
    }
    this._showEmpty();
  }

  /**
   * Triggers a safe layout refresh when the waveform container becomes visible or resizes.
   */
  resize() {
    if (this._destroyed || !this.iframe || !this.iframe.contentWindow) return;
    try {
      this.iframe.contentWindow.dispatchEvent(new Event('resize'));
    } catch (_) {
      // Ignore if iframe is detached or cross-origin
    }
  }

  /**
   * Tears down listeners, Blob URLs, timers, and DOM nodes.
   */
  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;

    this._clearLoadGuard();

    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this._handleWindowMessage);
    }

    for (const timerId of this._revokeTimers) {
      clearTimeout(timerId);
    }
    this._revokeTimers.clear();

    if (this._blobUrl) {
      try {
        URL.revokeObjectURL(this._blobUrl);
      } catch (_) {
        // Ignore cleanup errors
      }
      this._blobUrl = null;
    }

    this._pendingCommands = [];
    this._teardownIframe();

    if (this._rootEl && this._rootEl.parentNode) {
      this._rootEl.parentNode.removeChild(this._rootEl);
    }

    this._rootEl = null;
    this._iframeHostEl = null;
    this._emptyEl = null;
    this._loadingEl = null;
    this._loadingLabelEl = null;
    this._errorEl = null;
    this._errorDetailEl = null;
    this.lastVcdText = '';
  }

  // --------------------------------------------------------------------------
  // Internal Helpers
  // --------------------------------------------------------------------------

  _buildShell() {
    this.container.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'surfer-viewer-root';
    root.dataset.theme = this.isDark ? 'dark' : 'light';

    const iframeHost = document.createElement('div');
    iframeHost.className = 'surfer-iframe-host is-hidden';

    // Empty state overlay
    const emptyEl = document.createElement('div');
    emptyEl.className = 'surfer-overlay surfer-empty-state';
    emptyEl.innerHTML = `
      <div class="surfer-empty-icon" aria-hidden="true">~_~</div>
      <div class="surfer-empty-title">Run Simulation (Icarus Verilog) to capture VCD waveform in Surfer WASM</div>
      <div class="surfer-empty-sub">Self-hosted Surfer WebAssembly engine loads on demand after your first simulation run.</div>
    `;

    if (!this._webgl2Supported) {
      const warnNote = document.createElement('div');
      warnNote.className = 'surfer-empty-sub';
      warnNote.textContent = 'WebGL2 is not detected in this browser. You can switch to the built-in 2D Canvas waveform viewer.';
      emptyEl.appendChild(warnNote);

      if (this.onFallbackRequested) {
        const fallbackBtn = document.createElement('button');
        fallbackBtn.type = 'button';
        fallbackBtn.className = 'surfer-btn surfer-btn-primary';
        fallbackBtn.textContent = 'Switch to Built-in Canvas Viewer';
        fallbackBtn.addEventListener('click', () => {
          if (this.onFallbackRequested) this.onFallbackRequested('webgl2_unsupported');
        });
        emptyEl.appendChild(fallbackBtn);
      }
    }

    // Loading overlay
    const loadingEl = document.createElement('div');
    loadingEl.className = 'surfer-overlay surfer-loading-overlay is-hidden';
    loadingEl.setAttribute('role', 'status');
    loadingEl.setAttribute('aria-live', 'polite');

    const loadingLabel = document.createElement('div');
    loadingLabel.className = 'surfer-empty-title';
    loadingLabel.textContent = 'Initializing Surfer WASM Waveform Engine…';

    const track = document.createElement('div');
    track.className = 'surfer-loading-bar-track';
    const fill = document.createElement('div');
    fill.className = 'surfer-loading-bar-fill';
    track.appendChild(fill);

    const loadingSub = document.createElement('div');
    loadingSub.className = 'surfer-empty-sub';
    loadingSub.textContent = 'Loading local WebAssembly & WebGL2 waveform renderer (cached by browser after first run)';

    loadingEl.appendChild(loadingLabel);
    loadingEl.appendChild(track);
    loadingEl.appendChild(loadingSub);

    // Error overlay
    const errorEl = document.createElement('div');
    errorEl.className = 'surfer-overlay surfer-error-overlay is-hidden';
    errorEl.setAttribute('role', 'alert');

    const errorBox = document.createElement('div');
    errorBox.className = 'surfer-error-box';

    const errorTitle = document.createElement('div');
    errorTitle.className = 'surfer-error-title';
    errorTitle.textContent = 'Surfer WASM Waveform Viewer Unavailable';

    const errorDetail = document.createElement('pre');
    errorDetail.className = 'surfer-error-detail';

    const actions = document.createElement('div');
    actions.className = 'surfer-action-row';

    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'surfer-btn';
    retryBtn.textContent = 'Retry Surfer';
    retryBtn.addEventListener('click', () => {
      if (this.lastVcdText) {
        this.loadVcd(this.lastVcdText, {
          topScope: this.lastTopScope,
          scopes: this.lastScopes,
          filename: this.lastFilename,
          isDark: this.isDark,
          reload: true
        });
      } else {
        this.ensureMounted({ reload: true });
      }
    });
    actions.appendChild(retryBtn);

    if (this.onFallbackRequested) {
      const fallbackBtn = document.createElement('button');
      fallbackBtn.type = 'button';
      fallbackBtn.className = 'surfer-btn surfer-btn-primary';
      fallbackBtn.textContent = 'Use Built-in Canvas Viewer';
      fallbackBtn.addEventListener('click', () => {
        if (this.onFallbackRequested) this.onFallbackRequested('surfer_error');
      });
      actions.appendChild(fallbackBtn);
    }

    errorBox.appendChild(errorTitle);
    errorBox.appendChild(errorDetail);
    errorBox.appendChild(actions);
    errorEl.appendChild(errorBox);

    root.appendChild(iframeHost);
    root.appendChild(emptyEl);
    root.appendChild(loadingEl);
    root.appendChild(errorEl);
    this.container.appendChild(root);

    this._rootEl = root;
    this._iframeHostEl = iframeHost;
    this._emptyEl = emptyEl;
    this._loadingEl = loadingEl;
    this._loadingLabelEl = loadingLabel;
    this._errorEl = errorEl;
    this._errorDetailEl = errorDetail;
  }

  _buildSurferUrl({ loadUrl = '', startupCommands = '' } = {}) {
    const params = new URLSearchParams();
    params.set('theme', this.isDark ? 'dark' : 'light');
    if (loadUrl) params.set('load_url', loadUrl);
    if (startupCommands) params.set('startup_commands', startupCommands);

    const separator = this.surferUrl.includes('?') ? '&' : '?';
    return `${this.surferUrl}${separator}${params.toString()}`;
  }

  _createVcdBlobUrl(vcdText) {
    const prevUrl = this._blobUrl;
    const blob = new Blob([vcdText], { type: 'text/plain;charset=utf-8' });
    const nextUrl = URL.createObjectURL(blob);
    this._blobUrl = nextUrl;

    if (prevUrl) {
      const timerId = setTimeout(() => {
        this._revokeTimers.delete(timerId);
        try {
          URL.revokeObjectURL(prevUrl);
        } catch (_) {
          // Ignore revocation errors
        }
      }, BLOB_REVOKE_DELAY_MS);
      this._revokeTimers.add(timerId);
    }

    return nextUrl;
  }

  _postCommand(payload) {
    if (this._destroyed) return;
    if (this.isReady && this.iframe && this.iframe.contentWindow) {
      try {
        this.iframe.contentWindow.postMessage(payload, '*');
      } catch (err) {
        console.warn('[SurferWaveformViewer] postMessage failed:', err);
      }
      return;
    }
    this._pendingCommands.push(payload);
  }

  _flushPendingCommands() {
    if (!this.isReady || !this.iframe || !this.iframe.contentWindow) return;
    const queue = this._pendingCommands.splice(0, this._pendingCommands.length);
    for (const cmd of queue) {
      try {
        this.iframe.contentWindow.postMessage(cmd, '*');
      } catch (err) {
        console.warn('[SurferWaveformViewer] Queued postMessage failed:', err);
      }
    }
  }

  _handleWindowMessage(event) {
    if (this._destroyed || !this.iframe || event.source !== this.iframe.contentWindow) {
      return;
    }
    const data = event.data;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
      return;
    }

    if (data.type === 'surfer_ready') {
      this.isReady = true;
      this._clearLoadGuard();
      this._hideLoading();
      this._hideError();
      this._hideEmpty();
      this._iframeHostEl?.classList.remove('is-hidden');
      this._flushPendingCommands();
      if (this.onReady) {
        try {
          this.onReady();
        } catch (err) {
          console.warn('[SurferWaveformViewer] onReady callback error:', err);
        }
      }
      return;
    }

    if (data.type === 'surfer_error') {
      const msg = typeof data.message === 'string' && data.message
        ? data.message
        : 'Surfer WASM encountered an unexpected error.';
      this._clearLoadGuard();
      this._hideLoading();
      this._showError(msg);
      if (this.onError) {
        try {
          this.onError(msg);
        } catch (err) {
          console.warn('[SurferWaveformViewer] onError callback error:', err);
        }
      }
    }
  }

  _startLoadGuard() {
    this._clearLoadGuard();
    this._loadGuardTimer = setTimeout(() => {
      this._loadGuardTimer = null;
      if (this._destroyed || this.isReady) return;
      // Do not destroy the iframe if WASM is simply slow on a low-end device;
      // clear the overlay so the canvas remains visible and interactive.
      this._hideLoading();
    }, LOAD_GUARD_TIMEOUT_MS);
  }

  _clearLoadGuard() {
    if (this._loadGuardTimer !== null) {
      clearTimeout(this._loadGuardTimer);
      this._loadGuardTimer = null;
    }
  }

  _teardownIframe() {
    this._clearLoadGuard();
    if (this.iframe) {
      try {
        if (this.iframe.parentNode) {
          this.iframe.parentNode.removeChild(this.iframe);
        }
      } catch (_) {
        // Ignore DOM cleanup errors
      }
    }
    this.iframe = null;
    this.isMounted = false;
    this.isReady = false;
  }

  _syncRootThemeAttr() {
    if (this._rootEl) {
      this._rootEl.dataset.theme = this.isDark ? 'dark' : 'light';
    }
  }

  _showEmpty() {
    if (this._emptyEl) this._emptyEl.classList.remove('is-hidden');
  }

  _hideEmpty() {
    if (this._emptyEl) this._emptyEl.classList.add('is-hidden');
  }

  _showLoading(label) {
    if (this._loadingLabelEl && label) {
      this._loadingLabelEl.textContent = label;
    }
    if (this._loadingEl) this._loadingEl.classList.remove('is-hidden');
  }

  _hideLoading() {
    if (this._loadingEl) this._loadingEl.classList.add('is-hidden');
  }

  _showError(message) {
    if (this._errorDetailEl) {
      this._errorDetailEl.textContent = String(message || 'Unknown error');
    }
    if (this._errorEl) this._errorEl.classList.remove('is-hidden');
  }

  _hideError() {
    if (this._errorEl) this._errorEl.classList.add('is-hidden');
  }
}
