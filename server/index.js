/**
 * WEBverilog.FPGA — Vivado 2025.2 Web IDE + Virtual Digilent Basys 3 Hybrid Backend Server
 *
 * Features:
 *  - Static serving of `public/` + local zero-CDN mapping `/vendor/yowasp-yosys/*` -> `node_modules/@yowasp/yosys/gen/*`
 *  - Strict path-traversal protection (raw + URL-decoded segment inspection, path.relative containment & realpath verification)
 *  - Automatic UTF-8 BOM (\uFEFF) stripping on JSON bodies & incoming HDL/XDC sources
 *  - REST API: GET /api/health, POST /api/lint, POST /api/synthesize, POST /api/simulate, POST /api/export-vivado
 *  - WebSocket `/ws`: broadcasts live synthesis/simulation/lint build progress logs
 *  - Library-safe ES Module (`startVivadoWebServer`, `createVivadoWebServer`) + direct CLI runner (`--open`, `--port`, `--host`)
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

import {
  PROJECT_ROOT,
  stripBom,
  detectToolchains,
  lintWithToolchain,
  synthesizeWithToolchain,
  simulateWithToolchain,
  buildVivadoExportBundle
} from './toolchains.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_ROOT = path.resolve(PROJECT_ROOT, 'public');
const YOWASP_GEN_ROOT = path.resolve(PROJECT_ROOT, 'node_modules', '@yowasp', 'yosys', 'gen');
const ELK_FALLBACK_FILE = path.resolve(PROJECT_ROOT, 'node_modules', 'elkjs', 'lib', 'elk.bundled.js');

const MAX_JSON_BODY_BYTES = 16 * 1024 * 1024; // 16 MB

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.tar': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.bit': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.v': 'text/plain; charset=utf-8',
  '.sv': 'text/plain; charset=utf-8',
  '.vh': 'text/plain; charset=utf-8',
  '.xdc': 'text/plain; charset=utf-8',
  '.tcl': 'text/plain; charset=utf-8',
  '.vcd': 'text/plain; charset=utf-8'
});

const COMMON_SECURITY_HEADERS = Object.freeze({
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, X-Requested-With'
});

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function sendJson(res, statusCode, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(statusCode, {
    ...COMMON_SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length
  });
  res.end(body);
}

function sendText(res, statusCode, message) {
  const body = Buffer.from(String(message), 'utf8');
  res.writeHead(statusCode, {
    ...COMMON_SECURITY_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length
  });
  res.end(body);
}

/**
 * Recursively strip leading UTF-8 BOM (\uFEFF) from strings inside parsed JSON payloads.
 */
function sanitizePayloadStrings(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') return stripBom(value);
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePayloadStrings(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[stripBom(k)] = sanitizePayloadStrings(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Read and parse JSON body safely with UTF-8 BOM stripping and 16 MB size cap.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        aborted = true;
        const err = new Error(`Request payload exceeds ${MAX_JSON_BODY_BYTES} bytes limit.`);
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      const rawText = stripBom(Buffer.concat(chunks).toString('utf8')).trim();
      if (!rawText) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(rawText);
        resolve(sanitizePayloadStrings(parsed));
      } catch (parseErr) {
        const err = new Error(`Malformed JSON request body: ${parseErr.message}`);
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

/**
 * Check whether path candidate stays strictly inside rootDir (case-normalized on Windows).
 */
function isSubPathInside(rootDir, candidatePath) {
  const normRoot = process.platform === 'win32' ? path.resolve(rootDir).toLowerCase() : path.resolve(rootDir);
  const normCandidate = process.platform === 'win32' ? path.resolve(candidatePath).toLowerCase() : path.resolve(candidatePath);
  if (normCandidate === normRoot) return true;
  const rel = path.relative(normRoot, normCandidate);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Detect raw or percent-encoded path traversal segments (`..`, `\`, null bytes).
 */
function hasPathTraversalAttempt(rawUrlPath, decodedPath) {
  if (rawUrlPath.includes('\0') || decodedPath.includes('\0')) return true;
  if (decodedPath.includes('\\')) return true;
  const rawSegments = rawUrlPath.split('/');
  const decodedSegments = decodedPath.split('/');
  return rawSegments.includes('..') || decodedSegments.includes('..');
}

/**
 * Safely serve a static file inside allowedRoot with symlink-escape check and proper MIME headers.
 */
async function serveSafeStaticFile(req, res, allowedRoot, relativeSubPath) {
  const cleanRel = relativeSubPath.replace(/^\/+/, '');
  const resolvedCandidate = path.resolve(allowedRoot, cleanRel);

  if (!isSubPathInside(allowedRoot, resolvedCandidate)) {
    sendText(res, 403, '403 Forbidden: Path traversal blocked');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(resolvedCandidate);
  } catch {
    sendText(res, 404, '404 Not Found');
    return;
  }

  let finalPath = resolvedCandidate;
  if (stat.isDirectory()) {
    finalPath = path.join(resolvedCandidate, 'index.html');
    try {
      stat = await fsp.stat(finalPath);
    } catch {
      sendText(res, 404, '404 Not Found');
      return;
    }
  }

  if (!stat.isFile()) {
    sendText(res, 404, '404 Not Found');
    return;
  }

  // Verify realpath against symlink escape outside allowedRoot
  try {
    const [realRoot, realTarget] = await Promise.all([
      fsp.realpath(allowedRoot),
      fsp.realpath(finalPath)
    ]);
    if (!isSubPathInside(realRoot, realTarget)) {
      sendText(res, 403, '403 Forbidden: Symlink escape blocked');
      return;
    }
  } catch {
    sendText(res, 404, '404 Not Found');
    return;
  }

  const mimeType = getMimeType(finalPath);
  const ext = path.extname(finalPath).toLowerCase();
  const cacheControl = (ext === '.wasm' || ext === '.tar')
    ? 'public, max-age=3600'
    : 'no-cache';

  res.writeHead(200, {
    ...COMMON_SECURITY_HEADERS,
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(finalPath);
  stream.on('error', () => {
    if (!res.headersSent) {
      sendText(res, 500, '500 Internal Server Error');
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

/**
 * Open default system browser locally when `--open` flag is supplied.
 * Skips browser spawn automatically in headless CI or GitHub Codespaces (where portsAttributes auto-opens).
 */
export function maybeOpenLocalBrowser(url) {
  const isCodespaces = process.env.CODESPACES === 'true' || Boolean(process.env.CODESPACE_NAME);
  const isCi = process.env.CI === 'true' || process.env.CI === '1' || Boolean(process.env.GITHUB_ACTIONS);
  const isHeadlessLinux =
    process.platform === 'linux' &&
    !process.env.DISPLAY &&
    !process.env.WAYLAND_DISPLAY &&
    !process.env.WSL_DISTRO_NAME;

  if (isCodespaces || isCi || isHeadlessLinux) {
    return false;
  }

  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `start "" "${url}"`], {
        detached: true,
        windowsHide: true,
        stdio: 'ignore'
      });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [url], { detached: true, stdio: 'ignore' });
    } else {
      const opener = process.env.WSL_DISTRO_NAME ? 'wslview' : 'xdg-open';
      child = spawn(opener, [url], { detached: true, stdio: 'ignore' });
    }
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a configured HTTP + WebSocket Vivado 2025.2 Web IDE server instance.
 * - If `options.port` is provided as a number (e.g. `await createVivadoWebServer({ port: 0 })`), starts listening and resolves the started server handle.
 * - If called without `port` (`createVivadoWebServer()`), returns the unstarted `http.Server` synchronously so callers may invoke `server.listen(0, ...)`.
 */
export function createVivadoWebServer(options = {}) {
  if (options && typeof options.port === 'number') {
    return startVivadoWebServer(options);
  }
  return buildHttpAndWsServer(options);
}

function buildHttpAndWsServer({ quiet = false } = {}) {
  const sockets = new Set();
  const wss = new WebSocketServer({ noServer: true });
  let jobSequence = 0;

  const broadcastWs = (payload) => {
    const encoded = JSON.stringify({
      timestamp: new Date().toISOString(),
      ...payload
    });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(encoded);
        } catch {
          // Ignore disconnected socket error
        }
      }
    }
  };

  wss.on('connection', async (ws) => {
    try {
      const toolchains = await detectToolchains();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'connected',
            service: 'WEBverilog.FPGA',
            version: '2025.2.0',
            part: 'xc7a35tcpg236-1',
            engines: toolchains.engines,
            timestamp: new Date().toISOString()
          })
        );
      }
    } catch {
      // Ignore initial handshake failure
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(stripBom(raw.toString('utf8')));
        if (msg?.type === 'ping' && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // Ignore non-JSON frames
      }
    });
  });

  const server = http.createServer(async (req, res) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const rawUrl = req.url || '/';
      const qIndex = rawUrl.indexOf('?');
      const rawPathPart = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;

      let decodedPathname;
      try {
        decodedPathname = decodeURIComponent(rawPathPart);
      } catch {
        sendText(res, 400, '400 Bad Request: Malformed URI encoding');
        return;
      }

      // CORS Preflight
      if (method === 'OPTIONS') {
        res.writeHead(204, COMMON_SECURITY_HEADERS);
        res.end();
        return;
      }

      // Block any raw or encoded path traversal attempt immediately
      if (hasPathTraversalAttempt(rawPathPart, decodedPathname)) {
        sendText(res, 403, '403 Forbidden: Path traversal blocked');
        return;
      }

      // ======================================================================
      // REST API ENDPOINTS
      // ======================================================================
      if (decodedPathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
        const toolchains = await detectToolchains();
        sendJson(res, 200, {
          ok: true,
          available: true,
          status: 'ok',
          service: 'WEBverilog.FPGA Vivado 2025.2 Hybrid Backend',
          version: '2025.2.0',
          part: 'xc7a35tcpg236-1',
          board: 'Digilent Basys 3',
          codespaces: toolchains.codespaces,
          codespaceName: process.env.CODESPACE_NAME || null,
          engines: toolchains.engines,
          toolchains,
          uptimeSec: Math.round(process.uptime())
        });
        return;
      }

      if (decodedPathname === '/api/lint' && method === 'POST') {
        const jobId = `lint_${++jobSequence}`;
        const body = await readJsonBody(req);
        broadcastWs({ type: 'build-start', jobId, endpoint: '/api/lint', stage: 'lint', message: 'Starting HDL linter...' });

        const result = await lintWithToolchain({
          files: body.files || [],
          topModule: body.topModule || '',
          onProgress: (ev) => broadcastWs({ type: 'build-progress', jobId, endpoint: '/api/lint', ...ev })
        });

        broadcastWs({
          type: 'build-complete',
          jobId,
          endpoint: '/api/lint',
          ok: Boolean(result?.ok),
          topModule: result?.topModule || ''
        });
        sendJson(res, 200, result);
        return;
      }

      if (decodedPathname === '/api/synthesize' && method === 'POST') {
        const jobId = `synth_${++jobSequence}`;
        const body = await readJsonBody(req);
        broadcastWs({
          type: 'build-start',
          jobId,
          endpoint: '/api/synthesize',
          stage: 'synthesis',
          message: 'Starting Artix-7 xc7a35tcpg236-1 synthesis...'
        });

        const result = await synthesizeWithToolchain({
          files: body.files || [],
          xdcText: body.xdcText || '',
          topModule: body.topModule || '',
          forceWasm: Boolean(body.forceWasm),
          onProgress: (ev) => broadcastWs({ type: 'build-progress', jobId, endpoint: '/api/synthesize', ...ev })
        });

        broadcastWs({
          type: 'build-complete',
          jobId,
          endpoint: '/api/synthesize',
          ok: Boolean(result?.ok),
          engine: result?.engine || 'unknown',
          topModule: result?.topModule || '',
          durationMs: result?.durationMs || 0
        });
        sendJson(res, 200, result);
        return;
      }

      if (decodedPathname === '/api/simulate' && method === 'POST') {
        const jobId = `sim_${++jobSequence}`;
        const body = await readJsonBody(req);
        broadcastWs({
          type: 'build-start',
          jobId,
          endpoint: '/api/simulate',
          stage: 'simulate',
          message: 'Starting behavioral simulation...'
        });

        const result = await simulateWithToolchain({
          files: body.files || [],
          simTop: body.simTop || '',
          maxCycles: body.maxCycles,
          maxTimeNs: body.maxTimeNs,
          forceBuiltin: Boolean(body.forceBuiltin),
          onProgress: (ev) => broadcastWs({ type: 'build-progress', jobId, endpoint: '/api/simulate', ...ev })
        });

        broadcastWs({
          type: 'build-complete',
          jobId,
          endpoint: '/api/simulate',
          ok: Boolean(result?.ok),
          engine: result?.engine || 'unknown',
          durationMs: result?.durationMs || 0
        });
        sendJson(res, 200, result);
        return;
      }

      if (decodedPathname === '/api/export-vivado' && method === 'POST') {
        const jobId = `export_${++jobSequence}`;
        const body = await readJsonBody(req);
        broadcastWs({
          type: 'build-start',
          jobId,
          endpoint: '/api/export-vivado',
          stage: 'export',
          message: 'Generating Vivado 2025.2 project bundle (xc7a35tcpg236-1)...'
        });

        const bundle = await buildVivadoExportBundle({
          projectName: body.projectName || body.topModule || 'basys3_vivado_project',
          files: body.files || [],
          xdcText: body.xdcText || '',
          topModule: body.topModule || '',
          simTop: body.simTop || ''
        });

        broadcastWs({
          type: 'build-complete',
          jobId,
          endpoint: '/api/export-vivado',
          ok: true,
          projectName: bundle.projectName,
          fileCount: bundle.files.length
        });
        sendJson(res, 200, bundle);
        return;
      }

      if (decodedPathname.startsWith('/api/')) {
        sendJson(res, 404, { ok: false, error: `Unknown API route: ${method} ${decodedPathname}` });
        return;
      }

      // ======================================================================
      // STATIC ASSETS & LOCAL @yowasp/yosys WASM BUNDLE MAPPING
      // ======================================================================
      if (method !== 'GET' && method !== 'HEAD') {
        sendText(res, 405, '405 Method Not Allowed');
        return;
      }

      // Map /vendor/yowasp-yosys/* directly to node_modules/@yowasp/yosys/gen/*
      if (decodedPathname.startsWith('/vendor/yowasp-yosys/')) {
        const subFile = decodedPathname.slice('/vendor/yowasp-yosys/'.length);
        if (!subFile) {
          sendText(res, 404, '404 Not Found');
          return;
        }
        await serveSafeStaticFile(req, res, YOWASP_GEN_ROOT, subFile);
        return;
      }

      // Fallback for /vendor/elk.bundled.js if public/vendor/elk.bundled.js hasn't been copied yet
      if (decodedPathname === '/vendor/elk.bundled.js') {
        const publicElk = path.join(PUBLIC_ROOT, 'vendor', 'elk.bundled.js');
        if (!fs.existsSync(publicElk) && fs.existsSync(ELK_FALLBACK_FILE)) {
          await serveSafeStaticFile(
            req,
            res,
            path.dirname(ELK_FALLBACK_FILE),
            path.basename(ELK_FALLBACK_FILE)
          );
          return;
        }
      }

      const relPublicPath = decodedPathname === '/' ? 'index.html' : decodedPathname.slice(1);
      await serveSafeStaticFile(req, res, PUBLIC_ROOT, relPublicPath);
    } catch (err) {
      const statusCode = Number(err?.statusCode) || 500;
      if (!quiet && statusCode >= 500) {
        console.error('[WEBverilog.FPGA Server Error]', err);
      }
      if (!res.headersSent) {
        sendJson(res, statusCode, {
          ok: false,
          error: err?.message || 'Internal Server Error'
        });
      } else {
        res.destroy();
      }
    }
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try {
      pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch {
      socket.destroy();
      return;
    }

    if (pathname === '/ws' || pathname === '/api/ws' || pathname === '/') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  const rawClose = server.close.bind(server);
  let closePromise = null;

  const closeGracefully = (callback) => {
    if (!closePromise) {
      closePromise = new Promise((resolve) => {
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch {
            // Ignore
          }
        }
        try {
          wss.close();
        } catch {
          // Ignore
        }
        for (const socket of sockets) {
          try {
            socket.destroy();
          } catch {
            // Ignore
          }
        }
        sockets.clear();

        if (!server.listening) {
          resolve();
          return;
        }
        rawClose(() => resolve());
      });
    }
    if (typeof callback === 'function') {
      closePromise.then(() => callback());
    }
    return closePromise;
  };

  // Attach convenient properties so callers can destructure `{ server, wss, port, url, close }` OR use `server` directly
  server.server = server;
  server.wss = wss;
  server.broadcast = broadcastWs;
  server.close = closeGracefully;

  Object.defineProperty(server, 'port', {
    configurable: true,
    enumerable: true,
    get() {
      const addr = server.address();
      return addr && typeof addr === 'object' ? addr.port : null;
    }
  });

  Object.defineProperty(server, 'url', {
    configurable: true,
    enumerable: true,
    get() {
      const p = server.port;
      if (!p) return null;
      const displayHost = (!server.boundHost || server.boundHost === '0.0.0.0' || server.boundHost === '::')
        ? '127.0.0.1'
        : server.boundHost;
      return `http://${displayHost}:${p}`;
    }
  });

  return server;
}

/**
 * Start the WEBverilog.FPGA HTTP + WebSocket server.
 */
export async function startVivadoWebServer({
  port = Number(process.env.PORT) || 8080,
  host = process.env.HOST || '0.0.0.0',
  open = false,
  quiet = false
} = {}) {
  const toolchains = await detectToolchains();
  const server = buildHttpAndWsServer({ quiet });
  server.boundHost = host;
  server.toolchains = toolchains;

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });

  const actualPort = server.port;
  const localUrl = `http://localhost:${actualPort}`;

  if (!quiet) {
    console.log('====================================================================');
    console.log(' WEBverilog.FPGA — Vivado 2025.2 Web Studio + Virtual Basys 3');
    console.log(` Target FPGA : Digilent Basys 3 (AMD Artix-7 xc7a35tcpg236-1)`);
    console.log(` Listening   : ${localUrl} (host ${host}, ws /ws)`);
    console.log(` Synth Engine: ${toolchains.preferredSynthEngine} (WASM ready: ${toolchains.engines.yowaspYosys})`);
    console.log(` Sim Engine  : ${toolchains.preferredSimEngine} (Vivado detected: ${toolchains.engines.vivado})`);
    console.log('====================================================================');
  }

  if (open) {
    maybeOpenLocalBrowser(localUrl);
  }

  return server;
}

// ============================================================================
// DIRECT CLI ENTRYPOINT DETECTION (SAFE FOR IMPORT BY tests/verify-all.mjs)
// ============================================================================

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    const selfReal = fs.realpathSync(__filename);
    const entryReal = fs.realpathSync(path.resolve(process.argv[1]));
    return process.platform === 'win32'
      ? selfReal.toLowerCase() === entryReal.toLowerCase()
      : selfReal === entryReal;
  } catch {
    return false;
  }
}

if (isExecutedDirectly()) {
  const cliArgs = process.argv.slice(2);
  const openFlag = cliArgs.includes('--open');

  let cliPort = Number(process.env.PORT) || 8080;
  const portFlagIdx = cliArgs.indexOf('--port');
  if (portFlagIdx >= 0 && cliArgs[portFlagIdx + 1]) {
    const parsedPort = Number.parseInt(cliArgs[portFlagIdx + 1], 10);
    if (Number.isFinite(parsedPort) && parsedPort >= 0) {
      cliPort = parsedPort;
    }
  }

  let cliHost = process.env.HOST || '0.0.0.0';
  const hostFlagIdx = cliArgs.indexOf('--host');
  if (hostFlagIdx >= 0 && cliArgs[hostFlagIdx + 1]) {
    cliHost = cliArgs[hostFlagIdx + 1];
  }

  startVivadoWebServer({
    port: cliPort,
    host: cliHost,
    open: openFlag
  }).catch((err) => {
    console.error('[WEBverilog.FPGA] Failed to start server:', err);
    process.exitCode = 1;
  });
}
