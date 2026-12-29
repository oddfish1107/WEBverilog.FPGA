/**
 * WEBverilog.FPGA — Tinkercad-Style Interactive Breadboard & Unified Basys 3 Workbench
 * File: public/js/hardware/virtual-breadboard-ui.js
 * Patch v2025.11.1
 *
 * Ultra-smooth 60 FPS interactive hardware desk featuring:
 *   - Full Unified Digilent Basys 3 PCB (draggable, interactive switches/buttons/USB, live LEDs & 7-seg)
 *   - Draggable 830-Point MB-102 Solderless Breadboard (2-path hole renderer + O(1) math hit-testing)
 *   - Snap-to-Breadboard Mounting for INMP441 MEMS Mic & 18×19mm Purple MAX98357A Class-D Amp
 *   - Pro EDA Anti-Overlap 90° Wire Routing (Arc Bridge Jumps, Same-Net Junction Dots, Separation Casing)
 *   - Tinkercad + KiCad Wire UX: Click-Through Pin Priority, Smart Auto-Color, Full Segment/Corner/Endpoint Re-Plug Dragging
 *   - Zero-Reflow 60 FPS Interaction Pipeline (rAF coalescing, O(1) cached SVG coords, reused tooltip DOM)
 *   - Seamless Multi-Core Web Worker Bridge Integration (syncToWorker, streamed telemetry & zero-copy audio)
 *   - Realistic LCD1602 + Black PCF8574 I2C Backpack (clickable contrast trimpot & backlight jumper)
 *   - Realistic 8Ω Mini Speaker (Web Audio PCM playback) & External 5V Lab PSU (live mA telemetry)
 *   - Per-Workbench Reset Layout button & public resetLayout() method
 *
 * Works cleanly in both Browser DOM and headless Node.js ESM (zero top-level DOM access).
 */

import * as bbEngine from './breadboard-engine.js';
import {
  translateText,
  synthesizeVoiceCadencePcm,
  QUICK_VOICEBRIDGE_PHRASES,
  VoiceBridgeSpeechController,
  VB_UART_BAUD,
  encodeVoiceBridgeLcdCommand,
  encodeVoiceBridgeStatusCommand,
  encodeVoiceBridgeLatencyCommand,
  encodeVoiceBridgeFlushCommand,
  encodeVoiceBridgeAudioFrames,
} from './voicebridge-translator.js';

const {
  BB_WIRE_COLORS,
  BB_COMPONENTS,
  getBreadboardStripId,
  getBreadboardStripHoles,
  getBreadboardPreset,
  computeMountedPinHoles,
  buildOrthogonalWirePoints,
  BreadboardCircuit,
  BreadboardDeviceRuntime,
} = bbEngine;

function getRouteAllWiresOrthogonal() {
  return typeof bbEngine.routeAllWiresOrthogonal === 'function'
    ? bbEngine.routeAllWiresOrthogonal
    : null;
}

function getComputeWireCrossings() {
  return typeof bbEngine.computeWireCrossings === 'function'
    ? bbEngine.computeWireCrossings
    : null;
}

const SMART_SIGNAL_PALETTE = Object.freeze([
  '#3b82f6', // Blue
  '#22c55e', // Green
  '#eab308', // Yellow
  '#a855f7', // Purple
  '#f97316', // Orange
  '#06b6d4', // Cyan
  '#ec4899', // Pink
  '#e2e8f0', // White
]);

function classifyPinRoleForColor(pinId) {
  if (typeof pinId !== 'string' || !pinId) return null;
  if (pinId.startsWith('bb:')) {
    if (/^bb:(top_neg|bot_neg)_\d+$/i.test(pinId)) return 'gnd';
    if (/^bb:(top_pos|bot_pos)_\d+$/i.test(pinId)) return 'pwr';
    return null;
  }
  const colon = pinId.indexOf(':');
  if (colon > 0) {
    const compId = pinId.slice(0, colon);
    const pinName = pinId.slice(colon + 1);
    const pinDef = BB_COMPONENTS?.[compId]?.pinMap?.[pinName];
    if (pinDef) {
      if (
        pinDef.rail === 'BASYS_GND' ||
        pinDef.rail === 'PSU_GND' ||
        pinDef.expects === 'GND' ||
        pinDef.fpgaBall === 'GND'
      ) {
        return 'gnd';
      }
      if (
        pinDef.rail === 'PSU_5V' ||
        pinDef.rail === 'BASYS_3V3' ||
        pinDef.expects === '5V' ||
        pinDef.expects === '3.3V' ||
        pinDef.fpgaBall === '3V3'
      ) {
        return 'pwr';
      }
    }
    const upper = pinName.toUpperCase();
    if (upper === 'GND' || upper === 'VSS' || upper.includes('GND')) return 'gnd';
    if (upper === 'V5' || upper === '5V' || upper === 'VIN' || upper === '3V3' || upper === 'VDD' || upper === 'VCC') {
      return 'pwr';
    }
  }
  return null;
}

function fallbackPickSmartWireColor(fromPin, toPin = '', existingWires = []) {
  const r1 = classifyPinRoleForColor(fromPin);
  const r2 = classifyPinRoleForColor(toPin);
  if (r1 === 'gnd' || r2 === 'gnd') return '#1f2937'; // Black (GND)
  if (r1 === 'pwr' || r2 === 'pwr') return '#ef4444'; // Red (5V / 3V3 / VDD / VCC)

  const wires = Array.isArray(existingWires) ? existingWires : [];
  const counts = new Map(SMART_SIGNAL_PALETTE.map((hex) => [hex.toLowerCase(), 0]));
  let lastHex = '';
  for (let i = 0; i < wires.length; i++) {
    const c = (wires[i]?.color || '').toLowerCase();
    if (counts.has(c)) {
      counts.set(c, counts.get(c) + 1);
      lastHex = c;
    }
  }
  let bestHex = SMART_SIGNAL_PALETTE[0];
  let bestScore = Infinity;
  for (let i = 0; i < SMART_SIGNAL_PALETTE.length; i++) {
    const hex = SMART_SIGNAL_PALETTE[i];
    const low = hex.toLowerCase();
    const score = (counts.get(low) ?? 0) + (low === lastHex ? 0.5 : 0);
    if (score < bestScore) {
      bestScore = score;
      bestHex = hex;
    }
  }
  return bestHex;
}

function resolveSmartWireColor(fromPin, toPin = '', existingWires = []) {
  if (typeof bbEngine.pickSmartWireColor === 'function') {
    try {
      const picked = bbEngine.pickSmartWireColor(fromPin, toPin, existingWires);
      if (typeof picked === 'string' && picked.trim()) return picked;
    } catch {
      // Fall through to inline smart color fallback
    }
  }
  return fallbackPickSmartWireColor(fromPin, toPin, existingWires);
}

import {
  VBB_BB_COL_PITCH,
  VBB_BB_ROW_PITCH,
  VBB_BB_RAVINE_GAP,
  VBB_BB_COL_START_X,
  VBB_BB_WIDTH,
  VBB_BB_HEIGHT,
  VBB_BB_ROWS_Y,
  VBB_COMPONENT_PIN_OFFSETS,
  buildUnifiedBasys3BoardSvg,
  buildRealisticMax98357aSvg,
  buildRealisticInmp441Svg,
  buildRealisticLcd1602I2cSvg,
  buildRealisticSpeakerSvg,
  buildRealisticPsuSvg,
} from './breadboard-components-svg.js';

const VBB_STYLES_ID = 'vbb-styles-v2';
const STORAGE_KEY = 'webverilog_breadboard_wires_v1';
const LAYOUT_STORAGE_KEY = 'webverilog_breadboard_layout_v2';
const SVG_NS = 'http://www.w3.org/2000/svg';

const VIEW_W = 1320;
const VIEW_H = 660;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3.2;
const MAX_UNDO = 40;
const VISUAL_THROTTLE_MS = 33; // ~30 FPS telemetry visual updates
const DRAG_THRESHOLD_PX = 3;

const BB_TOP_ROWS = ['a', 'b', 'c', 'd', 'e'];
const BB_BOT_ROWS = ['f', 'g', 'h', 'i', 'j'];
const BB_ALL_TERM_ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
const BB_RAIL_NAMES = ['top_pos', 'top_neg', 'bot_pos', 'bot_neg'];
const MOUNTABLE_MODULES = ['inmp441', 'max98357a'];

const DEFAULT_LCD_CONTRAST = 0.85;
const DEFAULT_LCD_BACKLIGHT = true;

// Spacious, zero-overlap default lab desk layout inside viewBox="0 0 1320 660"
const DEFAULT_POSITIONS = Object.freeze({
  basys3_board: Object.freeze({ x: 24,  y: 20 }),
  speaker_8ohm: Object.freeze({ x: 528, y: 28 }),
  psu_5v:       Object.freeze({ x: 716, y: 24 }),
  lcd1602_i2c:  Object.freeze({ x: 940, y: 22 }),
  breadboard:   Object.freeze({ x: 88,  y: 396 }),
  // Parts tray positions when unmounted (empty preset)
  inmp441:      Object.freeze({ x: 966, y: 256 }),
  max98357a:    Object.freeze({ x: 966, y: 404 }),
});

const FALLBACK_WIRE_SWATCHES = [
  { name: 'Red',    hex: '#ef4444' },
  { name: 'Black',  hex: '#1f2937' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Yellow', hex: '#eab308' },
  { name: 'Green',  hex: '#22c55e' },
  { name: 'Blue',   hex: '#3b82f6' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'White',  hex: '#e2e8f0' },
];

const PRESET_OPTIONS = [
  { id: 'empty',                 label: 'Empty — Self Wire' },
  { id: 'audio_duplex_ja',       label: 'Audio Song Công (JA)' },
  { id: 'voicebridge_full',      label: 'Full VoiceBridge (JA + JB LCD)' },
  { id: 'ducduy_voicebridge_v1', label: 'DucDuy VoiceBridge V1 (JA + JB LCD + 5V)' },
];

const MIC_SOURCE_OPTIONS = [
  { id: 'voice_burst', label: 'Voice Burst (VAD Test)' },
  { id: 'sine440',     label: 'Sine 440 Hz' },
  { id: 'sine1k',      label: 'Sine 1 kHz' },
  { id: 'live_mic',    label: 'Live Browser Mic' },
];

const DEVICE_BADGE_LIST = [
  { key: 'inmp441',      label: 'INMP441' },
  { key: 'max98357a',    label: 'MAX98357A' },
  { key: 'speaker_8ohm', label: 'Speaker 8Ω' },
  { key: 'psu_5v',       label: '5V PSU' },
  { key: 'lcd1602_i2c',  label: 'LCD1602 I2C' },
];

const INTERACTIVE_NO_DRAG_SELECTOR = [
  '[data-pin-id]',
  '[data-interactive="true"]',
  '[data-no-drag="true"]',
  '[data-basys3-action]',
  '[data-basys3-btn]',
  '[data-basys3-sw]',
  '[data-lcd-action]',
  '[data-switch-index]',
  '[data-button-name]',
  '[data-usb-toggle]',
  '[data-lcd-jumper]',
  '[data-lcd-pot]',
  '.vbb-interactive',
  '.vbb-b3-sw',
  '.vbb-b3-btn',
  '.vbb-b3-usb',
  '.vbb-lcd-jumper',
  '.vbb-lcd-pot',
  'button',
  'input',
  'select',
].join(', ');

/* ============================================================================
 * Pure Math & Geometry Helpers (Zero DOM Access)
 * ========================================================================== */

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) el.setAttribute(k, String(v));
  }
  return el;
}

function setAttrIfChanged(el, attr, value) {
  if (!el) return;
  const s = String(value);
  if (el.getAttribute(attr) !== s) {
    el.setAttribute(attr, s);
  }
}

function setTextIfChanged(el, value) {
  if (!el) return;
  const s = String(value);
  if (el.textContent !== s) {
    el.textContent = s;
  }
}

function normalizeWireSwatches(source) {
  if (Array.isArray(source) && source.length > 0) {
    const out = [];
    for (let i = 0; i < source.length; i++) {
      const item = source[i];
      if (typeof item === 'string') {
        const fb = FALLBACK_WIRE_SWATCHES.find((s) => s.hex.toLowerCase() === item.toLowerCase());
        out.push({ name: fb ? fb.name : `Wire ${i + 1}`, hex: item });
      } else if (item && typeof item === 'object') {
        const hex = item.hex || item.color || item.value;
        if (hex) {
          out.push({ name: item.name || item.label || item.id || `Color ${i + 1}`, hex });
        }
      }
    }
    if (out.length > 0) return out;
  }
  return FALLBACK_WIRE_SWATCHES.slice();
}

/**
 * Local X coordinate inside the 830-point breadboard for power rail hole 1..50.
 * 10 groups of 5 holes symmetrically aligned across VBB_BB_WIDTH (816px).
 */
function railHoleLocalX(index1Based) {
  const idx0 = index1Based - 1;
  const g = Math.floor(idx0 / 5);
  const k = idx0 % 5;
  const colPos = 1.5 + g * 6 + (g >= 5 ? 1 : 0) + k;
  return VBB_BB_COL_START_X + colPos * VBB_BB_COL_PITCH;
}

/**
 * Local X coordinate inside the 830-point breadboard for terminal column 1..63.
 */
function termHoleLocalX(col1Based) {
  return VBB_BB_COL_START_X + (col1Based - 1) * VBB_BB_COL_PITCH;
}

/**
 * Parses a breadboard hole ID ('bb:c14_a' or 'bb:bot_neg_12') into local { x, y }.
 * Pure O(1) arithmetic — zero map lookups needed for geometry!
 */
function getBreadboardHoleLocalPos(holeId) {
  if (typeof holeId !== 'string' || !holeId.startsWith('bb:')) return null;
  const body = holeId.slice(3);
  if (body.charCodeAt(0) === 99 /* 'c' */) {
    const sep = body.indexOf('_');
    if (sep < 2) return null;
    const col = Number(body.slice(1, sep));
    const row = body.slice(sep + 1);
    const y = VBB_BB_ROWS_Y[row];
    if (!Number.isFinite(y) || col < 1 || col > 63) return null;
    return { x: termHoleLocalX(col), y };
  }
  const lastSep = body.lastIndexOf('_');
  if (lastSep < 4) return null;
  const railName = body.slice(0, lastSep);
  const idx = Number(body.slice(lastSep + 1));
  const y = VBB_BB_ROWS_Y[railName];
  if (!Number.isFinite(y) || idx < 1 || idx > 50) return null;
  return { x: railHoleLocalX(idx), y };
}

/**
 * O(1) mathematical hit-test of breadboard-local (lx, ly) to exact holeId or null.
 */
function hitTestBreadboardLocal(lx, ly) {
  if (lx < 20 || lx > VBB_BB_WIDTH - 20 || ly < 6 || ly > VBB_BB_HEIGHT - 6) return null;
  const hitR = 5.6;

  // 1. Check power rails (top_pos, top_neg, bot_pos, bot_neg)
  for (let i = 0; i < BB_RAIL_NAMES.length; i++) {
    const railName = BB_RAIL_NAMES[i];
    const ry = VBB_BB_ROWS_Y[railName];
    if (Math.abs(ly - ry) <= hitR) {
      const u = (lx - VBB_BB_COL_START_X) / VBB_BB_COL_PITCH - 1.5;
      if (u < -0.5 || u > 59.5) return null;
      let uAdj = u;
      if (u >= 30.4) {
        uAdj = u - 1;
      } else if (u > 28.6) {
        return null; // center split gap between group 5 and group 6
      }
      const g = Math.floor((uAdj + 0.5) / 6);
      const k = Math.round(uAdj - g * 6);
      if (g < 0 || g > 9 || k < 0 || k > 4) return null;
      const idx = g * 5 + k + 1;
      if (Math.abs(lx - railHoleLocalX(idx)) <= hitR) {
        return `bb:${railName}_${idx}`;
      }
      return null;
    }
  }

  // 2. Check terminal rows (a..e, f..j)
  for (let i = 0; i < BB_ALL_TERM_ROWS.length; i++) {
    const row = BB_ALL_TERM_ROWS[i];
    const ry = VBB_BB_ROWS_Y[row];
    if (Math.abs(ly - ry) <= hitR) {
      const col = Math.round((lx - VBB_BB_COL_START_X) / VBB_BB_COL_PITCH) + 1;
      if (col < 1 || col > 63) return null;
      if (Math.abs(lx - termHoleLocalX(col)) <= hitR) {
        return `bb:c${col}_${row}`;
      }
      return null;
    }
  }

  return null;
}

/**
 * Deduplicates near-identical consecutive points for clean SVG polyline rendering.
 */
function dedupPolylinePoints(pts) {
  if (!Array.isArray(pts) || pts.length === 0) return [];
  const clean = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = clean[clean.length - 1];
    const cur = pts[i];
    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) >= 0.5) {
      clean.push(cur);
    }
  }
  return clean;
}

/**
 * Builds an SVG path string with crisp rounded 90-degree corners from an ordered point array.
 */
function buildPolylinePath(pts, cornerR = 6) {
  if (!Array.isArray(pts) || pts.length < 2) return '';
  const clean = dedupPolylinePoints(pts);
  if (clean.length < 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[pts.length - 1].x.toFixed(1)} ${pts[pts.length - 1].y.toFixed(1)}`;
  }

  const parts = [`M ${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)}`];
  for (let i = 1; i < clean.length - 1; i++) {
    const prev = clean[i - 1];
    const curr = clean[i];
    const next = clean[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(cornerR, d1 * 0.42, d2 * 0.42);
    if (r < 1.2) {
      parts.push(`L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`);
      continue;
    }
    const ax = curr.x - ((curr.x - prev.x) / d1) * r;
    const ay = curr.y - ((curr.y - prev.y) / d1) * r;
    const bx = curr.x + ((next.x - curr.x) / d2) * r;
    const by = curr.y + ((next.y - curr.y) / d2) * r;
    parts.push(`L ${ax.toFixed(1)} ${ay.toFixed(1)}`);
    parts.push(`Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
  }
  const last = clean[clean.length - 1];
  parts.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return parts.join(' ');
}

/**
 * Builds an SVG path string with rounded 90-degree corners AND crisp semi-circular
 * wire-jump bridge arcs (`A 5.5 5.5 0 0 ...`) at every crossing point.
 * Adjacent jumps closer than 12px on the same segment are cleanly merged into one smooth bridge span.
 */
function buildPolylinePathWithJumps(pts, jumps, cornerR = 6, jumpRadius = 5.5) {
  if (!Array.isArray(pts) || pts.length < 2) return '';
  if (!Array.isArray(jumps) || jumps.length === 0) {
    return buildPolylinePath(pts, cornerR);
  }

  const clean = dedupPolylinePoints(pts);
  if (clean.length < 2) {
    return buildPolylinePath(pts, cornerR);
  }

  const segCount = clean.length - 1;
  const segLens = new Array(segCount);
  for (let i = 0; i < segCount; i++) {
    segLens[i] = Math.hypot(clean[i + 1].x - clean[i].x, clean[i + 1].y - clean[i].y);
  }

  // Precompute rounded corner trim radius at each interior vertex
  const vertexR = new Array(clean.length).fill(0);
  for (let i = 1; i < clean.length - 1; i++) {
    const r = Math.min(cornerR, segLens[i - 1] * 0.42, segLens[i] * 0.42);
    vertexR[i] = r >= 1.2 ? r : 0;
  }

  // Group jumps onto segments (supports explicit segIndex or geometric projection)
  const jumpsBySeg = new Map();
  const pushSegJump = (segIdx, sVal) => {
    let list = jumpsBySeg.get(segIdx);
    if (!list) {
      list = [];
      jumpsBySeg.set(segIdx, list);
    }
    list.push(sVal);
  };

  for (let k = 0; k < jumps.length; k++) {
    const j = jumps[k];
    if (!j || !Number.isFinite(j.x) || !Number.isFinite(j.y)) continue;

    let matchedSeg = -1;
    let matchedS = 0;

    const explicitSeg = Number.isInteger(j.segIndex)
      ? j.segIndex
      : (Number.isInteger(j.segmentIndex) ? j.segmentIndex : (Number.isInteger(j.segIdx) ? j.segIdx : -1));

    if (explicitSeg >= 0 && explicitSeg < segCount && segLens[explicitSeg] > 1) {
      const a = clean[explicitSeg];
      const b = clean[explicitSeg + 1];
      const L = segLens[explicitSeg];
      const ux = (b.x - a.x) / L;
      const uy = (b.y - a.y) / L;
      const dx = j.x - a.x;
      const dy = j.y - a.y;
      const s = dx * ux + dy * uy;
      const perp = Math.abs(dx * -uy + dy * ux);
      if (perp <= 2.5 && s >= 0 && s <= L) {
        matchedSeg = explicitSeg;
        matchedS = s;
      }
    }

    if (matchedSeg < 0) {
      for (let i = 0; i < segCount; i++) {
        const L = segLens[i];
        if (L <= 1) continue;
        const a = clean[i];
        const b = clean[i + 1];
        const ux = (b.x - a.x) / L;
        const uy = (b.y - a.y) / L;
        const dx = j.x - a.x;
        const dy = j.y - a.y;
        const s = dx * ux + dy * uy;
        const perp = Math.abs(dx * -uy + dy * ux);
        if (perp <= 2.0 && s >= 0 && s <= L) {
          matchedSeg = i;
          matchedS = s;
          break;
        }
      }
    }

    if (matchedSeg >= 0) {
      pushSegJump(matchedSeg, matchedS);
    }
  }

  const parts = [`M ${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)}`];

  for (let i = 0; i < segCount; i++) {
    const a = clean[i];
    const b = clean[i + 1];
    const L = segLens[i];
    if (L < 0.5) continue;

    const ux = (b.x - a.x) / L;
    const uy = (b.y - a.y) / L;
    const rStart = vertexR[i];
    const rEnd = vertexR[i + 1];

    const segJumps = jumpsBySeg.get(i);
    if (segJumps && segJumps.length > 0) {
      const minS = rStart + jumpRadius + 1.0;
      const maxS = L - rEnd - jumpRadius - 1.0;
      const valid = [];
      for (let m = 0; m < segJumps.length; m++) {
        const sv = segJumps[m];
        if (sv >= minS && sv <= maxS) valid.push(sv);
      }
      if (valid.length > 0) {
        valid.sort((u, v) => u - v);

        // Cluster adjacent jumps within 12px into one smooth bridge span
        const clusters = [];
        let curCluster = { first: valid[0], last: valid[0], count: 1 };
        for (let m = 1; m < valid.length; m++) {
          if (valid[m] - curCluster.last < 12) {
            curCluster.last = valid[m];
            curCluster.count++;
          } else {
            clusters.push(curCluster);
            curCluster = { first: valid[m], last: valid[m], count: 1 };
          }
        }
        clusters.push(curCluster);

        const isHoriz = Math.abs(ux) >= Math.abs(uy);
        // Horizontal always arches UP (-Y); Vertical always arches RIGHT (+X)
        const sweep = isHoriz ? (ux >= 0 ? 1 : 0) : (uy >= 0 ? 1 : 0);

        let cursorS = rStart;
        for (let c = 0; c < clusters.length; c++) {
          const cl = clusters[c];
          const sEntry = Math.max(cursorS + 0.5, cl.first - jumpRadius);
          const sExit = Math.min(L - rEnd - 0.5, cl.last + jumpRadius);
          if (sExit - sEntry < 3) continue;

          const ex = a.x + ux * sEntry;
          const ey = a.y + uy * sEntry;
          const xx = a.x + ux * sExit;
          const xy = a.y + uy * sExit;

          const halfSpan = (sExit - sEntry) * 0.5;
          const rx = cl.count === 1 ? jumpRadius : (isHoriz ? halfSpan : jumpRadius);
          const ry = cl.count === 1 ? jumpRadius : (isHoriz ? jumpRadius : halfSpan);

          parts.push(`L ${ex.toFixed(1)} ${ey.toFixed(1)}`);
          parts.push(`A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 ${sweep} ${xx.toFixed(1)} ${xy.toFixed(1)}`);
          cursorS = sExit;
        }
      }
    }

    if (i < segCount - 1) {
      if (rEnd >= 1.2) {
        const next = clean[i + 2];
        const nextLen = segLens[i + 1];
        const ax = b.x - ux * rEnd;
        const ay = b.y - uy * rEnd;
        const bx = b.x + ((next.x - b.x) / nextLen) * rEnd;
        const by = b.y + ((next.y - b.y) / nextLen) * rEnd;
        parts.push(`L ${ax.toFixed(1)} ${ay.toFixed(1)}`);
        parts.push(`Q ${b.x.toFixed(1)} ${b.y.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
      } else {
        parts.push(`L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
      }
    } else {
      parts.push(`L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
    }
  }

  return parts.join(' ');
}

/**
 * Fallback multi-wire orthogonal router if breadboard-engine.js does not yet export routeAllWiresOrthogonal.
 */
function fallbackRouteAllWiresOrthogonal(specs) {
  return specs.map((spec, idx) => ({
    ...spec,
    points: typeof buildOrthogonalWirePoints === 'function'
      ? buildOrthogonalWirePoints(spec.p0, spec.waypoints || [], spec.p1, idx)
      : [spec.p0, spec.p1],
  }));
}

/**
 * Fallback crossing & same-net junction detector if breadboard-engine.js does not yet export computeWireCrossings.
 */
function fallbackComputeWireCrossings(routedWires, { cornerMargin = 7 } = {}) {
  const jumpsByWireId = {};
  const junctions = [];
  const seenJunctions = new Set();

  const wireSegs = routedWires.map((rw) => {
    const pts = Array.isArray(rw.points) ? rw.points : [];
    const segs = [];
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const horiz = Math.abs(b.y - a.y) < 0.5 && Math.abs(b.x - a.x) >= 1;
      const vert = Math.abs(b.x - a.x) < 0.5 && Math.abs(b.y - a.y) >= 1;
      if (horiz || vert) {
        segs.push({
          segIndex: s,
          horiz,
          x1: Math.min(a.x, b.x),
          x2: Math.max(a.x, b.x),
          y1: Math.min(a.y, b.y),
          y2: Math.max(a.y, b.y),
        });
      }
    }
    return { wire: rw, segs };
  });

  for (let i = 0; i < wireSegs.length; i++) {
    const wi = wireSegs[i];
    for (let j = i + 1; j < wireSegs.length; j++) {
      const wj = wireSegs[j];
      const sameNet = Boolean(wi.wire.netId && wj.wire.netId && wi.wire.netId === wj.wire.netId);
      for (let si = 0; si < wi.segs.length; si++) {
        const a = wi.segs[si];
        for (let sj = 0; sj < wj.segs.length; sj++) {
          const b = wj.segs[sj];
          if (a.horiz === b.horiz) continue;
          const h = a.horiz ? a : b;
          const v = a.horiz ? b : a;
          const ix = v.x1;
          const iy = h.y1;
          if (
            ix > h.x1 + cornerMargin && ix < h.x2 - cornerMargin &&
            iy > v.y1 + cornerMargin && iy < v.y2 - cornerMargin
          ) {
            if (sameNet) {
              const key = `${Math.round(ix)},${Math.round(iy)}`;
              if (!seenJunctions.has(key)) {
                seenJunctions.add(key);
                junctions.push({
                  x: ix,
                  y: iy,
                  netId: wi.wire.netId,
                  color: wi.wire.color || wj.wire.color || '#3b82f6',
                });
              }
            } else {
              // Top wire (wj, drawn later) jumps over bottom wire (wi)
              const wid = wj.wire.id;
              if (!jumpsByWireId[wid]) jumpsByWireId[wid] = [];
              jumpsByWireId[wid].push({ segIndex: b.segIndex, x: ix, y: iy, otherWireId: wi.wire.id });
            }
          }
        }
      }
    }
  }

  return { jumpsByWireId, junctions };
}

/**
 * Finds the segment index (0..pts.length-2) closest to point `pt`.
 */
function findClosestSegmentIndex(pts, pt) {
  if (!Array.isArray(pts) || pts.length < 2 || !pt) return 0;
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 1e-6) {
      t = clamp(((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq, 0, 1);
    }
    const px = a.x + t * dx;
    const py = a.y + t * dy;
    const dSq = (pt.x - px) * (pt.x - px) + (pt.y - py) * (pt.y - py);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Computes new interior waypoints when dragging ANY orthogonal segment —
 * interior segments slide perpendicular; outer / 2-point / L-wire segments
 * auto-split cleanly into a 90-degree Z-jog while keeping both pin endpoints fixed.
 */
function computeSegmentDragWaypoints(origPts, segIndex, orient, segKind, snappedVal) {
  if (!Array.isArray(origPts) || origPts.length < 2) return [];
  const segCount = origPts.length - 1;
  if (segIndex < 0 || segIndex >= segCount) return origPts.slice(1, -1);

  if (segKind === 'interior' && segIndex > 0 && segIndex < segCount - 1) {
    const pts = origPts.map((p) => ({ x: p.x, y: p.y }));
    if (orient === 'h') {
      pts[segIndex].y = snappedVal;
      pts[segIndex + 1].y = snappedVal;
    } else {
      pts[segIndex].x = snappedVal;
      pts[segIndex + 1].x = snappedVal;
    }
    return pts.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  // Outer / 2-point straight / L-wire segment auto-split into crisp 90-degree Z-jog
  const a = origPts[segIndex];
  const b = origPts[segIndex + 1];
  const isFirst = segIndex === 0;
  const isLast = segIndex === segCount - 1;

  if (orient === 'h') {
    const origY = a.y;
    if (Math.abs(snappedVal - origY) < 2) {
      return origPts.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    }
    const span = b.x - a.x;
    const absSpan = Math.abs(span);
    const dir = span >= 0 ? 1 : -1;
    const stub = Math.min(16, Math.max(6, absSpan * 0.22));
    const xA = Math.round(a.x + dir * stub);
    const xB = Math.round(b.x - dir * stub);

    if (isFirst && isLast) {
      // 2-point straight horizontal wire -> clean 3-segment U/Z-jog keeping both pins fixed
      return [
        { x: xA, y: Math.round(origY) },
        { x: xA, y: snappedVal },
        { x: xB, y: snappedVal },
        { x: xB, y: Math.round(origY) },
      ];
    }

    const prefix = origPts.slice(0, segIndex).map((p) => ({ x: p.x, y: p.y }));
    const suffix = origPts.slice(segIndex + 2).map((p) => ({ x: p.x, y: p.y }));
    const result = [];

    if (isFirst) {
      // First segment: keep p0 fixed, leave short stub to xA, jog vertically to snappedVal
      result.push({ x: a.x, y: a.y }, { x: xA, y: origY }, { x: xA, y: snappedVal });
      const nextPt = suffix[0];
      const nextIsVert = nextPt && Math.abs(nextPt.x - b.x) < 0.5;
      if (nextIsVert) {
        result.push({ x: b.x, y: snappedVal });
      } else {
        result.push({ x: xB, y: snappedVal }, { x: xB, y: origY }, { x: b.x, y: b.y });
      }
      result.push(...suffix);
    } else {
      // Last segment: move previous bend if incoming is vertical, keep p1 fixed with short stub from xB
      result.push(...prefix);
      const prevPt = prefix[prefix.length - 1];
      const prevIsVert = prevPt && Math.abs(prevPt.x - a.x) < 0.5;
      if (prevIsVert) {
        result.push({ x: a.x, y: snappedVal });
      } else {
        result.push({ x: a.x, y: a.y }, { x: xA, y: origY }, { x: xA, y: snappedVal });
      }
      result.push({ x: xB, y: snappedVal }, { x: xB, y: origY }, { x: b.x, y: b.y });
    }
    return dedupPolylinePoints(result).slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  // Vertical outer segment dragged horizontally to snappedVal (X)
  const origX = a.x;
  if (Math.abs(snappedVal - origX) < 2) {
    return origPts.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }
  const span = b.y - a.y;
  const absSpan = Math.abs(span);
  const dir = span >= 0 ? 1 : -1;
  const stub = Math.min(16, Math.max(6, absSpan * 0.22));
  const yA = Math.round(a.y + dir * stub);
  const yB = Math.round(b.y - dir * stub);

  if (isFirst && isLast) {
    // 2-point straight vertical wire -> clean 3-segment U/Z-jog keeping both pins fixed
    return [
      { x: Math.round(origX), y: yA },
      { x: snappedVal, y: yA },
      { x: snappedVal, y: yB },
      { x: Math.round(origX), y: yB },
    ];
  }

  const prefix = origPts.slice(0, segIndex).map((p) => ({ x: p.x, y: p.y }));
  const suffix = origPts.slice(segIndex + 2).map((p) => ({ x: p.x, y: p.y }));
  const result = [];

  if (isFirst) {
    result.push({ x: a.x, y: a.y }, { x: origX, y: yA }, { x: snappedVal, y: yA });
    const nextPt = suffix[0];
    const nextIsHoriz = nextPt && Math.abs(nextPt.y - b.y) < 0.5;
    if (nextIsHoriz) {
      result.push({ x: snappedVal, y: b.y });
    } else {
      result.push({ x: snappedVal, y: yB }, { x: origX, y: yB }, { x: b.x, y: b.y });
    }
    result.push(...suffix);
  } else {
    result.push(...prefix);
    const prevPt = prefix[prefix.length - 1];
    const prevIsHoriz = prevPt && Math.abs(prevPt.y - a.y) < 0.5;
    if (prevIsHoriz) {
      result.push({ x: snappedVal, y: a.y });
    } else {
      result.push({ x: a.x, y: a.y }, { x: origX, y: yA }, { x: snappedVal, y: yA });
    }
    result.push({ x: snappedVal, y: yB }, { x: origX, y: yB }, { x: b.x, y: b.y });
  }
  return dedupPolylinePoints(result).slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
}

/**
 * Computes new interior waypoints when dragging a wire corner handle `origPts[cornerIndex]`
 * to `(snappedX, snappedY)`. Keeps 90-degree orthogonality crisp in orthogonal mode, or
 * moves freely in free mode.
 */
function computeCornerDragWaypoints(origPts, cornerIndex, snappedX, snappedY, routingMode) {
  if (!Array.isArray(origPts) || cornerIndex < 1 || cornerIndex >= origPts.length - 1) {
    return [];
  }
  if (routingMode !== 'orthogonal') {
    const pts = origPts.map((p) => ({ x: p.x, y: p.y }));
    pts[cornerIndex] = { x: snappedX, y: snappedY };
    return pts.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  const pts = origPts.map((p) => ({ x: p.x, y: p.y }));
  const prevOrig = origPts[cornerIndex - 1];
  const currOrig = origPts[cornerIndex];
  const nextOrig = origPts[cornerIndex + 1];
  const inHoriz = Math.abs(prevOrig.y - currOrig.y) < 0.5;
  const outHoriz = Math.abs(currOrig.y - nextOrig.y) < 0.5;

  pts[cornerIndex] = { x: snappedX, y: snappedY };

  let preInsert = null;
  if (cornerIndex - 1 > 0) {
    if (inHoriz) {
      pts[cornerIndex - 1].y = snappedY;
    } else {
      pts[cornerIndex - 1].x = snappedX;
    }
  } else {
    // Previous point is fixed p0: insert clean orthogonal step if moved off axis
    if (inHoriz && Math.abs(snappedY - prevOrig.y) >= 1) {
      preInsert = { x: prevOrig.x, y: snappedY };
    } else if (!inHoriz && Math.abs(snappedX - prevOrig.x) >= 1) {
      preInsert = { x: snappedX, y: prevOrig.y };
    }
  }

  let postInsert = null;
  if (cornerIndex + 1 < pts.length - 1) {
    if (outHoriz) {
      pts[cornerIndex + 1].y = snappedY;
    } else {
      pts[cornerIndex + 1].x = snappedX;
    }
  } else {
    // Next point is fixed p1: insert clean orthogonal step if moved off axis
    if (outHoriz && Math.abs(snappedY - nextOrig.y) >= 1) {
      postInsert = { x: nextOrig.x, y: snappedY };
    } else if (!outHoriz && Math.abs(snappedX - nextOrig.x) >= 1) {
      postInsert = { x: snappedX, y: nextOrig.y };
    }
  }

  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (i === cornerIndex && preInsert) out.push(preInsert);
    out.push(pts[i]);
    if (i === cornerIndex && postInsert) out.push(postInsert);
  }
  return dedupPolylinePoints(out).slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
}

/**
 * Formats a compact endpoint label for wire hover tooltips (e.g. "JA1 (J1)", "bb:c14_b").
 */
function formatEndpointShort(pinId) {
  if (typeof pinId !== 'string') return '';
  if (pinId.startsWith('bb:')) return pinId;
  const colon = pinId.indexOf(':');
  if (colon > 0) {
    const compId = pinId.slice(0, colon);
    const pinName = pinId.slice(colon + 1);
    const pinDef = BB_COMPONENTS?.[compId]?.pinMap?.[pinName];
    if (pinDef?.fpgaBall) {
      return `${pinName} (${pinDef.fpgaBall})`;
    }
    const shortComp = compId === 'inmp441' ? 'INMP441'
      : (compId === 'max98357a' ? 'MAX98357A'
      : (compId === 'lcd1602_i2c' ? 'LCD1602'
      : (compId === 'psu_5v' ? '5V PSU'
      : (compId === 'speaker_8ohm' ? 'Speaker' : compId))));
    return `${shortComp}:${pinName}`;
  }
  return pinId;
}

/**
 * Smooth Tinkercad jumper-wire path for 'free' routing mode.
 */
function buildFreeWirePath(p0, waypoints, p1, archSeed = 0) {
  if (!p0 || !p1) return '';
  const hasWp = Array.isArray(waypoints) && waypoints.length > 0;
  if (!hasWp) {
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 14) {
      return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const mx = (p0.x + p1.x) * 0.5;
    const my = (p0.y + p1.y) * 0.5;
    const nx = -dy / dist;
    const ny = dx / dist;
    const dir = (archSeed % 2 === 0 ? 1 : -1);
    const lift = Math.min(26, Math.max(8, dist * 0.08)) * dir;
    const cx = mx + nx * lift;
    const cy = my + ny * lift;
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return buildPolylinePath([p0, ...waypoints, p1], 10);
}

/**
 * Computes SVG wire path in either 'orthogonal' (90-degree) or 'free' mode.
 */
function buildWirePathByMode(mode, p0, waypoints, p1, laneIndex = 0) {
  if (!p0 || !p1) return '';
  if (mode === 'orthogonal' && typeof buildOrthogonalWirePoints === 'function') {
    const pts = buildOrthogonalWirePoints(p0, Array.isArray(waypoints) ? waypoints : [], p1, laneIndex);
    if (Array.isArray(pts) && pts.length >= 2) {
      return buildPolylinePath(pts, 6);
    }
  }
  return buildFreeWirePath(p0, waypoints, p1, laneIndex);
}

function safeStorageGet(key) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function safeStorageRemove(key) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

function formatPinTitleAndDesc(pinId) {
  if (typeof pinId !== 'string') return { title: '', desc: '', isBreadboard: false };
  if (pinId.startsWith('bb:')) {
    const body = pinId.slice(3);
    if (body.startsWith('c')) {
      const [colStr, row] = body.slice(1).split('_');
      const half = row <= 'e' ? 'Top Strip (a–e)' : 'Bottom Strip (f–j)';
      return {
        title: `Breadboard ${colStr}${(row || '').toUpperCase()}`,
        desc: `Column ${colStr} ${half}`,
        isBreadboard: true,
      };
    }
    const lastSep = body.lastIndexOf('_');
    const rail = body.slice(0, lastSep);
    const num = body.slice(lastSep + 1);
    const railLabel = rail === 'top_pos' ? 'Top + Rail'
      : (rail === 'top_neg' ? 'Top − Rail'
      : (rail === 'bot_pos' ? 'Bottom + Rail' : 'Bottom − Rail'));
    return {
      title: `${railLabel} #${num}`,
      desc: '830-pt MB-102 Power Bus Strip',
      isBreadboard: true,
    };
  }

  const colon = pinId.indexOf(':');
  if (colon > 0) {
    const compId = pinId.slice(0, colon);
    const pinName = pinId.slice(colon + 1);
    const comp = BB_COMPONENTS?.[compId];
    const pinDef = comp?.pinMap?.[pinName];
    if (comp && pinDef) {
      const extra = pinDef.fpgaBall ? ` · FPGA ${pinDef.fpgaBall}` : '';
      return {
        title: `${comp.name} · ${pinDef.label || pinName}`,
        desc: `${pinDef.dir?.toUpperCase?.() || 'PIN'}${extra}`,
        isBreadboard: false,
      };
    }
    return {
      title: `${compId} · ${pinName}`,
      desc: 'Hardware pin',
      isBreadboard: false,
    };
  }

  return { title: pinId, desc: 'Endpoint', isBreadboard: false };
}

function normalizeDeviceStatus(solution, telemetry, devKey) {
  const devs = solution?.devices || {};
  const errors = Array.isArray(solution?.errors) ? solution.errors : [];
  const warnings = Array.isArray(solution?.warnings) ? solution.warnings : [];

  const hasErr = (comp) => errors.some((e) => e && e.component === comp);
  const hasWarn = (comp) => warnings.some((w) => w && w.component === comp);

  if (devKey === 'psu_5v') {
    const psu = devs.psu5v || devs.psu_5v;
    if (!psu) return { state: 'unwired', text: 'OFF', detail: '' };
    if (psu.shortCircuit || hasErr('psu_5v')) {
      return { state: 'err', text: 'SHORT', detail: '5V Lab PSU short-circuit protection tripped!' };
    }
    if (!psu.enabled) {
      return { state: 'unwired', text: 'OFF', detail: '5V Lab PSU output is switched OFF' };
    }
    return {
      state: 'ok',
      text: psu.commonGnd ? '5V OK' : 'ON (No GND Tie)',
      detail: psu.commonGnd ? '5.00V ON · Common GND verified' : '5.00V ON · Tie PSU GND to Basys 3 GND',
    };
  }

  if (devKey === 'speaker_8ohm') {
    const amp = devs.max98357a;
    if (hasErr('speaker_8ohm')) {
      return { state: 'err', text: 'ERROR', detail: 'Speaker terminal shorted to GND!' };
    }
    if (amp?.speakerOk) {
      return { state: 'ok', text: 'OK', detail: '8Ω Speaker wired across MAX98357A SPK+/SPK- BTL outputs' };
    }
    return { state: 'unwired', text: 'Unwired', detail: 'Wire Speaker +/− to MAX98357A SPK+/SPK-' };
  }

  if (devKey === 'inmp441') {
    const mic = devs.inmp441;
    if (!mic) return { state: 'unwired', text: 'Unwired', detail: '' };
    if (hasErr('inmp441') || solution?.hasShortCircuit) {
      return { state: 'err', text: 'ERROR', detail: mic.statusText || 'Electrical fault' };
    }
    if (mic.ok) {
      return { state: 'ok', text: 'OK', detail: mic.statusText || 'INMP441 Ready' };
    }
    if (mic.i2sSwapped || hasWarn('inmp441')) {
      return { state: 'warn', text: 'Warning', detail: mic.statusText || 'Check INMP441 wiring' };
    }
    if (mic.wired || mic.powered) {
      return { state: 'warn', text: 'Partial', detail: mic.statusText || 'Partial wiring' };
    }
    return { state: 'unwired', text: 'Unwired', detail: mic.statusText || 'Not Wired' };
  }

  if (devKey === 'max98357a') {
    const amp = devs.max98357a;
    if (!amp) return { state: 'unwired', text: 'Unwired', detail: '' };
    if (hasErr('max98357a') || hasErr('speaker_8ohm')) {
      return { state: 'err', text: 'ERROR', detail: amp.statusText || 'Electrical fault' };
    }
    if (amp.ok) {
      return { state: 'ok', text: 'OK', detail: amp.statusText || 'MAX98357A Active' };
    }
    if (amp.shutdownLow || hasWarn('max98357a')) {
      return { state: 'warn', text: 'Warning', detail: amp.statusText || 'Check MAX98357A wiring' };
    }
    if (amp.wired || amp.powered) {
      return { state: 'warn', text: 'Partial', detail: amp.statusText || 'Partial wiring' };
    }
    return { state: 'unwired', text: 'Unwired', detail: amp.statusText || 'Not Wired' };
  }

  if (devKey === 'lcd1602_i2c') {
    const lcd = devs.lcd1602 || devs.lcd1602_i2c;
    if (!lcd) return { state: 'unwired', text: 'Unwired', detail: '' };
    if (hasErr('lcd1602_i2c') || solution?.hasShortCircuit) {
      return { state: 'err', text: 'ERROR', detail: lcd.statusText || 'Electrical fault' };
    }
    if (lcd.ok) {
      return { state: 'ok', text: 'OK', detail: lcd.statusText || 'LCD1602 I2C Ready' };
    }
    if (hasWarn('lcd1602_i2c') || lcd.wired || lcd.powered) {
      return { state: 'warn', text: lcd.powered ? 'Partial' : 'Warning', detail: lcd.statusText || 'Partial wiring' };
    }
    return { state: 'unwired', text: 'Unwired', detail: lcd.statusText || 'Not Wired' };
  }

  void telemetry;
  return { state: 'unwired', text: 'Unwired', detail: '' };
}

/* ============================================================================
 * Zero-Filter 60 FPS Stylesheet
 * ========================================================================== */

function ensureVbbStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(VBB_STYLES_ID)) return;

  const style = document.createElement('style');
  style.id = VBB_STYLES_ID;
  style.textContent = `
    .vbb-studio {
      --vbb-bg: #eef2f6;
      --vbb-canvas-bg: #e5ebf3;
      --vbb-canvas-dot: rgba(15, 23, 42, 0.14);
      --vbb-panel-bg: #ffffff;
      --vbb-bar-bg: #f8fafc;
      --vbb-sub-bg: #f1f5f9;
      --vbb-border: #cbd5e1;
      --vbb-border-soft: #e2e8f0;
      --vbb-text: #0f172a;
      --vbb-muted: #475569;
      --vbb-accent: #0284c7;
      --vbb-accent-soft: rgba(2, 132, 199, 0.14);
      --vbb-btn-bg: #ffffff;
      --vbb-btn-hover: #f1f5f9;
      --vbb-btn-border: #cbd5e1;
      --vbb-ok: #15803d;
      --vbb-ok-bg: rgba(22, 163, 74, 0.12);
      --vbb-warn: #b45309;
      --vbb-warn-bg: rgba(217, 119, 6, 0.14);
      --vbb-err: #dc2626;
      --vbb-err-bg: rgba(220, 38, 38, 0.12);
      --vbb-unwired: #64748b;
      --vbb-unwired-bg: rgba(100, 116, 139, 0.12);
      --vbb-tooltip-bg: rgba(15, 23, 42, 0.94);
      --vbb-tooltip-text: #f8fafc;
      font-family: var(--viv-font-sans, 'Segoe UI', system-ui, -apple-system, sans-serif);
      font-size: 12px;
      color: var(--vbb-text);
      background: var(--vbb-bg);
      border: 1px solid var(--vbb-border);
      border-radius: 8px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      user-select: none;
      position: relative;
    }

    :root[data-theme="dark"] .vbb-studio,
    body[data-theme="dark"] .vbb-studio,
    #vivado-app[data-theme="dark"] .vbb-studio,
    body.dark-theme .vbb-studio,
    [data-theme="dark"] .vbb-studio {
      --vbb-bg: #0f141d;
      --vbb-canvas-bg: #131a26;
      --vbb-canvas-dot: rgba(148, 163, 184, 0.18);
      --vbb-panel-bg: #161d29;
      --vbb-bar-bg: #1a2232;
      --vbb-sub-bg: #121824;
      --vbb-border: #2c384e;
      --vbb-border-soft: #222c3e;
      --vbb-text: #e2e8f0;
      --vbb-muted: #94a3b8;
      --vbb-accent: #38bdf8;
      --vbb-accent-soft: rgba(56, 189, 248, 0.18);
      --vbb-btn-bg: #202a3c;
      --vbb-btn-hover: #2a374e;
      --vbb-btn-border: #384761;
      --vbb-ok: #4ade80;
      --vbb-ok-bg: rgba(34, 197, 94, 0.16);
      --vbb-warn: #fbbf24;
      --vbb-warn-bg: rgba(245, 158, 11, 0.18);
      --vbb-err: #f87171;
      --vbb-err-bg: rgba(239, 68, 68, 0.18);
      --vbb-unwired: #94a3b8;
      --vbb-unwired-bg: rgba(148, 163, 184, 0.14);
      --vbb-tooltip-bg: rgba(15, 23, 42, 0.96);
      --vbb-tooltip-text: #f8fafc;
    }

    .vbb-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 10px;
      background: var(--vbb-bar-bg);
      border-bottom: 1px solid var(--vbb-border);
    }

    .vbb-toolbar-sub {
      background: var(--vbb-sub-bg);
      padding: 5px 10px;
      border-bottom: 1px solid var(--vbb-border);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .vbb-group {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }

    .vbb-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--vbb-muted);
      letter-spacing: 0.02em;
    }

    .vbb-swatches {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 4px;
      background: var(--vbb-sub-bg);
      border: 1px solid var(--vbb-border-soft);
      border-radius: 6px;
    }

    .vbb-swatch {
      width: 17px;
      height: 17px;
      border-radius: 50%;
      border: 2px solid rgba(15, 23, 42, 0.25);
      cursor: pointer;
      padding: 0;
      transition: transform 0.1s ease;
    }

    .vbb-swatch:hover {
      transform: scale(1.15);
    }

    .vbb-swatch.is-active {
      border-color: var(--vbb-accent);
      box-shadow: 0 0 0 2px var(--vbb-accent-soft);
      transform: scale(1.12);
    }

    .vbb-select,
    .vbb-btn {
      font-family: inherit;
      font-size: 11.5px;
      height: 26px;
      padding: 0 8px;
      border-radius: 5px;
      border: 1px solid var(--vbb-btn-border);
      background: var(--vbb-btn-bg);
      color: var(--vbb-text);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .vbb-select:hover,
    .vbb-btn:hover:not(:disabled) {
      background: var(--vbb-btn-hover);
      border-color: var(--vbb-accent);
    }

    .vbb-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .vbb-btn.is-primary {
      background: var(--vbb-accent);
      color: #ffffff;
      border-color: var(--vbb-accent);
      font-weight: 600;
    }

    .vbb-btn.is-danger {
      color: var(--vbb-err);
      border-color: rgba(220, 38, 38, 0.35);
    }

    .vbb-btn.is-danger:hover:not(:disabled) {
      background: var(--vbb-err-bg);
      border-color: var(--vbb-err);
    }

    .vbb-btn.is-on {
      background: var(--vbb-ok-bg);
      color: var(--vbb-ok);
      border-color: var(--vbb-ok);
      font-weight: 600;
    }

    .vbb-btn.is-off {
      background: var(--vbb-err-bg);
      color: var(--vbb-err);
      border-color: rgba(220, 38, 38, 0.45);
      font-weight: 600;
    }

    .vbb-btn.is-active-mode {
      background: var(--vbb-accent-soft);
      color: var(--vbb-accent);
      border-color: var(--vbb-accent);
      font-weight: 600;
    }

    .vbb-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      background: var(--vbb-sub-bg);
      border: 1px solid var(--vbb-border);
      color: var(--vbb-text);
    }

    .vbb-pill.is-ok {
      background: var(--vbb-ok-bg);
      color: var(--vbb-ok);
      border-color: rgba(22, 163, 74, 0.35);
    }

    .vbb-pill.is-warn {
      background: var(--vbb-warn-bg);
      color: var(--vbb-warn);
    }

    .vbb-translator-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      background: var(--vbb-bar-bg);
      border-bottom: 1px solid var(--vbb-border);
    }

    .vbb-tr-input {
      height: 24px;
      min-width: 170px;
      max-width: 290px;
      flex: 1 1 190px;
      padding: 0 8px;
      border-radius: 5px;
      border: 1px solid var(--vbb-border);
      background: var(--vbb-panel-bg);
      color: var(--vbb-text);
      font-size: 11px;
      font-family: inherit;
      outline: none;
    }

    .vbb-tr-input:focus {
      border-color: var(--vbb-accent);
      box-shadow: 0 0 0 2px var(--vbb-accent-soft);
    }

    .vbb-tr-result {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--vbb-sub-bg);
      border: 1px solid var(--vbb-border);
      color: var(--vbb-text);
      max-width: 420px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vbb-tr-result.is-ok {
      background: var(--vbb-ok-bg);
      color: var(--vbb-ok);
      border-color: rgba(22, 163, 74, 0.35);
    }

    .vbb-tr-result.is-warn {
      background: var(--vbb-warn-bg);
      color: var(--vbb-warn);
    }

    .vbb-tr-check {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      color: var(--vbb-text);
      cursor: pointer;
      user-select: none;
    }
      border-color: rgba(217, 119, 6, 0.4);
    }

    .vbb-pill.is-err {
      background: var(--vbb-err-bg);
      color: var(--vbb-err);
      border-color: rgba(220, 38, 38, 0.45);
    }

    .vbb-pill.is-unwired {
      background: var(--vbb-unwired-bg);
      color: var(--vbb-unwired);
      border-color: rgba(100, 116, 139, 0.3);
    }

    .vbb-hint-pill {
      font-family: inherit;
      font-weight: 500;
      font-size: 10.5px;
      color: var(--vbb-muted);
      background: var(--vbb-panel-bg);
    }

    .vbb-vol-slider {
      width: 64px;
      accent-color: var(--vbb-accent);
      cursor: pointer;
    }

    .vbb-stage-wrap {
      position: relative;
      width: 100%;
      min-height: 440px;
      aspect-ratio: 1320 / 660;
      max-height: 700px;
      background-color: var(--vbb-canvas-bg);
      background-image: radial-gradient(var(--vbb-canvas-dot) 1.15px, transparent 1.15px);
      background-size: 18px 18px;
      overflow: hidden;
    }

    .vbb-svg {
      width: 100%;
      height: 100%;
      display: block;
      cursor: default;
      touch-action: none;
    }

    .vbb-svg.is-wiring {
      cursor: crosshair;
    }

    .vbb-svg.is-wiring .vbb-layer-wires,
    .vbb-svg.is-wiring .vbb-junctions-layer,
    .vbb-svg.is-wiring .vbb-wire-handles-layer {
      pointer-events: none !important;
    }

    .vbb-svg.is-endpoint-dragging .vbb-layer-wires,
    .vbb-svg.is-endpoint-dragging .vbb-junctions-layer,
    .vbb-svg.is-endpoint-dragging .vbb-wire-handles-layer {
      pointer-events: none !important;
    }

    .vbb-svg.is-endpoint-dragging,
    .vbb-svg.is-endpoint-dragging * {
      cursor: grabbing !important;
    }

    .vbb-svg.is-corner-dragging,
    .vbb-svg.is-corner-dragging * {
      cursor: move !important;
    }

    .vbb-svg.is-panning {
      cursor: grabbing;
    }

    .vbb-svg.is-seg-dragging-h,
    .vbb-svg.is-seg-dragging-h * {
      cursor: ns-resize !important;
    }

    .vbb-svg.is-seg-dragging-v,
    .vbb-svg.is-seg-dragging-v * {
      cursor: ew-resize !important;
    }

    .vbb-wiring-hint {
      position: absolute;
      top: 8px;
      left: 50%;
      transform: translateX(-50%);
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.9);
      color: #f8fafc;
      font-size: 11px;
      font-weight: 500;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.12s ease;
      white-space: nowrap;
      z-index: 5;
    }

    .vbb-wiring-hint.is-visible {
      opacity: 1;
    }

    .vbb-tooltip {
      position: absolute;
      top: 0;
      left: 0;
      pointer-events: none;
      background: var(--vbb-tooltip-bg);
      color: var(--vbb-tooltip-text);
      padding: 5px 9px;
      border-radius: 6px;
      font-size: 11px;
      line-height: 1.35;
      border: 1px solid rgba(148, 163, 184, 0.28);
      max-width: 310px;
      z-index: 12;
      opacity: 0;
      will-change: transform;
      transform: translate3d(-999px, -999px, 0);
      transition: opacity 0.06s ease;
    }

    .vbb-tooltip.is-visible {
      opacity: 1;
    }

    .vbb-tooltip-title {
      font-weight: 700;
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      color: #7dd3fc;
    }

    .vbb-tooltip-sub {
      color: #cbd5e1;
      font-size: 10.5px;
    }

    /* Zero-Overhead 60 FPS SVG Interactive Styles */
    .vbb-pin-hit,
    [data-pin-id] {
      cursor: pointer;
    }

    .vbb-strip-hl {
      fill: rgba(34, 197, 94, 0.42);
      stroke: #16a34a;
      stroke-width: 1.4;
      pointer-events: none;
    }

    .vbb-hover-hole {
      fill: rgba(56, 189, 248, 0.35);
      stroke: #38bdf8;
      stroke-width: 1.8;
      pointer-events: none;
    }

    .vbb-snap-hl {
      fill: rgba(34, 197, 94, 0.6);
      stroke: #15803d;
      stroke-width: 2;
      pointer-events: none;
    }

    .vbb-pin-active-ring {
      fill: none;
      stroke: #22c55e;
      stroke-width: 2.4;
      pointer-events: none;
    }

    .vbb-draggable {
      cursor: grab;
    }

    .vbb-draggable.is-dragging {
      cursor: grabbing;
    }

    .vbb-wire-casing {
      fill: none;
      stroke: var(--vbb-canvas-bg);
      stroke-width: 6.2;
      stroke-linecap: round;
      stroke-linejoin: round;
      pointer-events: none;
    }

    .vbb-wire-outline {
      fill: none;
      stroke: rgba(15, 23, 42, 0.62);
      stroke-width: 4.4;
      stroke-linecap: round;
      stroke-linejoin: round;
      pointer-events: none;
    }

    .vbb-wire-core {
      fill: none;
      stroke-width: 3.0;
      stroke-linecap: round;
      stroke-linejoin: round;
      pointer-events: none;
    }

    .vbb-wire-hit {
      fill: none;
      stroke: transparent;
      stroke-width: 14;
      stroke-linecap: butt;
      stroke-linejoin: round;
      cursor: pointer;
    }

    .vbb-wire-seg-hit {
      stroke: transparent;
      stroke-width: 12;
      stroke-linecap: butt;
    }

    .vbb-wire-seg-hit[data-seg-orient="h"] {
      cursor: ns-resize;
    }

    .vbb-wire-seg-hit[data-seg-orient="v"] {
      cursor: ew-resize;
    }

    .vbb-handle-endpoint {
      fill: #ffffff;
      stroke-width: 2.8;
      cursor: grab;
    }

    .vbb-handle-endpoint:hover {
      stroke-width: 3.5;
    }

    .vbb-handle-corner {
      fill: #ffffff;
      stroke: #0284c7;
      stroke-width: 2;
      cursor: move;
    }

    .vbb-handle-corner:hover {
      fill: #e0f2fe;
      stroke: #0369a1;
      stroke-width: 2.6;
    }

    .vbb-wire-halo {
      fill: none;
      stroke: #38bdf8;
      stroke-width: 8.5;
      stroke-linecap: round;
      stroke-linejoin: round;
      opacity: 0.55;
      pointer-events: none;
    }

    .vbb-wire-fault-halo {
      fill: none;
      stroke: #ef4444;
      stroke-width: 8;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-dasharray: 8 5;
      pointer-events: none;
    }

    /* Net Focus Highlighting & Dimming (CSS-only, zero DOM rebuild) */
    .vbb-layer-wires.is-net-focus > g[data-wire-id] {
      opacity: 0.24;
      transition: opacity 0.08s ease;
    }

    .vbb-layer-wires.is-net-focus > g[data-wire-id].is-net-active {
      opacity: 1;
    }

    .vbb-layer-wires.is-net-focus > g[data-wire-id].is-net-active .vbb-wire-outline {
      stroke: rgba(15, 23, 42, 0.88);
      stroke-width: 5.0;
    }

    .vbb-layer-wires.is-net-focus > g[data-wire-id].is-net-active .vbb-wire-core {
      stroke-width: 3.5;
    }

    .vbb-layer-wires.is-net-focus > g[data-wire-id].is-net-active .vbb-wire-halo {
      visibility: visible;
      opacity: 0.36;
    }

    .vbb-junctions-layer.is-net-focus > circle {
      opacity: 0.24;
      transition: opacity 0.08s ease;
    }

    .vbb-junctions-layer.is-net-focus > circle.is-net-active {
      opacity: 1;
    }

    .vbb-junction-dot {
      stroke: #0f172a;
      stroke-width: 1.3;
      pointer-events: none;
    }

    .vbb-wire-preview {
      fill: none;
      stroke-width: 3.2;
      stroke-dasharray: 7 5;
      stroke-linecap: round;
      stroke-linejoin: round;
      pointer-events: none;
      opacity: 0.92;
    }

    /* Bottom Diagnostics & Device Status Panel */
    .vbb-diag-panel {
      background: var(--vbb-panel-bg);
      border-top: 1px solid var(--vbb-border);
      padding: 7px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .vbb-diag-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .vbb-device-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
    }

    .vbb-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: currentColor;
      display: inline-block;
    }

    .vbb-diag-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      max-height: 110px;
      overflow-y: auto;
    }

    .vbb-diag-item {
      display: flex;
      align-items: baseline;
      gap: 8px;
      padding: 4px 8px;
      border-radius: 5px;
      font-size: 11.5px;
      line-height: 1.35;
      border: 1px solid transparent;
    }

    .vbb-diag-item.is-err {
      background: var(--vbb-err-bg);
      color: var(--vbb-err);
      border-color: rgba(220, 38, 38, 0.3);
    }

    .vbb-diag-item.is-warn {
      background: var(--vbb-warn-bg);
      color: var(--vbb-warn);
      border-color: rgba(217, 119, 6, 0.3);
    }

    .vbb-diag-item.is-ok {
      background: var(--vbb-ok-bg);
      color: var(--vbb-ok);
      border-color: rgba(22, 163, 74, 0.25);
    }

    .vbb-diag-code {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-weight: 700;
      font-size: 10.5px;
      flex-shrink: 0;
    }

    .vbb-zoom-readout {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 11px;
      min-width: 36px;
      text-align: center;
      color: var(--vbb-muted);
    }
  `;
  document.head.appendChild(style);
}

/* ============================================================================
 * VirtualBreadboardStudio — Main Interactive Workbench Class
 * ========================================================================== */

export class VirtualBreadboardStudio {
  /**
   * @param {HTMLElement|null} mountEl
   * @param {object} [options]
   * @param {(solution: object) => void} [options.onCircuitChange]
   * @param {(fnOrNull: Function|null) => void} [options.onAttachCycleHook]
   * @param {(header: string, bit: number, val: number) => void} [options.onSetPmodInputBit]
   * @param {(idx: number) => void} [options.onSwitchToggle]
   * @param {(name: string, pressed: boolean) => void} [options.onButtonChange]
   * @param {(on: boolean) => void} [options.onUsbToggle]
   * @param {(interacting: boolean) => void} [options.onInteractionStateChange]
   * @param {(msg: string, level?: string) => void} [options.onLog]
   */
  constructor(mountEl, {
    onCircuitChange = null,
    onAttachCycleHook = null,
    onSetPmodInputBit = null,
    onSwitchToggle = null,
    onButtonChange = null,
    onUsbToggle = null,
    onInteractionStateChange = null,
    onSaveAsExample = null,
    onLog = null,
  } = {}) {
    this.mountEl = mountEl || null;
    this._onCircuitChange = typeof onCircuitChange === 'function' ? onCircuitChange : null;
    this._onAttachCycleHook = typeof onAttachCycleHook === 'function' ? onAttachCycleHook : null;
    this._onSetPmodInputBit = typeof onSetPmodInputBit === 'function' ? onSetPmodInputBit : null;
    this._onSaveAsExample = typeof onSaveAsExample === 'function' ? onSaveAsExample : null;
    this._onSwitchToggle = typeof onSwitchToggle === 'function' ? onSwitchToggle : null;
    this._onButtonChange = typeof onButtonChange === 'function' ? onButtonChange : null;
    this._onUsbToggle = typeof onUsbToggle === 'function' ? onUsbToggle : null;
    this._onInteractionStateChange = typeof onInteractionStateChange === 'function' ? onInteractionStateChange : null;
    this._onLog = typeof onLog === 'function' ? onLog : null;

    this.circuit = new BreadboardCircuit();
    this.runtime = new BreadboardDeviceRuntime(this.circuit);
    this._sim = null;

    this._swatches = normalizeWireSwatches(BB_WIRE_COLORS);
    this._activeColor = this._swatches[0]?.hex || '#ef4444';
    this._autoColor = true;
    this._routingMode = this.circuit.routingMode === 'free' ? 'free' : 'orthogonal';
    this._selectedWireId = null;
    this._hoveredWireId = null;
    this._wiring = null; // { from, waypoints: [{x,y}], cursor: {x,y}, color }
    this._undoStack = [];
    this._redoStack = [];
    this._psuEnabled = true;
    this._lcdBacklight = DEFAULT_LCD_BACKLIGHT;
    this._lcdContrast = DEFAULT_LCD_CONTRAST;

    // ViewBox pan/zoom, zero-reflow rect cache & rAF drag coalescing state
    this._zoom = 1;
    this._vx = 0;
    this._vy = 0;
    this._spaceDown = false;
    this._panning = null; // { startClientX, startClientY, startVx, startVy }
    this._dragging = null; // { id, startClientX, startClientY, offsetX, offsetY, origX, origY, active, moved, snapCandidate }
    this._segDragging = null; // { wireId, segIndex, orient, segKind, origPts, currentWaypoints, startClientX, startClientY, active, moved }
    this._handleDragging = null; // { type: 'endpoint'|'corner', wireId, ... }
    this._liveWireWaypointsOverride = null; // Map<wireId, waypoints> during live segment/corner drag
    this._isInteracting = false;
    this._svgRect = null;
    this._stageRect = null;
    this._resizeObserver = null;
    this._pendingDragEv = null;
    this._dragRafId = 0;

    // Reused tooltip text elements (zero DOM allocation on pointermove)
    this._tooltipTitleEl = null;
    this._tooltipSubEl = null;

    // Audio state (Live Browser Mic, Uploaded WAV/MP3 Preview & Continuous Speaker Stream)
    this._micSource = 'voice_burst';
    this._liveMicStream = null;
    this._liveMicCtx = null;
    this._liveMicSourceNode = null;
    this._liveMicProc = null;
    this._liveMicSilentGain = null;
    this._liveMicMonitorFilter = null;
    this._liveMicMonitorGain = null;
    this._liveMicActive = false;
    this._liveMicLevel = 0;
    this._liveMicSampleRate = 48000;
    this._liveMicStatus = '';
    this._liveMicStatusText = '';
    this._liveMicStatusTitle = '';

    this._uploadedFileName = '';
    this._uploadedAudioDuration = 0;
    this._uploadedMono48k = null;
    this._previewSourceNode = null;
    this._previewGainNode = null;
    this._previewPlaying = false;

    this._spkAudioCtx = null;
    this._spkGainNode = null;
    this._spkStreamProc = null;
    this._spkStreaming = false;
    this._spkVolume = 0.7;
    this._spkMuted = false;
    this._spkUnsub = null;

    this._streamQueue = new Float32Array(65536);
    this._streamRead = 0;
    this._streamWrite = 0;
    this._streamCount = 0;
    this._streamTempBuf = new Float32Array(4096);
    this._streamLastWave = new Float32Array(128);
    this._streamLastWaveLen = 0;
    this._streamWavePhase = 0;
    this._streamFadeGain = 0;
    this._streamPrevOutSample = 0;
    this._streamClipPos = 0;

    this._lastSpkFrameCount = -1;
    this._lastSpkFrameAdvanceMs = 0;
    this._fpgaAudioActive = false;

    // Positions, sizes, pin offsets & entity refs
    this._positions = this._loadPositions();
    this._entitySizes = new Map([
      ['basys3_board', { w: 468, h: 296 }],
      ['breadboard',   { w: VBB_BB_WIDTH, h: VBB_BB_HEIGHT }],
      ['speaker_8ohm', { w: 152, h: 112 }],
      ['psu_5v',       { w: 184, h: 122 }],
      ['lcd1602_i2c',  { w: 280, h: 156 }],
      ['inmp441',      { w: 84,  h: 64  }],
      ['max98357a',    { w: 96,  h: 102 }],
    ]);
    this._entityGroups = new Map();
    this._entityPinOffsets = new Map(); // pinId -> { entityId, dx, dy }
    this._anchorPins = new Map([
      ['max98357a', 'max98357a:LRC'],
      ['inmp441',   'inmp441:SCK'],
    ]);
    this._basys3Ref = null;
    this._modRefs = {};
    this._wireDomMap = new Map(); // wireId -> { g, faultPath, selPath, casingPath, outlinePath, mainPath, cap0, cap1, hitPath, segHitsGroup, segHitPool, segHitActiveCount, lastD }
    this._lastRoutedPoints = new Map(); // wireId -> Array<{x,y}>
    this._junctionPool = [];
    this._junctionActiveCount = 0;
    this._endpointHandleFrom = null;
    this._endpointHandleTo = null;
    this._cornerHandlePool = [];
    this._cornerHandleActiveCount = 0;
    this._activeNetWireIds = new Set();
    this._lastFocusKey = '';

    // Reusable zero-allocation highlight pools inside breadboard <g>
    this._stripHlPool = [];
    this._stripHlActiveCount = 0;
    this._snapHlPool = [];
    this._snapHlActiveCount = 0;
    this._hoverHoleCircle = null;
    this._hoveredPinId = null;

    this._dom = null;
    this._boundHandlers = [];
    this._solution = null;
    this._lastTelemetry = null;
    this._lastVisualUpdateMs = 0;
    this._lastHwStateKey = '';
    this._lastLcdKey = '';
    this._lastPsuKey = '';
    this._lastMicLevelQ = -1;
    this._lastSpkLevelQ = -1;
    this._lastScopeSig = '';

    // Cycle hook connected to Basys3JitSimulator
    this._cycleHookFn = (pmodOutMasks, setPmodInputBit, cycle) => {
      const setter = typeof setPmodInputBit === 'function'
        ? setPmodInputBit
        : (this._onSetPmodInputBit || ((hdr, bit, val) => this._sim?.setPmodInput?.(hdr, bit, val)));
      this.runtime.onPmodEdge(pmodOutMasks, setter, cycle);
    };

    // Register static/headless pin offsets from VBB_COMPONENT_PIN_OFFSETS
    this._registerFallbackPinOffsets();
    this._restoreOrInitCircuit();

    if (this.mountEl && typeof document !== 'undefined') {
      ensureVbbStyles();
      this._buildDom(this.mountEl);
      this._syncMountedComponentPositions(false);
      this._renderAll();
      this._bindGlobalEvents();
      this.mountEl.__vbbStudio = this;
    }

    this._attachCycleHook();
  }

  /* ------------------------------------------------------------------------ *
   * Public API Contract                                                      *
   * ------------------------------------------------------------------------ */

  attachSimulator(sim) {
    if (typeof this._spkUnsub === 'function') {
      try { this._spkUnsub(); } catch { /* ignore */ }
      this._spkUnsub = null;
    }
    this._sim = sim || null;
    if (this._sim) {
      if (typeof this._sim.setPmodCycleHook === 'function') {
        this._sim.setPmodCycleHook(this._cycleHookFn);
      } else if (typeof this._sim.attachPmodHook === 'function') {
        this._sim.attachPmodHook(this._cycleHookFn);
      } else if (typeof this._sim.setPmodCycleCallback === 'function') {
        this._sim.setPmodCycleCallback(this._cycleHookFn);
      }
      if (typeof this._sim.onSpeakerPcm === 'function') {
        try {
          this._spkUnsub = this._sim.onSpeakerPcm((chunk) => this._onWorkerSpeakerPcm(chunk));
        } catch {
          this._spkUnsub = null;
        }
      }
    }
    this._attachCycleHook();
    this.syncToWorker();
  }

  /**
   * Synchronizes current breadboard circuit netlist, mounts, LCD settings, and mic source
   * to the background Web Worker simulator bridge (if attached & active).
   */
  syncToWorker() {
    if (!this._sim) return;
    try {
      if (typeof this._sim.syncBreadboardState === 'function') {
        this._sim.syncBreadboardState(this.circuit.serialize(), true);
      }
      if (typeof this._sim.setMicSource === 'function') {
        this._sim.setMicSource(this._micSource);
      }
    } catch {
      // Ignore worker sync errors if simulator is not initialized
    }
  }

  ingestSnapshot(snapshot, hwState = null) {
    if (!snapshot || typeof snapshot !== 'object') return;

    const now = (typeof performance !== 'undefined' && typeof performance.now === 'function')
      ? performance.now()
      : Date.now();
    const hwKey = hwState
      ? `${hwState.switchesWord ?? hwState.swMask ?? hwState.sw ?? ''}|${hwState.btnMask ?? hwState.btn ?? ''}|${hwState.usbConnected ?? hwState.usbPower ?? ''}|${hwState.powerOn ?? ''}|${hwState.bitfileLoaded ?? hwState.done ?? ''}`
      : '';
    const hwChanged = hwKey !== this._lastHwStateKey;

    if (!hwChanged && (now - this._lastVisualUpdateMs) < VISUAL_THROTTLE_MS) {
      return;
    }
    this._lastVisualUpdateMs = now;
    this._lastHwStateKey = hwKey;

    // 1. Update Unified Basys 3 PCB live LEDs, 7-seg, switches, buttons, Pmod LEDs
    if (this._dom && this._basys3Ref && typeof this._basys3Ref.updateState === 'function') {
      this._basys3Ref.updateState(snapshot, hwState);
    }

    // 2. Pull live runtime telemetry — prefer Worker-streamed breadboardTelemetry directly
    const tel = (snapshot.breadboardTelemetry && typeof snapshot.breadboardTelemetry === 'object')
      ? snapshot.breadboardTelemetry
      : (typeof this.runtime.getTelemetry === 'function' ? (this.runtime.getTelemetry() || {}) : {});
    this._lastTelemetry = tel;

    // 3. Track active FPGA I2S audio frames, feed fallback speaker stream FIFO, and update live mic gate
    this._updateFpgaAudioActive(tel, now);
    if (this._spkStreaming) {
      if (!this._sim?.isWorkerActive) {
        const localPcm = this.runtime.popSpeakerAudioBuffer?.(4096);
        if (localPcm && localPcm.length > 0) {
          this._enqueueSpeakerStreamSamples(localPcm, now);
        }
      } else if (!this._spkUnsub && typeof this._sim.popSpeakerAudioBuffer === 'function') {
        const workerPcm = this._sim.popSpeakerAudioBuffer(4096);
        if (workerPcm && typeof workerPcm.then !== 'function' && workerPcm.length > 0) {
          this._enqueueSpeakerStreamSamples(workerPcm, now);
        }
      }
    }
    this._syncLiveMicMonitorGate(now);

    this._updateLiveHardwareVisuals(tel);
  }

  /**
   * Exports a portable snapshot containing all wires, breadboard mounts, LCD settings,
   * routing mode, and exact workbench positions (Basys 3, Breadboard, and all 5 modules).
   */
  exportLayoutSnapshot() {
    return this._makeHistorySnapshot();
  }

  /**
   * Restores a previously exported layout snapshot (circuit + positions) into the workbench.
   */
  importLayoutSnapshot(snapshot, reason = 'Loaded saved breadboard layout') {
    if (!snapshot || typeof snapshot !== 'object') return false;
    this._pushUndoSnapshot();
    this._applyHistorySnapshot(snapshot, reason);
    return true;
  }

  applyPreset(presetId) {
    const targetId = presetId || 'empty';
    this._pushUndoSnapshot();
    this._selectedWireId = null;
    this._cancelWiring();

    if (typeof this.circuit.loadPreset === 'function') {
      this.circuit.loadPreset(targetId);
    } else if (typeof getBreadboardPreset === 'function') {
      const preset = getBreadboardPreset(targetId);
      if (preset && typeof this.circuit.deserialize === 'function') {
        this.circuit.deserialize(preset);
      }
    }

    if (this._dom?.presetSelect) {
      this._dom.presetSelect.value = targetId;
    }

    this._syncStateFromCircuit();
    // Place mounted components squarely on breadboard holes; unmounted ones back on parts tray
    this._syncMountedComponentPositions(true);
    this._onCircuitMutated(`Applied preset: ${targetId}`);
    this._attachCycleHook();
    return this._solution;
  }

  clearWires() {
    this._pushUndoSnapshot();
    this._selectedWireId = null;
    this._cancelWiring();
    this.circuit.clearWires();
    this._onCircuitMutated('Cleared all breadboard wires');
  }

  /**
   * Restores default positions for Basys 3, Breadboard, and all 5 modules,
   * resets zoom/pan to Fit, clears stuck drags/wiring, and restores default
   * LCD contrast & backlight jumper — WITHOUT losing user code, projects, or wires.
   */
  resetLayout() {
    this._pushUndoSnapshot();
    // 1. Clear stuck interactive states & pending drag rAF
    this._cancelPendingDragRaf();
    if (this._dragging) {
      const grp = this._entityGroups.get(this._dragging.id);
      grp?.classList?.remove('is-dragging');
      this._dragging = null;
    }
    if (this._segDragging) {
      this._segDragging = null;
      this._liveWireWaypointsOverride = null;
      this._dom?.svg?.classList?.remove('is-seg-dragging-h', 'is-seg-dragging-v');
    }
    if (this._handleDragging) {
      const hd = this._handleDragging;
      this._handleDragging = null;
      this._liveWireWaypointsOverride = null;
      const entry = hd.wireId ? this._wireDomMap.get(hd.wireId) : null;
      if (entry?.g) entry.g.style.opacity = '';
      this._dom?.svg?.classList?.remove('is-endpoint-dragging', 'is-corner-dragging');
    }
    if (this._panning) {
      this._panning = null;
      this._dom?.svg?.classList?.remove('is-panning');
    }
    this._setInteracting(false);
    this._hoveredWireId = null;
    this._cancelWiring();
    this._clearStripHighlight();
    this._clearSnapPreview();
    this._hideTooltip();

    // 2. Restore default desk positions & clear saved override
    for (const [k, v] of Object.entries(DEFAULT_POSITIONS)) {
      this._positions[k] = { x: v.x, y: v.y };
    }
    safeStorageRemove(LAYOUT_STORAGE_KEY);

    // 3. Re-align any currently mounted components onto the restored breadboard
    this._syncMountedComponentPositions(true);

    // 4. Restore default LCD contrast & backlight jumper
    this._lcdBacklight = DEFAULT_LCD_BACKLIGHT;
    this._lcdContrast = DEFAULT_LCD_CONTRAST;
    if (typeof this.circuit.setLcdBacklightJumper === 'function') {
      this.circuit.setLcdBacklightJumper(DEFAULT_LCD_BACKLIGHT);
    }
    if (typeof this.circuit.setLcdContrast === 'function') {
      this.circuit.setLcdContrast(DEFAULT_LCD_CONTRAST);
    }
    this._lastLcdKey = '';
    this._saveCircuit();
    this.syncToWorker();

    // 5. Apply SVG group transforms, reset zoom/pan to Fit, update wires in place
    this._applyAllEntityTransforms();
    this._resetView();
    this._updateWireGeometryInPlace();
    this._updateNetFocusClasses(true);

    if (this._dom) {
      this._updateLiveHardwareVisuals(this._lastTelemetry || this.runtime.getTelemetry?.() || {});
      this._renderToolbarState();
    }

    this._onLog?.('[Breadboard] Layout reset to default workbench positions', 'info');
  }

  setRoutingMode(mode) {
    const next = mode === 'free' ? 'free' : 'orthogonal';
    this._routingMode = next;
    if (typeof this.circuit.setRoutingMode === 'function') {
      this.circuit.setRoutingMode(next);
    } else {
      this.circuit.routingMode = next;
    }
    this._saveCircuit();
    if (this._dom) {
      this._updateWireGeometryInPlace();
      if (this._wiring) this._updateWiringPreview();
      this._renderToolbarState();
    }
    return next;
  }

  getCircuitState() {
    this._solution = this.circuit.solve();
    return this._solution;
  }

  /**
   * Helper for tests / external tools: returns world SVG { x, y } of any breadboard hole or pin.
   */
  getHoleCoords(pinId) {
    return this._getPinPosition(pinId);
  }

  /**
   * Helper for tests / scripting: connects two canonical endpoints programmatically.
   */
  connectEndpoints(from, to, color = null) {
    if (!from || !to || from === to) return null;
    this._pushUndoSnapshot();
    const resolvedColor = color
      || (this._autoColor ? resolveSmartWireColor(from, to, this._getWires()) : this._activeColor);
    const wire = this.circuit.addWire({
      from,
      to,
      color: resolvedColor,
      waypoints: [],
    });
    this._onCircuitMutated(`Wired ${from} → ${to}`);
    return wire;
  }

  destroy() {
    this._cancelPendingDragRaf();
    this._setInteracting(false);
    if (this._resizeObserver) {
      try { this._resizeObserver.disconnect(); } catch { /* ignore */ }
      this._resizeObserver = null;
    }
    if (this._onAttachCycleHook) {
      this._onAttachCycleHook(null);
    }
    if (typeof this._spkUnsub === 'function') {
      try { this._spkUnsub(); } catch { /* ignore */ }
      this._spkUnsub = null;
    }
    if (this._sim) {
      try {
        if (typeof this._sim.setPmodCycleHook === 'function') {
          this._sim.setPmodCycleHook(null);
        }
        if (typeof this._sim.setPmodCycleCallback === 'function') {
          this._sim.setPmodCycleCallback(null);
        }
      } catch {
        // Ignore
      }
    }
    this._stopSpeakerStream();
    this._stopUploadedClipPreview();
    this._stopLiveMic();
    this._translatorSpeech?.destroy?.();
    this._translatorSpeech = null;
    this._uploadedMono48k = null;
    if (this._spkAudioCtx) {
      try {
        this._spkAudioCtx.close();
      } catch {
        // Ignore
      }
      this._spkAudioCtx = null;
      this._spkGainNode = null;
    }
    for (const [target, eventName, handler, opts] of this._boundHandlers) {
      try {
        target.removeEventListener(eventName, handler, opts);
      } catch {
        // Ignore
      }
    }
    this._boundHandlers.length = 0;

    if (this.mountEl) {
      if (this.mountEl.__vbbStudio === this) {
        delete this.mountEl.__vbbStudio;
      }
      this.mountEl.innerHTML = '';
    }
    this._dom = null;
    this._tooltipTitleEl = null;
    this._tooltipSubEl = null;
    this._svgRect = null;
    this._stageRect = null;
    this._basys3Ref = null;
    this._modRefs = {};
    this._entityGroups.clear();
    this._wireDomMap.clear();
    this._lastRoutedPoints.clear();
    this._junctionPool.length = 0;
    this._junctionActiveCount = 0;
    this._endpointHandleFrom = null;
    this._endpointHandleTo = null;
    this._cornerHandlePool.length = 0;
    this._cornerHandleActiveCount = 0;
    this._handleDragging = null;
    this._activeNetWireIds.clear();
    this._stripHlPool.length = 0;
    this._snapHlPool.length = 0;
    this._hoverHoleCircle = null;
  }

  /* ------------------------------------------------------------------------ *
   * Position, Pin Geometry, Mounting & Persistence                           *
   * ------------------------------------------------------------------------ */

  _loadPositions() {
    const pos = {};
    for (const [k, v] of Object.entries(DEFAULT_POSITIONS)) {
      pos[k] = { x: v.x, y: v.y };
    }
    const raw = safeStorageGet(LAYOUT_STORAGE_KEY);
    if (!raw) return pos;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const k of Object.keys(pos)) {
          const item = parsed[k];
          if (item && Number.isFinite(item.x) && Number.isFinite(item.y)) {
            pos[k] = {
              x: clamp(item.x, -40, VIEW_W - 60),
              y: clamp(item.y, -20, VIEW_H - 40),
            };
          }
        }
      }
    } catch {
      // Ignore corrupt saved layout
    }
    return pos;
  }

  _savePositions() {
    try {
      safeStorageSet(LAYOUT_STORAGE_KEY, JSON.stringify(this._positions));
    } catch {
      // Ignore
    }
  }

  _registerPinOffsetsForEntity(entityId, pinOffsets) {
    if (!pinOffsets || typeof pinOffsets !== 'object') return;
    for (const [pinId, off] of Object.entries(pinOffsets)) {
      if (!off) continue;
      const dx = Number.isFinite(off.dx) ? off.dx : (Number.isFinite(off.x) ? off.x : 0);
      const dy = Number.isFinite(off.dy) ? off.dy : (Number.isFinite(off.y) ? off.y : 0);
      this._entityPinOffsets.set(pinId, { entityId, dx, dy });
    }
  }

  _registerFallbackPinOffsets() {
    if (!VBB_COMPONENT_PIN_OFFSETS || typeof VBB_COMPONENT_PIN_OFFSETS !== 'object') return;
    for (const [entityId, offsets] of Object.entries(VBB_COMPONENT_PIN_OFFSETS)) {
      this._registerPinOffsetsForEntity(entityId, offsets);
    }
  }

  _getBreadboardHoleWorldPos(holeId) {
    const local = getBreadboardHoleLocalPos(holeId);
    if (!local) return null;
    const bbPos = this._positions.breadboard || DEFAULT_POSITIONS.breadboard;
    return { x: bbPos.x + local.x, y: bbPos.y + local.y };
  }

  _getPinPosition(pinId) {
    if (typeof pinId !== 'string') return null;
    if (pinId.startsWith('bb:')) {
      return this._getBreadboardHoleWorldPos(pinId);
    }
    const ref = this._entityPinOffsets.get(pinId);
    if (ref) {
      const pos = this._positions[ref.entityId];
      if (pos) return { x: pos.x + ref.dx, y: pos.y + ref.dy };
    }
    return null;
  }

  _getAnchorPinId(modId, pinHoles = null) {
    const preferred = this._anchorPins.get(modId);
    if (preferred && this._entityPinOffsets.has(preferred)) {
      if (!pinHoles || pinHoles[preferred]) return preferred;
    }
    if (pinHoles) {
      for (const pinId of Object.keys(pinHoles)) {
        if (this._entityPinOffsets.has(pinId)) return pinId;
      }
    }
    for (const [pinId, info] of this._entityPinOffsets.entries()) {
      if (info.entityId === modId) return pinId;
    }
    return null;
  }

  /**
   * Computes exact world { x, y } for a mounted component so its pins align 1:1
   * with the breadboard holes returned by computeMountedPinHoles().
   */
  _computeMountedWorldPos(modId, mountSpec) {
    if (!mountSpec || typeof computeMountedPinHoles !== 'function') return null;
    const pinHoles = computeMountedPinHoles(modId, mountSpec);
    if (!pinHoles || typeof pinHoles !== 'object') return null;
    const anchorPin = this._getAnchorPinId(modId, pinHoles);
    if (!anchorPin || !pinHoles[anchorPin]) return null;
    const holeWorld = this._getBreadboardHoleWorldPos(pinHoles[anchorPin]);
    const off = this._entityPinOffsets.get(anchorPin);
    if (!holeWorld || !off) return null;
    return {
      x: Math.round(holeWorld.x - off.dx),
      y: Math.round(holeWorld.y - off.dy),
      pinHoles,
    };
  }

  /**
   * Syncs mounted components' world coordinates to the breadboard.
   * When resetUnmountedToTray is true, any unmounted module is placed cleanly on its tray spot.
   */
  _syncMountedComponentPositions(resetUnmountedToTray = false) {
    const mounts = this.circuit.mounts || {};
    for (const modId of MOUNTABLE_MODULES) {
      const spec = mounts[modId];
      if (spec) {
        const res = this._computeMountedWorldPos(modId, spec);
        if (res) {
          this._positions[modId] = { x: res.x, y: res.y };
        }
      } else if (resetUnmountedToTray && DEFAULT_POSITIONS[modId]) {
        this._positions[modId] = { x: DEFAULT_POSITIONS[modId].x, y: DEFAULT_POSITIONS[modId].y };
      }
    }
    this._applyAllEntityTransforms();
  }

  _applyAllEntityTransforms() {
    for (const [id, grp] of this._entityGroups.entries()) {
      const pos = this._positions[id];
      if (grp && pos) {
        setAttrIfChanged(grp, 'transform', `translate(${pos.x}, ${pos.y})`);
      }
    }
  }

  /**
   * Computes whether dragging `modId` (`inmp441` or `max98357a`) to (candX, candY)
   * is over the breadboard terminal strip zone and returns the exact snap target.
   */
  _computeBreadboardSnap(modId, candX, candY) {
    if (!MOUNTABLE_MODULES.includes(modId)) return null;
    if (typeof computeMountedPinHoles !== 'function') return null;

    const anchorPin = this._getAnchorPinId(modId);
    const off = anchorPin ? this._entityPinOffsets.get(anchorPin) : null;
    if (!off) return null;

    const bbPos = this._positions.breadboard || DEFAULT_POSITIONS.breadboard;
    const anchorWorldX = candX + off.dx;
    const anchorWorldY = candY + off.dy;
    const lx = anchorWorldX - bbPos.x;
    const ly = anchorWorldY - bbPos.y;

    // Require anchor pin to be within breadboard terminal zone (+ generous 18px snap margin)
    const minLx = VBB_BB_COL_START_X - 18;
    const maxLx = VBB_BB_COL_START_X + 62 * VBB_BB_COL_PITCH + 18;
    const minLy = VBB_BB_ROWS_Y.a - 16;
    const maxLy = VBB_BB_ROWS_Y.j + 16;
    if (lx < minLx || lx > maxLx || ly < minLy || ly > maxLy) return null;

    const rawCol = Math.round((lx - VBB_BB_COL_START_X) / VBB_BB_COL_PITCH) + 1;
    const maxCol = modId === 'max98357a' ? 57 : 58;
    const col = clamp(rawCol, 1, maxCol);

    // Nearest terminal row a..j
    let bestRow = 'f';
    let bestDist = Infinity;
    for (let i = 0; i < BB_ALL_TERM_ROWS.length; i++) {
      const r = BB_ALL_TERM_ROWS[i];
      const d = Math.abs(ly - VBB_BB_ROWS_Y[r]);
      if (d < bestDist) {
        bestDist = d;
        bestRow = r;
      }
    }

    // Validate with BreadboardEngine's authoritative computeMountedPinHoles
    const tryRows = [bestRow, 'e', 'f', 'd', 'g'];
    for (const row of tryRows) {
      const pinHoles = computeMountedPinHoles(modId, { col, row });
      const entries = pinHoles && typeof pinHoles === 'object' ? Object.entries(pinHoles) : [];
      if (entries.length === 0) continue;

      let allValid = true;
      const holeIds = [];
      for (const [, holeId] of entries) {
        if (!getBreadboardHoleLocalPos(holeId)) {
          allValid = false;
          break;
        }
        holeIds.push(holeId);
      }
      if (!allValid) continue;

      const resolvedAnchor = (anchorPin && pinHoles[anchorPin]) ? anchorPin : entries[0][0];
      const anchorHoleWorld = this._getBreadboardHoleWorldPos(pinHoles[resolvedAnchor]);
      const anchorOff = this._entityPinOffsets.get(resolvedAnchor);
      if (!anchorHoleWorld || !anchorOff) continue;

      return {
        col,
        row,
        pinHoles,
        holeIds,
        snappedPos: {
          x: Math.round(anchorHoleWorld.x - anchorOff.dx),
          y: Math.round(anchorHoleWorld.y - anchorOff.dy),
        },
      };
    }

    return null;
  }

  _restoreOrInitCircuit() {
    let restored = false;
    const raw = safeStorageGet(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.circuit.deserialize(parsed);
          restored = true;
        }
      } catch {
        restored = false;
      }
    }
    if (!restored && typeof this.circuit.loadPreset === 'function') {
      this.circuit.loadPreset('empty');
    }
    this._syncStateFromCircuit();
    this._solution = this.circuit.solve();
    this.runtime.refreshCircuit();
  }

  _syncStateFromCircuit() {
    try {
      const ser = this.circuit.serialize?.();
      if (ser && typeof ser.psuEnabled === 'boolean') {
        this._psuEnabled = ser.psuEnabled;
      } else if (typeof this.circuit.psuEnabled === 'boolean') {
        this._psuEnabled = this.circuit.psuEnabled;
      }
      if (ser && (ser.routingMode === 'orthogonal' || ser.routingMode === 'free')) {
        this._routingMode = ser.routingMode;
      } else if (this.circuit.routingMode === 'orthogonal' || this.circuit.routingMode === 'free') {
        this._routingMode = this.circuit.routingMode;
      }
      if (ser && typeof ser.lcdBacklightJumper === 'boolean') {
        this._lcdBacklight = ser.lcdBacklightJumper;
      }
      if (ser && Number.isFinite(ser.lcdContrast)) {
        this._lcdContrast = clamp(ser.lcdContrast, 0, 1);
      }
    } catch {
      // Keep defaults
    }
  }

  _saveCircuit() {
    try {
      const data = this.circuit.serialize();
      safeStorageSet(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore
    }
  }

  _getWires() {
    if (Array.isArray(this.circuit.wires)) return this.circuit.wires;
    try {
      const ser = this.circuit.serialize?.();
      if (ser && Array.isArray(ser.wires)) return ser.wires;
    } catch {
      // Ignore
    }
    return [];
  }

  _clonePositions(src = this._positions) {
    const out = {};
    for (const [k, v] of Object.entries(src || {})) {
      if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) {
        out[k] = { x: v.x, y: v.y };
      }
    }
    return out;
  }

  _getEndpointEntity(pinId) {
    if (typeof pinId !== 'string' || !pinId) return null;
    if (pinId.startsWith('bb:')) return 'breadboard';
    const ref = this._entityPinOffsets.get(pinId);
    if (ref?.entityId) return ref.entityId;
    if (pinId.startsWith('basys3_')) return 'basys3_board';
    const colon = pinId.indexOf(':');
    return colon > 0 ? pinId.slice(0, colon) : null;
  }

  _isWorkbenchVisible() {
    const root = this._dom?.root;
    if (!root || !root.isConnected) return false;
    if (root.hidden) return false;
    if (typeof root.getBoundingClientRect === 'function') {
      const r = root.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return true;
    }
    return root.offsetParent !== null;
  }

  _makeHistorySnapshot(positionsOverride = null) {
    return {
      circuit: JSON.parse(JSON.stringify(this.circuit.serialize())),
      positions: this._clonePositions(positionsOverride || this._positions),
    };
  }

  _applyHistorySnapshot(snap, reason) {
    if (!snap) return;
    const circuitData = snap.circuit && typeof snap.circuit === 'object' ? snap.circuit : snap;
    this._selectedWireId = null;
    this._hoveredWireId = null;
    this._cancelWiring();
    this.circuit.deserialize(circuitData);
    this._syncStateFromCircuit();
    if (snap.positions && typeof snap.positions === 'object') {
      for (const [k, v] of Object.entries(snap.positions)) {
        if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) {
          this._positions[k] = { x: v.x, y: v.y };
        }
      }
      this._applyAllEntityTransforms();
      this._savePositions();
    } else {
      this._syncMountedComponentPositions(true);
    }
    this._onCircuitMutated(reason);
  }

  _pushUndoSnapshot(positionsOverride = null) {
    try {
      const snap = this._makeHistorySnapshot(positionsOverride);
      this._undoStack.push(snap);
      if (this._undoStack.length > MAX_UNDO) this._undoStack.shift();
      this._redoStack.length = 0;
    } catch {
      // Ignore
    }
  }

  _undo() {
    if (this._undoStack.length === 0) return false;
    try {
      this._redoStack.push(this._makeHistorySnapshot());
      if (this._redoStack.length > MAX_UNDO) this._redoStack.shift();
    } catch {
      // Ignore
    }
    const prev = this._undoStack.pop();
    this._applyHistorySnapshot(prev, 'Undid last breadboard action (Ctrl+Z)');
    return true;
  }

  _redo() {
    if (this._redoStack.length === 0) return false;
    try {
      this._undoStack.push(this._makeHistorySnapshot());
      if (this._undoStack.length > MAX_UNDO) this._undoStack.shift();
    } catch {
      // Ignore
    }
    const next = this._redoStack.pop();
    this._applyHistorySnapshot(next, 'Redid breadboard action (Ctrl+Y)');
    return true;
  }

  /**
   * Public programmatic Undo / Redo helpers (also invoked by Ctrl+Z / Ctrl+Y).
   */
  undo() {
    return this._undo();
  }

  redo() {
    return this._redo();
  }

  /**
   * When a breadboard-mounted module (INMP441 / MAX98357A) is slid from one breadboard
   * column/row to another, migrates breadboard jumper wire endpoints plugged into that
   * module's old strips so its connections stay cleanly attached.
   */
  _migrateMountedBreadboardWires(modId, prevMount, newMount) {
    if (!prevMount || !newMount || typeof computeMountedPinHoles !== 'function') return;
    if (prevMount.col === newMount.col && prevMount.row === newMount.row) return;

    const oldHoles = computeMountedPinHoles(modId, prevMount);
    const newHoles = computeMountedPinHoles(modId, newMount);
    if (!oldHoles || !newHoles) return;

    // Map old breadboard stripId -> { dCol, targetHalf }
    const stripShiftMap = new Map();
    const parseHole = (h) => {
      const m = /^bb:c(\d+)_([a-j])$/.exec(h);
      return m ? { col: Number(m[1]), row: m[2] } : null;
    };
    for (const [pinId, oldH] of Object.entries(oldHoles)) {
      const newH = newHoles[pinId];
      if (!newH) continue;
      const oldStrip = getBreadboardStripId(oldH);
      const oParsed = parseHole(oldH);
      const nParsed = parseHole(newH);
      if (oldStrip && oParsed && nParsed) {
        stripShiftMap.set(oldStrip, {
          dCol: nParsed.col - oParsed.col,
          oldRow: oParsed.row,
          newRow: nParsed.row,
        });
      }
    }
    if (stripShiftMap.size === 0) return;

    const topSet = new Set(BB_TOP_ROWS);
    const remapEndpoint = (ep) => {
      if (typeof ep !== 'string' || !ep.startsWith('bb:c')) return ep;
      const strip = getBreadboardStripId(ep);
      const shift = strip ? stripShiftMap.get(strip) : null;
      if (!shift) return ep;
      const parsed = parseHole(ep);
      if (!parsed) return ep;
      const nextCol = parsed.col + shift.dCol;
      if (nextCol < 1 || nextCol > 63) return ep;
      let nextRow = parsed.row;
      // If module changed halves (top a-e <-> bot f-j), keep jumper on matching open half
      const oldInTop = topSet.has(shift.oldRow);
      const newInTop = topSet.has(shift.newRow);
      if (oldInTop !== newInTop) {
        const idx = oldInTop ? BB_TOP_ROWS.indexOf(parsed.row) : BB_BOT_ROWS.indexOf(parsed.row);
        const mappedList = newInTop ? BB_TOP_ROWS : BB_BOT_ROWS;
        nextRow = mappedList[clamp(idx, 0, mappedList.length - 1)] || shift.newRow;
      }
      return `bb:c${nextCol}_${nextRow}`;
    };

    const wires = this._getWires();
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      const nextFrom = remapEndpoint(w.from);
      const nextTo = remapEndpoint(w.to);
      if (nextFrom !== w.from || nextTo !== w.to) {
        w.from = nextFrom;
        w.to = nextTo;
        if (Array.isArray(w.waypoints) && w.waypoints.length > 0) {
          w.waypoints = [];
        }
      }
    }
  }

  _attachCycleHook() {
    if (this._onAttachCycleHook) {
      this._onAttachCycleHook(this._cycleHookFn);
    }
  }

  _onCircuitMutated(reason = '') {
    this._solution = this.circuit.solve();
    this.runtime.refreshCircuit();
    this._saveCircuit();
    this.syncToWorker();
    this._syncLiveMicMonitorGate();
    if (this._dom) {
      this._renderAll();
    }
    if (this._onCircuitChange) {
      this._onCircuitChange(this._solution);
    }
    if (reason && this._onLog) {
      this._onLog(`[Breadboard] ${reason}`, 'info');
    }
  }

  /* ------------------------------------------------------------------------ *
   * Basys 3 & LCD1602 Interactive Hardware Callbacks                         *
   * ------------------------------------------------------------------------ */

  _handleBasysSwitchToggle(idx) {
    if (this._onSwitchToggle) {
      this._onSwitchToggle(idx);
    } else if (this._sim && typeof this._sim.toggleSwitch === 'function') {
      this._sim.toggleSwitch(idx);
    }
  }

  _handleBasysButtonChange(name, pressed) {
    if (this._onButtonChange) {
      this._onButtonChange(name, pressed);
    } else if (this._sim && typeof this._sim.setButton === 'function') {
      this._sim.setButton(name, pressed);
    }
  }

  _handleBasysUsbToggle(on) {
    if (this._onUsbToggle) {
      this._onUsbToggle(on);
    }
  }

  _handleLcdBacklightToggle(on) {
    const next = typeof on === 'boolean' ? on : !this._lcdBacklight;
    this._lcdBacklight = next;
    if (typeof this.circuit.setLcdBacklightJumper === 'function') {
      this.circuit.setLcdBacklightJumper(next);
    }
    this._lastLcdKey = '';
    this._saveCircuit();
    this.syncToWorker();
    this._updateLiveHardwareVisuals(this._lastTelemetry || this.runtime.getTelemetry?.() || {});
    this._onLog?.(`[Breadboard] LCD1602 backlight jumper ${next ? 'INSTALLED (ON)' : 'REMOVED (OFF)'}`, 'info');
  }

  _handleLcdContrastChange(val) {
    let next;
    if (Number.isFinite(val)) {
      next = clamp(val, 0, 1);
    } else {
      // Cycle trimpot steps cleanly on click
      const steps = [0.25, 0.55, 0.85, 1.0];
      const idx = steps.findIndex((s) => Math.abs(s - this._lcdContrast) < 0.08);
      next = steps[(idx + 1) % steps.length];
    }
    this._lcdContrast = next;
    if (typeof this.circuit.setLcdContrast === 'function') {
      this.circuit.setLcdContrast(next);
    }
    this._lastLcdKey = '';
    this._saveCircuit();
    this.syncToWorker();
    this._updateLiveHardwareVisuals(this._lastTelemetry || this.runtime.getTelemetry?.() || {});
  }

  /* ------------------------------------------------------------------------ *
   * DOM & Zero-Filter SVG Workbench Construction                             *
   * ------------------------------------------------------------------------ */

  _buildDom(mountEl) {
    mountEl.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'vbb-studio';

    // ---- Row 1: Top Tinkercad Toolbar ----
    const topBar = document.createElement('div');
    topBar.className = 'vbb-toolbar';

    // Wire color swatches + routing style toggle
    const colorGroup = document.createElement('div');
    colorGroup.className = 'vbb-group';
    const colorLbl = document.createElement('span');
    colorLbl.className = 'vbb-label';
    colorLbl.textContent = 'Wire:';

    const swatchWrap = document.createElement('div');
    swatchWrap.className = 'vbb-swatches';
    const swatchBtns = [];

    for (let idx = 0; idx < this._swatches.length; idx++) {
      const sw = this._swatches[idx];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vbb-swatch${sw.hex === this._activeColor ? ' is-active' : ''}`;
      btn.style.background = sw.hex;
      btn.title = `Wire Color: ${sw.name} (${sw.hex}) [Key ${idx + 1}]`;
      btn.addEventListener('click', () => this._setActiveColor(sw.hex));
      swatchWrap.appendChild(btn);
      swatchBtns.push({ hex: sw.hex, btn });
    }

    const btnAutoColor = document.createElement('button');
    btnAutoColor.type = 'button';
    btnAutoColor.id = 'vbb-btn-auto-color';
    btnAutoColor.className = `vbb-btn${this._autoColor ? ' is-active-mode' : ''}`;
    btnAutoColor.textContent = this._autoColor ? 'Auto Color: ON' : 'Auto Color: OFF';
    btnAutoColor.title = 'Smart auto wire colors: Black for GND, Red for 5V/3V3/VDD/VCC, distinct colors for signals (Keys 1–8 pick manual color)';
    btnAutoColor.addEventListener('click', () => this._toggleAutoColor());

    const btnRoutingMode = document.createElement('button');
    btnRoutingMode.type = 'button';
    btnRoutingMode.id = 'vbb-btn-routing-mode';
    btnRoutingMode.className = 'vbb-btn is-active-mode';
    btnRoutingMode.title = 'Toggle wire routing style: 90° Orthogonal (90° Vuông) vs Free Arch (Tự do)';
    btnRoutingMode.addEventListener('click', () => {
      this.setRoutingMode(this._routingMode === 'orthogonal' ? 'free' : 'orthogonal');
    });

    colorGroup.append(colorLbl, swatchWrap, btnAutoColor, btnRoutingMode);

    // Preset & wire editing actions
    const editGroup = document.createElement('div');
    editGroup.className = 'vbb-group';

    const presetSelect = document.createElement('select');
    presetSelect.className = 'vbb-select';
    presetSelect.title = 'Choose breadboard wiring preset';
    for (const opt of PRESET_OPTIONS) {
      const o = document.createElement('option');
      o.value = opt.id;
      o.textContent = opt.label;
      presetSelect.appendChild(o);
    }

    const btnApplyPreset = document.createElement('button');
    btnApplyPreset.type = 'button';
    btnApplyPreset.className = 'vbb-btn is-primary';
    btnApplyPreset.textContent = 'Apply Preset';
    btnApplyPreset.addEventListener('click', () => this.applyPreset(presetSelect.value));

    const btnClearWires = document.createElement('button');
    btnClearWires.type = 'button';
    btnClearWires.className = 'vbb-btn';
    btnClearWires.textContent = 'Clear Wires';
    btnClearWires.addEventListener('click', () => this.clearWires());

    const btnUndo = document.createElement('button');
    btnUndo.type = 'button';
    btnUndo.id = 'vbb-btn-undo';
    btnUndo.className = 'vbb-btn';
    btnUndo.textContent = 'Undo';
    btnUndo.title = 'Undo last action (Ctrl+Z)';
    btnUndo.addEventListener('click', () => this._undo());

    const btnRedo = document.createElement('button');
    btnRedo.type = 'button';
    btnRedo.id = 'vbb-btn-redo';
    btnRedo.className = 'vbb-btn';
    btnRedo.textContent = 'Redo';
    btnRedo.title = 'Redo undone action (Ctrl+Y / Ctrl+Shift+Z)';
    btnRedo.disabled = true;
    btnRedo.addEventListener('click', () => this._redo());

    const btnDeleteWire = document.createElement('button');
    btnDeleteWire.type = 'button';
    btnDeleteWire.className = 'vbb-btn is-danger';
    btnDeleteWire.textContent = 'Delete Wire';
    btnDeleteWire.disabled = true;
    btnDeleteWire.title = 'Delete selected wire (Del / Backspace)';
    btnDeleteWire.addEventListener('click', () => this._deleteSelectedWire());

    editGroup.append(presetSelect, btnApplyPreset, btnClearWires, btnUndo, btnRedo, btnDeleteWire);

    // Zoom + Reset Layout controls
    const zoomGroup = document.createElement('div');
    zoomGroup.className = 'vbb-group';

    const btnZoomOut = document.createElement('button');
    btnZoomOut.type = 'button';
    btnZoomOut.className = 'vbb-btn';
    btnZoomOut.textContent = '−';
    btnZoomOut.title = 'Zoom Out';
    btnZoomOut.addEventListener('click', () => this._zoomBy(1 / 1.2));

    const zoomReadout = document.createElement('span');
    zoomReadout.className = 'vbb-zoom-readout';
    zoomReadout.textContent = '100%';

    const btnZoomIn = document.createElement('button');
    btnZoomIn.type = 'button';
    btnZoomIn.className = 'vbb-btn';
    btnZoomIn.textContent = '+';
    btnZoomIn.title = 'Zoom In';
    btnZoomIn.addEventListener('click', () => this._zoomBy(1.2));

    const btnFit = document.createElement('button');
    btnFit.type = 'button';
    btnFit.className = 'vbb-btn';
    btnFit.textContent = 'Fit';
    btnFit.title = 'Reset zoom & pan to fit workbench';
    btnFit.addEventListener('click', () => this._resetView());

    const btnResetLayout = document.createElement('button');
    btnResetLayout.type = 'button';
    btnResetLayout.id = 'vbb-btn-reset-layout';
    btnResetLayout.className = 'vbb-btn';
    btnResetLayout.textContent = 'Reset Layout';
    btnResetLayout.title = 'Restore default Basys 3, Breadboard & module positions + Fit view (keeps wires & code)';
    btnResetLayout.addEventListener('click', () => this.resetLayout());

    const btnSaveExample = document.createElement('button');
    btnSaveExample.type = 'button';
    btnSaveExample.id = 'vbb-btn-save-example';
    btnSaveExample.className = 'vbb-btn is-primary';
    btnSaveExample.textContent = 'Save as Example';
    btnSaveExample.title = 'Save current Basys 3 Verilog/XDC code + full Breadboard wiring layout into Example Projects';
    btnSaveExample.addEventListener('click', () => {
      if (this._onSaveAsExample) {
        this._onSaveAsExample(this.exportLayoutSnapshot());
      }
    });

    zoomGroup.append(btnZoomOut, zoomReadout, btnZoomIn, btnFit, btnResetLayout, btnSaveExample);
    topBar.append(colorGroup, editGroup, zoomGroup);

    // ---- Row 2: Audio, 5V Lab PSU & Mount Hint ----
    const subBar = document.createElement('div');
    subBar.className = 'vbb-toolbar-sub';

    // Mic controls
    const micGroup = document.createElement('div');
    micGroup.className = 'vbb-group';
    const micLbl = document.createElement('span');
    micLbl.className = 'vbb-label';
    micLbl.textContent = 'INMP441 Mic:';

    const micSelect = document.createElement('select');
    micSelect.className = 'vbb-select';
    micSelect.title = 'Select INMP441 I2S microphone audio source';
    for (const opt of MIC_SOURCE_OPTIONS) {
      const o = document.createElement('option');
      o.value = opt.id;
      o.textContent = opt.label;
      micSelect.appendChild(o);
    }
    micSelect.addEventListener('change', () => this._handleMicSourceChange(micSelect.value));

    const audioFileInput = document.createElement('input');
    audioFileInput.type = 'file';
    audioFileInput.accept = 'audio/*';
    audioFileInput.style.display = 'none';
    audioFileInput.addEventListener('change', () => {
      const file = audioFileInput.files?.[0];
      if (file) this._handleAudioFileUpload(file);
      audioFileInput.value = '';
    });

    const btnLoadAudio = document.createElement('button');
    btnLoadAudio.type = 'button';
    btnLoadAudio.className = 'vbb-btn';
    btnLoadAudio.textContent = 'Load WAV/MP3';
    btnLoadAudio.title = 'Decode local WAV/MP3 file into INMP441 microphone buffer';
    btnLoadAudio.addEventListener('click', () => audioFileInput.click());

    const btnPreviewAudio = document.createElement('button');
    btnPreviewAudio.type = 'button';
    btnPreviewAudio.id = 'vbb-btn-preview-audio';
    btnPreviewAudio.className = 'vbb-btn';
    btnPreviewAudio.textContent = 'Preview Clip';
    btnPreviewAudio.title = 'Play or stop an instant preview of the uploaded WAV/MP3 clip';
    btnPreviewAudio.disabled = true;
    btnPreviewAudio.hidden = true;
    btnPreviewAudio.addEventListener('click', () => this._toggleUploadedClipPreview());

    const micStatusPill = document.createElement('span');
    micStatusPill.id = 'vbb-mic-status-pill';
    micStatusPill.className = 'vbb-pill';
    micStatusPill.hidden = true;

    micGroup.append(micLbl, micSelect, btnLoadAudio, btnPreviewAudio, micStatusPill, audioFileInput);

    // Speaker controls
    const spkGroup = document.createElement('div');
    spkGroup.className = 'vbb-group';
    const spkLbl = document.createElement('span');
    spkLbl.className = 'vbb-label';
    spkLbl.textContent = 'Speaker:';

    const btnStreamSpk = document.createElement('button');
    btnStreamSpk.type = 'button';
    btnStreamSpk.id = 'vbb-btn-stream-spk';
    btnStreamSpk.className = 'vbb-btn';
    btnStreamSpk.textContent = 'Stream Speaker: OFF';
    btnStreamSpk.title = 'Toggle continuous real-time audio stream from MAX98357A + 8Ω Speaker';
    btnStreamSpk.addEventListener('click', () => this.toggleSpeakerStream());

    const btnPlaySpk = document.createElement('button');
    btnPlaySpk.type = 'button';
    btnPlaySpk.id = 'vbb-btn-play-spk';
    btnPlaySpk.className = 'vbb-btn';
    btnPlaySpk.textContent = 'Play Burst';
    btnPlaySpk.title = 'Play one-shot burst of decoded I2S PCM audio captured from MAX98357A + 8Ω Speaker';
    btnPlaySpk.addEventListener('click', () => this._playSpeakerBuffer());

    const volSlider = document.createElement('input');
    volSlider.type = 'range';
    volSlider.min = '0';
    volSlider.max = '100';
    volSlider.value = String(Math.round(this._spkVolume * 100));
    volSlider.className = 'vbb-vol-slider';
    volSlider.title = 'Speaker Volume (0–100%)';
    volSlider.addEventListener('input', () => {
      this._spkVolume = Number(volSlider.value) / 100;
      const gainVal = this._spkMuted ? 0 : this._spkVolume;
      if (this._spkGainNode) {
        this._spkGainNode.gain.value = gainVal;
      }
      if (this._previewGainNode) {
        this._previewGainNode.gain.value = gainVal;
      }
      this._syncLiveMicMonitorGate();
    });

    const btnMute = document.createElement('button');
    btnMute.type = 'button';
    btnMute.className = 'vbb-btn';
    btnMute.textContent = 'Mute';
    btnMute.addEventListener('click', () => {
      this._spkMuted = !this._spkMuted;
      btnMute.textContent = this._spkMuted ? 'Unmute' : 'Mute';
      btnMute.classList.toggle('is-off', this._spkMuted);
      const gainVal = this._spkMuted ? 0 : this._spkVolume;
      if (this._spkGainNode) {
        this._spkGainNode.gain.value = gainVal;
      }
      if (this._previewGainNode) {
        this._previewGainNode.gain.value = gainVal;
      }
      this._syncLiveMicMonitorGate();
    });

    spkGroup.append(spkLbl, btnStreamSpk, btnPlaySpk, volSlider, btnMute);

    // 5V Lab PSU + Snap Hint
    const psuGroup = document.createElement('div');
    psuGroup.className = 'vbb-group';

    const btnPsuToggle = document.createElement('button');
    btnPsuToggle.type = 'button';
    btnPsuToggle.className = 'vbb-btn is-on';
    btnPsuToggle.textContent = '5V PSU: ON';
    btnPsuToggle.addEventListener('click', () => this._togglePsu());

    const psuCurrentBadge = document.createElement('span');
    psuCurrentBadge.className = 'vbb-pill';
    psuCurrentBadge.textContent = '0 mA';

    const mountHintPill = document.createElement('span');
    mountHintPill.className = 'vbb-pill vbb-hint-pill';
    mountHintPill.textContent = 'Drag INMP441 / MAX98357A onto breadboard to snap';

    psuGroup.append(btnPsuToggle, psuCurrentBadge, mountHintPill);
    subBar.append(micGroup, spkGroup, psuGroup);

    // ---- Center: Ultra-Fast Zero-Filter SVG Workbench ----
    const stageWrap = document.createElement('div');
    stageWrap.className = 'vbb-stage-wrap';

    const wiringHint = document.createElement('div');
    wiringHint.className = 'vbb-wiring-hint';

    const tooltip = document.createElement('div');
    tooltip.className = 'vbb-tooltip';
    const tooltipTitleEl = document.createElement('div');
    tooltipTitleEl.className = 'vbb-tooltip-title';
    const tooltipSubEl = document.createElement('div');
    tooltipSubEl.className = 'vbb-tooltip-sub';
    tooltip.append(tooltipTitleEl, tooltipSubEl);
    this._tooltipTitleEl = tooltipTitleEl;
    this._tooltipSubEl = tooltipSubEl;

    const svg = svgEl('svg', {
      class: 'vbb-svg',
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
      preserveAspectRatio: 'xMidYMid meet',
      tabindex: '0',
    });
    svg.style.outline = 'none';

    // Zero SVG blur primitives in defs! Only lightweight linear gradients.
    const defs = svgEl('defs');
    defs.innerHTML = `
      <linearGradient id="vbb-bb-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fbfaf5"/>
        <stop offset="100%" stop-color="#ece8dd"/>
      </linearGradient>
    `;
    svg.appendChild(defs);

    const boardLayer = svgEl('g', { class: 'vbb-layer-boards' });
    const modulesLayer = svgEl('g', { class: 'vbb-layer-modules' });
    const wiresLayer = svgEl('g', { class: 'vbb-layer-wires' });
    const junctionsLayer = svgEl('g', { class: 'vbb-junctions-layer', 'pointer-events': 'none' });
    const wireHandlesLayer = svgEl('g', { class: 'vbb-wire-handles-layer' });
    const overlayLayer = svgEl('g', { class: 'vbb-layer-overlay' });

    this._endpointHandleFrom = svgEl('circle', {
      class: 'vbb-handle-endpoint',
      r: '6',
      cx: '0',
      cy: '0',
      'data-handle-type': 'endpoint',
      'data-end': 'from',
      visibility: 'hidden',
    });
    this._endpointHandleTo = svgEl('circle', {
      class: 'vbb-handle-endpoint',
      r: '6',
      cx: '0',
      cy: '0',
      'data-handle-type': 'endpoint',
      'data-end': 'to',
      visibility: 'hidden',
    });
    wireHandlesLayer.append(this._endpointHandleFrom, this._endpointHandleTo);

    svg.append(boardLayer, modulesLayer, wiresLayer, junctionsLayer, wireHandlesLayer, overlayLayer);

    // 1. Draggable 830-Point Breadboard (2-path hole geometry + reusable highlight pools)
    this._buildBreadboardSvg(boardLayer);

    // 2. Unified Draggable Digilent Basys 3 PCB
    this._buildUnifiedBasys3(boardLayer);

    // 3. Realistic Draggable External Hardware Modules
    this._buildExternalModules(modulesLayer);

    // 4. Active wiring preview overlay
    const previewPath = svgEl('path', { class: 'vbb-wire-preview', d: '', visibility: 'hidden' });
    const previewNodesGroup = svgEl('g', { class: 'vbb-preview-nodes' });
    const activePinRing = svgEl('circle', { class: 'vbb-pin-active-ring', r: '9', cx: '0', cy: '0', visibility: 'hidden' });
    overlayLayer.append(previewPath, previewNodesGroup, activePinRing);

    this._bindSvgEvents(svg);
    stageWrap.append(svg, wiringHint, tooltip);

    // ---- Bottom: Live Device Status Pills + Wire Count + ERC Diagnostics ----
    const diagPanel = document.createElement('div');
    diagPanel.className = 'vbb-diag-panel';

    const diagHeader = document.createElement('div');
    diagHeader.className = 'vbb-diag-header';

    const badgesWrap = document.createElement('div');
    badgesWrap.className = 'vbb-device-badges';
    const deviceBadgeEls = new Map();

    for (const dev of DEVICE_BADGE_LIST) {
      const pill = document.createElement('span');
      pill.className = 'vbb-pill is-unwired';
      const dot = document.createElement('span');
      dot.className = 'vbb-dot';
      const text = document.createElement('span');
      text.textContent = `${dev.label}: Unwired`;
      pill.append(dot, text);
      badgesWrap.appendChild(pill);
      deviceBadgeEls.set(dev.key, { pill, text, label: dev.label });
    }

    const wireCountPill = document.createElement('span');
    wireCountPill.className = 'vbb-pill';
    wireCountPill.textContent = '0 Wires';

    diagHeader.append(badgesWrap, wireCountPill);

    const diagList = document.createElement('div');
    diagList.className = 'vbb-diag-list';
    diagPanel.append(diagHeader, diagList);

    // ---- Row 3: VoiceBridge Live EN <-> VI Translator (STT -> Translate -> LCD1602 I2C + MAX98357A Speaker) ----
    const translatorBar = document.createElement('div');
    translatorBar.id = 'vbb-translator-bar';
    translatorBar.className = 'vbb-translator-bar';

    const trLabel = document.createElement('span');
    trLabel.className = 'vbb-label';
    trLabel.textContent = 'VoiceBridge AI:';

    const trDirSelect = document.createElement('select');
    trDirSelect.id = 'vbb-tr-dir';
    trDirSelect.className = 'vbb-select';
    trDirSelect.title = 'Translation direction (English <-> Vietnamese)';
    for (const [val, txt] of [
      ['en-vi', 'EN -> VI (Anh sang Viet)'],
      ['vi-en', 'VI -> EN (Viet sang Anh)'],
    ]) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = txt;
      trDirSelect.appendChild(o);
    }

    const btnTrListen = document.createElement('button');
    btnTrListen.type = 'button';
    btnTrListen.id = 'vbb-tr-btn-listen';
    btnTrListen.className = 'vbb-btn';
    btnTrListen.textContent = 'Voice Translate';
    btnTrListen.title = 'Speak into microphone (Web Speech API) to auto-translate and send to LCD1602 + Speaker';
    btnTrListen.addEventListener('click', () => this._toggleVoiceTranslationListen());

    const trInput = document.createElement('input');
    trInput.type = 'text';
    trInput.id = 'vbb-tr-input';
    trInput.className = 'vbb-tr-input';
    trInput.placeholder = 'Speak or type English / Vietnamese to translate...';
    trInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        this.translateAndSendToHardware(trInput.value);
      }
    });

    const btnTrTranslate = document.createElement('button');
    btnTrTranslate.type = 'button';
    btnTrTranslate.id = 'vbb-tr-btn-translate';
    btnTrTranslate.className = 'vbb-btn is-primary';
    btnTrTranslate.textContent = 'Translate -> LCD + Spk';
    btnTrTranslate.title = 'Translate text EN<->VI and send to Breadboard LCD1602 I2C + MAX98357A Speaker';
    btnTrTranslate.addEventListener('click', () => this.translateAndSendToHardware(trInput.value));

    const trQuickSelect = document.createElement('select');
    trQuickSelect.id = 'vbb-tr-quick-select';
    trQuickSelect.className = 'vbb-select';
    trQuickSelect.title = 'Pick a quick VoiceBridge test phrase to translate immediately';
    const quickDef = document.createElement('option');
    quickDef.value = '';
    quickDef.textContent = 'Quick Phrases...';
    trQuickSelect.appendChild(quickDef);
    for (let i = 0; i < QUICK_VOICEBRIDGE_PHRASES.length; i++) {
      const p = QUICK_VOICEBRIDGE_PHRASES[i];
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = p.label;
      trQuickSelect.appendChild(o);
    }
    trQuickSelect.addEventListener('change', () => {
      const idx = Number(trQuickSelect.value);
      if (Number.isInteger(idx) && QUICK_VOICEBRIDGE_PHRASES[idx]) {
        const phrase = QUICK_VOICEBRIDGE_PHRASES[idx];
        trDirSelect.value = phrase.dir;
        trInput.value = phrase.text;
        this.translateAndSendToHardware(phrase.text, { dir: phrase.dir });
      }
      trQuickSelect.value = '';
    });

    const trSpeakLabel = document.createElement('label');
    trSpeakLabel.className = 'vbb-tr-check';
    trSpeakLabel.title = 'Speak translated result aloud when MAX98357A + 5V PSU + Speaker are wired';
    const trAutoSpeak = document.createElement('input');
    trAutoSpeak.type = 'checkbox';
    trAutoSpeak.id = 'vbb-tr-auto-speak';
    trAutoSpeak.checked = true;
    const trSpeakText = document.createElement('span');
    trSpeakText.textContent = 'TTS';
    trSpeakLabel.append(trAutoSpeak, trSpeakText);

    const trResultPill = document.createElement('span');
    trResultPill.id = 'vbb-tr-result';
    trResultPill.className = 'vbb-tr-result';
    trResultPill.textContent = 'Translator Ready (EN -> VI)';

    const btnTestLcd = document.createElement('button');
    btnTestLcd.type = 'button';
    btnTestLcd.id = 'vbb-tr-btn-test-lcd';
    btnTestLcd.className = 'vbb-btn';
    btnTestLcd.textContent = 'Test LCD';
    btnTestLcd.title = 'Send real VoiceBridge 0x7E UART packet -> FPGA lcd1602_i2c -> JB1/JB2 I2C LCD1602';
    btnTestLcd.addEventListener('click', () => this.sendVoiceBridgeTestLcd());

    const btnTestTone = document.createElement('button');
    btnTestTone.type = 'button';
    btnTestTone.id = 'vbb-tr-btn-test-440';
    btnTestTone.className = 'vbb-btn';
    btnTestTone.textContent = 'Test Loa 440Hz';
    btnTestTone.title = 'Send real VoiceBridge 440Hz 3-byte UART audio stream -> FPGA BRAM FIFO -> MAX98357A Speaker';
    btnTestTone.addEventListener('click', () => this.sendVoiceBridgeTestSpeaker440());

    translatorBar.append(
      trLabel,
      trDirSelect,
      btnTrListen,
      trInput,
      btnTrTranslate,
      btnTestLcd,
      btnTestTone,
      btnTrTranslate,
      trQuickSelect,
      trSpeakLabel,
      trResultPill
    );

    root.append(topBar, subBar, translatorBar, stageWrap, diagPanel);
    mountEl.appendChild(root);

    this._dom = {
      root,
      swatchBtns,
      btnAutoColor,
      btnRoutingMode,
      presetSelect,
      btnUndo,
      btnRedo,
      btnDeleteWire,
      btnResetLayout,
      zoomReadout,
      micSelect,
      btnLoadAudio,
      btnPreviewAudio,
      micStatusPill,
      audioFileInput,
      btnStreamSpk,
      btnPlaySpk,
      volSlider,
      btnMute,
      btnPsuToggle,
      psuCurrentBadge,
      mountHintPill,
      translatorBar,
      trDirSelect,
      btnTrListen,
      trInput,
      btnTrTranslate,
      trQuickSelect,
      trAutoSpeak,
      trResultPill,
      stageWrap,
      svg,
      wiresLayer,
      junctionsLayer,
      wireHandlesLayer,
      previewPath,
      previewNodesGroup,
      activePinRing,
      wiringHint,
      tooltip,
      deviceBadgeEls,
      wireCountPill,
      diagList,
    };

    // Keep SVG & stage bounding rects cached so pointermove NEVER forces reflow!
    this._refreshCachedRects();
    if (typeof ResizeObserver !== 'undefined') {
      try {
        this._resizeObserver = new ResizeObserver(() => this._refreshCachedRects());
        this._resizeObserver.observe(stageWrap);
      } catch {
        this._resizeObserver = null;
      }
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => this._refreshCachedRects());
    }
  }

  /**
   * Builds the draggable 830-Point MB-102 Breadboard using ONLY 2 compound <path>
   * elements for all 830 holes + reusable 50-circle strip highlight & 10-circle snap pools.
   */
  _buildBreadboardSvg(layer) {
    const pos = this._positions.breadboard || DEFAULT_POSITIONS.breadboard;
    const w = VBB_BB_WIDTH;
    const h = VBB_BB_HEIGHT;

    const g = svgEl('g', {
      class: 'vbb-draggable vbb-breadboard-group',
      'data-breadboard': 'true',
      'data-drag-entity': 'breadboard',
      transform: `translate(${pos.x}, ${pos.y})`,
    });

    // Subtle crisp border shadow offset rect (zero SVG filter)
    g.appendChild(svgEl('rect', {
      x: 2, y: 3, width: w, height: h, rx: 10,
      fill: 'rgba(15, 23, 42, 0.16)', 'pointer-events': 'none',
    }));

    // Main ivory MB-102 body
    g.appendChild(svgEl('rect', {
      x: 0, y: 0, width: w, height: h, rx: 10,
      fill: 'url(#vbb-bb-body)', stroke: '#b8b2a5', 'stroke-width': 1.5,
    }));

    // Inner rail divider lines
    const topRailSepY = Math.round((VBB_BB_ROWS_Y.top_neg + VBB_BB_ROWS_Y.a) * 0.5);
    const botRailSepY = Math.round((VBB_BB_ROWS_Y.j + VBB_BB_ROWS_Y.bot_pos) * 0.5);
    g.appendChild(svgEl('line', {
      x1: 12, y1: topRailSepY, x2: w - 12, y2: topRailSepY,
      stroke: '#d6d1c6', 'stroke-width': 1.1, 'pointer-events': 'none',
    }));
    g.appendChild(svgEl('line', {
      x1: 12, y1: botRailSepY, x2: w - 12, y2: botRailSepY,
      stroke: '#d6d1c6', 'stroke-width': 1.1, 'pointer-events': 'none',
    }));

    // Top & Bottom red (+) and blue (-) power rail stripes
    const stripes = [
      { sy: VBB_BB_ROWS_Y.top_pos - 7.5, color: '#ef4444', sym: '+', symY: VBB_BB_ROWS_Y.top_pos + 3.5 },
      { sy: VBB_BB_ROWS_Y.top_neg + 7.5, color: '#2563eb', sym: '−', symY: VBB_BB_ROWS_Y.top_neg + 3.5 },
      { sy: VBB_BB_ROWS_Y.bot_pos - 7.5, color: '#ef4444', sym: '+', symY: VBB_BB_ROWS_Y.bot_pos + 3.5 },
      { sy: VBB_BB_ROWS_Y.bot_neg + 7.5, color: '#2563eb', sym: '−', symY: VBB_BB_ROWS_Y.bot_neg + 3.5 },
    ];
    for (const st of stripes) {
      g.appendChild(svgEl('line', {
        x1: 42, y1: st.sy, x2: w - 42, y2: st.sy,
        stroke: st.color, 'stroke-width': 2, 'stroke-linecap': 'round', opacity: 0.86, 'pointer-events': 'none',
      }));
      for (const sx of [18, w - 18]) {
        const t = svgEl('text', {
          x: sx, y: st.symY, 'text-anchor': 'middle', fill: st.color,
          'font-size': 11, 'font-weight': 800, 'font-family': 'ui-monospace, Consolas, monospace',
          'pointer-events': 'none',
        });
        t.textContent = st.sym;
        g.appendChild(t);
      }
    }

    // Center IC DIP Ravine (also doubles as an intuitive drag handle!)
    const ravineTop = VBB_BB_ROWS_Y.e + 6.5;
    const ravineH = Math.max(10, (VBB_BB_ROWS_Y.f - VBB_BB_ROWS_Y.e) - 13);
    g.appendChild(svgEl('rect', {
      x: 18, y: ravineTop, width: w - 36, height: ravineH, rx: 3,
      fill: '#dbd6c9', stroke: '#c5bfb1', 'stroke-width': 0.9,
    }));
    const brand = svgEl('text', {
      x: w * 0.5, y: ravineTop + ravineH * 0.5 + 3, 'text-anchor': 'middle', fill: '#78716c',
      'font-size': 8, 'font-weight': 700, 'letter-spacing': '0.16em',
      'font-family': 'ui-monospace, Consolas, monospace', 'pointer-events': 'none',
    });
    brand.textContent = 'MB-102 · 830-POINT BREADBOARD (DRAG FRAME TO MOVE)';
    g.appendChild(brand);

    // Row letters (a..e and f..j) on both left & right margins
    for (const row of BB_ALL_TERM_ROWS) {
      const ry = VBB_BB_ROWS_Y[row] + 3;
      for (const lx of [16, w - 16]) {
        const t = svgEl('text', {
          x: lx, y: ry, 'text-anchor': 'middle', fill: '#57534e',
          'font-size': 8.2, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
          'pointer-events': 'none',
        });
        t.textContent = row;
        g.appendChild(t);
      }
    }

    // Column numbers (1, 5, 10, ..., 60)
    const numTopY = VBB_BB_ROWS_Y.a - 6.5;
    const numBotY = VBB_BB_ROWS_Y.j + 11.5;
    for (let col = 1; col <= 63; col++) {
      if (col === 1 || col % 5 === 0) {
        const cx = termHoleLocalX(col);
        for (const ny of [numTopY, numBotY]) {
          const t = svgEl('text', {
            x: cx, y: ny, 'text-anchor': 'middle', fill: '#57534e',
            'font-size': 7.4, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
            'pointer-events': 'none',
          });
          t.textContent = String(col);
          g.appendChild(t);
        }
      }
    }

    // Build ALL 830 holes using ONLY 2 compound <path> elements!
    const rimParts = [];
    const coreParts = [];
    const pushHoleRect = (hx, hy) => {
      const rx = (hx - 3.4).toFixed(1);
      const ry = (hy - 3.4).toFixed(1);
      const cx = (hx - 2.3).toFixed(1);
      const cy = (hy - 2.3).toFixed(1);
      rimParts.push(`M${rx} ${ry}h6.8v6.8h-6.8z`);
      coreParts.push(`M${cx} ${cy}h4.6v4.6h-4.6z`);
    };

    // 200 power rail holes
    for (let i = 1; i <= 50; i++) {
      const hx = railHoleLocalX(i);
      pushHoleRect(hx, VBB_BB_ROWS_Y.top_pos);
      pushHoleRect(hx, VBB_BB_ROWS_Y.top_neg);
      pushHoleRect(hx, VBB_BB_ROWS_Y.bot_pos);
      pushHoleRect(hx, VBB_BB_ROWS_Y.bot_neg);
    }

    // 630 terminal strip holes
    for (let col = 1; col <= 63; col++) {
      const hx = termHoleLocalX(col);
      for (let r = 0; r < BB_ALL_TERM_ROWS.length; r++) {
        pushHoleRect(hx, VBB_BB_ROWS_Y[BB_ALL_TERM_ROWS[r]]);
      }
    }

    // Compound Path 1: Subtle socket bevel rims (830 holes -> 1 DOM node)
    g.appendChild(svgEl('path', {
      d: rimParts.join(''),
      fill: '#b5afa2',
      'pointer-events': 'none',
    }));

    // Compound Path 2: Dark square contact interiors (830 holes -> 1 DOM node)
    g.appendChild(svgEl('path', {
      d: coreParts.join(''),
      fill: '#262320',
      'pointer-events': 'none',
    }));

    // Reusable pool of 50 strip highlight circles (ZERO DOM create/destroy on mousemove!)
    const hlLayer = svgEl('g', { class: 'vbb-bb-hl-layer', 'pointer-events': 'none' });
    this._stripHlPool = [];
    for (let i = 0; i < 50; i++) {
      const c = svgEl('circle', {
        class: 'vbb-strip-hl', cx: 0, cy: 0, r: 4.8, visibility: 'hidden',
      });
      hlLayer.appendChild(c);
      this._stripHlPool.push(c);
    }
    this._hoverHoleCircle = svgEl('circle', {
      class: 'vbb-hover-hole', cx: 0, cy: 0, r: 5.5, visibility: 'hidden',
    });
    hlLayer.appendChild(this._hoverHoleCircle);
    g.appendChild(hlLayer);

    // Reusable pool of 10 green snap-preview circles for INMP441 / MAX98357A mounting
    const snapLayer = svgEl('g', { class: 'vbb-bb-snap-layer', 'pointer-events': 'none' });
    this._snapHlPool = [];
    for (let i = 0; i < 10; i++) {
      const c = svgEl('circle', {
        class: 'vbb-snap-hl', cx: 0, cy: 0, r: 5.4, visibility: 'hidden',
      });
      snapLayer.appendChild(c);
      this._snapHlPool.push(c);
    }
    g.appendChild(snapLayer);

    layer.appendChild(g);
    this._entityGroups.set('breadboard', g);
    this._entitySizes.set('breadboard', { w, h });
  }

  _buildUnifiedBasys3(layer) {
    const pos = this._positions.basys3_board || DEFAULT_POSITIONS.basys3_board;
    const built = buildUnifiedBasys3BoardSvg(layer, {
      x: pos.x,
      y: pos.y,
      onSwitchToggle: (idx) => this._handleBasysSwitchToggle(idx),
      onButtonChange: (name, pressed) => this._handleBasysButtonChange(name, pressed),
      onUsbToggle: (on) => this._handleBasysUsbToggle(on),
    });
    if (!built?.group) return;

    built.group.classList.add('vbb-draggable');
    built.group.setAttribute('data-drag-entity', 'basys3_board');
    built.group.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);

    this._basys3Ref = built;
    this._entityGroups.set('basys3_board', built.group);
    if (Number.isFinite(built.width) && Number.isFinite(built.height)) {
      this._entitySizes.set('basys3_board', { w: built.width, h: built.height });
    }
    this._registerPinOffsetsForEntity('basys3_board', built.pinOffsets);
  }

  _buildExternalModules(layer) {
    const registerBuilt = (id, built) => {
      if (!built?.group) return;
      const pos = this._positions[id] || DEFAULT_POSITIONS[id];
      built.group.classList.add('vbb-draggable');
      built.group.setAttribute('data-drag-entity', id);
      built.group.setAttribute('data-module-id', id);
      built.group.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);

      this._entityGroups.set(id, built.group);
      if (Number.isFinite(built.width) && Number.isFinite(built.height)) {
        this._entitySizes.set(id, { w: built.width, h: built.height });
      }
      if (built.pinOffsets) {
        this._registerPinOffsetsForEntity(id, built.pinOffsets);
      }
      if (built.anchorPin) {
        this._anchorPins.set(id, built.anchorPin);
      }

      // Cache initial VU max width & speaker cone base geometry for fast 30 FPS updates
      if (id === 'inmp441' && built.vuBar) {
        const wAttr = Number(built.vuBar.getAttribute('data-max-width') || built.vuBar.getAttribute('width'));
        built._vuMaxW = Number.isFinite(wAttr) && wAttr > 6 ? wAttr : 44;
      }
      if (id === 'speaker_8ohm' && built.coneInner) {
        const rAttr = Number(built.coneInner.getAttribute('r'));
        built._baseConeR = Number.isFinite(rAttr) && rAttr > 0 ? rAttr : null;
        const tf = built.coneInner.getAttribute('transform') || '';
        const m = /translate\(\s*([-\d.]+)\s*[,\s]\s*([-\d.]+)\s*\)/.exec(tf);
        built._baseConeCx = m ? Number(m[1]) : (Number(built.coneInner.getAttribute('cx')) || 86);
        built._baseConeCy = m ? Number(m[2]) : (Number(built.coneInner.getAttribute('cy')) || 60);
      }
      if (id === 'max98357a' && built.scopePolyline) {
        const bx = Number(built.scopePolyline.getAttribute('data-x'));
        const by = Number(built.scopePolyline.getAttribute('data-y'));
        const bw = Number(built.scopePolyline.getAttribute('data-w'));
        const bh = Number(built.scopePolyline.getAttribute('data-h'));
        built._scopeBox = (Number.isFinite(bx) && Number.isFinite(by) && Number.isFinite(bw) && Number.isFinite(bh))
          ? { x: bx, y: by, w: bw, h: bh }
          : { x: 9, y: 61, w: 74, h: 8 };
      }

      this._modRefs[id] = built;
    };

    const pSpk = this._positions.speaker_8ohm || DEFAULT_POSITIONS.speaker_8ohm;
    registerBuilt('speaker_8ohm', buildRealisticSpeakerSvg(layer, { x: pSpk.x, y: pSpk.y }));

    const pPsu = this._positions.psu_5v || DEFAULT_POSITIONS.psu_5v;
    registerBuilt('psu_5v', buildRealisticPsuSvg(layer, { x: pPsu.x, y: pPsu.y }));

    const pLcd = this._positions.lcd1602_i2c || DEFAULT_POSITIONS.lcd1602_i2c;
    registerBuilt('lcd1602_i2c', buildRealisticLcd1602I2cSvg(layer, {
      x: pLcd.x,
      y: pLcd.y,
      onToggleBacklight: (on) => this._handleLcdBacklightToggle(on),
      onBacklightToggle: (on) => this._handleLcdBacklightToggle(on),
      onCycleContrast: (val) => this._handleLcdContrastChange(val),
      onContrastChange: (val) => this._handleLcdContrastChange(val),
    }));

    const pMic = this._positions.inmp441 || DEFAULT_POSITIONS.inmp441;
    registerBuilt('inmp441', buildRealisticInmp441Svg(layer, { x: pMic.x, y: pMic.y }));

    const pAmp = this._positions.max98357a || DEFAULT_POSITIONS.max98357a;
    registerBuilt('max98357a', buildRealisticMax98357aSvg(layer, { x: pAmp.x, y: pAmp.y }));
  }

  /* ------------------------------------------------------------------------ *
   * In-Place 60 FPS Wire Rendering, Diagnostics & Live Visual Telemetry      *
   * ------------------------------------------------------------------------ */

  _renderAll() {
    this._renderWires();
    this._renderDiagnostics();
    this._renderToolbarState();
    this._updateViewBox();
    this._updateLiveHardwareVisuals(this._lastTelemetry || this.runtime.getTelemetry?.() || {});
  }

  _renderToolbarState() {
    if (!this._dom) return;
    const { swatchBtns, btnAutoColor, btnRoutingMode, btnUndo, btnRedo, btnDeleteWire, btnPsuToggle, zoomReadout, mountHintPill } = this._dom;

    for (const sw of swatchBtns) {
      sw.btn.classList.toggle('is-active', sw.hex.toLowerCase() === this._activeColor.toLowerCase());
    }

    if (btnAutoColor) {
      btnAutoColor.textContent = this._autoColor ? 'Auto Color: ON' : 'Auto Color: OFF';
      btnAutoColor.classList.toggle('is-active-mode', this._autoColor);
    }

    const isOrtho = this._routingMode === 'orthogonal';
    btnRoutingMode.textContent = isOrtho ? 'Wire: 90° Vuông' : 'Wire: Tự do';
    btnRoutingMode.classList.toggle('is-active-mode', isOrtho);

    btnUndo.disabled = this._undoStack.length === 0;
    if (btnRedo) btnRedo.disabled = this._redoStack.length === 0;
    btnDeleteWire.disabled = !this._selectedWireId;

    if (btnPsuToggle) {
      btnPsuToggle.textContent = this._psuEnabled ? '5V PSU: ON' : '5V PSU: OFF';
      btnPsuToggle.classList.toggle('is-on', this._psuEnabled);
      btnPsuToggle.classList.toggle('is-off', !this._psuEnabled);
    }

    if (this._dom.btnStreamSpk) {
      this._dom.btnStreamSpk.textContent = this._spkStreaming ? 'Stream Speaker: ON' : 'Stream Speaker: OFF';
      this._dom.btnStreamSpk.classList.toggle('is-on', this._spkStreaming);
    }

    if (this._dom.btnPreviewAudio) {
      const hasClip = Boolean(this._uploadedMono48k && this._uploadedMono48k.length > 0);
      this._dom.btnPreviewAudio.disabled = !hasClip;
      this._dom.btnPreviewAudio.hidden = !hasClip;
      this._dom.btnPreviewAudio.textContent = this._previewPlaying ? 'Stop Preview' : 'Preview Clip';
      this._dom.btnPreviewAudio.classList.toggle('is-on', this._previewPlaying);
    }

    zoomReadout.textContent = `${Math.round(this._zoom * 100)}%`;

    if (mountHintPill) {
      const mounts = this.circuit.mounts || {};
      const mountedNames = [];
      if (mounts.inmp441) mountedNames.push(`INMP441 @ c${mounts.inmp441.col}${mounts.inmp441.row}`);
      if (mounts.max98357a) mountedNames.push(`MAX98357A @ c${mounts.max98357a.col}${mounts.max98357a.row}`);
      mountHintPill.textContent = mountedNames.length > 0
        ? `Mounted: ${mountedNames.join(' · ')}`
        : 'Drag INMP441 / MAX98357A onto breadboard to snap';
    }
  }

  /**
   * Reconciles wire DOM nodes in `this._wireDomMap` (only creates/removes when wires
   * are added/deleted — reuses existing elements!).
   * Stack per wire: faultHalo -> selHalo -> separationCasing -> darkOutline -> coloredCore -> caps -> hitPath -> segHitsGroup.
   */
  _renderWires() {
    if (!this._dom) return;
    const layer = this._dom.wiresLayer;
    const wires = this._getWires();
    const faultSet = new Set(this._solution?.faultWireIds || []);
    const activeIds = new Set();

    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      activeIds.add(w.id);

      let entry = this._wireDomMap.get(w.id);
      if (!entry) {
        const g = svgEl('g', { 'data-wire-id': w.id });
        const faultPath = svgEl('path', { class: 'vbb-wire-fault-halo', visibility: 'hidden' });
        const selPath = svgEl('path', { class: 'vbb-wire-halo', visibility: 'hidden' });
        const casingPath = svgEl('path', { class: 'vbb-wire-casing' });
        const outlinePath = svgEl('path', { class: 'vbb-wire-outline' });
        const mainPath = svgEl('path', {
          class: 'vbb-wire-core',
          stroke: w.color || '#ef4444',
        });
        const cap0 = svgEl('circle', {
          r: 3.1, fill: w.color || '#ef4444', stroke: '#0f172a', 'stroke-width': 1.1, 'pointer-events': 'none',
        });
        const cap1 = svgEl('circle', {
          r: 3.1, fill: w.color || '#ef4444', stroke: '#0f172a', 'stroke-width': 1.1, 'pointer-events': 'none',
        });
        const hitPath = svgEl('path', { class: 'vbb-wire-hit', 'data-wire-id': w.id });
        const segHitsGroup = svgEl('g', { class: 'vbb-wire-seg-hits' });

        g.append(faultPath, selPath, casingPath, outlinePath, mainPath, cap0, cap1, hitPath, segHitsGroup);
        layer.appendChild(g);
        entry = {
          g,
          faultPath,
          selPath,
          casingPath,
          outlinePath,
          mainPath,
          cap0,
          cap1,
          hitPath,
          segHitsGroup,
          segHitPool: [],
          segHitActiveCount: 0,
          lastD: '',
        };
        this._wireDomMap.set(w.id, entry);
      }

      const color = w.color || '#ef4444';
      const isSelected = w.id === this._selectedWireId;
      const isFault = faultSet.has(w.id);

      setAttrIfChanged(entry.mainPath, 'stroke', color);
      setAttrIfChanged(entry.cap0, 'fill', color);
      setAttrIfChanged(entry.cap1, 'fill', color);
      setAttrIfChanged(entry.faultPath, 'visibility', isFault ? 'visible' : 'hidden');
      setAttrIfChanged(entry.selPath, 'visibility', isSelected ? 'visible' : 'hidden');
    }

    // Remove stale wire DOM groups
    for (const [id, entry] of this._wireDomMap.entries()) {
      if (!activeIds.has(id)) {
        entry.g.remove();
        this._wireDomMap.delete(id);
        this._lastRoutedPoints.delete(id);
        this._activeNetWireIds.delete(id);
      }
    }

    if (this._hoveredWireId && !activeIds.has(this._hoveredWireId)) {
      this._hoveredWireId = null;
    }

    this._updateWireGeometryInPlace();
    this._updateNetFocusClasses(true);

    if (this._dom.wireCountPill) {
      setTextIfChanged(this._dom.wireCountPill, `${wires.length} Wire${wires.length === 1 ? '' : 's'}`);
    }
  }

  _hideWireSegmentHits(entry) {
    if (!entry || entry.segHitActiveCount === 0) return;
    for (let i = 0; i < entry.segHitActiveCount; i++) {
      setAttrIfChanged(entry.segHitPool[i], 'visibility', 'hidden');
    }
    entry.segHitActiveCount = 0;
  }

  /**
   * Renders lightweight invisible drag handles for EVERY orthogonal segment of a wire
   * (even 2-point straight wires and 3-point L-wires!). Trims 8px off both ends so pins
   * and corners stay unobstructed, tagging `data-seg-kind="interior"` vs `"outer"`.
   */
  _updateWireSegmentHits(entry, wireId, pts) {
    if (!entry || !Array.isArray(pts) || pts.length < 2) {
      this._hideWireSegmentHits(entry);
      return;
    }
    const segCount = pts.length - 1;
    let used = 0;

    for (let s = 0; s < segCount; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const dx = Math.abs(b.x - a.x);
      const dy = Math.abs(b.y - a.y);
      const len = Math.max(dx, dy);
      if (len < 16) continue;
      if (dx >= 0.5 && dy >= 0.5) continue; // Only strictly horizontal or vertical segments

      const orient = dy < 0.5 ? 'h' : 'v';
      const segKind = (s > 0 && s < segCount - 1) ? 'interior' : 'outer';
      // Trim 8px off both ends (clamped so 16..20px segments retain at least a 4px hit span)
      const trim = Math.min(8, Math.max(4, (len - 4) * 0.5));

      let lineEl = entry.segHitPool[used];
      if (!lineEl) {
        lineEl = svgEl('line', {
          class: 'vbb-wire-seg-hit',
          'data-wire-id': wireId,
        });
        entry.segHitsGroup.appendChild(lineEl);
        entry.segHitPool.push(lineEl);
      }
      setAttrIfChanged(lineEl, 'data-seg-index', s);
      setAttrIfChanged(lineEl, 'data-seg-orient', orient);
      setAttrIfChanged(lineEl, 'data-seg-kind', segKind);
      if (orient === 'h') {
        const xMin = Math.min(a.x, b.x) + trim;
        const xMax = Math.max(a.x, b.x) - trim;
        setAttrIfChanged(lineEl, 'x1', xMin.toFixed(1));
        setAttrIfChanged(lineEl, 'y1', a.y.toFixed(1));
        setAttrIfChanged(lineEl, 'x2', xMax.toFixed(1));
        setAttrIfChanged(lineEl, 'y2', b.y.toFixed(1));
      } else {
        const yMin = Math.min(a.y, b.y) + trim;
        const yMax = Math.max(a.y, b.y) - trim;
        setAttrIfChanged(lineEl, 'x1', a.x.toFixed(1));
        setAttrIfChanged(lineEl, 'y1', yMin.toFixed(1));
        setAttrIfChanged(lineEl, 'x2', b.x.toFixed(1));
        setAttrIfChanged(lineEl, 'y2', yMax.toFixed(1));
      }
      setAttrIfChanged(lineEl, 'visibility', 'visible');
      used++;
    }

    for (let i = used; i < entry.segHitActiveCount; i++) {
      setAttrIfChanged(entry.segHitPool[i], 'visibility', 'hidden');
    }
    entry.segHitActiveCount = used;
  }

  _hideSelectedWireHandles() {
    if (this._endpointHandleFrom) {
      setAttrIfChanged(this._endpointHandleFrom, 'visibility', 'hidden');
    }
    if (this._endpointHandleTo) {
      setAttrIfChanged(this._endpointHandleTo, 'visibility', 'hidden');
    }
    for (let i = 0; i < this._cornerHandleActiveCount; i++) {
      setAttrIfChanged(this._cornerHandlePool[i], 'visibility', 'hidden');
    }
    this._cornerHandleActiveCount = 0;
  }

  /**
   * Renders interactive endpoint re-plug handles + interior corner bend handles
   * on top of the currently selected wire (zero DOM teardown; pooled SVG circles).
   */
  _renderSelectedWireHandles() {
    const layer = this._dom?.wireHandlesLayer;
    if (!layer || !this._selectedWireId || this._wiring) {
      this._hideSelectedWireHandles();
      return;
    }

    const wireId = this._selectedWireId;
    const w = this._getWires().find((x) => x.id === wireId);
    if (!w) {
      this._hideSelectedWireHandles();
      return;
    }

    const p0 = this._getPinPosition(w.from);
    const p1 = this._getPinPosition(w.to);
    if (!p0 || !p1) {
      this._hideSelectedWireHandles();
      return;
    }

    const color = w.color || '#3b82f6';
    const epDrag = (this._handleDragging && this._handleDragging.type === 'endpoint' && this._handleDragging.wireId === wireId && this._handleDragging.active)
      ? this._handleDragging
      : null;

    const fromPos = (epDrag && epDrag.end === 'from')
      ? (epDrag.targetPin ? (this._getPinPosition(epDrag.targetPin) || epDrag.cursor) : epDrag.cursor)
      : p0;
    const toPos = (epDrag && epDrag.end === 'to')
      ? (epDrag.targetPin ? (this._getPinPosition(epDrag.targetPin) || epDrag.cursor) : epDrag.cursor)
      : p1;

    if (this._endpointHandleFrom) {
      setAttrIfChanged(this._endpointHandleFrom, 'data-wire-id', wireId);
      setAttrIfChanged(this._endpointHandleFrom, 'cx', fromPos.x.toFixed(1));
      setAttrIfChanged(this._endpointHandleFrom, 'cy', fromPos.y.toFixed(1));
      setAttrIfChanged(this._endpointHandleFrom, 'stroke', color);
      setAttrIfChanged(this._endpointHandleFrom, 'visibility', 'visible');
    }
    if (this._endpointHandleTo) {
      setAttrIfChanged(this._endpointHandleTo, 'data-wire-id', wireId);
      setAttrIfChanged(this._endpointHandleTo, 'cx', toPos.x.toFixed(1));
      setAttrIfChanged(this._endpointHandleTo, 'cy', toPos.y.toFixed(1));
      setAttrIfChanged(this._endpointHandleTo, 'stroke', color);
      setAttrIfChanged(this._endpointHandleTo, 'visibility', 'visible');
    }

    // Hide corner handles while re-plugging an endpoint so view stays clean
    const pts = epDrag ? null : this._lastRoutedPoints.get(wireId);
    let used = 0;
    if (Array.isArray(pts) && pts.length >= 3) {
      for (let idx = 1; idx < pts.length - 1; idx++) {
        const pt = pts[idx];
        let c = this._cornerHandlePool[used];
        if (!c) {
          c = svgEl('circle', {
            class: 'vbb-handle-corner',
            r: '4.6',
            'data-handle-type': 'corner',
            visibility: 'hidden',
          });
          layer.appendChild(c);
          this._cornerHandlePool.push(c);
        }
        setAttrIfChanged(c, 'data-wire-id', wireId);
        setAttrIfChanged(c, 'data-corner-index', idx);
        setAttrIfChanged(c, 'cx', pt.x.toFixed(1));
        setAttrIfChanged(c, 'cy', pt.y.toFixed(1));
        setAttrIfChanged(c, 'visibility', 'visible');
        used++;
      }
    }

    for (let i = used; i < this._cornerHandleActiveCount; i++) {
      setAttrIfChanged(this._cornerHandlePool[i], 'visibility', 'hidden');
    }
    this._cornerHandleActiveCount = used;
  }

  _clearJunctionDots() {
    for (let i = 0; i < this._junctionActiveCount; i++) {
      setAttrIfChanged(this._junctionPool[i], 'visibility', 'hidden');
    }
    this._junctionActiveCount = 0;
  }

  _renderJunctionDots(junctions, colorByNetId, colorByWireId) {
    const layer = this._dom?.junctionsLayer;
    if (!layer) return;
    const list = Array.isArray(junctions) ? junctions : [];
    let used = 0;

    for (let i = 0; i < list.length; i++) {
      const j = list[i];
      if (!j || !Number.isFinite(j.x) || !Number.isFinite(j.y)) continue;
      let dot = this._junctionPool[used];
      if (!dot) {
        dot = svgEl('circle', {
          class: 'vbb-junction-dot',
          r: 4.2,
          visibility: 'hidden',
        });
        layer.appendChild(dot);
        this._junctionPool.push(dot);
      }
      const fill = j.color
        || (j.wireId ? colorByWireId.get(j.wireId) : null)
        || (j.netId ? colorByNetId.get(j.netId) : null)
        || '#3b82f6';
      setAttrIfChanged(dot, 'cx', j.x.toFixed(1));
      setAttrIfChanged(dot, 'cy', j.y.toFixed(1));
      setAttrIfChanged(dot, 'fill', fill);
      setAttrIfChanged(dot, 'data-net-id', j.netId || '');
      setAttrIfChanged(dot, 'visibility', 'visible');
      used++;
    }

    for (let i = used; i < this._junctionActiveCount; i++) {
      setAttrIfChanged(this._junctionPool[i], 'visibility', 'hidden');
    }
    this._junctionActiveCount = used;
  }

  /**
   * 60 FPS Hot Path: Updates wire path `d`, arc jumps, junction dots, segment hit handles,
   * and endpoint `cx/cy` attributes in place with ZERO innerHTML clearing.
   */
  _updateWireGeometryInPlace() {
    if (!this._dom || this._wireDomMap.size === 0) {
      this._clearJunctionDots();
      this._hideSelectedWireHandles();
      return;
    }
    const wires = this._getWires();
    const mode = this._routingMode;

    if (mode === 'orthogonal') {
      const wireNetIds = this._solution?.wireNetIds || null;
      const specs = [];
      const specById = new Map();
      const colorByNetId = new Map();
      const colorByWireId = new Map();

      for (let i = 0; i < wires.length; i++) {
        const w = wires[i];
        const entry = this._wireDomMap.get(w.id);
        if (!entry) continue;

        const p0 = this._getPinPosition(w.from);
        const p1 = this._getPinPosition(w.to);
        if (!p0 || !p1) {
          setAttrIfChanged(entry.g, 'visibility', 'hidden');
          this._hideWireSegmentHits(entry);
          this._lastRoutedPoints.delete(w.id);
          continue;
        }

        setAttrIfChanged(entry.g, 'visibility', 'visible');
        const netId = wireNetIds?.[w.id] || '';
        const color = w.color || '#ef4444';
        const waypoints = (this._liveWireWaypointsOverride && this._liveWireWaypointsOverride.has(w.id))
          ? this._liveWireWaypointsOverride.get(w.id)
          : (Array.isArray(w.waypoints) ? w.waypoints : []);

        const spec = {
          id: w.id,
          from: w.from,
          to: w.to,
          p0,
          p1,
          waypoints,
          color,
          netId,
        };
        specs.push(spec);
        specById.set(w.id, spec);
        colorByWireId.set(w.id, color);
        if (netId && !colorByNetId.has(netId)) colorByNetId.set(netId, color);
      }

      if (specs.length === 0) {
        this._clearJunctionDots();
        this._hideSelectedWireHandles();
        return;
      }

      // 1. Multi-wire orthogonal routing with parallel track separation
      const routerFn = getRouteAllWiresOrthogonal();
      let rawRouted = null;
      if (routerFn) {
        try {
          rawRouted = routerFn(specs, { trackStep: 8 });
        } catch {
          rawRouted = null;
        }
      }

      const routedWires = [];
      if (Array.isArray(rawRouted)) {
        for (let i = 0; i < rawRouted.length; i++) {
          const item = rawRouted[i];
          const spec = (item && item.id && specById.get(item.id)) || specs[i];
          if (!spec) continue;
          const pts = Array.isArray(item?.points)
            ? item.points
            : (Array.isArray(item?.pts) ? item.pts : (Array.isArray(item) ? item : null));
          const resolvedPts = (pts && pts.length >= 2)
            ? pts
            : buildOrthogonalWirePoints(spec.p0, spec.waypoints, spec.p1, i);
          routedWires.push({
            ...spec,
            points: resolvedPts,
            segments: Array.isArray(item?.segments) ? item.segments : undefined,
          });
        }
      } else if (rawRouted instanceof Map) {
        for (let i = 0; i < specs.length; i++) {
          const spec = specs[i];
          const pts = rawRouted.get(spec.id);
          const resolvedPts = (Array.isArray(pts) && pts.length >= 2)
            ? pts
            : buildOrthogonalWirePoints(spec.p0, spec.waypoints, spec.p1, i);
          routedWires.push({ ...spec, points: resolvedPts });
        }
      } else if (rawRouted && typeof rawRouted === 'object') {
        for (let i = 0; i < specs.length; i++) {
          const spec = specs[i];
          const pts = rawRouted[spec.id];
          const resolvedPts = (Array.isArray(pts) && pts.length >= 2)
            ? pts
            : buildOrthogonalWirePoints(spec.p0, spec.waypoints, spec.p1, i);
          routedWires.push({ ...spec, points: resolvedPts });
        }
      } else {
        const fb = fallbackRouteAllWiresOrthogonal(specs);
        for (let i = 0; i < fb.length; i++) routedWires.push(fb[i]);
      }

      // 2. Compute crossings -> arc jumps (different nets) + junction dots (same net)
      const crossingFn = getComputeWireCrossings();
      let crossingRes = null;
      if (crossingFn) {
        try {
          crossingRes = crossingFn(routedWires, { cornerMargin: 7 });
        } catch {
          crossingRes = null;
        }
      }
      if (!crossingRes || typeof crossingRes !== 'object') {
        crossingRes = fallbackComputeWireCrossings(routedWires, { cornerMargin: 7 });
      }

      const jumpsByWireId = crossingRes.jumpsByWireId || {};
      const junctions = Array.isArray(crossingRes.junctions) ? crossingRes.junctions : [];

      // 3. Apply SVG paths with semi-circular bridge jumps + segment drag handles
      for (let i = 0; i < routedWires.length; i++) {
        const rw = routedWires[i];
        const entry = this._wireDomMap.get(rw.id);
        if (!entry) continue;

        const cleanPts = dedupPolylinePoints(rw.points);
        this._lastRoutedPoints.set(rw.id, cleanPts);

        const jumpsForWire = jumpsByWireId instanceof Map
          ? jumpsByWireId.get(rw.id)
          : jumpsByWireId[rw.id];
        const d = buildPolylinePathWithJumps(cleanPts, jumpsForWire, 6, 5.5);

        if (entry.lastD !== d) {
          entry.lastD = d;
          entry.casingPath.setAttribute('d', d);
          entry.outlinePath.setAttribute('d', d);
          entry.mainPath.setAttribute('d', d);
          entry.hitPath.setAttribute('d', d);
          entry.selPath.setAttribute('d', d);
          entry.faultPath.setAttribute('d', d);
        }

        setAttrIfChanged(entry.cap0, 'cx', rw.p0.x.toFixed(1));
        setAttrIfChanged(entry.cap0, 'cy', rw.p0.y.toFixed(1));
        setAttrIfChanged(entry.cap1, 'cx', rw.p1.x.toFixed(1));
        setAttrIfChanged(entry.cap1, 'cy', rw.p1.y.toFixed(1));

        this._updateWireSegmentHits(entry, rw.id, cleanPts);
      }

      // 4. Render same-net junction dots on top of wires + selected wire interactive handles
      this._renderJunctionDots(junctions, colorByNetId, colorByWireId);
      this._renderSelectedWireHandles();
      return;
    }

    // Free-arch routing mode: no orthogonal segment handles or junction dots
    this._clearJunctionDots();
    this._lastRoutedPoints.clear();

    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      const entry = this._wireDomMap.get(w.id);
      if (!entry) continue;

      const p0 = this._getPinPosition(w.from);
      const p1 = this._getPinPosition(w.to);
      if (!p0 || !p1) {
        setAttrIfChanged(entry.g, 'visibility', 'hidden');
        this._hideWireSegmentHits(entry);
        continue;
      }

      setAttrIfChanged(entry.g, 'visibility', 'visible');
      this._hideWireSegmentHits(entry);
      const waypoints = (this._liveWireWaypointsOverride && this._liveWireWaypointsOverride.has(w.id))
        ? this._liveWireWaypointsOverride.get(w.id)
        : (Array.isArray(w.waypoints) ? w.waypoints : []);
      this._lastRoutedPoints.set(w.id, [p0, ...waypoints, p1]);
      const d = buildFreeWirePath(p0, waypoints, p1, i);

      if (entry.lastD !== d) {
        entry.lastD = d;
        entry.casingPath.setAttribute('d', d);
        entry.outlinePath.setAttribute('d', d);
        entry.mainPath.setAttribute('d', d);
        entry.hitPath.setAttribute('d', d);
        entry.selPath.setAttribute('d', d);
        entry.faultPath.setAttribute('d', d);
      }

      setAttrIfChanged(entry.cap0, 'cx', p0.x.toFixed(1));
      setAttrIfChanged(entry.cap0, 'cy', p0.y.toFixed(1));
      setAttrIfChanged(entry.cap1, 'cx', p1.x.toFixed(1));
      setAttrIfChanged(entry.cap1, 'cy', p1.y.toFixed(1));
    }

    this._renderSelectedWireHandles();
  }

  _setHoveredWire(wireId) {
    const next = wireId || null;
    if (next === this._hoveredWireId) return;
    this._hoveredWireId = next;
    this._updateNetFocusClasses(false);
  }

  /**
   * Zero-rebuild CSS-class Net Focus Highlighting & Dimming:
   * Highlights every wire sharing the focused net and dims all unrelated wires to opacity 0.24.
   */
  _updateNetFocusClasses(force = false) {
    if (!this._dom?.wiresLayer) return;
    const wiresLayer = this._dom.wiresLayer;
    const junctionsLayer = this._dom.junctionsLayer;

    const focusWireId = this._segDragging
      ? this._segDragging.wireId
      : (this._handleDragging
        ? this._handleDragging.wireId
        : ((!this._dragging && !this._panning && !this._wiring)
          ? (this._hoveredWireId || this._selectedWireId)
          : null));

    if (!focusWireId) {
      if (!force && this._lastFocusKey === '') return;
      this._lastFocusKey = '';
      wiresLayer.classList.remove('is-net-focus');
      junctionsLayer?.classList.remove('is-net-focus');
      for (const id of this._activeNetWireIds) {
        this._wireDomMap.get(id)?.g?.classList.remove('is-net-active');
      }
      this._activeNetWireIds.clear();
      for (let i = 0; i < this._junctionActiveCount; i++) {
        this._junctionPool[i]?.classList.remove('is-net-active');
      }
      return;
    }

    const netId = this._solution?.wireNetIds?.[focusWireId] || '';
    const netWireArr = (netId && Array.isArray(this._solution?.netWires?.[netId]))
      ? this._solution.netWires[netId]
      : [focusWireId];
    const focusKey = `${focusWireId}|${netId}|${netWireArr.length}`;
    if (!force && focusKey === this._lastFocusKey) return;
    this._lastFocusKey = focusKey;

    const nextSet = new Set(netWireArr);
    nextSet.add(focusWireId);

    wiresLayer.classList.add('is-net-focus');
    junctionsLayer?.classList.add('is-net-focus');

    for (const prevId of this._activeNetWireIds) {
      if (!nextSet.has(prevId)) {
        this._wireDomMap.get(prevId)?.g?.classList.remove('is-net-active');
      }
    }
    for (const nextId of nextSet) {
      this._wireDomMap.get(nextId)?.g?.classList.add('is-net-active');
    }
    this._activeNetWireIds = nextSet;

    for (let i = 0; i < this._junctionActiveCount; i++) {
      const dot = this._junctionPool[i];
      if (!dot) continue;
      const dotNet = dot.getAttribute('data-net-id') || '';
      dot.classList.toggle('is-net-active', Boolean(netId && dotNet === netId));
    }
  }

  _renderDiagnostics() {
    if (!this._dom) return;
    const sol = this._solution || {};
    const tel = this._lastTelemetry || {};
    const errors = Array.isArray(sol.errors) ? sol.errors : [];
    const warnings = Array.isArray(sol.warnings) ? sol.warnings : [];

    for (const dev of DEVICE_BADGE_LIST) {
      const st = normalizeDeviceStatus(sol, tel, dev.key);
      const badge = this._dom.deviceBadgeEls.get(dev.key);
      if (badge) {
        badge.pill.className = `vbb-pill is-${st.state}`;
        setTextIfChanged(badge.text, `${badge.label}: ${st.text}`);
        if (st.detail) badge.pill.title = st.detail;
      }
      const modRef = this._modRefs[dev.key];
      if (modRef?.statusDot) {
        const dotColor = st.state === 'ok' ? '#22c55e'
          : (st.state === 'err' ? '#ef4444'
          : (st.state === 'warn' ? '#f59e0b' : '#64748b'));
        setAttrIfChanged(modRef.statusDot, 'fill', dotColor);
      }
    }

    const list = this._dom.diagList;
    list.innerHTML = '';

    if (errors.length === 0 && warnings.length === 0) {
      const wires = this._getWires();
      const row = document.createElement('div');
      row.className = `vbb-diag-item ${wires.length > 0 ? 'is-ok' : ''}`;
      if (wires.length === 0) {
        row.style.color = 'var(--vbb-muted)';
        row.style.background = 'var(--vbb-sub-bg)';
      }
      const code = document.createElement('span');
      code.className = 'vbb-diag-code';
      code.textContent = wires.length > 0 ? 'ERC OK' : 'READY';
      const msg = document.createElement('span');
      msg.textContent = wires.length > 0
        ? 'No electrical rule check (ERC) faults detected. All wired nets verified.'
        : 'Blank workbench ready — snap INMP441/MAX98357A onto breadboard & wire pins, or apply a preset above.';
      row.append(code, msg);
      list.appendChild(row);
      return;
    }

    for (const err of errors) {
      const row = document.createElement('div');
      row.className = 'vbb-diag-item is-err';
      const code = document.createElement('span');
      code.className = 'vbb-diag-code';
      code.textContent = (typeof err === 'object' && err.code) ? err.code : 'ERC_ERROR';
      const msg = document.createElement('span');
      msg.textContent = typeof err === 'string' ? err : (err.message || err.detail || JSON.stringify(err));
      row.append(code, msg);
      list.appendChild(row);
    }

    for (const warn of warnings) {
      const row = document.createElement('div');
      row.className = 'vbb-diag-item is-warn';
      const code = document.createElement('span');
      code.className = 'vbb-diag-code';
      code.textContent = (typeof warn === 'object' && warn.code) ? warn.code : 'ERC_WARN';
      const msg = document.createElement('span');
      msg.textContent = typeof warn === 'string' ? warn : (warn.message || warn.detail || JSON.stringify(warn));
      row.append(code, msg);
      list.appendChild(row);
    }
  }

  _updateLiveHardwareVisuals(tel) {
    if (!this._dom || !tel) return;
    const refs = this._modRefs;

    // 1. 5V Lab PSU digital readout & toolbar mA pill (dirty-checked)
    const psuOn = typeof tel.psuEnabled === 'boolean' ? tel.psuEnabled : this._psuEnabled;
    const mA = Number(tel.psuCurrentMa ?? tel.currentMa ?? this._solution?.psuCurrentMa ?? 0);
    const mARounded = Number.isFinite(mA) ? Math.max(0, Math.round(mA)) : 0;
    const volts = psuOn ? Number(tel.psuVoltage ?? 5.0).toFixed(2) : '0.00';
    const psuKey = `${psuOn ? 1 : 0}|${volts}|${mARounded}`;

    if (psuKey !== this._lastPsuKey) {
      this._lastPsuKey = psuKey;
      if (refs.psu_5v) {
        setTextIfChanged(refs.psu_5v.voltText, `${volts} V`);
        setAttrIfChanged(refs.psu_5v.voltText, 'fill', psuOn ? '#4ade80' : '#475569');
        setTextIfChanged(refs.psu_5v.currText, `${mARounded} mA`);
        setAttrIfChanged(refs.psu_5v.currText, 'fill', psuOn ? '#fbbf24' : '#475569');
      }
      if (this._dom.psuCurrentBadge) {
        setTextIfChanged(this._dom.psuCurrentBadge, `${mARounded} mA`);
      }
    }

    // 2. INMP441 live VU ring + bar (quantized dirty-check; blends direct live mic level when active)
    const rawMicLvl = clamp(Number(tel.micLevel ?? 0), 0, 1);
    const micLvl = (this._micSource === 'live_mic' && this._liveMicActive)
      ? Math.max(rawMicLvl, this._liveMicLevel)
      : rawMicLvl;
    this._updateInmp441Vu(micLvl);

    // 3. MAX98357A live oscilloscope polyline
    const wave = tel.spkWaveform || tel.speakerWaveform || tel.waveform || null;
    if (refs.max98357a?.scopePolyline && wave && wave.length > 1) {
      const sig = `${wave.length}:${(Number(wave[0]) || 0).toFixed(2)}:${(Number(wave[wave.length - 1]) || 0).toFixed(2)}:${Math.round((Number(tel.spkLevel) || 0) * 100)}`;
      if (sig !== this._lastScopeSig) {
        this._lastScopeSig = sig;
        const box = refs.max98357a._scopeBox || { x: 9, y: 61, w: 74, h: 8 };
        const yMid = box.y + box.h * 0.5;
        const amp = box.h * 0.44;
        const step = Math.max(1, Math.floor(wave.length / 32));
        const totalPts = Math.ceil(wave.length / step);
        const pts = [];
        let c = 0;
        for (let i = 0; i < wave.length; i += step) {
          const px = box.x + (totalPts > 1 ? (c / (totalPts - 1)) * box.w : 0);
          const py = yMid - clamp(Number(wave[i]) || 0, -1, 1) * amp;
          pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
          c++;
        }
        refs.max98357a.scopePolyline.setAttribute('points', pts.join(' '));
      }
    }

    // 4. 8Ω Speaker cone excursion & wave arcs (quantized dirty-check)
    const spkLvl = clamp(Number(tel.spkLevel ?? 0), 0, 1);
    const spkQ = Math.round(spkLvl * 50);
    if (spkQ !== this._lastSpkLevelQ && refs.speaker_8ohm) {
      this._lastSpkLevelQ = spkQ;
      const spk = refs.speaker_8ohm;
      if (spk.coneInner) {
        if (spk._baseConeR) {
          setAttrIfChanged(spk.coneInner, 'r', (spk._baseConeR * (1 + spkLvl * 0.14)).toFixed(2));
        } else {
          const sc = (1 + spkLvl * 0.14).toFixed(3);
          setAttrIfChanged(spk.coneInner, 'transform', `translate(${spk._baseConeCx}, ${spk._baseConeCy}) scale(${sc})`);
        }
      }
      if (spk.waveArcs) {
        setAttrIfChanged(spk.waveArcs, 'opacity', (0.12 + spkLvl * 0.85).toFixed(2));
      }
    }

    // 5. Realistic LCD1602 + Black PCF8574 I2C Backpack
    const lines = tel.lcdLines || tel.lcd?.lines || null;
    const telBacklight = typeof tel.lcdBacklight === 'boolean' ? tel.lcdBacklight : this._lcdBacklight;
    const telContrast = Number.isFinite(tel.lcdContrast) ? clamp(tel.lcdContrast, 0, 1) : this._lcdContrast;
    const lcdPowered = Boolean(this._solution?.devices?.lcd1602?.powered);
    const l0 = (Array.isArray(lines) && typeof lines[0] === 'string' ? lines[0] : '').padEnd(16, ' ').slice(0, 16);
    const l1 = (Array.isArray(lines) && typeof lines[1] === 'string' ? lines[1] : '').padEnd(16, ' ').slice(0, 16);
    const lcdKey = `${l0}|${l1}|${telBacklight ? 1 : 0}|${Math.round(telContrast * 100)}|${lcdPowered ? 1 : 0}`;

    if (lcdKey !== this._lastLcdKey && refs.lcd1602_i2c) {
      this._lastLcdKey = lcdKey;
      const lcd = refs.lcd1602_i2c;
      const shownLines = lcdPowered ? [l0, l1] : ['                ', '                '];
      const effectiveBacklight = lcdPowered && telBacklight;
      if (typeof lcd.updateLcdVisual === 'function') {
        lcd.updateLcdVisual(shownLines, effectiveBacklight, telContrast);
      } else {
        setTextIfChanged(lcd.row0Text, shownLines[0]);
        setTextIfChanged(lcd.row1Text, shownLines[1]);
        if (lcd.backlightRect) {
          setAttrIfChanged(lcd.backlightRect, 'fill', !lcdPowered ? '#3f4f28' : (effectiveBacklight ? '#9be12b' : '#587822'));
        }
      }
    }
  }

  /* ------------------------------------------------------------------------ *
   * Reusable Zero-Allocation Highlight Pools & Tooltip                       *
   * ------------------------------------------------------------------------ */

  _clearStripHighlight() {
    for (let i = 0; i < this._stripHlActiveCount; i++) {
      setAttrIfChanged(this._stripHlPool[i], 'visibility', 'hidden');
    }
    this._stripHlActiveCount = 0;
    if (this._hoverHoleCircle) {
      setAttrIfChanged(this._hoverHoleCircle, 'visibility', 'hidden');
    }
    this._hoveredPinId = null;
  }

  _highlightBreadboardStrip(holeId) {
    if (!holeId || !holeId.startsWith('bb:')) {
      this._clearStripHighlight();
      return;
    }
    if (holeId === this._hoveredPinId) return;
    this._hoveredPinId = holeId;

    const holes = getBreadboardStripHoles(holeId) || [];
    const count = Math.min(holes.length, this._stripHlPool.length);
    for (let i = 0; i < count; i++) {
      const local = getBreadboardHoleLocalPos(holes[i]);
      const c = this._stripHlPool[i];
      if (local && c) {
        c.setAttribute('cx', local.x.toFixed(1));
        c.setAttribute('cy', local.y.toFixed(1));
        c.setAttribute('visibility', 'visible');
      }
    }
    for (let i = count; i < this._stripHlActiveCount; i++) {
      this._stripHlPool[i].setAttribute('visibility', 'hidden');
    }
    this._stripHlActiveCount = count;

    const exact = getBreadboardHoleLocalPos(holeId);
    if (exact && this._hoverHoleCircle) {
      this._hoverHoleCircle.setAttribute('cx', exact.x.toFixed(1));
      this._hoverHoleCircle.setAttribute('cy', exact.y.toFixed(1));
      this._hoverHoleCircle.setAttribute('visibility', 'visible');
    }
  }

  _showSnapPreview(holeIds) {
    const count = Array.isArray(holeIds) ? Math.min(holeIds.length, this._snapHlPool.length) : 0;
    for (let i = 0; i < count; i++) {
      const local = getBreadboardHoleLocalPos(holeIds[i]);
      const c = this._snapHlPool[i];
      if (local && c) {
        c.setAttribute('cx', local.x.toFixed(1));
        c.setAttribute('cy', local.y.toFixed(1));
        c.setAttribute('visibility', 'visible');
      }
    }
    for (let i = count; i < this._snapHlActiveCount; i++) {
      this._snapHlPool[i].setAttribute('visibility', 'hidden');
    }
    this._snapHlActiveCount = count;
  }

  _clearSnapPreview() {
    for (let i = 0; i < this._snapHlActiveCount; i++) {
      this._snapHlPool[i].setAttribute('visibility', 'hidden');
    }
    this._snapHlActiveCount = 0;
  }

  _positionTooltip(clientX, clientY) {
    if (!this._dom?.tooltip) return;
    const rect = this._stageRect || this._svgRect;
    const left = rect ? rect.left : 0;
    const top = rect ? rect.top : 0;
    const width = rect ? rect.width : VIEW_W;
    const height = rect ? rect.height : VIEW_H;
    const x = clamp(clientX - left + 12, 8, Math.max(8, width - 290));
    const y = clamp(clientY - top + 12, 8, Math.max(8, height - 64));
    this._dom.tooltip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    this._dom.tooltip.classList.add('is-visible');
  }

  _showTooltip(pinId, clientX, clientY) {
    if (!this._dom || !this._tooltipTitleEl || !this._tooltipSubEl) return;
    const meta = formatPinTitleAndDesc(pinId);
    if (!meta.title) {
      this._dom.tooltip.classList.remove('is-visible');
      return;
    }

    let extra = '';
    if (meta.isBreadboard) {
      const strip = getBreadboardStripId(pinId);
      if (strip) extra = ` · ${strip}`;
    }

    const wiringMsg = this._wiring
      ? (this._wiring.from === pinId ? ' (Start pin)' : ' — Click to connect')
      : ' — Click to wire';

    setTextIfChanged(this._tooltipTitleEl, `${meta.title}${extra}`);
    setTextIfChanged(this._tooltipSubEl, `${meta.desc}${wiringMsg}`);
    this._positionTooltip(clientX, clientY);
  }

  _showWireTooltip(wireId, clientX, clientY) {
    if (!this._dom || !this._tooltipTitleEl || !this._tooltipSubEl) return;
    const w = this._getWires().find((x) => x.id === wireId);
    if (!w) {
      this._dom.tooltip.classList.remove('is-visible');
      return;
    }
    const fromLabel = formatEndpointShort(w.from);
    const toLabel = formatEndpointShort(w.to);
    const netId = this._solution?.wireNetIds?.[wireId] || '';
    const netCount = (netId && Array.isArray(this._solution?.netWires?.[netId]))
      ? this._solution.netWires[netId].length
      : 1;
    setTextIfChanged(this._tooltipTitleEl, `${fromLabel} ──► ${toLabel} · Net: ${netCount} wire${netCount === 1 ? '' : 's'}`);
    setTextIfChanged(this._tooltipSubEl, 'Drag segment to move · Double-click to bend · Right-click to delete');
    this._positionTooltip(clientX, clientY);
  }

  _hideTooltip() {
    this._dom?.tooltip?.classList.remove('is-visible');
  }

  /* ------------------------------------------------------------------------ *
   * Zero-Reflow Cached SVG Math, ViewBox Pan/Zoom & rAF Drag Coalescing      *
   * ------------------------------------------------------------------------ */

  _refreshCachedRects() {
    if (!this._dom) return;
    if (this._dom.svg && typeof this._dom.svg.getBoundingClientRect === 'function') {
      const r = this._dom.svg.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        this._svgRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      }
    }
    if (this._dom.stageWrap && typeof this._dom.stageWrap.getBoundingClientRect === 'function') {
      const sr = this._dom.stageWrap.getBoundingClientRect();
      if (sr && sr.width > 0 && sr.height > 0) {
        this._stageRect = { left: sr.left, top: sr.top, width: sr.width, height: sr.height };
      }
    }
  }

  /**
   * Pure O(1) client-to-SVG coordinate projection using cached `_svgRect` + `(vx, vy, zoom)`
   * accounting for `preserveAspectRatio="xMidYMid meet"` letterboxing.
   * ZERO layout reflow — purely arithmetic, zero DOM matrix or rect queries!
   */
  _clientToSvgFast(clientX, clientY) {
    const rect = this._svgRect;
    const vw = VIEW_W / this._zoom;
    const vh = VIEW_H / this._zoom;
    if (!rect || rect.width < 1 || rect.height < 1) {
      return { x: this._vx, y: this._vy };
    }
    const scale = Math.min(rect.width / vw, rect.height / vh);
    if (scale <= 0) return { x: this._vx, y: this._vy };
    const renderW = vw * scale;
    const renderH = vh * scale;
    const offsetX = (rect.width - renderW) * 0.5;
    const offsetY = (rect.height - renderH) * 0.5;
    return {
      x: this._vx + (clientX - rect.left - offsetX) / scale,
      y: this._vy + (clientY - rect.top - offsetY) / scale,
    };
  }

  _clientToSvg(clientX, clientY) {
    return this._clientToSvgFast(clientX, clientY);
  }

  _setInteracting(active) {
    const next = Boolean(active);
    if (this._isInteracting === next) return;
    this._isInteracting = next;
    try {
      this._onInteractionStateChange?.(next);
    } catch {
      // Ignore callback errors
    }
  }

  _scheduleDragRaf() {
    if (this._dragRafId) return;
    if (typeof requestAnimationFrame === 'function') {
      this._dragRafId = requestAnimationFrame(() => {
        this._dragRafId = 0;
        this._flushDragFrame();
      });
    } else {
      this._flushDragFrame();
    }
  }

  _cancelPendingDragRaf() {
    if (this._dragRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._dragRafId);
    }
    this._dragRafId = 0;
    this._pendingDragEv = null;
  }

  _flushDragFrame() {
    const ev = this._pendingDragEv;
    if (!ev) return;
    this._pendingDragEv = null;

    // 1. Panning (pure O(1) math using cached _svgRect)
    if (this._panning) {
      const rect = this._svgRect;
      const vw = VIEW_W / this._zoom;
      const vh = VIEW_H / this._zoom;
      const scale = (rect && rect.width > 0 && rect.height > 0)
        ? Math.min(rect.width / vw, rect.height / vh)
        : 1;
      const safeScale = scale > 0 ? scale : 1;
      this._vx = this._panning.startVx - (ev.clientX - this._panning.startClientX) / safeScale;
      this._vy = this._panning.startVy - (ev.clientY - this._panning.startClientY) / safeScale;
      this._updateViewBox();
      return;
    }

    // 2a. Selected wire handle dragging: Endpoint Re-Plug OR Corner Bend Drag
    if (this._handleDragging) {
      const hd = this._handleDragging;
      if (!hd.active) {
        const distPx = Math.hypot(ev.clientX - hd.startClientX, ev.clientY - hd.startClientY);
        if (distPx < DRAG_THRESHOLD_PX) return;
        hd.active = true;
        this._clearStripHighlight();
        this._hideTooltip();
        this._setInteracting(true);
        this._updateNetFocusClasses(true);
        if (hd.type === 'endpoint') {
          this._dom?.svg?.classList?.add('is-endpoint-dragging');
          const entry = this._wireDomMap.get(hd.wireId);
          if (entry?.g) entry.g.style.opacity = '0.28';
        } else {
          this._dom?.svg?.classList?.add('is-corner-dragging');
        }
      }

      const pt = this._clientToSvgFast(ev.clientX, ev.clientY);
      hd.moved = true;

      if (hd.type === 'endpoint') {
        const compPin = this._hitTestComponentPin(pt.x, pt.y, 10);
        const targetPin = compPin || this._hitTestBreadboardHole(pt.x, pt.y) || null;
        hd.cursor = pt;
        hd.targetPin = targetPin;

        if (targetPin && targetPin.startsWith('bb:')) {
          this._highlightBreadboardStrip(targetPin);
        } else {
          this._clearStripHighlight();
        }

        const pAnchor = this._getPinPosition(hd.otherPin);
        const pTarget = targetPin ? (this._getPinPosition(targetPin) || pt) : pt;

        if (this._dom?.activePinRing) {
          if (targetPin && targetPin !== hd.otherPin) {
            this._dom.activePinRing.setAttribute('cx', pTarget.x.toFixed(1));
            this._dom.activePinRing.setAttribute('cy', pTarget.y.toFixed(1));
            this._dom.activePinRing.setAttribute('visibility', 'visible');
          } else {
            this._dom.activePinRing.setAttribute('visibility', 'hidden');
          }
        }

        if (targetPin) {
          this._showTooltip(targetPin, ev.clientX, ev.clientY);
        } else {
          this._hideTooltip();
        }

        if (pAnchor && this._dom?.previewPath) {
          const pFrom = hd.end === 'from' ? pTarget : pAnchor;
          const pTo = hd.end === 'from' ? pAnchor : pTarget;
          const d = buildWirePathByMode(this._routingMode, pFrom, [], pTo, 0);
          this._dom.previewPath.setAttribute('d', d);
          this._dom.previewPath.setAttribute('stroke', hd.color || '#3b82f6');
          this._dom.previewPath.setAttribute('visibility', 'visible');
        }
        if (this._dom?.wiringHint) {
          setTextIfChanged(
            this._dom.wiringHint,
            'Re-plugging wire endpoint — Drop on any pin or breadboard hole · Esc to cancel'
          );
          this._dom.wiringHint.classList.add('is-visible');
        }
        this._renderSelectedWireHandles();
        return;
      }

      // Corner handle drag (4px grid snap)
      const snappedX = Math.round(clamp(pt.x, 6, VIEW_W - 6) / 4) * 4;
      const snappedY = Math.round(clamp(pt.y, 6, VIEW_H - 6) / 4) * 4;
      const waypoints = computeCornerDragWaypoints(
        hd.origPts,
        hd.cornerIndex,
        snappedX,
        snappedY,
        this._routingMode
      );
      hd.currentWaypoints = waypoints;

      if (!this._liveWireWaypointsOverride) {
        this._liveWireWaypointsOverride = new Map();
      }
      this._liveWireWaypointsOverride.set(hd.wireId, waypoints);
      this._updateWireGeometryInPlace();
      return;
    }

    // 2b. Interactive 90-degree wire segment sliding (interior slide OR outer/2-point Z-jog auto-split)
    if (this._segDragging) {
      const segDrag = this._segDragging;
      if (!segDrag.active) {
        const distPx = Math.hypot(ev.clientX - segDrag.startClientX, ev.clientY - segDrag.startClientY);
        if (distPx < DRAG_THRESHOLD_PX) return;
        segDrag.active = true;
        this._dom?.svg?.classList?.add(segDrag.orient === 'h' ? 'is-seg-dragging-h' : 'is-seg-dragging-v');
        this._clearStripHighlight();
        this._hideTooltip();
        this._setInteracting(true);
        this._updateNetFocusClasses(true);
      }

      const pt = this._clientToSvgFast(ev.clientX, ev.clientY);
      const snappedVal = segDrag.orient === 'h'
        ? Math.round(clamp(pt.y, 6, VIEW_H - 6) / 4) * 4
        : Math.round(clamp(pt.x, 6, VIEW_W - 6) / 4) * 4;

      const waypoints = computeSegmentDragWaypoints(
        segDrag.origPts,
        segDrag.segIndex,
        segDrag.orient,
        segDrag.segKind,
        snappedVal
      );
      segDrag.currentWaypoints = waypoints;
      segDrag.moved = true;

      if (!this._liveWireWaypointsOverride) {
        this._liveWireWaypointsOverride = new Map();
      }
      this._liveWireWaypointsOverride.set(segDrag.wireId, waypoints);
      this._updateWireGeometryInPlace();
      return;
    }

    // 3. Entity dragging (Breadboard / Basys 3 / External Modules + Snap Preview)
    if (this._dragging) {
      const drag = this._dragging;
      if (!drag.active) {
        const distPx = Math.hypot(ev.clientX - drag.startClientX, ev.clientY - drag.startClientY);
        if (distPx < DRAG_THRESHOLD_PX) return;
        drag.active = true;
        this._entityGroups.get(drag.id)?.classList.add('is-dragging');
        this._clearStripHighlight();
        this._setHoveredWire(null);
        this._hideTooltip();
        this._setInteracting(true);
        this._updateNetFocusClasses(true);
      }

      const pt = this._clientToSvgFast(ev.clientX, ev.clientY);
      const size = this._entitySizes.get(drag.id) || { w: 100, h: 80 };
      const nx = clamp(Math.round(pt.x - drag.offsetX), -20, VIEW_W - Math.min(size.w, 120));
      const ny = clamp(Math.round(pt.y - drag.offsetY), -10, VIEW_H - Math.min(size.h, 80));

      const prevPos = this._positions[drag.id];
      const dx = nx - prevPos.x;
      const dy = ny - prevPos.y;
      this._positions[drag.id] = { x: nx, y: ny };
      drag.moved = true;

      const grp = this._entityGroups.get(drag.id);
      if (grp) grp.setAttribute('transform', `translate(${nx}, ${ny})`);

      // If dragging the breadboard, smoothly carry all mounted components with it!
      const movingEntities = new Set([drag.id]);
      if (drag.id === 'breadboard' && (dx !== 0 || dy !== 0)) {
        const mounts = this.circuit.mounts || {};
        for (const modId of MOUNTABLE_MODULES) {
          if (mounts[modId] && this._positions[modId]) {
            movingEntities.add(modId);
            this._positions[modId] = {
              x: this._positions[modId].x + dx,
              y: this._positions[modId].y + dy,
            };
            const mGrp = this._entityGroups.get(modId);
            if (mGrp) {
              mGrp.setAttribute('transform', `translate(${this._positions[modId].x}, ${this._positions[modId].y})`);
            }
          }
        }
      }

      // Keep ALL wires attached to dragged entity cleanly following its ports (including wires with manual waypoints!)
      if (dx !== 0 || dy !== 0) {
        const wires = this._getWires();
        for (let i = 0; i < wires.length; i++) {
          const w = wires[i];
          if (!Array.isArray(w.waypoints) || w.waypoints.length === 0) continue;
          const fromMoves = movingEntities.has(this._getEndpointEntity(w.from));
          const toMoves = movingEntities.has(this._getEndpointEntity(w.to));
          if (fromMoves && toMoves) {
            // Both ends move together (e.g. breadboard-internal wire): translate rigid waypoints
            for (let k = 0; k < w.waypoints.length; k++) {
              w.waypoints[k] = {
                x: Math.round(w.waypoints[k].x + dx),
                y: Math.round(w.waypoints[k].y + dy),
              };
            }
          } else if (fromMoves || toMoves) {
            // One end moves: clear stale frozen waypoints so wire re-routes smoothly glued to moving port
            w.waypoints = [];
          }
        }
      }

      // If dragging INMP441 or MAX98357A, compute real-time green snap preview on breadboard!
      if (MOUNTABLE_MODULES.includes(drag.id)) {
        const snap = this._computeBreadboardSnap(drag.id, nx, ny);
        drag.snapCandidate = snap;
        if (snap) {
          this._showSnapPreview(snap.holeIds);
        } else {
          this._clearSnapPreview();
        }
      }

      // 60 FPS in-place wire geometry update (ZERO DOM creation!)
      this._updateWireGeometryInPlace();
      if (this._wiring) this._updateWiringPreview();
    }
  }

  _updateViewBox() {
    if (!this._dom?.svg) return;
    const vw = VIEW_W / this._zoom;
    const vh = VIEW_H / this._zoom;
    this._vx = clamp(this._vx, -vw * 0.25, VIEW_W - vw * 0.75);
    this._vy = clamp(this._vy, -vh * 0.25, VIEW_H - vh * 0.75);
    this._dom.svg.setAttribute('viewBox', `${this._vx.toFixed(1)} ${this._vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`);
    if (this._dom.zoomReadout) {
      setTextIfChanged(this._dom.zoomReadout, `${Math.round(this._zoom * 100)}%`);
    }
  }

  _zoomBy(factor, anchorSvgPt = null) {
    const prevZoom = this._zoom;
    const nextZoom = clamp(prevZoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(nextZoom - prevZoom) < 1e-4) return;

    const prevW = VIEW_W / prevZoom;
    const prevH = VIEW_H / prevZoom;
    const nextW = VIEW_W / nextZoom;
    const nextH = VIEW_H / nextZoom;

    const ax = anchorSvgPt ? anchorSvgPt.x : (this._vx + prevW * 0.5);
    const ay = anchorSvgPt ? anchorSvgPt.y : (this._vy + prevH * 0.5);
    const fx = (ax - this._vx) / prevW;
    const fy = (ay - this._vy) / prevH;

    this._zoom = nextZoom;
    this._vx = ax - fx * nextW;
    this._vy = ay - fy * nextH;
    this._updateViewBox();
  }

  _resetView() {
    this._zoom = 1;
    this._vx = 0;
    this._vy = 0;
    this._updateViewBox();
  }

  _updateWiringPreview() {
    if (!this._dom) return;
    const { previewPath, previewNodesGroup, activePinRing, wiringHint, svg } = this._dom;

    if (!this._wiring) {
      previewPath.setAttribute('visibility', 'hidden');
      activePinRing.setAttribute('visibility', 'hidden');
      previewNodesGroup.innerHTML = '';
      wiringHint.classList.remove('is-visible');
      svg.classList.remove('is-wiring');
      this._renderSelectedWireHandles();
      return;
    }

    const p0 = this._getPinPosition(this._wiring.from);
    if (!p0) {
      this._cancelWiring();
      return;
    }

    this._hideSelectedWireHandles();
    svg.classList.add('is-wiring');
    activePinRing.setAttribute('cx', p0.x.toFixed(1));
    activePinRing.setAttribute('cy', p0.y.toFixed(1));
    activePinRing.setAttribute('visibility', 'visible');

    const previewColor = this._wiring.color || this._activeColor;
    const d = buildWirePathByMode(this._routingMode, p0, this._wiring.waypoints, this._wiring.cursor, 0);
    previewPath.setAttribute('d', d);
    previewPath.setAttribute('stroke', previewColor);
    previewPath.setAttribute('visibility', 'visible');

    if (previewNodesGroup.childElementCount !== this._wiring.waypoints.length) {
      previewNodesGroup.innerHTML = '';
      for (const wp of this._wiring.waypoints) {
        previewNodesGroup.appendChild(svgEl('circle', {
          cx: wp.x, cy: wp.y, r: 3.4, fill: previewColor, stroke: '#ffffff', 'stroke-width': 1.2,
          'pointer-events': 'none',
        }));
      }
    } else if (previewNodesGroup.childElementCount > 0) {
      for (let i = 0; i < previewNodesGroup.children.length; i++) {
        setAttrIfChanged(previewNodesGroup.children[i], 'fill', previewColor);
      }
    }

    const fromMeta = formatPinTitleAndDesc(this._wiring.from);
    setTextIfChanged(
      wiringHint,
      `Wiring from ${fromMeta.title || this._wiring.from} — Click canvas to bend · Click target pin/hole · Keys 1–8 color · Esc cancel`
    );
    wiringHint.classList.add('is-visible');
  }

  _cancelWiring() {
    this._wiring = null;
    this._updateWiringPreview();
  }

  _toggleAutoColor() {
    this._autoColor = !this._autoColor;
    if (this._wiring) {
      this._wiring.color = this._autoColor
        ? resolveSmartWireColor(this._wiring.from, this._hoveredPinId || '', this._getWires())
        : this._activeColor;
      this._updateWiringPreview();
    }
    this._renderToolbarState();
  }

  _setActiveColor(hex) {
    this._activeColor = hex;
    if (this._selectedWireId) {
      this._pushUndoSnapshot();
      this.circuit.updateWireColor(this._selectedWireId, hex);
      this._onCircuitMutated('Updated wire color');
    } else {
      this._autoColor = false;
      if (this._wiring) {
        this._wiring.color = hex;
        this._updateWiringPreview();
      }
      this._renderToolbarState();
    }
  }

  _deleteSelectedWire() {
    if (!this._selectedWireId) return;
    const id = this._selectedWireId;
    this._pushUndoSnapshot();
    this._selectedWireId = null;
    this.circuit.removeWire(id);
    this._onCircuitMutated('Deleted wire');
  }

  _togglePsu() {
    this._psuEnabled = !this._psuEnabled;
    if (typeof this.circuit.setPsuEnabled === 'function') {
      this.circuit.setPsuEnabled(this._psuEnabled);
    }
    this._onCircuitMutated(`5V Lab PSU turned ${this._psuEnabled ? 'ON' : 'OFF'}`);
  }

  /* ------------------------------------------------------------------------ *
   * Pointer Hit-Testing, Dragging, Breadboard Snap & Wiring Events           *
   * ------------------------------------------------------------------------ */

  /**
   * O(1) mathematical component pin proximity hit-test (~59 pins total, <0.005 ms).
   * Guarantees clicking near any component pin ALWAYS hits the pin even if multiple
   * existing wires cross directly over it.
   */
  _hitTestComponentPin(worldX, worldY, radius = 9) {
    if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) return null;
    const rSq = radius * radius;
    let bestPin = null;
    let bestDistSq = rSq;

    for (const [pinId, ref] of this._entityPinOffsets.entries()) {
      const pos = this._positions[ref.entityId];
      if (!pos) continue;
      const dx = worldX - (pos.x + ref.dx);
      const dy = worldY - (pos.y + ref.dy);
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        bestPin = pinId;
      }
    }
    return bestPin;
  }

  _hitTestBreadboardHole(worldX, worldY) {
    const bbPos = this._positions.breadboard || DEFAULT_POSITIONS.breadboard;
    return hitTestBreadboardLocal(worldX - bbPos.x, worldY - bbPos.y);
  }

  _resolvePinAtPointer(ev, svgPt) {
    // Priority 1: Mathematical component pin proximity — NEVER hijacked by passing wires!
    if (svgPt) {
      const compPin = this._hitTestComponentPin(svgPt.x, svgPt.y, 9);
      if (compPin) {
        return { pinId: compPin, isBreadboard: false };
      }
    }

    // Priority 2: Direct [data-pin-id] DOM target match
    const pinEl = ev?.target?.closest?.('[data-pin-id]');
    if (pinEl) {
      const pinId = pinEl.getAttribute('data-pin-id');
      if (pinId) return { pinId, isBreadboard: pinId.startsWith('bb:') };
    }

    // Priority 3: O(1) mathematical breadboard hole hit-test (unless clicking opaque body of an un-wiring module)
    if (svgPt) {
      const bbHole = this._hitTestBreadboardHole(svgPt.x, svgPt.y);
      if (bbHole) {
        const modEl = ev?.target?.closest?.('[data-module-id]');
        if (!modEl || this._wiring || this._handleDragging?.type === 'endpoint') {
          return { pinId: bbHole, isBreadboard: true };
        }
      }
    }
    return null;
  }

  _handlePinClick(pinId) {
    if (!pinId) return;
    if (!this._wiring) {
      this._selectedWireId = null;
      const pos = this._getPinPosition(pinId);
      const previewColor = this._autoColor
        ? resolveSmartWireColor(pinId, '', this._getWires())
        : this._activeColor;
      this._wiring = {
        from: pinId,
        waypoints: [],
        cursor: pos ? { ...pos } : { x: 0, y: 0 },
        color: previewColor,
      };
      this._renderWires();
      this._renderToolbarState();
      this._updateWiringPreview();
    } else if (this._wiring.from === pinId) {
      this._cancelWiring();
    } else {
      const from = this._wiring.from;
      const waypoints = this._wiring.waypoints.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
      const wireColor = this._autoColor
        ? resolveSmartWireColor(from, pinId, this._getWires())
        : (this._wiring.color || this._activeColor);
      this._pushUndoSnapshot();
      this.circuit.addWire({ from, to: pinId, color: wireColor, waypoints });
      this._cancelWiring();
      this._onCircuitMutated(`Wired ${from} → ${pinId}`);
    }
  }

  _bindSvgEvents(svg) {
    // Refresh cached rects once on pointerenter so scrolled containers stay exact with ZERO pointermove reflow
    svg.addEventListener('pointerenter', () => {
      this._refreshCachedRects();
    });

    // 1. Mouse wheel zoom centered on cursor
    svg.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      this._refreshCachedRects();
      const pt = this._clientToSvgFast(ev.clientX, ev.clientY);
      const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
      this._zoomBy(factor, pt);
    }, { passive: false });

    // 2. Pointer move: ZERO-reflow rAF-coalesced Pan/Drag/Segment/Handle-Drag + Net-Focus Hover & Wire/Pin Tooltips
    svg.addEventListener('pointermove', (ev) => {
      if (this._panning || this._dragging || this._segDragging || this._handleDragging) {
        this._pendingDragEv = { clientX: ev.clientX, clientY: ev.clientY };
        this._scheduleDragRaf();
        return;
      }

      const pt = this._clientToSvgFast(ev.clientX, ev.clientY);

      // Selected wire handles take tooltip priority when hovering directly over a handle (not wiring)
      if (!this._wiring) {
        const handleEl = ev.target?.closest?.('[data-handle-type]');
        if (handleEl) {
          const hType = handleEl.getAttribute('data-handle-type');
          const wid = handleEl.getAttribute('data-wire-id');
          this._clearStripHighlight();
          if (wid) this._setHoveredWire(wid);
          if (this._tooltipTitleEl && this._tooltipSubEl) {
            if (hType === 'endpoint') {
              setTextIfChanged(this._tooltipTitleEl, 'Wire Endpoint Handle');
              setTextIfChanged(this._tooltipSubEl, 'Drag to re-plug onto any pin or breadboard hole');
            } else {
              setTextIfChanged(this._tooltipTitleEl, 'Wire Bend Handle');
              setTextIfChanged(this._tooltipSubEl, 'Drag to adjust bend · Double-click to remove bend');
            }
            this._positionTooltip(ev.clientX, ev.clientY);
          }
          return;
        }
      }

      const hit = this._resolvePinAtPointer(ev, pt);

      if (hit) {
        this._setHoveredWire(null);
        if (hit.isBreadboard) {
          this._highlightBreadboardStrip(hit.pinId);
        } else {
          this._clearStripHighlight();
        }
        this._showTooltip(hit.pinId, ev.clientX, ev.clientY);
      } else {
        this._clearStripHighlight();
        if (!this._wiring) {
          const wireEl = ev.target?.closest?.('[data-wire-id]');
          const wid = wireEl ? wireEl.getAttribute('data-wire-id') : null;
          if (wid) {
            this._setHoveredWire(wid);
            this._showWireTooltip(wid, ev.clientX, ev.clientY);
          } else {
            this._setHoveredWire(null);
            this._hideTooltip();
          }
        } else {
          this._setHoveredWire(null);
          this._hideTooltip();
        }
      }

      if (this._wiring) {
        this._wiring.cursor = hit ? (this._getPinPosition(hit.pinId) || pt) : pt;
        if (this._autoColor) {
          this._wiring.color = resolveSmartWireColor(this._wiring.from, hit ? hit.pinId : '', this._getWires());
        }
        this._updateWiringPreview();
      }
    });

    svg.addEventListener('pointerleave', () => {
      this._clearStripHighlight();
      this._setHoveredWire(null);
      this._hideTooltip();
    });

    // 3. Pointer down: Pan, Pin/Hole Wiring, Waypoint Bend, Segment Drag, Wire Select, or Entity Drag
    svg.addEventListener('pointerdown', (ev) => {
      this._refreshCachedRects();
      try {
        svg.focus?.({ preventScroll: true });
      } catch {
        // Ignore focus restrictions
      }

      if (ev.button === 1 || (ev.button === 0 && this._spaceDown)) {
        ev.preventDefault();
        this._panning = {
          startClientX: ev.clientX,
          startClientY: ev.clientY,
          startVx: this._vx,
          startVy: this._vy,
        };
        svg.classList.add('is-panning');
        this._setInteracting(true);
        this._updateNetFocusClasses(true);
        return;
      }

      if (ev.button !== 0) return;

      const target = ev.target;
      const pt = this._clientToSvgFast(ev.clientX, ev.clientY);

      // 0. Grabbing a selected wire's endpoint re-plug handle or corner bend handle (when not wiring)
      if (!this._wiring) {
        const handleEl = target?.closest?.('[data-handle-type]');
        if (handleEl) {
          ev.stopPropagation();
          const hType = handleEl.getAttribute('data-handle-type');
          const wireId = handleEl.getAttribute('data-wire-id');
          const w = wireId ? this._getWires().find((x) => x.id === wireId) : null;
          if (w && hType === 'endpoint') {
            const end = handleEl.getAttribute('data-end') === 'from' ? 'from' : 'to';
            this._handleDragging = {
              type: 'endpoint',
              wireId,
              end,
              origPin: end === 'from' ? w.from : w.to,
              otherPin: end === 'from' ? w.to : w.from,
              color: w.color || '#3b82f6',
              targetPin: null,
              cursor: pt,
              startClientX: ev.clientX,
              startClientY: ev.clientY,
              active: false,
              moved: false,
            };
            return;
          }
          if (w && hType === 'corner') {
            const cornerIndex = Number(handleEl.getAttribute('data-corner-index'));
            const origPts = this._lastRoutedPoints.get(wireId);
            if (Array.isArray(origPts) && Number.isInteger(cornerIndex) && cornerIndex >= 1 && cornerIndex <= origPts.length - 2) {
              this._handleDragging = {
                type: 'corner',
                wireId,
                cornerIndex,
                origPts: origPts.map((p) => ({ x: p.x, y: p.y })),
                currentWaypoints: null,
                startClientX: ev.clientX,
                startClientY: ev.clientY,
                active: false,
                moved: false,
              };
            }
            return;
          }
        }
      }

      // 1. Clicked a component pin or breadboard socket hole (O(1) math hit-test — NEVER blocked by wires!)
      const pinHit = this._resolvePinAtPointer(ev, pt);
      if (pinHit) {
        ev.stopPropagation();
        this._handlePinClick(pinHit.pinId);
        return;
      }

      // 2. If currently wiring and clicked canvas => add bend waypoint
      if (this._wiring) {
        const snapped = { x: Math.round(pt.x / 6) * 6, y: Math.round(pt.y / 6) * 6 };
        this._wiring.waypoints.push(snapped);
        this._updateWiringPreview();
        return;
      }

      // 3. Do NOT hijack clicks on Basys 3 switches/buttons/USB or LCD1602 jumper/trimpot!
      if (target?.closest?.(INTERACTIVE_NO_DRAG_SELECTOR)) {
        return;
      }

      // 4a. Clicked ANY movable orthogonal wire segment handle (interior OR outer/2-point/L-wire!) => select + drag!
      const segHitEl = target?.closest?.('.vbb-wire-seg-hit');
      if (segHitEl && this._routingMode === 'orthogonal') {
        ev.stopPropagation();
        const wireId = segHitEl.getAttribute('data-wire-id');
        const segIndex = Number(segHitEl.getAttribute('data-seg-index'));
        const orient = segHitEl.getAttribute('data-seg-orient');
        const segKind = segHitEl.getAttribute('data-seg-kind') || 'interior';
        const origPts = wireId ? this._lastRoutedPoints.get(wireId) : null;

        if (wireId) {
          this._selectedWireId = wireId;
          const w = this._getWires().find((x) => x.id === wireId);
          if (w?.color) this._activeColor = w.color;
          this._renderWires();
          this._renderToolbarState();
        }

        if (
          wireId &&
          Array.isArray(origPts) &&
          Number.isInteger(segIndex) &&
          segIndex >= 0 &&
          segIndex < origPts.length - 1 &&
          (orient === 'h' || orient === 'v')
        ) {
          this._segDragging = {
            wireId,
            segIndex,
            orient,
            segKind,
            origPts: origPts.map((p) => ({ x: p.x, y: p.y })),
            currentWaypoints: null,
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            active: false,
            moved: false,
          };
        }
        return;
      }

      // 4b. Clicked an existing wire => select it
      const wireEl = target?.closest?.('[data-wire-id]');
      if (wireEl) {
        ev.stopPropagation();
        const wireId = wireEl.getAttribute('data-wire-id');
        this._selectedWireId = wireId;
        const w = this._getWires().find((x) => x.id === wireId);
        if (w?.color) this._activeColor = w.color;
        this._renderWires();
        this._renderToolbarState();
        return;
      }

      // 5. Clicked any draggable entity (Basys 3, Breadboard frame/ravine, or any of the 5 modules)
      const dragEl = target?.closest?.('[data-drag-entity]');
      if (dragEl) {
        const entityId = dragEl.getAttribute('data-drag-entity');
        const pos = this._positions[entityId];
        if (pos) {
          try {
            if (typeof ev.pointerId === 'number') svg.setPointerCapture?.(ev.pointerId);
          } catch {
            // Ignore synthetic pointer events
          }
          this._dragging = {
            id: entityId,
            pointerId: typeof ev.pointerId === 'number' ? ev.pointerId : null,
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            offsetX: pt.x - pos.x,
            offsetY: pt.y - pos.y,
            origX: pos.x,
            origY: pos.y,
            origPositions: this._clonePositions(),
            origCircuit: JSON.parse(JSON.stringify(this.circuit.serialize())),
            active: false,
            moved: false,
            snapCandidate: null,
          };
          return;
        }
      }

      // 6. Clicked empty canvas => deselect wire & pan-drag
      if (this._selectedWireId) {
        this._selectedWireId = null;
        this._renderWires();
        this._renderToolbarState();
      }
      this._panning = {
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        startVx: this._vx,
        startVy: this._vy,
      };
      svg.classList.add('is-panning');
      this._setInteracting(true);
      this._updateNetFocusClasses(true);
    });

    // 4. Double-click: remove bend on corner handle OR insert new bend waypoint on wire body
    svg.addEventListener('dblclick', (ev) => {
      if (this._wiring) return;
      const target = ev.target;

      // 4a. Double-clicking a corner handle removes that interior bend (straightens the wire!)
      const cornerEl = target?.closest?.('.vbb-handle-corner');
      if (cornerEl) {
        ev.preventDefault();
        ev.stopPropagation();
        const wireId = cornerEl.getAttribute('data-wire-id');
        const cornerIndex = Number(cornerEl.getAttribute('data-corner-index'));
        const pts = wireId ? this._lastRoutedPoints.get(wireId) : null;
        if (!wireId || !Array.isArray(pts) || !Number.isInteger(cornerIndex) || cornerIndex < 1 || cornerIndex > pts.length - 2) {
          return;
        }
        const interior = pts.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
        interior.splice(cornerIndex - 1, 1);
        this._pushUndoSnapshot();
        if (typeof this.circuit.updateWireWaypoints === 'function') {
          this.circuit.updateWireWaypoints(wireId, interior);
        } else {
          const w = this._getWires().find((x) => x.id === wireId);
          if (w) w.waypoints = interior;
        }
        this._selectedWireId = wireId;
        this._onCircuitMutated('Removed wire bend');
        return;
      }

      // 4b. Double-clicking any wire body inserts a new bend waypoint at cursor & selects the wire
      const wireHitEl = target?.closest?.('.vbb-wire-hit, .vbb-wire-seg-hit');
      if (wireHitEl) {
        ev.preventDefault();
        ev.stopPropagation();
        const wireId = wireHitEl.getAttribute('data-wire-id');
        if (!wireId) return;
        const w = this._getWires().find((x) => x.id === wireId);
        if (!w) return;
        const p0 = this._getPinPosition(w.from);
        const p1 = this._getPinPosition(w.to);
        if (!p0 || !p1) return;

        const pt = this._clientToSvgFast(ev.clientX, ev.clientY);
        const snapped = {
          x: Math.round(clamp(pt.x, 6, VIEW_W - 6) / 4) * 4,
          y: Math.round(clamp(pt.y, 6, VIEW_H - 6) / 4) * 4,
        };
        const pts = this._lastRoutedPoints.get(wireId) || [p0, ...(Array.isArray(w.waypoints) ? w.waypoints : []), p1];
        const segIdx = findClosestSegmentIndex(pts, snapped);
        const interior = pts.slice(1, -1).map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));

        // In orthogonal mode, nudge collinear clicks off-axis by 12px so a crisp bend corner appears immediately
        if (this._routingMode === 'orthogonal' && segIdx >= 0 && segIdx < pts.length - 1) {
          const a = pts[segIdx];
          const b = pts[segIdx + 1];
          if (Math.abs(a.y - b.y) < 0.5 && Math.abs(snapped.y - a.y) < 4) {
            snapped.y = snapped.y + 12 <= VIEW_H - 8 ? Math.round((a.y + 12) / 4) * 4 : Math.round((a.y - 12) / 4) * 4;
          } else if (Math.abs(a.x - b.x) < 0.5 && Math.abs(snapped.x - a.x) < 4) {
            snapped.x = snapped.x + 12 <= VIEW_W - 8 ? Math.round((a.x + 12) / 4) * 4 : Math.round((a.x - 12) / 4) * 4;
          }
        }

        interior.splice(segIdx, 0, snapped);
        this._pushUndoSnapshot();
        if (typeof this.circuit.updateWireWaypoints === 'function') {
          this.circuit.updateWireWaypoints(wireId, interior);
        } else {
          w.waypoints = interior;
        }
        this._selectedWireId = wireId;
        if (w.color) this._activeColor = w.color;
        this._onCircuitMutated('Inserted wire bend');
      }
    });

    // 5. Right-click: cancel wiring OR delete wire
    svg.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (this._wiring) {
        this._cancelWiring();
        return;
      }
      const wireEl = ev.target?.closest?.('[data-wire-id]');
      if (wireEl) {
        const wireId = wireEl.getAttribute('data-wire-id');
        if (wireId) {
          this._pushUndoSnapshot();
          if (this._selectedWireId === wireId) this._selectedWireId = null;
          if (this._hoveredWireId === wireId) this._hoveredWireId = null;
          this.circuit.removeWire(wireId);
          this._onCircuitMutated('Deleted wire');
        }
      }
    });
  }

  _bindGlobalEvents() {
    if (typeof window === 'undefined') return;

    const add = (target, name, fn, opts) => {
      target.addEventListener(name, fn, opts);
      this._boundHandlers.push([target, name, fn, opts]);
    };

    add(window, 'resize', () => {
      this._refreshCachedRects();
    }, { passive: true });

    // Global window pointermove ensures active drag / pan / segment-slide / handle-drag NEVER drops if cursor crosses SVG edge!
    add(window, 'pointermove', (ev) => {
      if (this._panning || this._dragging || this._segDragging || this._handleDragging) {
        this._pendingDragEv = { clientX: ev.clientX, clientY: ev.clientY };
        this._scheduleDragRaf();
      }
    });

    add(window, 'pointerup', () => {
      // Flush any final coalesced pointer coordinates before finalizing drop
      if (this._pendingDragEv) {
        if (this._dragRafId && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this._dragRafId);
        }
        this._dragRafId = 0;
        this._flushDragFrame();
      } else {
        this._cancelPendingDragRaf();
      }

      if (this._panning) {
        this._panning = null;
        this._dom?.svg?.classList.remove('is-panning');
        this._setInteracting(false);
        this._updateNetFocusClasses(true);
      }

      if (this._handleDragging) {
        const hd = this._handleDragging;
        this._handleDragging = null;
        this._liveWireWaypointsOverride = null;
        this._dom?.svg?.classList?.remove('is-endpoint-dragging', 'is-corner-dragging');
        this._setInteracting(false);

        if (hd.type === 'endpoint') {
          const entry = this._wireDomMap.get(hd.wireId);
          if (entry?.g) entry.g.style.opacity = '';
          this._dom?.previewPath?.setAttribute('visibility', 'hidden');
          this._dom?.activePinRing?.setAttribute('visibility', 'hidden');
          this._dom?.wiringHint?.classList.remove('is-visible');
          this._clearStripHighlight();
          this._hideTooltip();

          if (hd.moved && hd.targetPin && hd.targetPin !== hd.otherPin && hd.targetPin !== hd.origPin) {
            this._pushUndoSnapshot();
            if (typeof this.circuit.updateWireEndpoints === 'function') {
              this.circuit.updateWireEndpoints(hd.wireId, { [hd.end]: hd.targetPin, waypoints: [] });
            } else {
              const w = this._getWires().find((x) => x.id === hd.wireId);
              if (w) {
                w[hd.end] = hd.targetPin;
                w.waypoints = [];
              }
            }
            this._selectedWireId = hd.wireId;
            this._onCircuitMutated(`Re-plugged wire ${hd.end} → ${hd.targetPin}`);
          } else {
            this._renderSelectedWireHandles();
            this._updateNetFocusClasses(true);
          }
        } else if (hd.type === 'corner') {
          if (hd.moved && Array.isArray(hd.currentWaypoints)) {
            this._pushUndoSnapshot();
            if (typeof this.circuit.updateWireWaypoints === 'function') {
              this.circuit.updateWireWaypoints(hd.wireId, hd.currentWaypoints);
            } else {
              const w = this._getWires().find((x) => x.id === hd.wireId);
              if (w) {
                w.waypoints = hd.currentWaypoints.map((p) => ({ x: p.x, y: p.y }));
              }
            }
            this._onCircuitMutated('Adjusted wire bend');
          } else {
            this._updateWireGeometryInPlace();
            this._updateNetFocusClasses(true);
          }
        }
      }

      if (this._segDragging) {
        const segDrag = this._segDragging;
        this._segDragging = null;
        this._liveWireWaypointsOverride = null;
        this._dom?.svg?.classList?.remove('is-seg-dragging-h', 'is-seg-dragging-v');
        this._setInteracting(false);

        if (segDrag.moved && Array.isArray(segDrag.currentWaypoints)) {
          this._pushUndoSnapshot();
          if (typeof this.circuit.updateWireWaypoints === 'function') {
            this.circuit.updateWireWaypoints(segDrag.wireId, segDrag.currentWaypoints);
          } else {
            const w = this._getWires().find((x) => x.id === segDrag.wireId);
            if (w) {
              w.waypoints = segDrag.currentWaypoints.map((p) => ({ x: p.x, y: p.y }));
            }
          }
          this._onCircuitMutated('Adjusted wire segment routing');
        } else {
          this._updateNetFocusClasses(true);
        }
      }

      if (this._dragging) {
        const drag = this._dragging;
        this._dragging = null;
        if (typeof drag.pointerId === 'number') {
          try { this._dom?.svg?.releasePointerCapture?.(drag.pointerId); } catch { /* ignore */ }
        }
        const grp = this._entityGroups.get(drag.id);
        grp?.classList.remove('is-dragging');
        this._clearSnapPreview();
        this._setInteracting(false);

        if (drag.moved) {
          // Record pre-drag state (circuit + exact positions) so Ctrl+Z always restores the move cleanly!
          if (drag.origCircuit && drag.origPositions) {
            this._undoStack.push({ circuit: drag.origCircuit, positions: drag.origPositions });
            if (this._undoStack.length > MAX_UNDO) this._undoStack.shift();
            this._redoStack.length = 0;
          }

          // Handle snap-to-breadboard mount / unmount for INMP441 & MAX98357A
          if (MOUNTABLE_MODULES.includes(drag.id)) {
            const wasMounted = Boolean(this.circuit.mounts?.[drag.id]);
            const prevMount = this.circuit.mounts?.[drag.id] ? { ...this.circuit.mounts[drag.id] } : null;
            const snap = drag.snapCandidate;

            if (snap) {
              if (wasMounted && prevMount) {
                this._migrateMountedBreadboardWires(drag.id, prevMount, { col: snap.col, row: snap.row });
              }
              if (typeof this.circuit.mountComponent === 'function') {
                this.circuit.mountComponent(drag.id, { col: snap.col, row: snap.row });
              }
              this._positions[drag.id] = { x: snap.snappedPos.x, y: snap.snappedPos.y };
              if (grp) grp.setAttribute('transform', `translate(${snap.snappedPos.x}, ${snap.snappedPos.y})`);
              this._savePositions();
              this._onCircuitMutated(`Snapped ${drag.id} onto breadboard at col ${snap.col}, row ${snap.row}`);
            } else if (wasMounted) {
              if (typeof this.circuit.unmountComponent === 'function') {
                this.circuit.unmountComponent(drag.id);
              }
              this._savePositions();
              this._onCircuitMutated(`Unmounted ${drag.id} from breadboard`);
            } else {
              this._savePositions();
              this._saveCircuit();
              this._updateWireGeometryInPlace();
              this._renderToolbarState();
            }
          } else {
            this._savePositions();
            this._saveCircuit();
            this._updateWireGeometryInPlace();
            this._renderToolbarState();
          }
        }
        this._updateNetFocusClasses(true);
      }
    });

    add(window, 'keydown', (ev) => {
      const target = ev.target;
      const tag = target?.tagName?.toLowerCase?.() || '';
      const inputType = tag === 'input' ? (target.getAttribute?.('type') || 'text').toLowerCase() : '';
      const isTextInput = tag === 'input' && !['checkbox', 'radio', 'range', 'button', 'submit', 'color', 'file'].includes(inputType);
      const inTextEditor =
        isTextInput ||
        tag === 'textarea' ||
        Boolean(target?.isContentEditable) ||
        Boolean(target?.closest?.('.cm-editor, .monaco-editor, [contenteditable="true"]'));

      if (ev.key === 'Escape') {
        if (this._wiring) {
          this._cancelWiring();
          return;
        }
        if (this._handleDragging) {
          const hd = this._handleDragging;
          this._handleDragging = null;
          this._liveWireWaypointsOverride = null;
          const entry = hd.wireId ? this._wireDomMap.get(hd.wireId) : null;
          if (entry?.g) entry.g.style.opacity = '';
          this._dom?.svg?.classList?.remove('is-endpoint-dragging', 'is-corner-dragging');
          this._dom?.previewPath?.setAttribute('visibility', 'hidden');
          this._dom?.activePinRing?.setAttribute('visibility', 'hidden');
          this._dom?.wiringHint?.classList.remove('is-visible');
          this._clearStripHighlight();
          this._hideTooltip();
          this._setInteracting(false);
          this._updateWireGeometryInPlace();
          this._updateNetFocusClasses(true);
          return;
        }
        if (this._segDragging) {
          this._segDragging = null;
          this._liveWireWaypointsOverride = null;
          this._dom?.svg?.classList?.remove('is-seg-dragging-h', 'is-seg-dragging-v');
          this._setInteracting(false);
          this._updateWireGeometryInPlace();
          this._updateNetFocusClasses(true);
          return;
        }
      }
      if (inTextEditor) return;

      const key = (ev.key || '').toLowerCase();
      const code = ev.code || '';
      const mod = ev.ctrlKey || ev.metaKey;
      const isUndoKey = (key === 'z' || code === 'KeyZ') && !ev.shiftKey;
      const isRedoKey = (key === 'y' || code === 'KeyY') || ((key === 'z' || code === 'KeyZ') && ev.shiftKey);

      // Tinkercad-style number keys 1..8 pick wire color swatch 0..7
      if (!mod && !ev.altKey && tag !== 'select' && ev.key >= '1' && ev.key <= '8' && this._isWorkbenchVisible()) {
        const swatchIdx = Number(ev.key) - 1;
        const sw = this._swatches[swatchIdx];
        if (sw) {
          ev.preventDefault();
          this._setActiveColor(sw.hex);
          return;
        }
      }

      if (code === 'Space' && tag !== 'button' && tag !== 'select') {
        this._spaceDown = true;
      }
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && this._selectedWireId && this._isWorkbenchVisible()) {
        ev.preventDefault();
        this._deleteSelectedWire();
        return;
      }
      if (mod && !ev.altKey && this._isWorkbenchVisible()) {
        if (isUndoKey) {
          ev.preventDefault();
          ev.stopPropagation();
          if (this._wiring) {
            if (this._wiring.waypoints.length > 0) {
              this._wiring.waypoints.pop();
              this._updateWiringPreview();
            } else {
              this._cancelWiring();
            }
          } else if (this._undoStack.length > 0) {
            this._undo();
          }
          return;
        }
        if (isRedoKey) {
          ev.preventDefault();
          ev.stopPropagation();
          if (this._redoStack.length > 0) {
            this._redo();
          }
          return;
        }
      }
    }, true);

    add(window, 'keyup', (ev) => {
      if (ev.code === 'Space') {
        this._spaceDown = false;
      }
    });
  }

  /* ------------------------------------------------------------------------ *
   * Web Audio Integration: Live Mic, WAV/MP3 Preview & Continuous Speaker    *
   * ------------------------------------------------------------------------ */

  _nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function')
      ? performance.now()
      : Date.now();
  }

  _formatShortClipName(name) {
    const clean = String(name || 'clip').trim();
    if (clean.length <= 18) return clean;
    return `${clean.slice(0, 15)}…`;
  }

  _setMicStatusPill(state, text, title = '') {
    this._liveMicStatus = state || '';
    this._liveMicStatusText = text || '';
    this._liveMicStatusTitle = title || '';
    const pill = this._dom?.micStatusPill;
    if (!pill) return;
    if (!text) {
      pill.hidden = true;
      return;
    }
    pill.hidden = false;
    pill.className = state ? `vbb-pill is-${state}` : 'vbb-pill';
    setTextIfChanged(pill, text);
    if (title) pill.title = title;
  }

  _updateInmp441Vu(micLvl) {
    const refs = this._modRefs;
    if (!refs?.inmp441) return;
    const clamped = clamp(Number(micLvl) || 0, 0, 1);
    const micQ = Math.round(clamped * 100);
    if (micQ === this._lastMicLevelQ) return;
    this._lastMicLevelQ = micQ;
    if (typeof refs.inmp441.updateVu === 'function') {
      refs.inmp441.updateVu(clamped);
    } else if (refs.inmp441.vuBar) {
      const maxW = refs.inmp441._vuMaxW || 34;
      const barW = Math.max(2, Math.round(clamped * maxW));
      setAttrIfChanged(refs.inmp441.vuBar, 'width', barW);
      setAttrIfChanged(
        refs.inmp441.vuBar,
        'fill',
        clamped > 0.8 ? '#ef4444' : (clamped > 0.45 ? '#eab308' : '#22c55e')
      );
    }
  }

  _isSpeakerHardwareOk() {
    const sol = this._solution || this.circuit?.solve?.() || {};
    const dev = sol.devices || {};
    const amp = dev.max98357a || {};
    const psu = dev.psu5v || {};
    return Boolean(
      amp.ok &&
      amp.speakerOk &&
      psu.enabled &&
      !psu.shortCircuit &&
      !sol.hasShortCircuit
    );
  }

  _isLiveMicMonitorHardwareOk() {
    const sol = this._solution || this.circuit?.solve?.() || {};
    const dev = sol.devices || {};
    const mic = dev.inmp441 || {};
    const amp = dev.max98357a || {};
    const psu = dev.psu5v || {};
    return Boolean(
      mic.ok &&
      amp.ok &&
      amp.speakerOk &&
      psu.enabled &&
      !psu.shortCircuit &&
      !sol.hasShortCircuit
    );
  }

  _updateFpgaAudioActive(tel, nowMs = null) {
    const now = nowMs ?? this._nowMs();
    const fc = Number(tel?.spkFrameCount ?? 0);
    if (Number.isFinite(fc)) {
      if (this._lastSpkFrameCount < 0) {
        this._lastSpkFrameCount = fc;
        if (fc > 0 && (Number(tel?.spkLevel) || 0) > 0.001) {
          this._lastSpkFrameAdvanceMs = now;
        }
      } else if (fc > this._lastSpkFrameCount) {
        this._lastSpkFrameCount = fc;
        this._lastSpkFrameAdvanceMs = now;
      } else if (fc < this._lastSpkFrameCount) {
        // Simulation reset
        this._lastSpkFrameCount = fc;
        this._lastSpkFrameAdvanceMs = fc > 0 ? now : 0;
      }
    }
    this._fpgaAudioActive = Boolean(
      this._lastSpkFrameAdvanceMs > 0 && (now - this._lastSpkFrameAdvanceMs) <= 1200
    );
    return this._fpgaAudioActive;
  }

  _isFpgaAudioActiveNow(nowMs = null) {
    const now = nowMs ?? this._nowMs();
    this._fpgaAudioActive = Boolean(
      this._lastSpkFrameAdvanceMs > 0 && (now - this._lastSpkFrameAdvanceMs) <= 1200
    );
    return this._fpgaAudioActive;
  }

  _syncLiveMicMonitorGate(nowMs = null) {
    const gainNode = this._liveMicMonitorGain;
    const ctx = this._liveMicCtx;
    if (!gainNode || !ctx) return false;

    const fpgaActive = this._isFpgaAudioActiveNow(nowMs);
    const gateOpen = Boolean(
      this._spkStreaming &&
      this._micSource === 'live_mic' &&
      this._liveMicActive &&
      this._isLiveMicMonitorHardwareOk() &&
      fpgaActive
    );

    const targetGain = gateOpen ? (this._spkMuted ? 0 : this._spkVolume * 0.85) : 0;
    try {
      const t = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
      if (typeof gainNode.gain.setTargetAtTime === 'function') {
        gainNode.gain.setTargetAtTime(targetGain, t, targetGain > 0 ? 0.025 : 0.012);
      } else {
        gainNode.gain.value = targetGain;
      }
    } catch {
      try { gainNode.gain.value = targetGain; } catch { /* ignore */ }
    }
    return gateOpen;
  }

  async _handleMicSourceChange(mode) {
    if (mode !== 'custom_pcm') {
      this._stopUploadedClipPreview();
    }
    this._micSource = mode;

    if (mode === 'live_mic') {
      const ok = await this._startLiveMic();
      if (ok) {
        this.runtime.setMicSource('live_mic');
        this.syncToWorker();
        this._syncLiveMicMonitorGate();
        this._onLog?.('[Breadboard] Live browser microphone connected to INMP441 (enable "Stream Speaker: ON" + valid circuit to hear live voice)', 'info');
      } else {
        this._micSource = 'voice_burst';
        if (this._dom?.micSelect) this._dom.micSelect.value = 'voice_burst';
        this.runtime.setMicSource('voice_burst');
        this.syncToWorker();
      }
      return;
    }

    this._stopLiveMic();
    if (mode === 'custom_pcm' && this._uploadedMono48k && this._uploadedMono48k.length > 0) {
      const shortName = this._formatShortClipName(this._uploadedFileName);
      this._setMicStatusPill(
        'ok',
        `Loaded: ${shortName}`,
        `Uploaded clip "${this._uploadedFileName}" (${this._uploadedAudioDuration.toFixed(2)}s @ 48 kHz)`
      );
    } else {
      this._setMicStatusPill('', '', '');
    }

    this.runtime.setMicSource(mode);
    this.syncToWorker();
  }

  async _startLiveMic() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this._setMicStatusPill('warn', 'No Mic', 'Browser microphone API (getUserMedia) unavailable in this environment');
      this._onLog?.('[Breadboard] Browser microphone API unavailable in this environment', 'warn');
      return false;
    }
    try {
      this._stopLiveMic();

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        if (constraintErr?.name === 'NotAllowedError' || constraintErr?.name === 'PermissionDeniedError') {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const AudioCtx = (typeof window !== 'undefined') ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AudioCtx) {
        for (const track of stream.getTracks()) {
          try { track.stop(); } catch { /* ignore */ }
        }
        this._setMicStatusPill('warn', 'No Mic', 'Web Audio API unavailable');
        this._onLog?.('[Breadboard] Web Audio API unavailable for live microphone', 'warn');
        return false;
      }

      const ctx = new AudioCtx();
      // CRITICAL FIX: Chrome/Edge leave AudioContext suspended after async getUserMedia unless resumed explicitly!
      if (typeof ctx.resume === 'function') {
        await ctx.resume();
      }

      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(1024, 1, 1);

      // CRITICAL FIX: Silent sink keeps onaudioprocess ticking WITHOUT leaking raw unfiltered mic audio to speakers!
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      // Separate strictly hardware-gated Real-Time Live Voice Monitor branch
      const monitorFilter = ctx.createBiquadFilter();
      monitorFilter.type = 'lowpass';
      monitorFilter.frequency.value = 3800;
      const monitorGain = ctx.createGain();
      monitorGain.gain.value = 0;

      this._liveMicStream = stream;
      this._liveMicCtx = ctx;
      this._liveMicSourceNode = src;
      this._liveMicProc = proc;
      this._liveMicSilentGain = silentGain;
      this._liveMicMonitorFilter = monitorFilter;
      this._liveMicMonitorGain = monitorGain;
      this._liveMicActive = true;
      this._liveMicLevel = 0;
      this._liveMicSampleRate = ctx.sampleRate || 48000;

      let lastPillTipMs = 0;

      proc.onaudioprocess = (ev) => {
        if (!this._liveMicActive) return;
        const input = ev.inputBuffer.getChannelData(0);
        if (!input || input.length === 0) return;

        // 1. Measure live mic RMS & peak for instant INMP441 VU + pill tooltip feedback
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < input.length; i++) {
          const v = input[i];
          sumSq += v * v;
          const av = v < 0 ? -v : v;
          if (av > peak) peak = av;
        }
        const rms = Math.sqrt(sumSq / input.length);
        const instantLvl = clamp(Math.max(rms * 2.2, peak * 0.85), 0, 1);
        this._liveMicLevel = this._liveMicLevel * 0.55 + instantLvl * 0.45;
        this._updateInmp441Vu(this._liveMicLevel);

        const now = this._nowMs();
        if (now - lastPillTipMs >= 160 && this._dom?.micStatusPill) {
          lastPillTipMs = now;
          const pct = Math.round(this._liveMicLevel * 100);
          const gateState = this._syncLiveMicMonitorGate(now) ? 'Voice Monitor ACTIVE' : 'Voice Monitor GATED';
          this._dom.micStatusPill.title = `MIC LIVE · ${Math.round(ctx.sampleRate)} Hz · Input ${pct}% · ${gateState}`;
        } else {
          this._syncLiveMicMonitorGate(now);
        }

        // 2. Resample cleanly to 48 kHz Float32Array and push to BOTH local runtime & Worker bridge
        const targetRate = 48000;
        let outSamples;
        if (Math.abs(ctx.sampleRate - targetRate) < 100) {
          outSamples = new Float32Array(input);
        } else {
          const ratio = ctx.sampleRate / targetRate;
          const len = Math.max(1, Math.floor(input.length / ratio));
          outSamples = new Float32Array(len);
          for (let i = 0; i < len; i++) {
            const pos = i * ratio;
            const idx = Math.floor(pos);
            const frac = pos - idx;
            const s0 = input[Math.min(input.length - 1, idx)];
            const s1 = input[Math.min(input.length - 1, idx + 1)];
            outSamples[i] = s0 + (s1 - s0) * frac;
          }
        }

        if (typeof this.runtime?.pushExternalMicSamples === 'function') {
          this.runtime.pushExternalMicSamples(outSamples, 'live_mic');
        }
        if (this._sim && typeof this._sim.pushExternalMicSamples === 'function') {
          this._sim.pushExternalMicSamples(outSamples, targetRate, 'live_mic');
        }
      };

      src.connect(proc);
      proc.connect(silentGain);
      silentGain.connect(ctx.destination);

      src.connect(monitorFilter);
      monitorFilter.connect(monitorGain);
      monitorGain.connect(ctx.destination);

      this._setMicStatusPill(
        'ok',
        'MIC LIVE',
        `MIC LIVE · ${Math.round(ctx.sampleRate)} Hz · Waiting for voice input`
      );
      this._syncLiveMicMonitorGate();
      return true;
    } catch (err) {
      this._stopLiveMic();
      const errName = String(err?.name || '');
      const isNoDevice = errName === 'NotFoundError' || errName === 'DevicesNotFoundError';
      const pillLabel = isNoDevice ? 'No Mic' : 'Mic Denied';
      const pillState = isNoDevice ? 'warn' : 'err';
      const detail = err?.message || String(err);
      this._setMicStatusPill(pillState, pillLabel, `${pillLabel}: ${detail}`);
      this._onLog?.(`[Breadboard] Live Browser Mic failed (${pillLabel}): ${detail}`, 'warn');
      return false;
    }
  }

  _stopLiveMic() {
    this._liveMicActive = false;
    this._liveMicLevel = 0;
    if (this._liveMicProc) {
      try { this._liveMicProc.onaudioprocess = null; } catch { /* ignore */ }
      try { this._liveMicProc.disconnect(); } catch { /* ignore */ }
      this._liveMicProc = null;
    }
    if (this._liveMicSilentGain) {
      try { this._liveMicSilentGain.disconnect(); } catch { /* ignore */ }
      this._liveMicSilentGain = null;
    }
    if (this._liveMicMonitorGain) {
      try { this._liveMicMonitorGain.gain.value = 0; } catch { /* ignore */ }
      try { this._liveMicMonitorGain.disconnect(); } catch { /* ignore */ }
      this._liveMicMonitorGain = null;
    }
    if (this._liveMicMonitorFilter) {
      try { this._liveMicMonitorFilter.disconnect(); } catch { /* ignore */ }
      this._liveMicMonitorFilter = null;
    }
    if (this._liveMicSourceNode) {
      try { this._liveMicSourceNode.disconnect(); } catch { /* ignore */ }
      this._liveMicSourceNode = null;
    }
    if (this._liveMicStream) {
      for (const track of this._liveMicStream.getTracks()) {
        try { track.stop(); } catch { /* ignore */ }
      }
      this._liveMicStream = null;
    }
    if (this._liveMicCtx) {
      try { this._liveMicCtx.close(); } catch { /* ignore */ }
      this._liveMicCtx = null;
    }
  }

  async _handleAudioFileUpload(file) {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      this._onLog?.('[Breadboard] Web Audio API unavailable for audio file decoding', 'warn');
      return;
    }
    try {
      this._stopUploadedClipPreview();
      this._stopLiveMic();

      const arrayBuf = await file.arrayBuffer();
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const numChannels = Math.max(1, decoded.numberOfChannels || 1);
      const ch0 = decoded.getChannelData(0);
      const ch1 = numChannels > 1 ? decoded.getChannelData(1) : null;

      const targetRate = 48000;
      const ratio = decoded.sampleRate / targetRate;
      const outLen = Math.max(1, Math.floor(ch0.length / ratio));
      const mono = new Float32Array(outLen);

      for (let i = 0; i < outLen; i++) {
        const pos = i * ratio;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const i0 = Math.min(ch0.length - 1, idx);
        const i1 = Math.min(ch0.length - 1, idx + 1);
        const s0 = ch1 ? (ch0[i0] + ch1[i0]) * 0.5 : ch0[i0];
        const s1 = ch1 ? (ch0[i1] + ch1[i1]) * 0.5 : ch0[i1];
        mono[i] = s0 + (s1 - s0) * frac;
      }
      try { await ctx.close(); } catch { /* ignore */ }

      this._uploadedFileName = file.name;
      this._uploadedAudioDuration = Number.isFinite(decoded.duration) && decoded.duration > 0
        ? decoded.duration
        : (outLen / targetRate);
      this._uploadedMono48k = mono;
      this._streamClipPos = 0;

      const shortName = this._formatShortClipName(file.name);
      const durStr = this._uploadedAudioDuration.toFixed(1);

      if (this._dom?.micSelect) {
        let opt = this._dom.micSelect.querySelector('option[value="custom_pcm"]');
        if (!opt) {
          opt = document.createElement('option');
          opt.value = 'custom_pcm';
          this._dom.micSelect.appendChild(opt);
        }
        opt.textContent = `Clip: ${shortName} (${durStr}s)`;
        this._dom.micSelect.value = 'custom_pcm';
      }

      if (this._dom?.btnPreviewAudio) {
        this._dom.btnPreviewAudio.disabled = false;
        this._dom.btnPreviewAudio.hidden = false;
      }
      this._setMicStatusPill(
        'ok',
        `Loaded: ${shortName}`,
        `Loaded "${file.name}" (${this._uploadedAudioDuration.toFixed(2)}s @ 48 kHz) into INMP441`
      );

      this._micSource = 'custom_pcm';
      this.runtime.setMicSource('custom_pcm');
      this.runtime.pushExternalMicSamples(mono, 'custom_pcm');
      this.syncToWorker();
      if (this._sim && typeof this._sim.pushExternalMicSamples === 'function') {
        this._sim.pushExternalMicSamples(mono, targetRate, 'custom_pcm');
      }

      this._onLog?.(
        `[Breadboard] Loaded "${file.name}" (${this._uploadedAudioDuration.toFixed(2)}s @ 48 kHz) into INMP441 — playing instant preview`,
        'info'
      );

      // Auto-start clean instant preview right on upload (user can click "Stop Preview" anytime)
      this._startUploadedClipPreview();
    } catch (err) {
      this._onLog?.(`[Breadboard] Failed to decode audio file: ${err?.message || err}`, 'error');
    }
  }

  _startUploadedClipPreview() {
    if (!this._uploadedMono48k || this._uploadedMono48k.length === 0) {
      this._onLog?.('[Breadboard] No uploaded WAV/MP3 clip loaded to preview yet', 'warn');
      return false;
    }
    this._stopUploadedClipPreview();

    const ctx = this._ensureSpeakerAudioCtx();
    if (!ctx) {
      this._onLog?.('[Breadboard] Web Audio API unavailable for clip preview', 'warn');
      return false;
    }

    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      const samples = this._uploadedMono48k;
      const audioBuf = ctx.createBuffer(1, samples.length, 48000);
      audioBuf.copyToChannel(samples, 0);

      const src = ctx.createBufferSource();
      src.buffer = audioBuf;

      const gainNode = ctx.createGain();
      gainNode.gain.value = this._spkMuted ? 0 : this._spkVolume;

      src.connect(gainNode);
      gainNode.connect(ctx.destination);

      this._previewSourceNode = src;
      this._previewGainNode = gainNode;
      this._previewPlaying = true;

      src.onended = () => {
        if (this._previewSourceNode === src) {
          this._stopUploadedClipPreview();
        }
      };

      src.start();
      this._renderToolbarState();
      return true;
    } catch (err) {
      this._stopUploadedClipPreview();
      this._onLog?.(`[Breadboard] Clip preview failed: ${err?.message || err}`, 'warn');
      return false;
    }
  }

  _stopUploadedClipPreview() {
    if (this._previewSourceNode) {
      const src = this._previewSourceNode;
      this._previewSourceNode = null;
      try { src.onended = null; } catch { /* ignore */ }
      try { src.stop(); } catch { /* ignore */ }
      try { src.disconnect(); } catch { /* ignore */ }
    }
    if (this._previewGainNode) {
      try { this._previewGainNode.disconnect(); } catch { /* ignore */ }
      this._previewGainNode = null;
    }
    const wasPlaying = this._previewPlaying;
    this._previewPlaying = false;
    if (wasPlaying || this._dom?.btnPreviewAudio) {
      this._renderToolbarState();
    }
  }

  _toggleUploadedClipPreview() {
    if (this._previewPlaying) {
      this._stopUploadedClipPreview();
      return false;
    }
    return this._startUploadedClipPreview();
  }

  _ensureSpeakerAudioCtx() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this._spkAudioCtx) {
      this._spkAudioCtx = new AudioCtx();
      this._spkGainNode = this._spkAudioCtx.createGain();
      this._spkGainNode.gain.value = this._spkMuted ? 0 : this._spkVolume;
      this._spkGainNode.connect(this._spkAudioCtx.destination);
    }
    if (this._spkAudioCtx.state === 'suspended') {
      this._spkAudioCtx.resume().catch(() => {});
    }
    return this._spkAudioCtx;
  }

  _onWorkerSpeakerPcm(chunk) {
    if (!chunk) return;
    const samples = chunk instanceof Float32Array
      ? chunk
      : (chunk.samples instanceof Float32Array ? chunk.samples : (Array.isArray(chunk) ? chunk : null));
    if (!samples || samples.length === 0) return;

    const now = this._nowMs();
    this._lastSpkFrameAdvanceMs = now;
    this._fpgaAudioActive = true;

    if (this._spkStreaming) {
      this._enqueueSpeakerStreamSamples(samples, now);
    }
    this._syncLiveMicMonitorGate(now);
  }

  _enqueueSpeakerStreamSamples(samples, nowMs = null) {
    if (!samples || samples.length === 0) return;
    const now = nowMs ?? this._nowMs();
    this._lastSpkFrameAdvanceMs = now;
    this._fpgaAudioActive = true;

    const ring = this._streamQueue;
    const cap = ring.length; // 65536 (power of 2)
    const mask = cap - 1;
    let w = this._streamWrite;
    let count = this._streamCount;

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      ring[w] = s > 1 ? 1 : (s < -1 ? -1 : s);
      w = (w + 1) & mask;
      if (count < cap) {
        count++;
      } else {
        this._streamRead = (this._streamRead + 1) & mask;
      }
    }
    this._streamWrite = w;
    this._streamCount = count;

    // Cache most recent waveform tail for smooth frame-gap continuation
    const tailLen = Math.min(this._streamLastWave.length, samples.length);
    const startIdx = samples.length - tailLen;
    for (let i = 0; i < tailLen; i++) {
      const s = samples[startIdx + i];
      this._streamLastWave[i] = s > 1 ? 1 : (s < -1 ? -1 : s);
    }
    this._streamLastWaveLen = tailLen;
  }

  _clearSpeakerStreamQueue() {
    this._streamRead = 0;
    this._streamWrite = 0;
    this._streamCount = 0;
  }

  toggleSpeakerStream(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !this._spkStreaming;
    if (next) {
      return this._startSpeakerStream();
    }
    return this._stopSpeakerStream();
  }

  _startSpeakerStream() {
    this._spkStreaming = true;
    this._streamFadeGain = 0;
    this._streamPrevOutSample = 0;
    this._renderToolbarState();
    this._syncLiveMicMonitorGate();

    const ctx = this._ensureSpeakerAudioCtx();
    if (ctx && this._spkGainNode) {
      if (typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      if (!this._spkStreamProc) {
        let proc;
        try {
          proc = ctx.createScriptProcessor(2048, 0, 1);
        } catch {
          proc = ctx.createScriptProcessor(2048, 1, 1);
        }
        proc.onaudioprocess = (ev) => {
          const out = ev.outputBuffer.getChannelData(0);
          this._fillSpeakerStreamBlock(out, ctx.sampleRate || 48000);
        };
        proc.connect(this._spkGainNode);
        this._spkStreamProc = proc;
      }
    }

    this._onLog?.(
      '[Breadboard] Continuous Speaker Stream: ON (audio plays automatically while FPGA drives wired MAX98357A + 8Ω Speaker)',
      'info'
    );
    return true;
  }

  _stopSpeakerStream() {
    this._spkStreaming = false;
    if (this._spkStreamProc) {
      try { this._spkStreamProc.onaudioprocess = null; } catch { /* ignore */ }
      try { this._spkStreamProc.disconnect(); } catch { /* ignore */ }
      this._spkStreamProc = null;
    }
    this._clearSpeakerStreamQueue();
    this._streamFadeGain = 0;
    this._streamPrevOutSample = 0;
    this._syncLiveMicMonitorGate();
    this._renderToolbarState();
    return false;
  }

  _fillSpeakerStreamBlock(out, outSampleRate = 48000) {
    const N = out.length;
    const now = this._nowMs();
    const fpgaActive = this._isFpgaAudioActiveNow(now);
    const hwOk = this._isSpeakerHardwareOk();

    // Keep live voice monitor gate strictly synced even between UI snapshots
    const liveMonitorActive = this._syncLiveMicMonitorGate(now);
    const ttsMonitorActive = now < (this._ttsPlayingUntilMs || 0);

    const shouldSilence = (
      !this._spkStreaming ||
      this._spkMuted ||
      !hwOk ||
      !fpgaActive ||
      liveMonitorActive ||
      ttsMonitorActive
    );

    if (shouldSilence) {
      if (!hwOk || !fpgaActive || liveMonitorActive || ttsMonitorActive) {
        this._clearSpeakerStreamQueue();
      }
      const prev = this._streamPrevOutSample;
      const fadeLen = Math.min(32, N);
      for (let i = 0; i < fadeLen; i++) {
        out[i] = prev * (1 - (i + 1) / fadeLen);
      }
      for (let i = fadeLen; i < N; i++) {
        out[i] = 0;
      }
      this._streamFadeGain = 0;
      this._streamPrevOutSample = 0;
      return;
    }

    const ring = this._streamQueue;
    const mask = ring.length - 1;
    const avail = this._streamCount;
    const telSpkLevel = clamp(Number(this._lastTelemetry?.spkLevel ?? 0), 0, 1);

    // Case A: Uploaded WAV/MP3 running through INMP441 -> FPGA -> MAX98357A
    if (
      this._micSource === 'custom_pcm' &&
      this._uploadedMono48k &&
      this._uploadedMono48k.length > 0 &&
      avail < N
    ) {
      // Drain incoming FPGA decoded samples to gauge real FPGA output activity / mute state
      let drainedPeak = 0;
      if (avail > 0) {
        let r = this._streamRead;
        for (let i = 0; i < avail; i++) {
          const av = Math.abs(ring[r]);
          if (av > drainedPeak) drainedPeak = av;
          r = (r + 1) & mask;
        }
        this._streamRead = r;
        this._streamCount = 0;
      }

      const activeLevel = Math.max(drainedPeak, telSpkLevel);
      if (activeLevel < 0.004) {
        // FPGA is driving zero/muted frames
        const prev = this._streamPrevOutSample;
        const fadeLen = Math.min(32, N);
        for (let i = 0; i < fadeLen; i++) out[i] = prev * (1 - (i + 1) / fadeLen);
        for (let i = fadeLen; i < N; i++) out[i] = 0;
        this._streamPrevOutSample = 0;
        return;
      }

      const clip = this._uploadedMono48k;
      const clipLen = clip.length;
      const step = 48000 / Math.max(8000, outSampleRate);
      let pos = this._streamClipPos;
      const envGain = activeLevel > 0.025 ? 0.95 : clamp(activeLevel * 38, 0.25, 0.95);

      for (let i = 0; i < N; i++) {
        const i0 = Math.floor(pos) % clipLen;
        const i1 = (i0 + 1) % clipLen;
        const frac = pos - Math.floor(pos);
        out[i] = (clip[i0] + (clip[i1] - clip[i0]) * frac) * envGain;
        pos += step;
        if (pos >= clipLen) pos -= clipLen;
      }
      this._streamClipPos = pos;
    } else if (avail >= N) {
      // Case B: Full real-time block of decoded MAX98357A PCM samples available
      let r = this._streamRead;
      for (let i = 0; i < N; i++) {
        out[i] = ring[r];
        r = (r + 1) & mask;
      }
      this._streamRead = r;
      this._streamCount -= N;

      const tailLen = Math.min(this._streamLastWave.length, N);
      for (let i = 0; i < tailLen; i++) {
        this._streamLastWave[i] = out[N - tailLen + i];
      }
      this._streamLastWaveLen = tailLen;
    } else if (avail >= 8) {
      // Case C: Sub-real-time FPGA sim — smoothly stretch available decoded FPGA PCM across 2048 samples
      const tmp = this._streamTempBuf;
      const take = Math.min(avail, tmp.length);
      let r = this._streamRead;
      for (let i = 0; i < take; i++) {
        tmp[i] = ring[r];
        r = (r + 1) & mask;
      }
      this._streamRead = r;
      this._streamCount -= take;

      const tailLen = Math.min(this._streamLastWave.length, take);
      for (let i = 0; i < tailLen; i++) {
        this._streamLastWave[i] = tmp[take - tailLen + i];
      }
      this._streamLastWaveLen = tailLen;

      const lastSrcIdx = take - 1;
      for (let i = 0; i < N; i++) {
        const srcPos = (i / (N - 1)) * lastSrcIdx;
        const idx = Math.floor(srcPos);
        const frac = srcPos - idx;
        const s0 = tmp[idx];
        const s1 = tmp[idx < lastSrcIdx ? idx + 1 : lastSrcIdx];
        out[i] = s0 + (s1 - s0) * frac;
      }
    } else if (telSpkLevel > 0.01) {
      // Case D: Brief inter-frame gap during active audio — seamlessly cycle last decoded waveform
      const srcWave = (this._streamLastWaveLen >= 8)
        ? this._streamLastWave
        : (this._lastTelemetry?.spkWaveform && this._lastTelemetry.spkWaveform.length >= 8
          ? this._lastTelemetry.spkWaveform
          : null);
      const srcLen = (this._streamLastWaveLen >= 8)
        ? this._streamLastWaveLen
        : (srcWave ? srcWave.length : 0);

      if (srcWave && srcLen >= 8) {
        let phase = this._streamWavePhase;
        const step = 0.25; // smooth audio-band pitch step across 128-sample decoded cycle
        for (let i = 0; i < N; i++) {
          const i0 = Math.floor(phase) % srcLen;
          const i1 = (i0 + 1) % srcLen;
          const frac = phase - Math.floor(phase);
          out[i] = (srcWave[i0] + (srcWave[i1] - srcWave[i0]) * frac) * 0.85;
          phase += step;
          if (phase >= srcLen) phase -= srcLen;
        }
        this._streamWavePhase = phase;
      } else {
        out.fill(0);
      }
    } else {
      out.fill(0);
    }

    // Smooth 32-sample edge crossfade + fade-in envelope -> ZERO clicks/pops!
    const prev = this._streamPrevOutSample;
    const xfadeLen = Math.min(32, N);
    let fade = this._streamFadeGain;
    const fadeStep = 1 / 32;

    for (let i = 0; i < N; i++) {
      let s = out[i];
      if (fade < 1) {
        fade = Math.min(1, fade + fadeStep);
        s *= fade;
      }
      if (i < xfadeLen) {
        const t = (i + 1) / xfadeLen;
        s = prev * (1 - t) + s * t;
      }
      out[i] = s > 0.98 ? 0.98 : (s < -0.98 ? -0.98 : s);
    }
    this._streamFadeGain = fade;
    this._streamPrevOutSample = out[N - 1];
  }

  _playSpeakerAudio() {
    const raw = (this._sim?.isWorkerActive && typeof this._sim.popSpeakerAudioBuffer === 'function')
      ? this._sim.popSpeakerAudioBuffer(4096)
      : this.runtime.popSpeakerAudioBuffer?.(4096);

    if (raw && typeof raw.then === 'function') {
      raw.then((resolved) => this._playDecodedSpeakerRaw(resolved)).catch(() => {});
      return;
    }
    this._playDecodedSpeakerRaw(raw);
  }

  _playSpeakerBuffer() {
    this._playSpeakerAudio();
  }

  _playDecodedSpeakerRaw(raw) {
    let samples = null;
    let sampleRate = Number(this._lastTelemetry?.sampleRate) || 48000;

    if (raw instanceof Float32Array) {
      samples = raw;
    } else if (raw && (raw.samples instanceof Float32Array || Array.isArray(raw.samples))) {
      samples = raw.samples instanceof Float32Array ? raw.samples : Float32Array.from(raw.samples);
      if (Number(raw.sampleRate) > 0) sampleRate = Number(raw.sampleRate);
    } else if (Array.isArray(raw)) {
      samples = Float32Array.from(raw);
    }

    if (!samples || samples.length === 0) {
      this._onLog?.('[Breadboard] No decoded MAX98357A speaker audio buffered yet. Wire MAX98357A + 8Ω Speaker + 5V PSU and run the simulation.', 'warn');
      return;
    }

    const ctx = this._ensureSpeakerAudioCtx();
    if (!ctx || !this._spkGainNode) {
      this._onLog?.('[Breadboard] Web Audio API unavailable for speaker playback', 'warn');
      return;
    }

    const safeRate = clamp(Math.round(sampleRate), 8000, 96000);
    const audioBuf = ctx.createBuffer(1, samples.length, safeRate);
    audioBuf.copyToChannel(samples, 0);

    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    this._spkGainNode.gain.value = this._spkMuted ? 0 : this._spkVolume;
    src.connect(this._spkGainNode);
    src.start();

    this._onLog?.(`[Breadboard] Playing ${samples.length} decoded speaker PCM samples (${(samples.length / safeRate).toFixed(2)}s @ ${safeRate} Hz)`, 'info');
  }

  /* --------------------------------------------------------------------------
   * VoiceBridge Live EN <-> VI Translator (STT -> Translate -> LCD1602 + Speaker)
   * ------------------------------------------------------------------------ */

  _ensureTranslatorSpeech() {
    if (!this._translatorSpeech) {
      this._translatorSpeech = new VoiceBridgeSpeechController({
        onInterim: (interimText) => {
          if (this._dom?.trInput) {
            this._dom.trInput.value = interimText;
          }
          if (this._dom?.trResultPill) {
            this._dom.trResultPill.className = 'vbb-tr-result';
            this._dom.trResultPill.textContent = `Listening: "${interimText}"...`;
          }
        },
        onFinal: (finalText) => {
          if (this._dom?.trInput) {
            this._dom.trInput.value = finalText;
          }
          this.translateAndSendToHardware(finalText);
        },
        onStateChange: (active) => {
          const btn = this._dom?.btnTrListen;
          if (btn) {
            btn.classList.toggle('is-on', active);
            btn.textContent = active ? 'Listening... (Stop)' : 'Voice Translate';
          }
        },
        onError: (msg) => {
          if (this._dom?.trResultPill) {
            this._dom.trResultPill.className = 'vbb-tr-result is-warn';
            this._dom.trResultPill.textContent = msg;
          }
          this._onLog?.(`[VoiceBridge Translator] ${msg}`, 'warn');
        },
      });
    }
    return this._translatorSpeech;
  }

  _toggleVoiceTranslationListen() {
    const ctrl = this._ensureTranslatorSpeech();
    if (ctrl.listening) {
      ctrl.stopListening();
      if (this._dom?.trResultPill) {
        this._dom.trResultPill.className = 'vbb-tr-result';
        this._dom.trResultPill.textContent = 'Voice listening stopped.';
      }
      return false;
    }
    const dir = this._dom?.trDirSelect?.value === 'vi-en' ? 'vi-en' : 'en-vi';
    const lang = dir === 'vi-en' ? 'vi-VN' : 'en-US';
    // Also activate Live Browser Mic so Basys 3 VU LEDs (LD0..6) react while user speaks!
    if (this._micSource !== 'live_mic' && this._dom?.micSelect) {
      this._dom.micSelect.value = 'live_mic';
      this._handleMicSourceChange('live_mic');
    }
    const started = ctrl.startListening(lang);
    if (started && this._dom?.trResultPill) {
      this._dom.trResultPill.className = 'vbb-tr-result is-ok';
      this._dom.trResultPill.textContent = dir === 'vi-en'
        ? 'Listening (Tieng Viet -> English)...'
        : 'Listening (English -> Tieng Viet)...';
    }
    return started;
  }

  /**
   * Translates text EN <-> VI and routes the result strictly through the
   * physical Breadboard hardware gates:
   *   - LCD1602 I2C displays ASCII-normalized Vietnamese only if `lcd1602.ok`
   *   - TTS speaks aloud & pulses PCM cadence only if `max98357a.ok && speaker.ok`
   *
   * @param {string} rawText
   * @param {{ dir?: 'en-vi'|'vi-en', speak?: boolean, allowOnline?: boolean }} [opts]
   */
  _isRealVoiceBridgeRtlActive() {
    if (!this._sim || typeof this._sim.enqueueUartRxBytes !== 'function') return false;
    const top = String(this._sim.topModule || '').toLowerCase();
    if (top === 'voicebridge_top') return true;
    return false;
  }

  sendVoiceBridgeTestLcd() {
    const line0 = 'VoiceBridge 2026';
    const line1 = 'LCD Test OK!    ';
    if (this._isRealVoiceBridgeRtlActive()) {
      this._sim.enqueueUartRxBytes(encodeVoiceBridgeLcdCommand(line0, line1), VB_UART_BAUD, 100_000_000);
      this._onLog?.('[VoiceBridge UART] Sent 0x7E Test LCD packet (2 Mbaud) -> FPGA lcd1602_i2c -> JB1/JB2 I2C.', 'info');
      if (this._dom?.trResultPill) {
        this._dom.trResultPill.className = 'vbb-tr-result is-ok';
        this._dom.trResultPill.textContent = 'Sent 0x7E Test LCD -> FPGA UART';
      }
      return true;
    }
    const sol = this.lastSolution || this.circuit.solve();
    if (sol?.devices?.lcd1602?.ok && !sol?.hasShortCircuit) {
      this.runtime.writeHostLcdText(line0, line1);
      this._lastTelemetry = this.runtime.getTelemetry();
      this._updateLiveHardwareVisuals(this._lastTelemetry);
      return true;
    }
    return false;
  }

  sendVoiceBridgeTestSpeaker440() {
    if (!this._isRealVoiceBridgeRtlActive()) {
      this._onLog?.('[VoiceBridge] Load & Flash voicebridge_top first to stream UART 440Hz audio.', 'warn');
      return false;
    }
    const sr = 48828;
    const count = 2048; // ~42 ms burst, fits cleanly inside 8192-sample BRAM FIFO
    const pcm = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pcm[i] = 0.72 * Math.sin((2 * Math.PI * 440 * i) / sr);
    }
    this._sim.enqueueUartRxBytes(encodeVoiceBridgeStatusCommand(3, false, false), VB_UART_BAUD, 100_000_000);
    this._sim.enqueueUartRxBytes(encodeVoiceBridgeFlushCommand(), VB_UART_BAUD, 100_000_000);
    this._sim.enqueueUartRxBytes(encodeVoiceBridgeAudioFrames(pcm, 0.5), VB_UART_BAUD, 100_000_000);
    this._onLog?.(`[VoiceBridge UART] Streamed ${count} 440Hz samples (2 Mbaud) -> FPGA BRAM FIFO -> MAX98357A.`, 'info');
    if (this._dom?.trResultPill) {
      this._dom.trResultPill.className = 'vbb-tr-result is-ok';
      this._dom.trResultPill.textContent = 'Streaming 440Hz -> FPGA BRAM FIFO -> Speaker';
    }
    return true;
  }

  async translateAndSendToHardware(rawText, opts = {}) {
    const text = String(rawText ?? '').trim();
    const dir = opts.dir === 'vi-en'
      ? 'vi-en'
      : (opts.dir === 'en-vi'
        ? 'en-vi'
        : (this._dom?.trDirSelect?.value === 'vi-en' ? 'vi-en' : 'en-vi'));
    const sourceLang = dir === 'vi-en' ? 'vi' : 'en';
    const targetLang = dir === 'vi-en' ? 'en' : 'vi';

    if (!text) {
      if (this._dom?.trResultPill) {
        this._dom.trResultPill.className = 'vbb-tr-result is-warn';
        this._dom.trResultPill.textContent = 'Enter or speak a sentence first.';
      }
      return null;
    }

    const useRealRtl = this._isRealVoiceBridgeRtlActive();
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (useRealRtl) {
      this._sim.enqueueUartRxBytes(encodeVoiceBridgeStatusCommand(2, false, dir === 'en-vi'), VB_UART_BAUD, 100_000_000);
    }

    if (this._dom?.trResultPill) {
      this._dom.trResultPill.className = 'vbb-tr-result';
      this._dom.trResultPill.textContent = 'Translating...';
    }

    const res = await translateText(text, {
      sourceLang,
      targetLang,
      allowOnline: opts.allowOnline !== false,
    });
    const elapsedSec = Math.max(0.01, ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) / 1000);

    const sol = this.lastSolution || this.circuit.solve();
    const hasShort = Boolean(sol?.hasShortCircuit);
    const lcdReady = Boolean(sol?.devices?.lcd1602?.ok && !hasShort);
    const spkReady = Boolean(
      sol?.devices?.max98357a?.ok &&
      sol?.devices?.max98357a?.speakerOk &&
      !hasShort
    );

    let lcdWritten = false;
    if (useRealRtl) {
      // Authentic hardware path: stream 0x7E + 0x7B directly into FPGA RsRx (2 Mbaud)!
      this._sim.enqueueUartRxBytes(encodeVoiceBridgeLcdCommand(res.lcdLines[0], res.lcdLines[1]), VB_UART_BAUD, 100_000_000);
      this._sim.enqueueUartRxBytes(encodeVoiceBridgeLatencyCommand(elapsedSec), VB_UART_BAUD, 100_000_000);
      lcdWritten = lcdReady;
    } else if (lcdReady) {
      lcdWritten = Boolean(this.runtime.writeHostLcdText(res.lcdLines[0], res.lcdLines[1]));
      if (this._sim && typeof this._sim.writeHostLcdText === 'function') {
        this._sim.writeHostLcdText(res.lcdLines[0], res.lcdLines[1]);
      }
      const tel = this.runtime.getTelemetry();
      this._lastTelemetry = tel;
      this._updateLiveHardwareVisuals(tel);
    }

    let ttsSpoken = false;
    const wantSpeak = opts.speak !== undefined
      ? Boolean(opts.speak)
      : Boolean(this._dom?.trAutoSpeak?.checked !== false);

    if (spkReady) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const dur = Math.max(0.4, Math.min(1.6, res.translatedText.length * 0.055));
      const willSpeakAudibly = Boolean(wantSpeak && !this._spkMuted);

      if (willSpeakAudibly) {
        // Gate out the sub-real-time FPGA ring-buffer drone so ONLY pure natural Neural TTS plays audibly
        this._ttsPlayingUntilMs = nowMs + Math.max(1500, Math.round(res.translatedText.length * 85));
        this._clearSpeakerStreamQueue?.();
      }

      const streamWaveformToHardware = (pcmWave) => {
        if (useRealRtl) {
          const chunk = pcmWave.subarray(0, Math.min(pcmWave.length, 2048));
          this._sim.enqueueUartRxBytes(encodeVoiceBridgeStatusCommand(3, false, dir === 'en-vi'), VB_UART_BAUD, 100_000_000);
          this._sim.enqueueUartRxBytes(encodeVoiceBridgeFlushCommand(), VB_UART_BAUD, 100_000_000);
          this._sim.enqueueUartRxBytes(encodeVoiceBridgeAudioFrames(chunk, 0.5), VB_UART_BAUD, 100_000_000);
          this._sim.enqueueUartRxBytes(encodeVoiceBridgeStatusCommand(0, false, dir === 'en-vi'), VB_UART_BAUD, 100_000_000);
        } else if (this._micSource !== 'live_mic') {
          this.runtime.pushExternalMicSamples(pcmWave, 'custom_pcm');
          if (this._sim && typeof this._sim.pushExternalMicSamples === 'function') {
            this._sim.pushExternalMicSamples(pcmWave, 48000, 'custom_pcm');
          }
        }
      };

      // Pulse VU LEDs immediately with a short cadence envelope; if real Neural TTS PCM decodes, replace with real voice PCM!
      streamWaveformToHardware(synthesizeVoiceCadencePcm(dur, 48000));

      if (willSpeakAudibly) {
        const ctrl = this._ensureTranslatorSpeech();
        ttsSpoken = ctrl.speak(res.translatedText, targetLang, {
          volume: this._spkVolume,
          onStart: (durationMs) => {
            const tNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
            this._ttsPlayingUntilMs = tNow + Math.max(800, Number(durationMs) || 1800) + 350;
            this._clearSpeakerStreamQueue?.();
          },
          onPcmDecoded: (voicePcm) => {
            if (voicePcm && voicePcm.length > 64) {
              streamWaveformToHardware(voicePcm);
            }
          },
          onEnd: () => {
            const tNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
            // Keep brief 300ms post-speech tail muted so residual FIFO samples drain silently
            this._ttsPlayingUntilMs = tNow + 300;
            this._clearSpeakerStreamQueue?.();
          },
        });
      }
    } else if (useRealRtl) {
      this._sim.enqueueUartRxBytes(encodeVoiceBridgeStatusCommand(0, false, dir === 'en-vi'), VB_UART_BAUD, 100_000_000);
    }

    if (this._dom?.trResultPill) {
      const hwNotes = [];
      hwNotes.push(lcdWritten ? 'LCD OK' : 'LCD unwired');
      if (wantSpeak) {
        hwNotes.push(spkReady ? (ttsSpoken ? 'TTS->Spk OK' : 'Spk Ready') : 'Spk/5V unwired');
      }
      this._dom.trResultPill.className = (lcdWritten || spkReady)
        ? 'vbb-tr-result is-ok'
        : 'vbb-tr-result is-warn';
      this._dom.trResultPill.textContent = `${res.translatedText} [${hwNotes.join(' · ')}]`;
      this._dom.trResultPill.title =
        `Source (${sourceLang.toUpperCase()}): ${res.sourceText}\n` +
        `Translated (${targetLang.toUpperCase()} via ${res.provider}): ${res.translatedText}\n` +
        `LCD1602 Row0: "${res.lcdLines[0]}"\nLCD1602 Row1: "${res.lcdLines[1]}"`;
    }

    this._onLog?.(
      `[VoiceBridge ${dir.toUpperCase()} (${res.provider})] "${res.sourceText}" -> "${res.translatedText}" ` +
      `(LCD1602=${lcdWritten ? `"${res.lcdLines[0].trim()} / ${res.lcdLines[1].trim()}"` : 'UNWIRED'}, Speaker=${spkReady ? 'OK' : 'UNWIRED'})`,
      (lcdWritten || spkReady) ? 'info' : 'warn'
    );

    return { ...res, lcdWritten, spkReady, ttsSpoken };
  }
}
