// Web apps which integrate Surfer as an iframe can send commands via
// iframe.contentWindow.postMessage({ command: ... }, '*').
//
// Supported commands:
//   - LoadVcd:       { command: 'LoadVcd', vcdText, filename?, topScope?, scopes?, theme? }
//   - LoadUrl:       { command: 'LoadUrl', url }
//   - SetTheme:      { command: 'SetTheme', dark: boolean, theme?: string }
//   - ZoomToFit:     { command: 'ZoomToFit', viewportIdx?: number }
//   - ToggleMenu:    { command: 'ToggleMenu' }
//   - InjectMessage: { command: 'InjectMessage', message: string | object }

window.__surferPendingMessages = window.__surferPendingMessages || [];
window.__surferLoadGen = window.__surferLoadGen || 0;

function normalizeThemeName(themeOrDark) {
  if (typeof themeOrDark === 'boolean') {
    return themeOrDark ? 'dark+' : 'light+';
  }
  if (typeof themeOrDark === 'string') {
    const trimmed = themeOrDark.trim();
    const lower = trimmed.toLowerCase();
    if (lower === 'dark' || lower === 'dark+') return 'dark+';
    if (lower === 'light' || lower === 'light+') return 'light+';
    if (trimmed) return trimmed;
  }
  return 'dark+';
}

function safeInject(jsonStr) {
  if (typeof jsonStr !== 'string' || !jsonStr) return false;
  if (window.__surferReady && typeof window.inject_message === 'function') {
    try {
      window.inject_message(jsonStr);
      return true;
    } catch (err) {
      console.warn('[Surfer integration] inject_message failed:', err);
      return false;
    }
  }
  window.__surferPendingMessages.push(jsonStr);
  return true;
}

window.__surferFlushPending = function flushPendingSurferMessages() {
  if (!window.__surferReady || typeof window.inject_message !== 'function') return;
  const queue = window.__surferPendingMessages.splice(0, window.__surferPendingMessages.length);
  for (let i = 0; i < queue.length; i += 1) {
    try {
      window.inject_message(queue[i]);
    } catch (err) {
      console.warn('[Surfer integration] Deferred inject_message failed:', err);
    }
  }
};

function notifyHostAck(command) {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'surfer_ack', command }, '*');
    }
  } catch (_) {
    // Ignore postMessage errors when running standalone
  }
}

function schedulePostVcdCommands(loadGen, topScope) {
  const cleanScope = typeof topScope === 'string'
    ? topScope.trim().replace(/[^a-zA-Z0-9_.$[\]]/g, '')
    : '';

  let attempts = 0;
  const maxAttempts = 24; // ~3.6s max wait

  function runAutoAddAndZoom() {
    if (loadGen !== window.__surferLoadGen) return;

    try {
      if (cleanScope) {
        // Use Surfer's native LoadCommandFromData (sucl script) so scope_add_recursive
        // works cleanly without depending on internal ScopeRef serde fields.
        const cmdScript = `scope_add_recursive ${cleanScope}\nzoom_fit\n`;
        const bytes = Array.from(new TextEncoder().encode(cmdScript));
        safeInject(JSON.stringify({ LoadCommandFromData: bytes }));
      }
    } catch (err) {
      console.warn('[Surfer integration] Deferred scope_add_recursive failed:', err);
    }

    setTimeout(() => {
      if (loadGen !== window.__surferLoadGen) return;
      try {
        safeInject(JSON.stringify({ ZoomToFit: { viewport_idx: 0 } }));
      } catch (err) {
        console.warn('[Surfer integration] Deferred ZoomToFit failed:', err);
      }
    }, 180);
  }

  function pollUntilLoaded() {
    if (loadGen !== window.__surferLoadGen) return;
    attempts += 1;

    if (typeof window.waves_loaded === 'function') {
      Promise.resolve()
        .then(() => window.waves_loaded())
        .then((loaded) => {
          if (loadGen !== window.__surferLoadGen) return;
          if (loaded || attempts >= maxAttempts) {
            runAutoAddAndZoom();
          } else {
            setTimeout(pollUntilLoaded, 150);
          }
        })
        .catch(() => {
          if (loadGen !== window.__surferLoadGen) return;
          runAutoAddAndZoom();
        });
    } else if (attempts >= 3) {
      runAutoAddAndZoom();
    } else {
      setTimeout(pollUntilLoaded, 150);
    }
  }

  // Wait briefly so LoadWaveformFileFromUrl starts parsing before polling waves_loaded()
  setTimeout(pollUntilLoaded, 220);
}

function register_message_listener() {
  if (window.__surferMessageListenerRegistered) return;
  window.__surferMessageListenerRegistered = true;

  window.addEventListener('message', (event) => {
    const decoded = event.data;
    if (!decoded || typeof decoded !== 'object' || typeof decoded.command !== 'string') {
      return;
    }

    switch (decoded.command) {
      case 'LoadVcd': {
        if (typeof decoded.vcdText !== 'string' || !decoded.vcdText.trim()) {
          console.warn('[Surfer integration] LoadVcd ignored: empty vcdText');
          break;
        }

        const prevUrl = window.__lastVcdBlobUrl;
        const blob = new Blob([decoded.vcdText], { type: 'text/plain;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        window.__lastVcdBlobUrl = blobUrl;

        if (prevUrl) {
          setTimeout(() => {
            try {
              URL.revokeObjectURL(prevUrl);
            } catch (_) {
              // Ignore revocation errors
            }
          }, 3000);
        }

        const loadGen = ++window.__surferLoadGen;
        const loadMsg = {
          LoadWaveformFileFromUrl: [blobUrl, 'Clear']
        };
        safeInject(JSON.stringify(loadMsg));

        if (decoded.theme !== undefined && decoded.theme !== null) {
          const themeName = normalizeThemeName(decoded.theme);
          try {
            safeInject(JSON.stringify({ SelectTheme: themeName }));
          } catch (err) {
            console.warn('[Surfer integration] SelectTheme failed:', err);
          }
        }

        const resolvedScope =
          (typeof decoded.topScope === 'string' && decoded.topScope.trim())
            ? decoded.topScope.trim()
            : (Array.isArray(decoded.scopes) && typeof decoded.scopes[0] === 'string'
                ? decoded.scopes[0].trim()
                : '');

        schedulePostVcdCommands(loadGen, resolvedScope);
        notifyHostAck('LoadVcd');
        break;
      }

      case 'LoadUrl': {
        if (typeof decoded.url !== 'string' || !decoded.url) break;
        const msg = {
          LoadWaveformFileFromUrl: [decoded.url, 'Clear']
        };
        safeInject(JSON.stringify(msg));
        notifyHostAck('LoadUrl');
        break;
      }

      case 'SetTheme': {
        try {
          const themeName =
            typeof decoded.theme === 'string' && decoded.theme.trim()
              ? normalizeThemeName(decoded.theme)
              : normalizeThemeName(Boolean(decoded.dark));
          document.documentElement.setAttribute(
            'data-theme',
            themeName.toLowerCase().startsWith('light') ? 'light' : 'dark'
          );
          safeInject(JSON.stringify({ SelectTheme: themeName }));
          notifyHostAck('SetTheme');
        } catch (err) {
          console.warn('[Surfer integration] SetTheme failed:', err);
        }
        break;
      }

      case 'ZoomToFit': {
        try {
          const idx = Number.isInteger(decoded.viewportIdx) ? decoded.viewportIdx : 0;
          safeInject(JSON.stringify({ ZoomToFit: { viewport_idx: idx } }));
          notifyHostAck('ZoomToFit');
        } catch (err) {
          console.warn('[Surfer integration] ZoomToFit failed:', err);
        }
        break;
      }

      case 'ToggleMenu': {
        safeInject(JSON.stringify('ToggleMenu'));
        notifyHostAck('ToggleMenu');
        break;
      }

      // Inject any other message supported by Surfer in the surfer::Message enum.
      case 'InjectMessage': {
        try {
          const payload =
            typeof decoded.message === 'string'
              ? decoded.message
              : JSON.stringify(decoded.message);
          safeInject(payload);
          notifyHostAck('InjectMessage');
        } catch (err) {
          console.warn('[Surfer integration] InjectMessage failed:', err);
        }
        break;
      }

      default:
        console.log(`[Surfer integration] Unknown message.command ${decoded.command}`);
        break;
    }
  });

  window.addEventListener('pagehide', () => {
    if (window.__lastVcdBlobUrl) {
      try {
        URL.revokeObjectURL(window.__lastVcdBlobUrl);
      } catch (_) {
        // Ignore cleanup errors
      }
      window.__lastVcdBlobUrl = null;
    }
  });
}

// Called by the Surfer WASM code to send a message to the host (e.g. VS Code extension).
// The host must have stored its postMessage handle in window.__surfer_host_api.
window.surfer_notify_host = function (message_json) {
  if (window.__surfer_host_api) {
    window.__surfer_host_api.postMessage(JSON.parse(message_json));
  }
};
