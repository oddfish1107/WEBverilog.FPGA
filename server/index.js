/**
 * WEBverilog.FPGA — Vivado 2025.2 Web IDE + Virtual Digilent Basys 3 Hybrid Backend Server
 *
 * Features:
 *  - Static serving of `public/` + local zero-CDN mapping `/vendor/yowasp-yosys/*` -> `node_modules/@yowasp/yosys/gen/*`
 *  - Strict path-traversal protection (raw + URL-decoded segment inspection, path.relative containment & realpath verification)
 *  - Automatic UTF-8 BOM (\uFEFF) stripping on JSON bodies & incoming HDL/XDC sources
 *  - REST API: GET /api/health, POST /api/lint, POST /api/synthesize, POST /api/simulate, POST /api/export-vivado, /api/projects CRUD + bundle import/export
 *  - WebSocket `/ws`: broadcasts live synthesis/simulation/lint build progress logs
 *  - Library-safe ES Module (`startVivadoWebServer`, `createVivadoWebServer`) + direct CLI runner (`--open`, `--port`, `--host`)
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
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
  buildVivadoExportBundle,
  buildBasys3BitstreamOpenXC7,
  detectPhysicalBasys3,
  flashPhysicalBasys3,
  buildPhysicalBitstreamWithVivado,
  programPhysicalBoardWithVivado
} from './toolchains.js';
import {
  getToolchainInstallStatus,
  installBasys3Toolchain
} from '../scripts/install-basys3-toolchain.mjs';

import {
  DEFAULT_WORKSPACE_SCHEMA_VERSION,
  isValidProjectId,
  sanitizeProjectId,
  sanitizeRelativeProjectPath,
  inferProjectFileType,
  normalizeProjectRecord,
  buildProjectMetadataSummary,
  generateVivadoXprXml,
  parseVivadoProjectTree
} from '../public/js/core/project-store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_ROOT = path.resolve(PROJECT_ROOT, 'public');
const PROJECTS_ROOT = path.resolve(PROJECT_ROOT, 'projects');
const WORKSPACE_MANIFEST_PATH = path.join(PROJECTS_ROOT, 'workspace-manifest.json');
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
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, DELETE, OPTIONS',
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
  const isIndexHtml = path.basename(finalPath).toLowerCase() === 'index.html' && finalPath.startsWith(PUBLIC_ROOT);
  const cacheControl = (ext === '.wasm' || ext === '.tar')
    ? 'public, max-age=3600'
    : 'no-store, no-cache, must-revalidate, max-age=0';

  const headers = {
    ...COMMON_SECURITY_HEADERS,
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl
  };
  if (isIndexHtml) {
    headers['Clear-Site-Data'] = '"cache"';
  }
  res.writeHead(200, headers);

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

// ============================================================================
// DEDICATED `projects/` DISK STORAGE ENGINE (STRICT PATH-TRAVERSAL SAFE)
// ============================================================================

const IGNORED_PROJECT_DIRS = new Set([
  '.git', '.svn', 'node_modules', '__macosx', '.xil', '.cache', '.runs', '.sim', '.hw', '.ip_user_files', '.gen'
]);

const PROJECT_TEXT_EXTS = new Set([
  '.v', '.sv', '.vh', '.svh', '.vhd', '.vhdl',
  '.xdc', '.sdc',
  '.xci', '.xcix', '.coe', '.mem', '.hex', '.mif',
  '.tcl', '.txt', '.md'
]);

function makeHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function assertValidProjectId(rawId) {
  if (typeof rawId !== 'string' || !isValidProjectId(rawId)) {
    throw makeHttpError(
      400,
      'Invalid project ID. Must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$ and not be a reserved name.'
    );
  }
  return rawId;
}

function resolveSafeProjectDir(projectId) {
  const validId = assertValidProjectId(projectId);
  const candidate = path.resolve(PROJECTS_ROOT, validId);
  const normRoot = process.platform === 'win32' ? PROJECTS_ROOT.toLowerCase() : PROJECTS_ROOT;
  const normCand = process.platform === 'win32' ? candidate.toLowerCase() : candidate;
  if (!isSubPathInside(PROJECTS_ROOT, candidate) || normCand === normRoot) {
    throw makeHttpError(403, 'Forbidden: Project directory escapes projects/ root.');
  }
  return candidate;
}

/**
 * Strictly validate a relative file path inside a project directory.
 * Rejects `..`, leading `/`, `\`, Windows drive letters, null bytes, and verifies `path.relative` containment.
 */
function resolveSafeProjectFilePath(projectDir, rawRelPath) {
  if (typeof rawRelPath !== 'string') {
    throw makeHttpError(400, 'Invalid project file path: expected string.');
  }
  const stripped = stripBom(rawRelPath).trim();
  if (!stripped || stripped.includes('\0') || stripped.includes('\\')) {
    throw makeHttpError(400, `Invalid project file path "${rawRelPath}": contains forbidden characters.`);
  }
  if (stripped.startsWith('/') || /^[A-Za-z]:/.test(stripped)) {
    throw makeHttpError(400, `Invalid project file path "${rawRelPath}": absolute paths are not allowed.`);
  }
  const rawSegments = stripped.split('/');
  for (const seg of rawSegments) {
    if (!seg || seg === '.' || seg === '..' || /[<>:"|?*\x00-\x1f]/.test(seg)) {
      throw makeHttpError(400, `Invalid project file path "${rawRelPath}": illegal path segment.`);
    }
  }
  const cleanRel = sanitizeRelativeProjectPath(stripped);
  if (!cleanRel) {
    throw makeHttpError(400, `Invalid project file path "${rawRelPath}".`);
  }

  const resolved = path.resolve(projectDir, cleanRel);
  const normDir = process.platform === 'win32' ? path.resolve(projectDir).toLowerCase() : path.resolve(projectDir);
  const normResolved = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  const rel = path.relative(normDir, normResolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !isSubPathInside(projectDir, resolved)) {
    throw makeHttpError(403, `Forbidden: File path "${rawRelPath}" escapes project directory.`);
  }

  return { relPath: cleanRel, absPath: resolved };
}

async function ensureProjectsRoot() {
  await fsp.mkdir(PROJECTS_ROOT, { recursive: true });
  try {
    await fsp.access(WORKSPACE_MANIFEST_PATH);
  } catch {
    const initialManifest = {
      schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
      storageDir: 'projects',
      updatedAt: new Date().toISOString(),
      projects: []
    };
    await fsp.writeFile(WORKSPACE_MANIFEST_PATH, `${JSON.stringify(initialManifest, null, 2)}\n`, 'utf8');
  }
}

async function collectFilesRecursively(rootDir, currentDir = rootDir, prefix = '') {
  const results = [];
  let entries;
  try {
    entries = await fsp.readdir(currentDir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absPath = path.join(currentDir, entry.name);
    if (!isSubPathInside(rootDir, absPath)) continue;

    if (entry.isDirectory()) {
      const lower = entry.name.toLowerCase();
      if (IGNORED_PROJECT_DIRS.has(lower) || /\.(cache|runs|sim|hw|ip_user_files|gen)$/i.test(lower)) {
        continue;
      }
      const nested = await collectFilesRecursively(rootDir, absPath, relPath);
      results.push(...nested);
    } else if (entry.isFile()) {
      results.push({ relPath, absPath });
    }
  }
  return results;
}

async function pruneEmptySubdirs(rootDir, currentDir = rootDir) {
  let entries;
  try {
    entries = await fsp.readdir(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      const sub = path.join(currentDir, entry.name);
      if (!isSubPathInside(rootDir, sub)) continue;
      await pruneEmptySubdirs(rootDir, sub);
      try {
        const remaining = await fsp.readdir(sub);
        if (remaining.length === 0) {
          await fsp.rmdir(sub);
        }
      } catch {
        // Ignore race or non-empty dir
      }
    }
  }
}

async function loadProjectFromDisk(projectId) {
  const validId = assertValidProjectId(projectId);
  const projectDir = resolveSafeProjectDir(validId);

  let dirStat;
  try {
    dirStat = await fsp.stat(projectDir);
  } catch {
    throw makeHttpError(404, `Project "${validId}" not found.`);
  }
  if (!dirStat.isDirectory()) {
    throw makeHttpError(404, `Project "${validId}" not found.`);
  }

  // Symlink escape verification
  const [realRoot, realProj] = await Promise.all([
    fsp.realpath(PROJECTS_ROOT),
    fsp.realpath(projectDir)
  ]);
  if (!isSubPathInside(realRoot, realProj)) {
    throw makeHttpError(403, 'Forbidden: Symlink escape blocked.');
  }

  const diskFiles = await collectFilesRecursively(projectDir);
  const projectJsonEntry = diskFiles.find((f) => f.relPath.toLowerCase() === 'project.json');
  const hasHdlOrXpr = diskFiles.some((f) => /\.(xpr|v|sv|xdc)$/i.test(f.relPath));

  if (!projectJsonEntry && !hasHdlOrXpr) {
    throw makeHttpError(404, `Directory "${validId}" is not a valid Vivado project.`);
  }

  if (projectJsonEntry) {
    let meta = {};
    try {
      const rawJson = stripBom(await fsp.readFile(projectJsonEntry.absPath, 'utf8'));
      meta = JSON.parse(rawJson) || {};
    } catch {
      meta = {};
    }

    const typeHintMap = new Map();
    if (Array.isArray(meta.files)) {
      for (const mf of meta.files) {
        if (mf && typeof mf.path === 'string' && mf.type) {
          typeHintMap.set(mf.path.replace(/\\/g, '/').toLowerCase(), mf.type);
        }
      }
    }

    const loadedFiles = [];
    for (const item of diskFiles) {
      const lower = item.relPath.toLowerCase();
      if (lower === 'project.json' || (!lower.includes('/') && lower.endsWith('.xpr'))) {
        continue;
      }
      const ext = path.posix.extname(lower);
      if (!PROJECT_TEXT_EXTS.has(ext) && !typeHintMap.has(lower)) {
        continue;
      }
      const content = stripBom(await fsp.readFile(item.absPath, 'utf8'));
      loadedFiles.push({
        path: item.relPath,
        type: inferProjectFileType(item.relPath, typeHintMap.get(lower) || ''),
        content
      });
    }

    return normalizeProjectRecord(
      {
        ...meta,
        id: validId,
        name: meta.name || validId,
        createdAt: meta.createdAt || dirStat.birthtime.toISOString(),
        updatedAt: meta.updatedAt || dirStat.mtime.toISOString(),
        files: loadedFiles
      },
      validId
    );
  }

  // Fallback for manually dropped native Vivado `.xpr` or loose `.v`/`.xdc` directory
  const treeInputs = [];
  for (const item of diskFiles) {
    const ext = path.posix.extname(item.relPath).toLowerCase();
    if (ext === '.xpr' || PROJECT_TEXT_EXTS.has(ext)) {
      const text = stripBom(await fsp.readFile(item.absPath, 'utf8'));
      treeInputs.push({ path: item.relPath, text });
    }
  }
  const parsed = parseVivadoProjectTree(treeInputs);
  if (parsed.projects.length === 0) {
    throw makeHttpError(404, `No readable Vivado project files in "${validId}".`);
  }
  const first = parsed.projects[0];
  return normalizeProjectRecord(
    {
      ...first,
      id: validId,
      createdAt: dirStat.birthtime.toISOString(),
      updatedAt: dirStat.mtime.toISOString()
    },
    validId
  );
}

async function readWorkspaceManifestSafe() {
  try {
    const raw = stripBom(await fsp.readFile(WORKSPACE_MANIFEST_PATH, 'utf8'));
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Ignore missing or corrupt manifest
  }
  return null;
}

async function writeWorkspaceManifest(summaries) {
  await ensureProjectsRoot();
  const manifest = {
    schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
    storageDir: 'projects',
    updatedAt: new Date().toISOString(),
    projects: summaries
  };
  await fsp.writeFile(WORKSPACE_MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

async function scanProjectsFromDisk({ forceSyncManifest = false } = {}) {
  await ensureProjectsRoot();
  const dirEntries = await fsp.readdir(PROJECTS_ROOT, { withFileTypes: true });
  const fullProjects = [];

  for (const entry of dirEntries) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    if (!isValidProjectId(entry.name)) continue;
    try {
      const proj = await loadProjectFromDisk(entry.name);
      fullProjects.push(proj);
    } catch {
      // Skip non-project or unreadable subdirectories
    }
  }

  fullProjects.sort((a, b) => {
    const ta = Date.parse(a.updatedAt || 0) || 0;
    const tb = Date.parse(b.updatedAt || 0) || 0;
    if (tb !== ta) return tb - ta;
    return a.id.localeCompare(b.id);
  });

  const summaries = fullProjects.map(buildProjectMetadataSummary);

  const existingManifest = await readWorkspaceManifestSafe();
  const existingJson = JSON.stringify(existingManifest?.projects || []);
  const nextJson = JSON.stringify(summaries);
  if (forceSyncManifest || !existingManifest || existingJson !== nextJson) {
    await writeWorkspaceManifest(summaries);
  }

  return { summaries, fullProjects };
}

async function writeProjectToDisk(projectId, payload = {}, { syncManifest = true } = {}) {
  await ensureProjectsRoot();
  const validId = assertValidProjectId(projectId);
  const projectDir = resolveSafeProjectDir(validId);

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw makeHttpError(400, 'Project payload must be a JSON object.');
  }

  // Validate every incoming file path strictly BEFORE mutating disk
  const rawFiles = Array.isArray(payload.files) ? payload.files : [];
  const validatedFiles = [];
  const seenLower = new Set();
  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') {
      throw makeHttpError(400, 'Each entry in project.files must be an object.');
    }
    const { relPath } = resolveSafeProjectFilePath(projectDir, item.path);
    const lower = relPath.toLowerCase();
    if (lower === 'project.json' || (!lower.includes('/') && lower.endsWith('.xpr'))) {
      continue;
    }
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);
    validatedFiles.push({
      path: relPath,
      type: inferProjectFileType(relPath, item.type),
      content: stripBom(String(item.content ?? item.text ?? item.code ?? ''))
    });
  }

  // Preserve existing createdAt if updating an existing project
  let existingCreatedAt = null;
  try {
    const existingMetaRaw = stripBom(await fsp.readFile(path.join(projectDir, 'project.json'), 'utf8'));
    const existingMeta = JSON.parse(existingMetaRaw);
    if (typeof existingMeta?.createdAt === 'string') {
      existingCreatedAt = existingMeta.createdAt;
    }
  } catch {
    // New project
  }

  const nowIso = new Date().toISOString();
  const normalized = normalizeProjectRecord(
    {
      ...payload,
      id: validId,
      createdAt: payload.createdAt || existingCreatedAt || nowIso,
      updatedAt: (typeof payload.updatedAt === 'string' && !Number.isNaN(Date.parse(payload.updatedAt)))
        ? payload.updatedAt
        : nowIso,
      files: validatedFiles
    },
    validId
  );

  // Ensure xprFile path is also strictly contained
  const { relPath: xprRelPath, absPath: xprAbsPath } = resolveSafeProjectFilePath(projectDir, normalized.xprFile);

  await fsp.mkdir(projectDir, { recursive: true });

  // Write every source/constraint/sim/ip file to disk
  const keepSet = new Set(['project.json', xprRelPath.toLowerCase()]);
  for (const file of normalized.files) {
    const { relPath, absPath } = resolveSafeProjectFilePath(projectDir, file.path);
    keepSet.add(relPath.toLowerCase());
    await fsp.mkdir(path.dirname(absPath), { recursive: true });
    await fsp.writeFile(absPath, file.content, 'utf8');
  }

  // Write real AMD Vivado 2025.2 compatible `.xpr` file
  const xprXml = generateVivadoXprXml(normalized);
  await fsp.writeFile(xprAbsPath, xprXml, 'utf8');

  // Write `project.json` metadata manifest
  const projectJsonDoc = {
    ...buildProjectMetadataSummary(normalized),
    schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
    xprFile: xprRelPath,
    ...(typeof normalized.recommendedTurbo === 'boolean' ? { recommendedTurbo: normalized.recommendedTurbo } : {}),
    ...(typeof normalized.breadboardPreset === 'string' && normalized.breadboardPreset ? { breadboardPreset: normalized.breadboardPreset } : {}),
    ...(normalized.breadboardState && typeof normalized.breadboardState === 'object' ? { breadboardState: normalized.breadboardState } : {}),
    files: normalized.files.map((f) => ({ path: f.path, type: f.type }))
  };
  await fsp.writeFile(
    path.join(projectDir, 'project.json'),
    `${JSON.stringify(projectJsonDoc, null, 2)}\n`,
    'utf8'
  );

  // Remove stale files that were deleted from the project & prune empty dirs
  const currentFiles = await collectFilesRecursively(projectDir);
  for (const existingFile of currentFiles) {
    if (!keepSet.has(existingFile.relPath.toLowerCase())) {
      await fsp.unlink(existingFile.absPath).catch(() => {});
    }
  }
  await pruneEmptySubdirs(projectDir);

  if (syncManifest) {
    await scanProjectsFromDisk({ forceSyncManifest: true });
  }

  return normalized;
}

async function deleteProjectFromDisk(projectId) {
  await ensureProjectsRoot();
  const validId = assertValidProjectId(projectId);
  const projectDir = resolveSafeProjectDir(validId);

  let dirStat;
  try {
    dirStat = await fsp.stat(projectDir);
  } catch {
    throw makeHttpError(404, `Project "${validId}" not found.`);
  }
  if (!dirStat.isDirectory()) {
    throw makeHttpError(404, `Project "${validId}" not found.`);
  }

  const [realRoot, realProj] = await Promise.all([
    fsp.realpath(PROJECTS_ROOT),
    fsp.realpath(projectDir)
  ]);
  const normRealRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
  const normRealProj = process.platform === 'win32' ? realProj.toLowerCase() : realProj;
  if (!isSubPathInside(realRoot, realProj) || normRealProj === normRealRoot) {
    throw makeHttpError(403, 'Forbidden: Refusing to delete path outside projects/.');
  }

  await fsp.rm(projectDir, { recursive: true, force: true });
  await scanProjectsFromDisk({ forceSyncManifest: true });
  return { ok: true, id: validId };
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

  // Bounded cache of last generated physical .bit files (max 3 entries)
  const MAX_CACHED_BITSTREAMS = 3;
  const bitstreamCache = new Map();
  const cacheBitstream = (jobId, entry) => {
    if (bitstreamCache.has(jobId)) {
      bitstreamCache.delete(jobId);
    }
    bitstreamCache.set(jobId, entry);
    while (bitstreamCache.size > MAX_CACHED_BITSTREAMS) {
      const oldestKey = bitstreamCache.keys().next().value;
      bitstreamCache.delete(oldestKey);
    }
  };

  // Bidirectional Localhost-Only TCP <-> WebSocket Serial Bridge (Python / PuTTY)
  const serialBridge = {
    running: false,
    host: '127.0.0.1',
    tcpPort: 0,
    server: null,
    tcpClients: new Set(),
    rxBytes: 0,
    txBytes: 0
  };

  const getSerialBridgeStatus = () => ({
    ok: true,
    running: serialBridge.running,
    host: serialBridge.host,
    tcpPort: serialBridge.tcpPort,
    tcpClients: serialBridge.tcpClients.size,
    rxBytes: serialBridge.rxBytes,
    txBytes: serialBridge.txBytes
  });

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

  const stopSerialBridge = () =>
    new Promise((resolve) => {
      const wasRunning = serialBridge.running || Boolean(serialBridge.server);
      const srv = serialBridge.server;

      serialBridge.running = false;
      serialBridge.tcpPort = 0;
      serialBridge.server = null;

      for (const client of serialBridge.tcpClients) {
        try {
          client.destroy();
        } catch {
          // Ignore
        }
      }
      serialBridge.tcpClients.clear();

      const finish = () => {
        if (wasRunning) {
          broadcastWs({
            type: 'serial-bridge-status',
            ...getSerialBridgeStatus()
          });
        }
        resolve(getSerialBridgeStatus());
      };

      if (!srv) {
        finish();
        return;
      }

      try {
        if (srv.listening) {
          srv.close(() => finish());
        } else {
          finish();
        }
      } catch {
        finish();
      }
    });

  const startSerialBridge = async (requestedPort = 7777) => {
    const targetPort = Number.isInteger(requestedPort) && requestedPort >= 0 && requestedPort <= 65535
      ? requestedPort
      : 7777;

    if (serialBridge.running && serialBridge.server) {
      if (targetPort === 0 || targetPort === serialBridge.tcpPort) {
        return getSerialBridgeStatus();
      }
      await stopSerialBridge();
    }

    const bindTcpServer = (portToBind) =>
      new Promise((resolve, reject) => {
        const tcpServer = net.createServer((socket) => {
          socket.setNoDelay(true);
          serialBridge.tcpClients.add(socket);
          broadcastWs({
            type: 'serial-bridge-status',
            ...getSerialBridgeStatus()
          });

          socket.on('data', (chunk) => {
            if (!chunk || chunk.length === 0) return;
            serialBridge.rxBytes += chunk.length;
            broadcastWs({
              type: 'uart-rx',
              dataBase64: chunk.toString('base64'),
              byteLength: chunk.length
            });
          });

          const onClientDone = () => {
            if (serialBridge.tcpClients.delete(socket)) {
              broadcastWs({
                type: 'serial-bridge-status',
                ...getSerialBridgeStatus()
              });
            }
          };

          socket.on('close', onClientDone);
          socket.on('error', onClientDone);
        });

        const onStartupError = (err) => {
          tcpServer.off('listening', onListening);
          try {
            tcpServer.close();
          } catch {
            // Ignore
          }
          reject(err);
        };

        const onListening = () => {
          tcpServer.off('error', onStartupError);
          tcpServer.on('error', () => {
            // Prevent unhandled runtime TCP server error crash
          });
          resolve(tcpServer);
        };

        tcpServer.once('error', onStartupError);
        tcpServer.once('listening', onListening);
        // Strictly bind to localhost (127.0.0.1) for security
        tcpServer.listen(portToBind, '127.0.0.1');
      });

    let tcpServer;
    try {
      tcpServer = await bindTcpServer(targetPort);
    } catch (err) {
      if (err?.code === 'EADDRINUSE' && targetPort !== 0) {
        tcpServer = await bindTcpServer(0);
      } else {
        throw err;
      }
    }

    const addr = tcpServer.address();
    serialBridge.running = true;
    serialBridge.host = '127.0.0.1';
    serialBridge.tcpPort = addr && typeof addr === 'object' ? addr.port : targetPort;
    serialBridge.server = tcpServer;
    serialBridge.rxBytes = 0;
    serialBridge.txBytes = 0;

    broadcastWs({
      type: 'serial-bridge-status',
      ...getSerialBridgeStatus()
    });

    return getSerialBridgeStatus();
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
            serialBridge: getSerialBridgeStatus(),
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
        } else if (msg?.type === 'uart-tx' && typeof msg.dataBase64 === 'string' && msg.dataBase64.length > 0) {
          const payloadBuf = Buffer.from(msg.dataBase64, 'base64');
          if (payloadBuf.length > 0) {
            serialBridge.txBytes += payloadBuf.length;
            for (const tcpClient of serialBridge.tcpClients) {
              if (!tcpClient.destroyed && tcpClient.writable) {
                try {
                  tcpClient.write(payloadBuf);
                } catch {
                  // Ignore broken pipe
                }
              }
            }
          }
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
          app: 'webverilog-fpga',
          service: 'WEBverilog.FPGA Vivado 2025.2 Hybrid Backend',
          version: '2025.2.4',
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

      if (decodedPathname === '/api/translate' && method === 'GET') {
        const searchParams = new URLSearchParams(qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '');
        const q = String(searchParams.get('q') || '').trim();
        const sl = String(searchParams.get('sl') || 'en').trim() || 'en';
        const tl = String(searchParams.get('tl') || 'vi').trim() || 'vi';
        if (!q) {
          sendJson(res, 200, { ok: true, translatedText: '', provider: 'google-gtx' });
          return;
        }
        try {
          const gUrl =
            `https://translate.googleapis.com/translate_a/single?client=gtx` +
            `&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}` +
            `&dt=t&q=${encodeURIComponent(q)}`;
          const gResp = await fetch(gUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/137.0.0.0 Safari/537.36',
              Accept: 'application/json'
            }
          });
          if (!gResp.ok) {
            sendJson(res, 502, { ok: false, error: `Upstream HTTP ${gResp.status}` });
            return;
          }
          const gData = await gResp.json();
          let out = '';
          if (Array.isArray(gData) && Array.isArray(gData[0])) {
            for (const seg of gData[0]) {
              if (Array.isArray(seg) && typeof seg[0] === 'string') out += seg[0];
            }
          }
          out = out.trim();
          if (out) {
            sendJson(res, 200, { ok: true, translatedText: out, provider: 'google-gtx' });
            return;
          }
          sendJson(res, 502, { ok: false, error: 'Empty translation' });
          return;
        } catch (err) {
          sendJson(res, 502, { ok: false, error: String(err?.message || err) });
          return;
        }
      }

      if (decodedPathname === '/api/tts' && method === 'GET') {
        const searchParams = new URLSearchParams(qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '');
        const q = String(searchParams.get('q') || searchParams.get('text') || '').trim();
        const rawTl = String(searchParams.get('tl') || searchParams.get('lang') || 'vi').trim().toLowerCase();
        const tl = rawTl.startsWith('en') ? 'en' : 'vi';
        if (!q) {
          sendJson(res, 400, { ok: false, error: 'Missing text' });
          return;
        }
        try {
          const sentences = q.replace(/\s+/g, ' ').split(/(?<=[.!?…;:,])\s+/);
          const chunks = [];
          let cur = '';
          for (const part of sentences) {
            if (!part) continue;
            const cand = cur ? `${cur} ${part}` : part;
            if (cand.length <= 175) {
              cur = cand;
            } else {
              if (cur) chunks.push(cur);
              cur = part.slice(0, 175);
            }
          }
          if (cur) chunks.push(cur);

          const buffers = [];
          for (const chunk of chunks) {
            const ttsUrl =
              `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8` +
              `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}`;
            const tResp = await fetch(ttsUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/137.0.0.0 Safari/537.36',
                Referer: 'https://translate.google.com/'
              }
            });
            if (!tResp.ok) {
              sendJson(res, 502, { ok: false, error: `TTS upstream HTTP ${tResp.status}` });
              return;
            }
            const ab = await tResp.arrayBuffer();
            if (ab && ab.byteLength > 0) buffers.push(Buffer.from(ab));
          }
          const merged = Buffer.concat(buffers);
          res.writeHead(200, {
            ...COMMON_SECURITY_HEADERS,
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'public, max-age=3600',
            'Content-Length': merged.length
          });
          res.end(merged);
          return;
        } catch (err) {
          sendJson(res, 502, { ok: false, error: String(err?.message || err) });
          return;
        }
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
          settings: body.settings || null,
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

      // ======================================================================
      // LOCAL TCP <-> WEBSOCKET SERIAL BRIDGE API (PYTHON & PUTTY)
      // ======================================================================
      if (decodedPathname === '/api/serial-bridge/status' && (method === 'GET' || method === 'HEAD')) {
        sendJson(res, 200, getSerialBridgeStatus());
        return;
      }

      if (decodedPathname === '/api/serial-bridge/start' && method === 'POST') {
        const body = await readJsonBody(req);
        let requestedPort = 7777;
        if (body.port !== undefined && body.port !== null && body.port !== '') {
          const parsedPort = Number(body.port);
          if (!Number.isInteger(parsedPort) || parsedPort < 0 || parsedPort > 65535) {
            sendJson(res, 400, { ok: false, error: 'Invalid TCP port. Expected integer between 0 and 65535.' });
            return;
          }
          requestedPort = parsedPort;
        }
        const status = await startSerialBridge(requestedPort);
        sendJson(res, 200, status);
        return;
      }

      if (decodedPathname === '/api/serial-bridge/stop' && method === 'POST') {
        const status = await stopSerialBridge();
        sendJson(res, 200, status);
        return;
      }

      // ======================================================================
      // VIVADO-FREE BASYS 3 OPENXC7 BITSTREAM BUILD & JTAG FLASH API
      // ======================================================================
      if (decodedPathname === '/api/hardware/detect' && (method === 'GET' || method === 'HEAD')) {
        const result = await detectPhysicalBasys3();
        sendJson(res, 200, result);
        return;
      }

      if (decodedPathname === '/api/hardware/toolchain-status' && (method === 'GET' || method === 'HEAD')) {
        const status = getToolchainInstallStatus();
        sendJson(res, 200, { ok: true, ...status });
        return;
      }

      if (decodedPathname === '/api/hardware/install-toolchain' && method === 'POST') {
        const jobId = `hw_tc_${++jobSequence}`;
        const body = await readJsonBody(req);
        broadcastWs({
          type: 'build-start',
          jobId,
          endpoint: '/api/hardware/install-toolchain',
          stage: 'toolchain-install',
          message: 'Installing Vivado-free Basys 3 openXC7 toolchain into toolchain/basys3-win64/...'
        });

        const result = await installBasys3Toolchain({
          force: Boolean(body.force),
          onProgress: (ev) =>
            broadcastWs({ type: 'build-progress', jobId, endpoint: '/api/hardware/install-toolchain', ...ev })
        });

        await detectToolchains({ forceRefresh: true }).catch(() => {});

        broadcastWs({
          type: 'build-complete',
          jobId,
          endpoint: '/api/hardware/install-toolchain',
          ok: Boolean(result?.ok),
          durationMs: result?.durationMs || 0
        });

        sendJson(res, 200, {
          ok: Boolean(result?.ok),
          alreadyInstalled: Boolean(result?.alreadyInstalled),
          status: result?.status || getToolchainInstallStatus(),
          log: Array.isArray(result?.log) ? result.log : [],
          durationMs: result?.durationMs || 0,
          error: result?.error || null
        });
        return;
      }

      if (
        (decodedPathname === '/api/hardware/bitstream' || decodedPathname === '/api/vivado/bitstream') &&
        method === 'POST'
      ) {
        const jobId = `hw_bit_${++jobSequence}`;
        const body = await readJsonBody(req);
        broadcastWs({
          type: 'build-start',
          jobId,
          endpoint: '/api/hardware/bitstream',
          stage: 'openxc7',
          message: 'Starting Vivado-free openXC7 Basys 3 bitstream build (xc7a35tcpg236-1)...'
        });

        const result = await buildBasys3BitstreamOpenXC7({
          projectName: body.projectName || body.topModule || 'basys3_design',
          files: body.files || [],
          xdcText: body.xdcText || '',
          topModule: body.topModule || '',
          settings: body.settings || null,
          timeoutMs: body.timeoutMs,
          onProgress: (ev) => broadcastWs({ type: 'build-progress', jobId, endpoint: '/api/hardware/bitstream', ...ev })
        });

        if (result?.ok && result.bitBase64) {
          const bitBuf = Buffer.from(result.bitBase64, 'base64');
          const bitFilename = result.bitFilename || `${result.topModule || 'design'}.bit`;
          cacheBitstream(jobId, {
            buffer: bitBuf,
            bitFilename,
            bitSizeBytes: bitBuf.length,
            topModule: result.topModule || '',
            createdAt: new Date().toISOString()
          });
        }

        broadcastWs({
          type: 'build-complete',
          jobId,
          endpoint: '/api/hardware/bitstream',
          ok: Boolean(result?.ok),
          engine: result?.engine || 'openxc7-basys3',
          topModule: result?.topModule || '',
          bitFilename: result?.bitFilename || null,
          bitSizeBytes: result?.bitSizeBytes || 0,
          durationMs: result?.durationMs || 0
        });

        sendJson(res, 200, {
          ok: Boolean(result?.ok),
          engine: result?.engine || 'openxc7-basys3',
          jobId,
          topModule: result?.topModule || '',
          bitFilename: result?.bitFilename || null,
          bitSizeBytes: result?.bitSizeBytes || 0,
          idcode: result?.idcode || null,
          isBasys3: Boolean(result?.isBasys3),
          downloadUrl: result?.ok ? `/api/hardware/bitstream/${jobId}` : null,
          bitBase64: result?.bitBase64 || null,
          utilizationReport: result?.utilizationReport || '',
          timingReport: result?.timingReport || '',
          fmaxMhz: result?.fmaxMhz ?? null,
          log: Array.isArray(result?.log) ? result.log : [],
          durationMs: result?.durationMs || 0,
          toolchainMissing: Boolean(result?.toolchainMissing),
          missingComponents: Array.isArray(result?.missingComponents) ? result.missingComponents : [],
          error: result?.error || null
        });
        return;
      }

      if (
        (decodedPathname.startsWith('/api/hardware/bitstream/') || decodedPathname.startsWith('/api/vivado/bitstream/')) &&
        (method === 'GET' || method === 'HEAD')
      ) {
        const prefix = decodedPathname.startsWith('/api/hardware/bitstream/')
          ? '/api/hardware/bitstream/'
          : '/api/vivado/bitstream/';
        const jobId = decodedPathname.slice(prefix.length);
        if (!jobId || jobId.includes('/')) {
          sendJson(res, 400, { ok: false, error: 'Invalid bitstream job ID.' });
          return;
        }
        const cached = bitstreamCache.get(jobId);
        if (!cached) {
          sendJson(res, 404, { ok: false, error: `Cached bitstream "${jobId}" not found or evicted.` });
          return;
        }
        const safeDownloadName = String(cached.bitFilename || `${jobId}.bit`).replace(/[^A-Za-z0-9._-]/g, '_');
        res.writeHead(200, {
          ...COMMON_SECURITY_HEADERS,
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${safeDownloadName}"`,
          'Cache-Control': 'no-store',
          'Content-Length': cached.buffer.length
        });
        if (method === 'HEAD') res.end();
        else res.end(cached.buffer);
        return;
      }

      if (
        (decodedPathname === '/api/hardware/flash' || decodedPathname === '/api/vivado/program') &&
        method === 'POST'
      ) {
        const progJobId = `hw_flash_${++jobSequence}`;
        const body = await readJsonBody(req);

        let resolvedBitBase64 = typeof body.bitBase64 === 'string' ? body.bitBase64 : '';
        let resolvedBitFilename = body.bitFilename || `${body.topModule || 'design'}.bit`;
        let buildMeta = null;

        if (!resolvedBitBase64 && typeof body.jobId === 'string' && body.jobId.trim()) {
          const cached = bitstreamCache.get(body.jobId.trim());
          if (!cached) {
            sendJson(res, 404, {
              ok: false,
              engine: 'none',
              error: `Cached bitstream job "${body.jobId.trim()}" not found.`
            });
            return;
          }
          resolvedBitBase64 = cached.buffer.toString('base64');
          resolvedBitFilename = body.bitFilename || cached.bitFilename || 'design.bit';
        }

        // One-click build + flash when caller sends HDL files directly
        if (!resolvedBitBase64 && Array.isArray(body.files) && body.files.length > 0) {
          buildMeta = await buildBasys3BitstreamOpenXC7({
            projectName: body.projectName || body.topModule || 'basys3_design',
            files: body.files,
            xdcText: body.xdcText || '',
            topModule: body.topModule || '',
            onProgress: (ev) => broadcastWs({ type: 'build-progress', jobId: progJobId, endpoint: '/api/hardware/flash', ...ev })
          });
          if (!buildMeta.ok || !buildMeta.bitBase64) {
            sendJson(res, 200, {
              ok: false,
              stage: 'bitstream',
              engine: buildMeta.engine,
              build: buildMeta,
              error: buildMeta.error || 'Bitstream build failed.',
              log: buildMeta.log || []
            });
            return;
          }
          resolvedBitBase64 = buildMeta.bitBase64;
          resolvedBitFilename = buildMeta.bitFilename;
          const bitBuf = Buffer.from(resolvedBitBase64, 'base64');
          cacheBitstream(progJobId, {
            buffer: bitBuf,
            bitFilename: resolvedBitFilename,
            bitSizeBytes: bitBuf.length,
            topModule: buildMeta.topModule || '',
            createdAt: new Date().toISOString()
          });
        }

        broadcastWs({
          type: 'build-start',
          jobId: progJobId,
          endpoint: '/api/hardware/flash',
          stage: 'basys3-flash',
          message: `Flashing physical Basys 3 over USB-JTAG (no Vivado): ${resolvedBitFilename}`
        });

        const result = await flashPhysicalBasys3({
          bitBase64: resolvedBitBase64,
          bitFilename: resolvedBitFilename,
          freqHz: Number(body.freqHz) || 6_000_000,
          timeoutMs: body.timeoutMs,
          onProgress: (ev) => broadcastWs({ type: 'build-progress', jobId: progJobId, endpoint: '/api/hardware/flash', ...ev })
        });

        broadcastWs({
          type: 'build-complete',
          jobId: progJobId,
          endpoint: '/api/hardware/flash',
          ok: Boolean(result?.ok),
          engine: result?.engine || 'none',
          durationMs: result?.durationMs || 0
        });

        sendJson(res, 200, {
          ...result,
          jobId: progJobId,
          bitFilename: resolvedBitFilename,
          downloadUrl: `/api/hardware/bitstream/${progJobId}`,
          build: buildMeta
        });
        return;
      }

      // ======================================================================
      // DEDICATED `projects/` DISK STORAGE REST API
      // ======================================================================
      if (decodedPathname === '/api/projects' && (method === 'GET' || method === 'HEAD')) {
        const { summaries } = await scanProjectsFromDisk();
        sendJson(res, 200, {
          ok: true,
          storageDir: 'projects',
          absPath: PROJECTS_ROOT,
          projects: summaries
        });
        return;
      }

      if (decodedPathname === '/api/projects/export-bundle' && (method === 'GET' || method === 'HEAD')) {
        const { fullProjects } = await scanProjectsFromDisk();
        sendJson(res, 200, {
          ok: true,
          schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
          exportedAt: new Date().toISOString(),
          projects: fullProjects
        });
        return;
      }

      if (decodedPathname === '/api/projects/import-bundle' && method === 'POST') {
        const body = await readJsonBody(req);
        const incoming = Array.isArray(body?.projects)
          ? body.projects
          : (body?.project && typeof body.project === 'object' ? [body.project] : null);
        if (!incoming) {
          sendJson(res, 400, { ok: false, error: 'Request body must include a `projects` array.' });
          return;
        }

        // Validate all project IDs and file paths upfront before mutating disk
        const prepared = [];
        for (let i = 0; i < incoming.length; i += 1) {
          const item = incoming[i];
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            sendJson(res, 400, { ok: false, error: `Invalid project entry at index ${i}.` });
            return;
          }
          const projId = item.id
            ? assertValidProjectId(String(item.id))
            : sanitizeProjectId(item.name || item.title || `imported_project_${i + 1}`);
          const projDir = resolveSafeProjectDir(projId);
          if (Array.isArray(item.files)) {
            for (const f of item.files) {
              if (!f || typeof f !== 'object') {
                throw makeHttpError(400, `Invalid file entry in project "${projId}".`);
              }
              resolveSafeProjectFilePath(projDir, f.path);
            }
          }
          prepared.push({ id: projId, payload: item });
        }

        const imported = [];
        for (const entry of prepared) {
          const saved = await writeProjectToDisk(entry.id, entry.payload, { syncManifest: false });
          imported.push(saved);
        }
        await scanProjectsFromDisk({ forceSyncManifest: true });

        sendJson(res, 200, {
          ok: true,
          importedCount: imported.length,
          projects: imported
        });
        return;
      }

      if (decodedPathname.startsWith('/api/projects/')) {
        const rawProjectId = decodedPathname.slice('/api/projects/'.length);
        if (!rawProjectId || rawProjectId.includes('/') || !isValidProjectId(rawProjectId)) {
          sendJson(res, 400, {
            ok: false,
            error: 'Invalid project ID. Must match ^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$.'
          });
          return;
        }

        if (method === 'GET' || method === 'HEAD') {
          const project = await loadProjectFromDisk(rawProjectId);
          sendJson(res, 200, { ok: true, project });
          return;
        }

        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const project = await writeProjectToDisk(rawProjectId, body, { syncManifest: true });
          sendJson(res, 200, { ok: true, project });
          return;
        }

        if (method === 'DELETE') {
          const result = await deleteProjectFromDisk(rawProjectId);
          sendJson(res, 200, result);
          return;
        }

        sendJson(res, 405, { ok: false, error: `Method ${method} not allowed for /api/projects/:id` });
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
      closePromise = (async () => {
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
        await stopSerialBridge();
        for (const socket of sockets) {
          try {
            socket.destroy();
          } catch {
            // Ignore
          }
        }
        sockets.clear();

        if (!server.listening) {
          return;
        }
        await new Promise((resolve) => rawClose(() => resolve()));
      })();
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
  server.stopSerialBridge = stopSerialBridge;
  server.serialBridge = {
    getStatus: getSerialBridgeStatus,
    start: startSerialBridge,
    stop: stopSerialBridge
  };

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

function checkTcpPortOpen(port, host, timeoutMs = 280) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    let settled = false;
    const done = (isOpen) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(isOpen);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function probeVivadoHealthOnHost(port, host, timeoutMs = 450) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const req = http.request(
      { host, port, path: '/api/health', method: 'GET', timeout: timeoutMs },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          done(false);
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
          if (body.length > 32768) res.destroy();
        });
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            const isVivado = Boolean(
              parsed &&
              parsed.ok === true &&
              (parsed.app === 'webverilog-fpga' ||
                parsed.part === 'xc7a35tcpg236-1' ||
                String(parsed.service || '').includes('WEBverilog.FPGA'))
            );
            done(isVivado);
          } catch {
            done(false);
          }
        });
      }
    );
    req.on('timeout', () => { req.destroy(); done(false); });
    req.on('error', () => done(false));
    req.end();
  });
}

/**
 * Inspect whether a local port is free, already hosting WEBverilog.FPGA,
 * or occupied by an unrelated application on IPv4 (127.0.0.1) or IPv6 (::1).
 */
export async function probeLocalPort(port) {
  const [v4Open, v6Open] = await Promise.all([
    checkTcpPortOpen(port, '127.0.0.1'),
    checkTcpPortOpen(port, '::1')
  ]);
  if (!v4Open && !v6Open) return 'free';

  if (v4Open && (await probeVivadoHealthOnHost(port, '127.0.0.1'))) {
    return 'vivado-running';
  }
  if (v6Open && (await probeVivadoHealthOnHost(port, '::1'))) {
    return 'vivado-running';
  }
  return 'occupied-other';
}

/**
 * Start the WEBverilog.FPGA HTTP + WebSocket server.
 */
export async function startVivadoWebServer({
  port = Number(process.env.PORT) || 8080,
  host = process.env.HOST || '0.0.0.0',
  open = false,
  quiet = false,
  autoPort = false,
  maxPortScan = 25
} = {}) {
  await ensureProjectsRoot().catch(() => {});

  let chosenPort = port;
  if (autoPort && port > 0) {
    const skippedOtherPorts = [];
    let foundFreePort = null;

    for (let offset = 0; offset <= maxPortScan; offset += 1) {
      const candidate = port + offset;
      const status = await probeLocalPort(candidate);
      if (status === 'vivado-running') {
        const existingUrl = process.env.CODESPACE_NAME
          ? `https://${process.env.CODESPACE_NAME}-${candidate}.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || 'app.github.dev'}`
          : `http://127.0.0.1:${candidate}`;
        if (!quiet) {
          console.log('====================================================================');
          console.log(' WEBverilog.FPGA - Vivado 2025.2 Web Studio (Already Running)');
          console.log(` Live URL : ${existingUrl}`);
          console.log('====================================================================');
        }
        if (open) {
          maybeOpenLocalBrowser(existingUrl);
        }
        return {
          alreadyRunning: true,
          port: candidate,
          url: existingUrl,
          close: async () => {}
        };
      }
      if (status === 'free' && foundFreePort === null) {
        foundFreePort = candidate;
        // Keep scanning only if we haven't checked whether Vivado is already running on a nearby fallback port
        if (offset === 0) break;
      } else if (status === 'occupied-other') {
        skippedOtherPorts.push(candidate);
      }
    }

    if (foundFreePort !== null) {
      chosenPort = foundFreePort;
      if (!quiet && skippedOtherPorts.length > 0 && chosenPort !== port) {
        console.log(
          `[WEBverilog.FPGA] Port ${skippedOtherPorts.join(', ')} is occupied by another application. Automatically switching to free port ${chosenPort}.`
        );
      }
    }
  }

  const toolchains = await detectToolchains();
  const server = buildHttpAndWsServer({ quiet });
  server.boundHost = host;
  server.toolchains = toolchains;

  const listenOnPort = (targetPort) =>
    new Promise((resolve, reject) => {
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
      server.listen(targetPort, host);
    });

  let bound = false;
  let lastErr = null;
  const maxAttempts = autoPort && chosenPort > 0 ? maxPortScan + 1 : 1;
  for (let i = 0; i < maxAttempts; i += 1) {
    const attemptPort = chosenPort === 0 ? 0 : chosenPort + i;
    try {
      await listenOnPort(attemptPort);
      bound = true;
      break;
    } catch (err) {
      lastErr = err;
      if (!autoPort || err?.code !== 'EADDRINUSE') {
        throw err;
      }
    }
  }
  if (!bound && lastErr) throw lastErr;

  const actualPort = server.port;
  const localUrl = process.env.CODESPACE_NAME
    ? `https://${process.env.CODESPACE_NAME}-${actualPort}.${process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || 'app.github.dev'}`
    : `http://127.0.0.1:${actualPort}`;

  if (!quiet) {
    console.log('====================================================================');
    console.log(' WEBverilog.FPGA - Vivado 2025.2 Web Studio + Virtual Basys 3');
    console.log(' Target FPGA : Digilent Basys 3 (AMD Artix-7 xc7a35tcpg236-1)');
    console.log(` Listening   : ${localUrl} (host ${host}, ws /ws)`);
    console.log(` Projects Dir: ${PROJECTS_ROOT}`);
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
  const strictPortFlag = cliArgs.includes('--strict-port');
  const autoPortFlag = cliArgs.includes('--auto-port') || (!strictPortFlag && openFlag);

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
    open: openFlag,
    autoPort: autoPortFlag
  }).catch((err) => {
    console.error('[WEBverilog.FPGA] Failed to start server:', err);
    process.exitCode = 1;
  });
}
