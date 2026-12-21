/**
 * WEBverilog.FPGA — Tinkercad-Style Interactive Breadboard & Pin Wiring Workbench
 * File: public/js/hardware/virtual-breadboard-ui.js
 * Patch v2025.8.0
 *
 * Interactive 830-point MB-102 breadboard workbench wired to Digilent Basys 3
 * Pmod headers (JA, JB, JC) and draggable external hardware modules:
 *   - External 5V Lab PSU (+5V / GND, live mA telemetry)
 *   - INMP441 I2S MEMS Microphone (live VU bar, test tones, WAV/MP3, browser mic)
 *   - MAX98357A 3.2W I2S Class-D Amplifier (mini oscilloscope waveform)
 *   - 8Ω Mini Speaker (animated cone + Web Audio PCM playback)
 *   - LCD1602 3.3V I2C Character Display (PCF8574 @ 0x27, live 16x2 glass)
 *
 * Works cleanly in both Browser DOM and headless Node.js ESM (zero top-level DOM access).
 */

import {
  BB_WIRE_COLORS,
  BB_COMPONENTS,
  getBreadboardStripId,
  getBreadboardStripHoles,
  getBreadboardPreset,
  BreadboardCircuit,
  BreadboardDeviceRuntime,
} from './breadboard-engine.js';

const VBB_STYLES_ID = 'vbb-styles';
const STORAGE_KEY = 'webverilog_breadboard_wires_v1';
const LAYOUT_STORAGE_KEY = 'webverilog_breadboard_layout_v1';
const SVG_NS = 'http://www.w3.org/2000/svg';

const VIEW_W = 1280;
const VIEW_H = 680;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 3.2;
const MAX_UNDO = 40;

const FALLBACK_WIRE_SWATCHES = [
  { name: 'Red',    hex: '#ef4444' },
  { name: 'Black',  hex: '#1e293b' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Yellow', hex: '#eab308' },
  { name: 'Green',  hex: '#22c55e' },
  { name: 'Blue',   hex: '#3b82f6' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'White',  hex: '#e2e8f0' },
];

const PRESET_OPTIONS = [
  { id: 'empty',            label: 'Empty — Self Wire' },
  { id: 'audio_duplex_ja',  label: 'Preset: Audio Song Công (JA)' },
  { id: 'voicebridge_full', label: 'Preset: Full VoiceBridge (JA + JB LCD)' },
];

const MIC_SOURCE_OPTIONS = [
  { id: 'voice_burst', label: 'Voice Burst (VAD Test)' },
  { id: 'sine440',     label: 'Sine 440 Hz' },
  { id: 'sine1k',      label: 'Sine 1 kHz' },
  { id: 'live_mic',    label: 'Live Browser Mic' },
];

// Authentic Digilent Basys 3 12-pin Pmod pinouts (JA, JB, JC)
const PMOD_BLOCKS = [
  {
    key: 'JA',
    prefix: 'basys3_ja',
    title: 'PMOD JA',
    subtitle: 'Audio / High-Speed I/O',
    x: 16,
    y: 44,
    w: 210,
    h: 122,
    top: [
      { num: 'JA1',  ball: 'J1',  kind: 'io',  bit: 0 },
      { num: 'JA2',  ball: 'L2',  kind: 'io',  bit: 1 },
      { num: 'JA3',  ball: 'J2',  kind: 'io',  bit: 2 },
      { num: 'JA4',  ball: 'G2',  kind: 'io',  bit: 3 },
      { num: 'JA5',  ball: 'GND', kind: 'gnd', bit: null },
      { num: 'JA6',  ball: '3V3', kind: 'v33', bit: null },
    ],
    bottom: [
      { num: 'JA7',  ball: 'H1',  kind: 'io',  bit: 4 },
      { num: 'JA8',  ball: 'K2',  kind: 'io',  bit: 5 },
      { num: 'JA9',  ball: 'H2',  kind: 'io',  bit: 6 },
      { num: 'JA10', ball: 'G3',  kind: 'io',  bit: 7 },
      { num: 'JA11', ball: 'GND', kind: 'gnd', bit: null },
      { num: 'JA12', ball: '3V3', kind: 'v33', bit: null },
    ],
  },
  {
    key: 'JB',
    prefix: 'basys3_jb',
    title: 'PMOD JB',
    subtitle: 'I2C / LCD / General I/O',
    x: 16,
    y: 184,
    w: 210,
    h: 122,
    top: [
      { num: 'JB1',  ball: 'A14', kind: 'io',  bit: 0 },
      { num: 'JB2',  ball: 'A16', kind: 'io',  bit: 1 },
      { num: 'JB3',  ball: 'B15', kind: 'io',  bit: 2 },
      { num: 'JB4',  ball: 'B16', kind: 'io',  bit: 3 },
      { num: 'JB5',  ball: 'GND', kind: 'gnd', bit: null },
      { num: 'JB6',  ball: '3V3', kind: 'v33', bit: null },
    ],
    bottom: [
      { num: 'JB7',  ball: 'A15', kind: 'io',  bit: 4 },
      { num: 'JB8',  ball: 'A17', kind: 'io',  bit: 5 },
      { num: 'JB9',  ball: 'C15', kind: 'io',  bit: 6 },
      { num: 'JB10', ball: 'C16', kind: 'io',  bit: 7 },
      { num: 'JB11', ball: 'GND', kind: 'gnd', bit: null },
      { num: 'JB12', ball: '3V3', kind: 'v33', bit: null },
    ],
  },
  {
    key: 'JC',
    prefix: 'basys3_jc',
    title: 'PMOD JC',
    subtitle: 'Expansion GPIO',
    x: 16,
    y: 324,
    w: 210,
    h: 122,
    top: [
      { num: 'JC1',  ball: 'K17', kind: 'io',  bit: 0 },
      { num: 'JC2',  ball: 'M18', kind: 'io',  bit: 1 },
      { num: 'JC3',  ball: 'N17', kind: 'io',  bit: 2 },
      { num: 'JC4',  ball: 'P18', kind: 'io',  bit: 3 },
      { num: 'JC5',  ball: 'GND', kind: 'gnd', bit: null },
      { num: 'JC6',  ball: '3V3', kind: 'v33', bit: null },
    ],
    bottom: [
      { num: 'JC7',  ball: 'L17', kind: 'io',  bit: 4 },
      { num: 'JC8',  ball: 'M19', kind: 'io',  bit: 5 },
      { num: 'JC9',  ball: 'P17', kind: 'io',  bit: 6 },
      { num: 'JC10', ball: 'R18', kind: 'io',  bit: 7 },
      { num: 'JC11', ball: 'GND', kind: 'gnd', bit: null },
      { num: 'JC12', ball: '3V3', kind: 'v33', bit: null },
    ],
  },
];

// 830-point MB-102 Breadboard layout geometry
const BB_RECT = { x: 246, y: 204, w: 756, h: 260 };
const BB_COL_START_X = BB_RECT.x + 31;
const BB_COL_PITCH = 11.2;
const BB_TOP_POS_Y = BB_RECT.y + 20;
const BB_TOP_NEG_Y = BB_RECT.y + 33;
const BB_TOP_ROWS = ['a', 'b', 'c', 'd', 'e'];
const BB_BOT_ROWS = ['f', 'g', 'h', 'i', 'j'];
const BB_TOP_ROW_Y0 = BB_RECT.y + 62;
const BB_BOT_ROW_Y0 = BB_RECT.y + 148;
const BB_ROW_PITCH = 12;
const BB_BOT_POS_Y = BB_RECT.y + 226;
const BB_BOT_NEG_Y = BB_RECT.y + 239;

// Default positions & pin offsets of draggable external hardware modules
const DEFAULT_MODULE_POSITIONS = {
  inmp441:      { x: 260, y: 18 },
  max98357a:    { x: 540, y: 18 },
  speaker_8ohm: { x: 1024, y: 18 },
  psu_5v:       { x: 1024, y: 212 },
  lcd1602_i2c:  { x: 292, y: 486 },
};

const MODULE_DEFS = {
  inmp441: {
    id: 'inmp441',
    title: 'INMP441 I2S Mic',
    w: 244,
    h: 164,
    pins: [
      { id: 'inmp441:SCK', label: 'SCK', dx: 24,  dy: 148, kind: 'sig', desc: 'I2S Serial Bit Clock In (BCLK)' },
      { id: 'inmp441:WS',  label: 'WS',  dx: 63,  dy: 148, kind: 'sig', desc: 'I2S Word Select / LRCLK In' },
      { id: 'inmp441:SD',  label: 'SD',  dx: 102, dy: 148, kind: 'sig', desc: 'I2S Serial Data Out (to FPGA)' },
      { id: 'inmp441:LR',  label: 'L/R', dx: 141, dy: 148, kind: 'sig', desc: 'Channel Select (GND=Left, VDD=Right)' },
      { id: 'inmp441:GND', label: 'GND', dx: 180, dy: 148, kind: 'gnd', desc: 'Ground (0V)' },
      { id: 'inmp441:VDD', label: 'VDD', dx: 219, dy: 148, kind: 'v33', desc: '3.3V Logic Supply' },
    ],
  },
  max98357a: {
    id: 'max98357a',
    title: 'MAX98357A I2S Amp',
    w: 344,
    h: 164,
    pins: [
      { id: 'max98357a:BCLK',  label: 'BCLK', dx: 26,  dy: 148, kind: 'sig',   desc: 'I2S Bit Clock Input' },
      { id: 'max98357a:LRC',   label: 'LRC',  dx: 68,  dy: 148, kind: 'sig',   desc: 'I2S Left/Right Frame Clock' },
      { id: 'max98357a:DIN',   label: 'DIN',  dx: 110, dy: 148, kind: 'sig',   desc: 'I2S Serial Audio Data In' },
      { id: 'max98357a:SD',    label: 'SD',   dx: 152, dy: 148, kind: 'sig',   desc: 'Shutdown / Channel Mode (float or >1.4V)' },
      { id: 'max98357a:GND',   label: 'GND',  dx: 194, dy: 148, kind: 'gnd',   desc: 'Power & Logic Ground (tie to Basys 3 GND)' },
      { id: 'max98357a:VIN',   label: 'VIN',  dx: 236, dy: 148, kind: 'v5',    desc: '5V External Supply In (avoid Pmod 3V3)' },
      { id: 'max98357a:GAIN',  label: 'GAIN', dx: 278, dy: 148, kind: 'sig',   desc: 'Gain Select (float=9dB, GND=12dB, VIN=6dB)' },
      { id: 'max98357a:SPK_P', label: 'SPK+', dx: 326, dy: 64,  kind: 'spk_p', desc: 'Class-D Differential Speaker Out +' },
      { id: 'max98357a:SPK_N', label: 'SPK-', dx: 326, dy: 108, kind: 'spk_n', desc: 'Class-D Differential Speaker Out - (NEVER tie to GND)' },
    ],
  },
  speaker_8ohm: {
    id: 'speaker_8ohm',
    title: 'Speaker 8Ω',
    w: 234,
    h: 168,
    pins: [
      { id: 'speaker_8ohm:POS', label: '+', dx: 20, dy: 64,  kind: 'spk_p', desc: '8Ω Speaker Positive Terminal (to SPK+)' },
      { id: 'speaker_8ohm:NEG', label: '−', dx: 20, dy: 108, kind: 'spk_n', desc: '8Ω Speaker Negative Terminal (to SPK-)' },
    ],
  },
  psu_5v: {
    id: 'psu_5v',
    title: '5V Lab PSU',
    w: 234,
    h: 236,
    pins: [
      { id: 'psu_5v:V5',  label: '+5V', dx: 22, dy: 154, kind: 'v5',  desc: 'Regulated +5.00V Bench Power Output' },
      { id: 'psu_5v:GND', label: 'GND', dx: 22, dy: 198, kind: 'gnd', desc: 'Bench PSU Ground Reference (connect to Common GND)' },
    ],
  },
  lcd1602_i2c: {
    id: 'lcd1602_i2c',
    title: 'LCD1602 I2C',
    w: 472,
    h: 174,
    pins: [
      { id: 'lcd1602_i2c:GND', label: 'GND', dx: 40,  dy: 18, kind: 'gnd', desc: 'LCD Ground (0V)' },
      { id: 'lcd1602_i2c:VCC', label: 'VCC', dx: 82,  dy: 18, kind: 'v33', desc: '3.3V Supply (Pmod 3V3)' },
      { id: 'lcd1602_i2c:SDA', label: 'SDA', dx: 124, dy: 18, kind: 'sig', desc: 'I2C Serial Data (PCF8574 @ 0x27)' },
      { id: 'lcd1602_i2c:SCL', label: 'SCL', dx: 166, dy: 18, kind: 'sig', desc: 'I2C Serial Clock (PCF8574 @ 0x27)' },
    ],
  },
};

const DEVICE_BADGE_LIST = [
  { key: 'inmp441',      label: 'INMP441' },
  { key: 'max98357a',    label: 'MAX98357A' },
  { key: 'speaker_8ohm', label: 'Speaker 8Ω' },
  { key: 'psu_5v',       label: '5V PSU' },
  { key: 'lcd1602_i2c',  label: 'LCD1602 I2C' },
];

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
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    const out = [];
    for (const [k, v] of Object.entries(source)) {
      if (typeof v === 'string' && v.startsWith('#')) {
        out.push({ name: k.charAt(0).toUpperCase() + k.slice(1), hex: v });
      } else if (v && typeof v === 'object' && (v.hex || v.color)) {
        out.push({ name: v.name || v.label || k, hex: v.hex || v.color });
      }
    }
    if (out.length > 0) return out;
  }
  return FALLBACK_WIRE_SWATCHES.slice();
}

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

function railHoleX(index1Based) {
  // 50 holes in 10 groups of 5, with a wider middle gap between groups 5 and 6
  const idx0 = index1Based - 1;
  const g = Math.floor(idx0 / 5);
  const k = idx0 % 5;
  const colPos = 1.6 + g * 6.0 + (g >= 5 ? 1.8 : 0) + k;
  return BB_COL_START_X + colPos * BB_COL_PITCH;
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
    // Ignore quota or private-mode errors
  }
}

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
      gap: 8px;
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
      gap: 8px;
    }

    .vbb-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .vbb-sep {
      width: 1px;
      height: 18px;
      background: var(--vbb-border);
      margin: 0 2px;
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
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 2px solid rgba(15, 23, 42, 0.25);
      cursor: pointer;
      padding: 0;
      transition: transform 0.12s ease, box-shadow 0.12s ease;
    }

    .vbb-swatch:hover {
      transform: scale(1.16);
    }

    .vbb-swatch.is-active {
      border-color: var(--vbb-accent);
      box-shadow: 0 0 0 2px var(--vbb-accent-soft), 0 0 0 1px var(--vbb-panel-bg) inset;
      transform: scale(1.14);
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
      transition: background 0.12s ease, border-color 0.12s ease;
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

    .vbb-btn.is-primary:hover:not(:disabled) {
      filter: brightness(1.08);
      background: var(--vbb-accent);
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

    .vbb-vol-slider {
      width: 68px;
      accent-color: var(--vbb-accent);
      cursor: pointer;
    }

    .vbb-stage-wrap {
      position: relative;
      width: 100%;
      min-height: 430px;
      aspect-ratio: 1280 / 680;
      max-height: 680px;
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

    .vbb-svg.is-panning {
      cursor: grabbing;
    }

    .vbb-wiring-hint {
      position: absolute;
      top: 8px;
      left: 50%;
      transform: translateX(-50%);
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.88);
      color: #f8fafc;
      font-size: 11px;
      font-weight: 500;
      pointer-events: none;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
      opacity: 0;
      transition: opacity 0.14s ease;
      white-space: nowrap;
      z-index: 5;
    }

    .vbb-wiring-hint.is-visible {
      opacity: 1;
    }

    .vbb-tooltip {
      position: absolute;
      pointer-events: none;
      background: var(--vbb-tooltip-bg);
      color: var(--vbb-tooltip-text);
      padding: 5px 9px;
      border-radius: 6px;
      font-size: 11px;
      line-height: 1.35;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
      border: 1px solid rgba(148, 163, 184, 0.28);
      max-width: 280px;
      z-index: 12;
      opacity: 0;
      transform: translate(12px, 12px);
      transition: opacity 0.08s ease;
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

    /* SVG Interactive Elements */
    .vbb-pin-hit {
      cursor: pointer;
    }

    .vbb-bb-hole {
      transition: fill 0.07s ease, stroke 0.07s ease;
    }

    .vbb-bb-hole.is-strip-lit {
      fill: #22c55e !important;
      stroke: #14532d !important;
      stroke-width: 1.25px !important;
      filter: drop-shadow(0 0 3px rgba(34, 197, 94, 0.85));
    }

    .vbb-bb-hole.is-pin-hover,
    .vbb-pin-ring.is-pin-hover {
      stroke: #38bdf8 !important;
      stroke-width: 2.2px !important;
    }

    .vbb-pin-active-ring {
      fill: none;
      stroke: #22c55e;
      stroke-width: 2.4;
      pointer-events: none;
      animation: vbbPulseRing 1s ease-in-out infinite;
    }

    .vbb-draggable {
      cursor: grab;
    }

    .vbb-draggable.is-dragging {
      cursor: grabbing;
      filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.36));
    }

    .vbb-wire-hit {
      fill: none;
      stroke: transparent;
      stroke-width: 14;
      stroke-linecap: round;
      stroke-linejoin: round;
      cursor: pointer;
    }

    .vbb-wire-halo {
      fill: none;
      stroke: #38bdf8;
      stroke-width: 9;
      stroke-linecap: round;
      stroke-linejoin: round;
      opacity: 0.55;
      pointer-events: none;
    }

    .vbb-wire-fault-halo {
      fill: none;
      stroke: #ef4444;
      stroke-width: 8.5;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-dasharray: 8 5;
      pointer-events: none;
      animation: vbbFaultPulse 0.85s linear infinite;
    }

    .vbb-wire-preview {
      fill: none;
      stroke-width: 3.4;
      stroke-dasharray: 7 5;
      stroke-linecap: round;
      stroke-linejoin: round;
      pointer-events: none;
      opacity: 0.92;
    }

    @keyframes vbbFaultPulse {
      0%   { stroke-dashoffset: 0;  opacity: 0.95; }
      50%  { stroke-dashoffset: 13; opacity: 0.45; }
      100% { stroke-dashoffset: 26; opacity: 0.95; }
    }

    @keyframes vbbPulseRing {
      0%, 100% { opacity: 1; }
      50%      { opacity: 0.35; }
    }

    /* Bottom Diagnostics & Device Status Panel */
    .vbb-diag-panel {
      background: var(--vbb-panel-bg);
      border-top: 1px solid var(--vbb-border);
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
    }

    .vbb-diag-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .vbb-device-badges {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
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
      max-height: 118px;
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
      min-width: 38px;
      text-align: center;
      color: var(--vbb-muted);
    }
  `;
  document.head.appendChild(style);
}

/**
 * Computes a smooth SVG path through points [p0, ...waypoints, pN].
 * When no user waypoints exist, adds a subtle Tinkercad jumper-wire arch so
 * connections look natural and stay legible over breadboard strips.
 */
function buildWirePath(p0, waypoints, p1, archSeed = 0) {
  if (!p0 || !p1) return '';
  const pts = Array.isArray(waypoints) && waypoints.length > 0
    ? [p0, ...waypoints, p1]
    : [p0, p1];

  if (pts.length === 2) {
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
    const lift = Math.min(28, Math.max(8, dist * 0.08)) * dir;
    const cx = mx + nx * lift;
    const cy = my + ny * lift;
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }

  // Smooth rounded Tinkercad corners at each bend waypoint
  const parts = [`M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`];
  const cornerR = 11;

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(cornerR, d1 * 0.42, d2 * 0.42);
    if (r < 1.5) {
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

  const last = pts[pts.length - 1];
  parts.push(`L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`);
  return parts.join(' ');
}

function readPmodMask(pmodObj, header) {
  if (!pmodObj) return 0;
  const raw = pmodObj[header] !== undefined ? pmodObj[header] : pmodObj[header.toLowerCase()];
  if (typeof raw === 'number') return raw & 0xff;
  if (Array.isArray(raw) || ArrayBuffer.isView(raw)) {
    let m = 0;
    for (let i = 0; i < 8 && i < raw.length; i++) {
      if (raw[i]) m |= (1 << i);
    }
    return m;
  }
  return 0;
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

export class VirtualBreadboardStudio {
  /**
   * @param {HTMLElement|null} mountEl
   * @param {object} [options]
   * @param {(solution: object) => void} [options.onCircuitChange]
   * @param {(fnOrNull: Function|null) => void} [options.onAttachCycleHook]
   * @param {(header: string, bit: number, val: number) => void} [options.onSetPmodInputBit]
   * @param {(msg: string, level?: string) => void} [options.onLog]
   */
  constructor(mountEl, {
    onCircuitChange = null,
    onAttachCycleHook = null,
    onSetPmodInputBit = null,
    onLog = null,
  } = {}) {
    this.mountEl = mountEl || null;
    this._onCircuitChange = typeof onCircuitChange === 'function' ? onCircuitChange : null;
    this._onAttachCycleHook = typeof onAttachCycleHook === 'function' ? onAttachCycleHook : null;
    this._onSetPmodInputBit = typeof onSetPmodInputBit === 'function' ? onSetPmodInputBit : null;
    this._onLog = typeof onLog === 'function' ? onLog : null;

    this.circuit = new BreadboardCircuit();
    this.runtime = new BreadboardDeviceRuntime(this.circuit);
    this._sim = null;

    this._swatches = normalizeWireSwatches(BB_WIRE_COLORS);
    this._activeColor = this._swatches[0]?.hex || '#ef4444';
    this._selectedWireId = null;
    this._wiring = null; // { from, waypoints: [{x,y}], cursor: {x,y} }
    this._undoStack = [];
    this._psuEnabled = true;

    // ViewBox pan/zoom state
    this._zoom = 1;
    this._vx = 0;
    this._vy = 0;
    this._spaceDown = false;
    this._panning = null; // { startClientX, startClientY, startVx, startVy }
    this._draggingModule = null; // { id, offsetX, offsetY, moved }

    // Audio state
    this._micSource = 'voice_burst';
    this._liveMicStream = null;
    this._liveMicCtx = null;
    this._liveMicProc = null;
    this._spkAudioCtx = null;
    this._spkGainNode = null;
    this._spkVolume = 0.7;
    this._spkMuted = false;

    // Static pin coords & metadata
    this._staticPinCoords = new Map();
    this._pinMeta = new Map();
    this._modulePinOffsets = new Map();
    this._modulePositions = this._loadModulePositions();

    // SVG element registries
    this._dom = null;
    this._bbHoleEls = new Map();
    this._pmodLedEls = new Map();
    this._pinRingEls = new Map();
    this._moduleGroups = new Map();
    this._litStripHoles = [];
    this._hoveredPinEl = null;

    this._boundHandlers = [];
    this._solution = null;
    this._lastTelemetry = null;
    this._lastLcdKey = '';

    // Cycle hook connected to Basys3JitSimulator
    this._cycleHookFn = (pmodOutMasks, setPmodInputBit, cycle) => {
      const setter = typeof setPmodInputBit === 'function'
        ? setPmodInputBit
        : (this._onSetPmodInputBit || ((hdr, bit, val) => this._sim?.setPmodInput?.(hdr, bit, val)));
      this.runtime.onPmodEdge(pmodOutMasks, setter, cycle);
    };

    this._registerPinMetadata();
    this._restoreOrInitCircuit();

    if (this.mountEl && typeof document !== 'undefined') {
      ensureVbbStyles();
      this._buildDom(this.mountEl);
      this._renderAll();
      this._bindGlobalEvents();
    }

    // Attach cycle hook immediately so simulator edges feed breadboard runtime
    this._attachCycleHook();
  }

  /* ------------------------------------------------------------------------ *
   * Public API Contract                                                      *
   * ------------------------------------------------------------------------ */

  attachSimulator(sim) {
    this._sim = sim || null;
    if (this._sim) {
      if (typeof this._sim.setPmodCycleHook === 'function') {
        this._sim.setPmodCycleHook(this._cycleHookFn);
      } else if (typeof this._sim.attachPmodHook === 'function') {
        this._sim.attachPmodHook(this._cycleHookFn);
      }
    }
    this._attachCycleHook();
  }

  ingestSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    const pmod = snapshot.pmod || {};

    // Update live Basys 3 Pmod pin LEDs (JA, JB, JC)
    if (this._dom) {
      for (const hdr of ['JA', 'JB', 'JC']) {
        const mask = readPmodMask(pmod, hdr);
        for (let b = 0; b < 8; b++) {
          const ledEl = this._pmodLedEls.get(`${hdr}:${b}`);
          if (!ledEl) continue;
          const isHigh = ((mask >>> b) & 1) === 1;
          ledEl.setAttribute('fill', isHigh ? '#22c55e' : '#1e293b');
          ledEl.setAttribute('opacity', isHigh ? '1' : '0.45');
        }
      }
    }

    // Pull live runtime telemetry (LCD1602, INMP441 VU, MAX98357A scope, speaker level, PSU mA)
    const tel = typeof this.runtime.getTelemetry === 'function'
      ? (this.runtime.getTelemetry() || {})
      : {};
    this._lastTelemetry = tel;
    this._updateLiveHardwareVisuals(tel);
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

    this._syncPsuStateFromCircuit();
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

  getCircuitState() {
    this._solution = this.circuit.solve();
    return this._solution;
  }

  destroy() {
    if (this._onAttachCycleHook) {
      this._onAttachCycleHook(null);
    }
    if (this._sim && typeof this._sim.setPmodCycleHook === 'function') {
      try {
        this._sim.setPmodCycleHook(null);
      } catch {
        // Ignore
      }
    }
    this._stopLiveMic();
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
      this.mountEl.innerHTML = '';
    }
    this._dom = null;
    this._bbHoleEls.clear();
    this._pmodLedEls.clear();
    this._pinRingEls.clear();
    this._moduleGroups.clear();
  }

  /* ------------------------------------------------------------------------ *
   * Initialization, Pin Geometry & Persistence                               *
   * ------------------------------------------------------------------------ */

  _loadModulePositions() {
    const pos = {};
    for (const [k, v] of Object.entries(DEFAULT_MODULE_POSITIONS)) {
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
              x: clamp(item.x, 4, VIEW_W - 80),
              y: clamp(item.y, 4, VIEW_H - 60),
            };
          }
        }
      }
    } catch {
      // Ignore corrupt saved layout
    }
    return pos;
  }

  _saveModulePositions() {
    try {
      safeStorageSet(LAYOUT_STORAGE_KEY, JSON.stringify(this._modulePositions));
    } catch {
      // Ignore
    }
  }

  _registerPinMetadata() {
    // 1. Basys 3 Pmod pins (JA, JB, JC)
    for (const blk of PMOD_BLOCKS) {
      const topY = blk.y + 49;
      const botY = blk.y + 89;
      for (let i = 0; i < 6; i++) {
        const px = blk.x + 22 + i * 33;
        const tp = blk.top[i];
        const bp = blk.bottom[i];

        const topId = `${blk.prefix}:${tp.num}`;
        this._staticPinCoords.set(topId, { x: px, y: topY });
        this._pinMeta.set(topId, {
          id: topId,
          title: `${tp.num} (${tp.ball})`,
          desc: tp.kind === 'gnd'
            ? `Basys 3 ${blk.title} Ground (0V)`
            : (tp.kind === 'v33'
              ? `Basys 3 ${blk.title} 3.3V Regulated Rail (Low-Current Logic Only)`
              : `Basys 3 ${blk.title}[${tp.bit}] — Artix-7 Pin ${tp.ball}`),
          isBreadboard: false,
        });

        const botId = `${blk.prefix}:${bp.num}`;
        this._staticPinCoords.set(botId, { x: px, y: botY });
        this._pinMeta.set(botId, {
          id: botId,
          title: `${bp.num} (${bp.ball})`,
          desc: bp.kind === 'gnd'
            ? `Basys 3 ${blk.title} Ground (0V)`
            : (bp.kind === 'v33'
              ? `Basys 3 ${blk.title} 3.3V Regulated Rail (Low-Current Logic Only)`
              : `Basys 3 ${blk.title}[${bp.bit}] — Artix-7 Pin ${bp.ball}`),
          isBreadboard: false,
        });
      }
    }

    // 2. 830-Point Breadboard power rail holes
    for (let i = 1; i <= 50; i++) {
      const x = railHoleX(i);
      const rails = [
        { id: `bb:top_pos_${i}`, y: BB_TOP_POS_Y, title: `Top + Rail #${i}`, desc: '830-pt Breadboard Top Positive (+) Power Bus' },
        { id: `bb:top_neg_${i}`, y: BB_TOP_NEG_Y, title: `Top − Rail #${i}`, desc: '830-pt Breadboard Top Negative (−) Ground Bus' },
        { id: `bb:bot_pos_${i}`, y: BB_BOT_POS_Y, title: `Bottom + Rail #${i}`, desc: '830-pt Breadboard Bottom Positive (+) Power Bus' },
        { id: `bb:bot_neg_${i}`, y: BB_BOT_NEG_Y, title: `Bottom − Rail #${i}`, desc: '830-pt Breadboard Bottom Negative (−) Ground Bus' },
      ];
      for (const r of rails) {
        this._staticPinCoords.set(r.id, { x, y: r.y });
        this._pinMeta.set(r.id, { id: r.id, title: r.title, desc: r.desc, isBreadboard: true });
      }
    }

    // 3. 830-Point Breadboard terminal strips (cols 1..63, rows a..e & f..j)
    for (let col = 1; col <= 63; col++) {
      const x = BB_COL_START_X + (col - 1) * BB_COL_PITCH;
      for (let r = 0; r < BB_TOP_ROWS.length; r++) {
        const row = BB_TOP_ROWS[r];
        const id = `bb:c${col}_${row}`;
        this._staticPinCoords.set(id, { x, y: BB_TOP_ROW_Y0 + r * BB_ROW_PITCH });
        this._pinMeta.set(id, {
          id,
          title: `Breadboard ${col}${row.toUpperCase()}`,
          desc: `Column ${col} Top Strip (rows a–e electrically joined)`,
          isBreadboard: true,
        });
      }
      for (let r = 0; r < BB_BOT_ROWS.length; r++) {
        const row = BB_BOT_ROWS[r];
        const id = `bb:c${col}_${row}`;
        this._staticPinCoords.set(id, { x, y: BB_BOT_ROW_Y0 + r * BB_ROW_PITCH });
        this._pinMeta.set(id, {
          id,
          title: `Breadboard ${col}${row.toUpperCase()}`,
          desc: `Column ${col} Bottom Strip (rows f–j electrically joined)`,
          isBreadboard: true,
        });
      }
    }

    // 4. External draggable module pins
    for (const def of Object.values(MODULE_DEFS)) {
      const extComp = BB_COMPONENTS?.[def.id];
      for (const p of def.pins) {
        this._modulePinOffsets.set(p.id, { modId: def.id, dx: p.dx, dy: p.dy });
        const engineDesc = extComp?.pins?.[p.label]?.description || extComp?.pins?.[p.id.split(':')[1]]?.description;
        this._pinMeta.set(p.id, {
          id: p.id,
          title: `${def.title} · ${p.label}`,
          desc: engineDesc || p.desc,
          isBreadboard: false,
        });
      }
    }
  }

  _getPinPosition(pinId) {
    const modRef = this._modulePinOffsets.get(pinId);
    if (modRef) {
      const pos = this._modulePositions[modRef.modId];
      if (pos) return { x: pos.x + modRef.dx, y: pos.y + modRef.dy };
    }
    return this._staticPinCoords.get(pinId) || null;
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
    this._syncPsuStateFromCircuit();
    this._solution = this.circuit.solve();
    this.runtime.refreshCircuit();
  }

  _syncPsuStateFromCircuit() {
    try {
      const ser = this.circuit.serialize?.();
      if (ser && typeof ser.psuEnabled === 'boolean') {
        this._psuEnabled = ser.psuEnabled;
      } else if (typeof this.circuit.psuEnabled === 'boolean') {
        this._psuEnabled = this.circuit.psuEnabled;
      }
    } catch {
      // Keep default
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

  _pushUndoSnapshot() {
    try {
      const snap = JSON.parse(JSON.stringify(this.circuit.serialize()));
      this._undoStack.push(snap);
      if (this._undoStack.length > MAX_UNDO) this._undoStack.shift();
    } catch {
      // Ignore
    }
  }

  _undo() {
    if (this._undoStack.length === 0) return;
    const prev = this._undoStack.pop();
    this._selectedWireId = null;
    this._cancelWiring();
    this.circuit.deserialize(prev);
    this._syncPsuStateFromCircuit();
    this._onCircuitMutated('Undid last breadboard change');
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
   * DOM & SVG Workbench Construction                                         *
   * ------------------------------------------------------------------------ */

  _buildDom(mountEl) {
    mountEl.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'vbb-studio';

    // ---- Row 1: Top Tinkercad Toolbar ----
    const topBar = document.createElement('div');
    topBar.className = 'vbb-toolbar';

    // Wire color swatches
    const colorGroup = document.createElement('div');
    colorGroup.className = 'vbb-group';
    const colorLbl = document.createElement('span');
    colorLbl.className = 'vbb-label';
    colorLbl.textContent = 'Wire:';
    const swatchWrap = document.createElement('div');
    swatchWrap.className = 'vbb-swatches';
    const swatchBtns = [];

    for (const sw of this._swatches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vbb-swatch${sw.hex === this._activeColor ? ' is-active' : ''}`;
      btn.style.background = sw.hex;
      btn.title = `Wire Color: ${sw.name} (${sw.hex})`;
      btn.addEventListener('click', () => {
        this._setActiveColor(sw.hex);
      });
      swatchWrap.appendChild(btn);
      swatchBtns.push({ hex: sw.hex, btn });
    }
    colorGroup.append(colorLbl, swatchWrap);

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
    btnApplyPreset.addEventListener('click', () => {
      this.applyPreset(presetSelect.value);
    });

    const btnClearWires = document.createElement('button');
    btnClearWires.type = 'button';
    btnClearWires.className = 'vbb-btn';
    btnClearWires.textContent = 'Clear Wires';
    btnClearWires.addEventListener('click', () => this.clearWires());

    const btnUndo = document.createElement('button');
    btnUndo.type = 'button';
    btnUndo.className = 'vbb-btn';
    btnUndo.textContent = 'Undo';
    btnUndo.title = 'Undo last wiring action (Ctrl+Z)';
    btnUndo.addEventListener('click', () => this._undo());

    const btnDeleteWire = document.createElement('button');
    btnDeleteWire.type = 'button';
    btnDeleteWire.className = 'vbb-btn is-danger';
    btnDeleteWire.textContent = 'Delete Wire';
    btnDeleteWire.disabled = true;
    btnDeleteWire.title = 'Delete selected wire (Del / Backspace)';
    btnDeleteWire.addEventListener('click', () => this._deleteSelectedWire());

    editGroup.append(presetSelect, btnApplyPreset, btnClearWires, btnUndo, btnDeleteWire);

    // Zoom controls
    const zoomGroup = document.createElement('div');
    zoomGroup.className = 'vbb-group';

    const btnZoomOut = document.createElement('button');
    btnZoomOut.type = 'button';
    btnZoomOut.className = 'vbb-btn';
    btnZoomOut.textContent = 'Zoom -';
    btnZoomOut.addEventListener('click', () => this._zoomBy(1 / 1.2));

    const zoomReadout = document.createElement('span');
    zoomReadout.className = 'vbb-zoom-readout';
    zoomReadout.textContent = '100%';

    const btnZoomIn = document.createElement('button');
    btnZoomIn.type = 'button';
    btnZoomIn.className = 'vbb-btn';
    btnZoomIn.textContent = 'Zoom +';
    btnZoomIn.addEventListener('click', () => this._zoomBy(1.2));

    const btnFit = document.createElement('button');
    btnFit.type = 'button';
    btnFit.className = 'vbb-btn';
    btnFit.textContent = 'Fit';
    btnFit.title = 'Reset zoom & pan to fit workbench';
    btnFit.addEventListener('click', () => this._resetView());

    zoomGroup.append(btnZoomOut, zoomReadout, btnZoomIn, btnFit);

    topBar.append(colorGroup, editGroup, zoomGroup);

    // ---- Row 2: Audio & 5V Lab PSU Controls ----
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
    micSelect.addEventListener('change', () => {
      this._handleMicSourceChange(micSelect.value);
    });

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

    micGroup.append(micLbl, micSelect, btnLoadAudio, audioFileInput);

    // Speaker controls
    const spkGroup = document.createElement('div');
    spkGroup.className = 'vbb-group';
    const spkLbl = document.createElement('span');
    spkLbl.className = 'vbb-label';
    spkLbl.textContent = 'Speaker:';

    const btnPlaySpk = document.createElement('button');
    btnPlaySpk.type = 'button';
    btnPlaySpk.className = 'vbb-btn';
    btnPlaySpk.textContent = 'Play Speaker Audio';
    btnPlaySpk.title = 'Play decoded I2S PCM audio captured from MAX98357A + 8Ω Speaker';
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
      if (this._spkGainNode && !this._spkMuted) {
        this._spkGainNode.gain.value = this._spkVolume;
      }
    });

    const btnMute = document.createElement('button');
    btnMute.type = 'button';
    btnMute.className = 'vbb-btn';
    btnMute.textContent = 'Mute';
    btnMute.addEventListener('click', () => {
      this._spkMuted = !this._spkMuted;
      btnMute.textContent = this._spkMuted ? 'Unmute' : 'Mute';
      btnMute.classList.toggle('is-off', this._spkMuted);
      if (this._spkGainNode) {
        this._spkGainNode.gain.value = this._spkMuted ? 0 : this._spkVolume;
      }
    });

    spkGroup.append(spkLbl, btnPlaySpk, volSlider, btnMute);

    // 5V Lab PSU controls
    const psuGroup = document.createElement('div');
    psuGroup.className = 'vbb-group';

    const btnPsuToggle = document.createElement('button');
    btnPsuToggle.type = 'button';
    btnPsuToggle.className = 'vbb-btn is-on';
    btnPsuToggle.textContent = '5V PSU: ON';
    btnPsuToggle.addEventListener('click', () => {
      this._togglePsu();
    });

    const psuCurrentBadge = document.createElement('span');
    psuCurrentBadge.className = 'vbb-pill';
    psuCurrentBadge.textContent = '0 mA';

    psuGroup.append(btnPsuToggle, psuCurrentBadge);

    subBar.append(micGroup, spkGroup, psuGroup);

    // ---- Center: Interactive SVG Tinkercad Workbench ----
    const stageWrap = document.createElement('div');
    stageWrap.className = 'vbb-stage-wrap';

    const wiringHint = document.createElement('div');
    wiringHint.className = 'vbb-wiring-hint';
    wiringHint.textContent = '';

    const tooltip = document.createElement('div');
    tooltip.className = 'vbb-tooltip';

    const svg = svgEl('svg', {
      class: 'vbb-svg',
      viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
      preserveAspectRatio: 'xMidYMid meet',
    });

    // Defs (shadows & gradients)
    const defs = svgEl('defs');
    defs.innerHTML = `
      <filter id="vbb-drop-shadow" x="-12%" y="-12%" width="128%" height="128%">
        <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#000000" flood-opacity="0.28"/>
      </filter>
      <linearGradient id="vbb-bb-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fbfaf5"/>
        <stop offset="100%" stop-color="#ece9df"/>
      </linearGradient>
      <linearGradient id="vbb-pmod-pcb" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0d3b66"/>
        <stop offset="100%" stop-color="#092442"/>
      </linearGradient>
      <linearGradient id="vbb-purple-pcb" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#5b21b6"/>
        <stop offset="100%" stop-color="#3b0764"/>
      </linearGradient>
      <linearGradient id="vbb-psu-body" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#273244"/>
        <stop offset="100%" stop-color="#171e2b"/>
      </linearGradient>
      <linearGradient id="vbb-lcd-pcb" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#15803d"/>
        <stop offset="100%" stop-color="#14532d"/>
      </linearGradient>
      <radialGradient id="vbb-spk-cone" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#334155"/>
        <stop offset="45%" stop-color="#1e293b"/>
        <stop offset="85%" stop-color="#0f172a"/>
        <stop offset="100%" stop-color="#334155"/>
      </radialGradient>
    `;
    svg.appendChild(defs);

    const staticLayer = svgEl('g', { class: 'vbb-layer-static' });
    const modulesLayer = svgEl('g', { class: 'vbb-layer-modules' });
    const wiresLayer = svgEl('g', { class: 'vbb-layer-wires' });
    const overlayLayer = svgEl('g', { class: 'vbb-layer-overlay' });

    svg.append(staticLayer, modulesLayer, wiresLayer, overlayLayer);

    // Build static Basys 3 Pmod headers + 830-point breadboard
    this._buildPmodHeadersSvg(staticLayer);
    this._buildBreadboardSvg(staticLayer);

    // Build draggable external modules
    const modLiveRefs = {
      inmp441:      this._buildInmp441Svg(modulesLayer),
      max98357a:    this._buildMax98357aSvg(modulesLayer),
      speaker_8ohm: this._buildSpeakerSvg(modulesLayer),
      psu_5v:       this._buildPsuSvg(modulesLayer),
      lcd1602_i2c:  this._buildLcd1602Svg(modulesLayer),
    };

    // Active wiring preview elements
    const previewPath = svgEl('path', { class: 'vbb-wire-preview', d: '', visibility: 'hidden' });
    const previewNodesGroup = svgEl('g', { class: 'vbb-preview-nodes' });
    const activePinRing = svgEl('circle', { class: 'vbb-pin-active-ring', r: '9', cx: '0', cy: '0', visibility: 'hidden' });
    overlayLayer.append(previewPath, previewNodesGroup, activePinRing);

    this._bindSvgEvents(svg, stageWrap);

    stageWrap.append(svg, wiringHint, tooltip);

    // ---- Bottom: Live Wiring Diagnostics & Device Status Panel ----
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

    root.append(topBar, subBar, stageWrap, diagPanel);
    mountEl.appendChild(root);

    this._dom = {
      root,
      swatchBtns,
      presetSelect,
      btnUndo,
      btnDeleteWire,
      zoomReadout,
      micSelect,
      btnPlaySpk,
      volSlider,
      btnMute,
      btnPsuToggle,
      psuCurrentBadge,
      stageWrap,
      svg,
      wiresLayer,
      previewPath,
      previewNodesGroup,
      activePinRing,
      wiringHint,
      tooltip,
      modLiveRefs,
      deviceBadgeEls,
      wireCountPill,
      diagList,
    };
  }

  /* ------------------------------------------------------------------------ *
   * SVG Components: Basys 3 Pmods, 830-pt Breadboard, 5 External Modules     *
   * ------------------------------------------------------------------------ */

  _buildPmodHeadersSvg(layer) {
    // Left dock title plate
    const banner = svgEl('g');
    banner.appendChild(svgEl('rect', {
      x: 16, y: 14, width: 210, height: 22, rx: 5,
      fill: '#0f172a', stroke: '#334155', 'stroke-width': 1,
    }));
    const bTxt = svgEl('text', {
      x: 121, y: 29, 'text-anchor': 'middle',
      fill: '#e2e8f0', 'font-size': 10.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace', 'letter-spacing': '0.06em',
    });
    bTxt.textContent = 'BASYS 3 PMOD BREAKOUT';
    banner.appendChild(bTxt);
    layer.appendChild(banner);

    for (const blk of PMOD_BLOCKS) {
      const g = svgEl('g', { filter: 'url(#vbb-drop-shadow)' });
      g.appendChild(svgEl('rect', {
        x: blk.x, y: blk.y, width: blk.w, height: blk.h, rx: 8,
        fill: 'url(#vbb-pmod-pcb)', stroke: '#38bdf8', 'stroke-opacity': 0.35, 'stroke-width': 1.2,
      }));

      // Mounting holes
      for (const [mx, my] of [[blk.x + 8, blk.y + 8], [blk.x + blk.w - 8, blk.y + 8]]) {
        g.appendChild(svgEl('circle', { cx: mx, cy: my, r: 3, fill: '#020617', stroke: '#d97706', 'stroke-width': 1 }));
      }

      // Silkscreen title
      const title = svgEl('text', {
        x: blk.x + 18, y: blk.y + 16, fill: '#f8fafc',
        'font-size': 11, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
      });
      title.textContent = blk.title;
      g.appendChild(title);

      const sub = svgEl('text', {
        x: blk.x + blk.w - 16, y: blk.y + 16, 'text-anchor': 'end', fill: '#7dd3fc',
        'font-size': 8.5, 'font-family': 'Segoe UI, system-ui, sans-serif',
      });
      sub.textContent = blk.subtitle;
      g.appendChild(sub);

      // Black 2x6 shrouded header housing
      g.appendChild(svgEl('rect', {
        x: blk.x + 7, y: blk.y + 35, width: blk.w - 14, height: 68, rx: 4,
        fill: '#0f172a', stroke: '#475569', 'stroke-width': 1,
      }));

      const renderPinRow = (pins, py, labelY, ballY, ledY) => {
        for (let i = 0; i < pins.length; i++) {
          const p = pins[i];
          const px = blk.x + 22 + i * 33;
          const pinId = `${blk.prefix}:${p.num}`;

          // Label (JA1..JA12)
          const l1 = svgEl('text', {
            x: px, y: labelY, 'text-anchor': 'middle',
            fill: p.kind === 'v33' ? '#fca5a5' : (p.kind === 'gnd' ? '#94a3b8' : '#e2e8f0'),
            'font-size': 8.5, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
          });
          l1.textContent = p.num;
          g.appendChild(l1);

          // FPGA ball / rail label
          const l2 = svgEl('text', {
            x: px, y: ballY, 'text-anchor': 'middle',
            fill: p.kind === 'v33' ? '#ef4444' : (p.kind === 'gnd' ? '#cbd5e1' : '#38bdf8'),
            'font-size': 7.5, 'font-family': 'ui-monospace, Consolas, monospace',
          });
          l2.textContent = p.ball;
          g.appendChild(l2);

          // Live FPGA logic LED for signal pins
          if (p.bit !== null) {
            const led = svgEl('circle', {
              cx: px + 10, cy: ledY, r: 2.6,
              fill: '#1e293b', opacity: 0.45, stroke: '#0f172a', 'stroke-width': 0.7,
            });
            g.appendChild(led);
            this._pmodLedEls.set(`${blk.key}:${p.bit}`, led);
          }

          // Socket ring (color-coded GND black, 3V3 red/orange, IO gold)
          const ringColor = p.kind === 'gnd' ? '#64748b' : (p.kind === 'v33' ? '#ef4444' : '#eab308');
          const ring = svgEl('circle', {
            cx: px, cy: py, r: 6.2,
            fill: p.kind === 'gnd' ? '#1e293b' : (p.kind === 'v33' ? '#7f1d1d' : '#1e293b'),
            stroke: ringColor, 'stroke-width': 2.2,
            class: 'vbb-pin-ring vbb-pin-hit',
            'data-pin-id': pinId,
          });
          const hole = svgEl('circle', {
            cx: px, cy: py, r: 2.7, fill: '#020617',
            'pointer-events': 'none',
          });
          g.append(ring, hole);
          this._pinRingEls.set(pinId, ring);
        }
      };

      renderPinRow(blk.top,    blk.y + 49, blk.y + 30, blk.y + 66, blk.y + 41);
      renderPinRow(blk.bottom, blk.y + 89, blk.y + 114, blk.y + 77, blk.y + 97);

      layer.appendChild(g);
    }

    // Compact quick-wiring tip card below JC
    const tip = svgEl('g');
    tip.appendChild(svgEl('rect', {
      x: 16, y: 468, width: 210, height: 190, rx: 8,
      fill: '#0f172a', 'fill-opacity': 0.88, stroke: '#334155', 'stroke-width': 1,
    }));
    const lines = [
      { t: 'WORKBENCH CONTROLS', c: '#38bdf8', b: 700, y: 490 },
      { t: '• Click pin A → pin B to wire', c: '#e2e8f0', b: 400, y: 512 },
      { t: '• Click empty canvas = bend', c: '#e2e8f0', b: 400, y: 530 },
      { t: '• Hover hole = highlight strip', c: '#4ade80', b: 500, y: 548 },
      { t: '• Drag any module to move', c: '#e2e8f0', b: 400, y: 566 },
      { t: '• Click wire + swatch = recolor', c: '#e2e8f0', b: 400, y: 584 },
      { t: '• Right-click / Del = delete', c: '#fca5a5', b: 400, y: 602 },
      { t: '• Wheel = zoom · Drag = pan', c: '#94a3b8', b: 400, y: 622 },
      { t: 'SAFETY: MAX98357A → 5V PSU!', c: '#fbbf24', b: 700, y: 644 },
    ];
    for (const ln of lines) {
      const txt = svgEl('text', {
        x: 26, y: ln.y, fill: ln.c, 'font-size': 10, 'font-weight': ln.b,
        'font-family': 'Segoe UI, system-ui, sans-serif',
      });
      txt.textContent = ln.t;
      tip.appendChild(txt);
    }
    layer.appendChild(tip);
  }

  _buildBreadboardSvg(layer) {
    const g = svgEl('g', { filter: 'url(#vbb-drop-shadow)' });
    const { x, y, w, h } = BB_RECT;

    // Ivory MB-102 Breadboard body
    g.appendChild(svgEl('rect', {
      x, y, width: w, height: h, rx: 10,
      fill: 'url(#vbb-bb-body)', stroke: '#b8b3a6', 'stroke-width': 1.6,
    }));

    // Subtle inner rail divider lines
    g.appendChild(svgEl('line', { x1: x + 12, y1: y + 46, x2: x + w - 12, y2: y + 46, stroke: '#d6d2c7', 'stroke-width': 1.2 }));
    g.appendChild(svgEl('line', { x1: x + 12, y1: y + 214, x2: x + w - 12, y2: y + 214, stroke: '#d6d2c7', 'stroke-width': 1.2 }));

    // Top & Bottom red (+) and blue (-) power stripes
    const stripes = [
      { sy: y + 11, color: '#ef4444', sym: '+', symY: y + 23 },
      { sy: y + 41, color: '#2563eb', sym: '−', symY: y + 36 },
      { sy: y + 218, color: '#ef4444', sym: '+', symY: y + 229 },
      { sy: y + 247, color: '#2563eb', sym: '−', symY: y + 242 },
    ];
    for (const st of stripes) {
      g.appendChild(svgEl('line', {
        x1: x + 36, y1: st.sy, x2: x + w - 36, y2: st.sy,
        stroke: st.color, 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0.85,
      }));
      for (const sx of [x + 17, x + w - 17]) {
        const t = svgEl('text', {
          x: sx, y: st.symY, 'text-anchor': 'middle', fill: st.color,
          'font-size': 12, 'font-weight': 800, 'font-family': 'ui-monospace, Consolas, monospace',
        });
        t.textContent = st.sym;
        g.appendChild(t);
      }
    }

    // Center IC DIP Ravine
    g.appendChild(svgEl('rect', {
      x: x + 16, y: y + 122, width: w - 32, height: 15, rx: 3,
      fill: '#dcd8cb', stroke: '#c5c0b2', 'stroke-width': 1,
    }));
    const bbBrand = svgEl('text', {
      x: x + w * 0.5, y: y + 132.5, 'text-anchor': 'middle', fill: '#78716c',
      'font-size': 8.5, 'font-weight': 700, 'letter-spacing': '0.16em',
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    bbBrand.textContent = 'MB-102 · 830-POINT SOLDERLESS BREADBOARD';
    g.appendChild(bbBrand);

    // Row letters (a..e and f..j) on left and right margins
    for (let r = 0; r < BB_TOP_ROWS.length; r++) {
      const ry = BB_TOP_ROW_Y0 + r * BB_ROW_PITCH + 3;
      for (const lx of [x + 15, x + w - 15]) {
        const t = svgEl('text', {
          x: lx, y: ry, 'text-anchor': 'middle', fill: '#57534e',
          'font-size': 8.5, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
        });
        t.textContent = BB_TOP_ROWS[r];
        g.appendChild(t);
      }
    }
    for (let r = 0; r < BB_BOT_ROWS.length; r++) {
      const ry = BB_BOT_ROW_Y0 + r * BB_ROW_PITCH + 3;
      for (const lx of [x + 15, x + w - 15]) {
        const t = svgEl('text', {
          x: lx, y: ry, 'text-anchor': 'middle', fill: '#57534e',
          'font-size': 8.5, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
        });
        t.textContent = BB_BOT_ROWS[r];
        g.appendChild(t);
      }
    }

    // Column numbers (1, 5, 10, ..., 60)
    for (let col = 1; col <= 63; col++) {
      if (col === 1 || col % 5 === 0) {
        const cx = BB_COL_START_X + (col - 1) * BB_COL_PITCH;
        for (const ny of [y + 55, y + 209]) {
          const t = svgEl('text', {
            x: cx, y: ny, 'text-anchor': 'middle', fill: '#57534e',
            'font-size': 7.5, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
          });
          t.textContent = String(col);
          g.appendChild(t);
        }
      }
    }

    // Create all 830 interactive breadboard socket holes
    const addHole = (pinId, hx, hy) => {
      const hole = svgEl('rect', {
        x: (hx - 3.3).toFixed(1),
        y: (hy - 3.3).toFixed(1),
        width: 6.6,
        height: 6.6,
        rx: 1.3,
        fill: '#292524',
        stroke: '#a8a29e',
        'stroke-width': 0.85,
        class: 'vbb-bb-hole vbb-pin-hit',
        'data-pin-id': pinId,
      });
      g.appendChild(hole);
      this._bbHoleEls.set(pinId, hole);
    };

    // Power rail holes (200)
    for (let i = 1; i <= 50; i++) {
      const hx = railHoleX(i);
      addHole(`bb:top_pos_${i}`, hx, BB_TOP_POS_Y);
      addHole(`bb:top_neg_${i}`, hx, BB_TOP_NEG_Y);
      addHole(`bb:bot_pos_${i}`, hx, BB_BOT_POS_Y);
      addHole(`bb:bot_neg_${i}`, hx, BB_BOT_NEG_Y);
    }

    // Terminal strip holes (630)
    for (let col = 1; col <= 63; col++) {
      const hx = BB_COL_START_X + (col - 1) * BB_COL_PITCH;
      for (let r = 0; r < BB_TOP_ROWS.length; r++) {
        addHole(`bb:c${col}_${BB_TOP_ROWS[r]}`, hx, BB_TOP_ROW_Y0 + r * BB_ROW_PITCH);
      }
      for (let r = 0; r < BB_BOT_ROWS.length; r++) {
        addHole(`bb:c${col}_${BB_BOT_ROWS[r]}`, hx, BB_BOT_ROW_Y0 + r * BB_ROW_PITCH);
      }
    }

    layer.appendChild(g);
  }

  _createModuleShell(layer, modId) {
    const pos = this._modulePositions[modId];
    const g = svgEl('g', {
      class: 'vbb-draggable',
      'data-module-id': modId,
      transform: `translate(${pos.x}, ${pos.y})`,
      filter: 'url(#vbb-drop-shadow)',
    });
    layer.appendChild(g);
    this._moduleGroups.set(modId, g);
    return g;
  }

  _appendModulePin(g, pin, labelPos = 'above') {
    const ringColor = pin.kind === 'gnd' ? '#64748b'
      : (pin.kind === 'v5' ? '#ef4444'
      : (pin.kind === 'v33' ? '#f97316'
      : (pin.kind === 'spk_p' ? '#ef4444'
      : (pin.kind === 'spk_n' ? '#334155' : '#eab308'))));

    const fillCol = pin.kind === 'v5' ? '#7f1d1d'
      : (pin.kind === 'v33' ? '#7c2d12'
      : (pin.kind === 'spk_p' ? '#991b1b' : '#0f172a'));

    const ring = svgEl('circle', {
      cx: pin.dx, cy: pin.dy, r: 6.4,
      fill: fillCol, stroke: ringColor, 'stroke-width': 2.2,
      class: 'vbb-pin-ring vbb-pin-hit',
      'data-pin-id': pin.id,
    });
    const core = svgEl('circle', {
      cx: pin.dx, cy: pin.dy, r: 2.6, fill: '#020617', 'pointer-events': 'none',
    });

    let lx = pin.dx;
    let ly = pin.dy - 11;
    let anchor = 'middle';
    if (labelPos === 'below') {
      ly = pin.dy + 17;
    } else if (labelPos === 'left') {
      lx = pin.dx - 11;
      ly = pin.dy + 3.5;
      anchor = 'end';
    } else if (labelPos === 'right') {
      lx = pin.dx + 11;
      ly = pin.dy + 3.5;
      anchor = 'start';
    }

    const lbl = svgEl('text', {
      x: lx, y: ly, 'text-anchor': anchor,
      fill: '#f8fafc', 'font-size': 8.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace', 'pointer-events': 'none',
    });
    lbl.textContent = pin.label;

    g.append(ring, core, lbl);
    this._pinRingEls.set(pin.id, ring);
  }

  _buildInmp441Svg(layer) {
    const def = MODULE_DEFS.inmp441;
    const g = this._createModuleShell(layer, def.id);

    // Purple breakout PCB
    g.appendChild(svgEl('rect', {
      x: 0, y: 0, width: def.w, height: def.h, rx: 10,
      fill: 'url(#vbb-purple-pcb)', stroke: '#a855f7', 'stroke-opacity': 0.55, 'stroke-width': 1.4,
    }));

    // Header text + status LED
    const title = svgEl('text', {
      x: 14, y: 20, fill: '#f8fafc', 'font-size': 11.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    title.textContent = 'INMP441 I2S MIC';
    g.appendChild(title);

    const sub = svgEl('text', {
      x: 14, y: 33, fill: '#d8b4fe', 'font-size': 8.5,
      'font-family': 'Segoe UI, system-ui, sans-serif',
    });
    sub.textContent = 'Omnidirectional MEMS · 3.3V';
    g.appendChild(sub);

    const statusDot = svgEl('circle', {
      cx: def.w - 16, cy: 17, r: 5, fill: '#64748b', stroke: '#0f172a', 'stroke-width': 1.2,
    });
    g.appendChild(statusDot);

    // Gold circular MEMS microphone aperture
    g.appendChild(svgEl('circle', { cx: 56, cy: 82, r: 28, fill: '#d97706', stroke: '#fde047', 'stroke-width': 2 }));
    g.appendChild(svgEl('circle', { cx: 56, cy: 82, r: 21, fill: '#eab308', stroke: '#92400e', 'stroke-width': 1 }));
    g.appendChild(svgEl('circle', { cx: 56, cy: 82, r: 6.5, fill: '#1c1917', stroke: '#78350f', 'stroke-width': 1.2 }));

    // Live VU meter widget
    const vuLbl = svgEl('text', {
      x: 100, y: 66, fill: '#e9d5ff', 'font-size': 8.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    vuLbl.textContent = 'LIVE MIC VU';
    g.appendChild(vuLbl);

    g.appendChild(svgEl('rect', {
      x: 100, y: 74, width: 126, height: 14, rx: 4,
      fill: '#0f172a', stroke: '#6b21a8', 'stroke-width': 1,
    }));
    const vuBar = svgEl('rect', {
      x: 102, y: 76, width: 4, height: 10, rx: 2.5, fill: '#22c55e',
    });
    g.appendChild(vuBar);

    const vuText = svgEl('text', {
      x: 100, y: 104, fill: '#cbd5e1', 'font-size': 8.5,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    vuText.textContent = 'Source: Voice Burst';
    g.appendChild(vuText);

    // 6 bottom header pins
    for (const p of def.pins) {
      this._appendModulePin(g, p, 'above');
    }

    return { statusDot, vuBar, vuText };
  }

  _buildMax98357aSvg(layer) {
    const def = MODULE_DEFS.max98357a;
    const g = this._createModuleShell(layer, def.id);

    // Purple breakout PCB
    g.appendChild(svgEl('rect', {
      x: 0, y: 0, width: def.w, height: def.h, rx: 10,
      fill: 'url(#vbb-purple-pcb)', stroke: '#c084fc', 'stroke-opacity': 0.5, 'stroke-width': 1.4,
    }));

    const title = svgEl('text', {
      x: 14, y: 20, fill: '#f8fafc', 'font-size': 11.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    title.textContent = 'MAX98357A I2S AMP';
    g.appendChild(title);

    const sub = svgEl('text', {
      x: 14, y: 33, fill: '#f5d0fe', 'font-size': 8.5,
      'font-family': 'Segoe UI, system-ui, sans-serif',
    });
    sub.textContent = '3.2W Class-D Mono · 5V External VIN';
    g.appendChild(sub);

    const statusDot = svgEl('circle', {
      cx: def.w - 42, cy: 17, r: 5, fill: '#64748b', stroke: '#0f172a', 'stroke-width': 1.2,
    });
    g.appendChild(statusDot);

    // Black QFN IC package
    g.appendChild(svgEl('rect', {
      x: 22, y: 52, width: 58, height: 58, rx: 4,
      fill: '#0f172a', stroke: '#94a3b8', 'stroke-width': 1,
    }));
    g.appendChild(svgEl('circle', { cx: 30, cy: 60, r: 2.2, fill: '#cbd5e1' }));
    const icTxt = svgEl('text', {
      x: 51, y: 84, 'text-anchor': 'middle', fill: '#cbd5e1',
      'font-size': 8, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
    });
    icTxt.textContent = 'MAX98357';
    g.appendChild(icTxt);

    // Live mini speaker oscilloscope screen
    g.appendChild(svgEl('rect', {
      x: 96, y: 48, width: 174, height: 64, rx: 5,
      fill: '#090d16', stroke: '#7e22ce', 'stroke-width': 1.1,
    }));
    g.appendChild(svgEl('line', {
      x1: 98, y1: 80, x2: 268, y2: 80,
      stroke: '#334155', 'stroke-width': 0.8, 'stroke-dasharray': '3 3',
    }));
    const scopePath = svgEl('path', {
      d: 'M 100 80 L 266 80',
      fill: 'none', stroke: '#38bdf8', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    });
    g.appendChild(scopePath);

    const scopeLbl = svgEl('text', {
      x: 102, y: 59, fill: '#94a3b8', 'font-size': 7.5,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    scopeLbl.textContent = 'OUT PCM SCOPE';
    g.appendChild(scopeLbl);

    // Blue 2-pin speaker terminal block on right edge
    g.appendChild(svgEl('rect', {
      x: def.w - 38, y: 44, width: 32, height: 84, rx: 4,
      fill: '#1d4ed8', stroke: '#93c5fd', 'stroke-width': 1.1,
    }));

    // Pins
    for (const p of def.pins) {
      const pos = (p.id.endsWith('SPK_P') || p.id.endsWith('SPK_N')) ? 'left' : 'above';
      this._appendModulePin(g, p, pos);
    }

    return { statusDot, scopePath };
  }

  _buildSpeakerSvg(layer) {
    const def = MODULE_DEFS.speaker_8ohm;
    const g = this._createModuleShell(layer, def.id);

    // Brushed acoustic enclosure
    g.appendChild(svgEl('rect', {
      x: 0, y: 0, width: def.w, height: def.h, rx: 12,
      fill: '#1e293b', stroke: '#64748b', 'stroke-width': 1.4,
    }));

    const title = svgEl('text', {
      x: 16, y: 20, fill: '#f8fafc', 'font-size': 11, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    title.textContent = '8Ω SPEAKER';
    g.appendChild(title);

    const statusDot = svgEl('circle', {
      cx: def.w - 16, cy: 17, r: 5, fill: '#64748b', stroke: '#0f172a', 'stroke-width': 1.2,
    });
    g.appendChild(statusDot);

    // Speaker driver centered at (130, 92)
    const cx = 132;
    const cy = 92;
    g.appendChild(svgEl('circle', { cx, cy, r: 56, fill: '#0f172a', stroke: '#94a3b8', 'stroke-width': 2.5 }));
    g.appendChild(svgEl('circle', { cx, cy, r: 47, fill: 'url(#vbb-spk-cone)', stroke: '#475569', 'stroke-width': 1.2 }));
    g.appendChild(svgEl('circle', { cx, cy, r: 34, fill: 'none', stroke: '#334155', 'stroke-width': 1 }));

    // Animated speaker dust cap
    const coneGroup = svgEl('g', { transform: `translate(${cx}, ${cy}) scale(1)` });
    coneGroup.appendChild(svgEl('circle', { cx: 0, cy: 0, r: 17, fill: '#334155', stroke: '#94a3b8', 'stroke-width': 1.4 }));
    coneGroup.appendChild(svgEl('circle', { cx: -4, cy: -4, r: 5, fill: '#64748b', opacity: 0.45 }));
    g.appendChild(coneGroup);

    // Sound wave arcs (lit when active)
    const waves = svgEl('g', { opacity: 0.12, stroke: '#38bdf8', fill: 'none', 'stroke-width': 2, 'stroke-linecap': 'round' });
    waves.appendChild(svgEl('path', { d: 'M 194 74 A 24 24 0 0 1 194 110' }));
    waves.appendChild(svgEl('path', { d: 'M 204 65 A 36 36 0 0 1 204 119' }));
    waves.appendChild(svgEl('path', { d: 'M 214 56 A 48 48 0 0 1 214 128' }));
    g.appendChild(waves);

    const specTxt = svgEl('text', {
      x: 16, y: def.h - 10, fill: '#94a3b8', 'font-size': 8.5,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    specTxt.textContent = '8Ω · 3W · Differential Drive';
    g.appendChild(specTxt);

    for (const p of def.pins) {
      this._appendModulePin(g, p, 'right');
    }

    return { statusDot, coneGroup, waves, cx, cy };
  }

  _buildPsuSvg(layer) {
    const def = MODULE_DEFS.psu_5v;
    const g = this._createModuleShell(layer, def.id);

    // Benchtop Lab PSU enclosure
    g.appendChild(svgEl('rect', {
      x: 0, y: 0, width: def.w, height: def.h, rx: 10,
      fill: 'url(#vbb-psu-body)', stroke: '#64748b', 'stroke-width': 1.5,
    }));

    // Top aluminum header strip
    g.appendChild(svgEl('rect', {
      x: 8, y: 8, width: def.w - 16, height: 24, rx: 5,
      fill: '#0f172a', stroke: '#334155', 'stroke-width': 1,
    }));
    const title = svgEl('text', {
      x: 16, y: 24, fill: '#f8fafc', 'font-size': 10.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    title.textContent = 'EXTERNAL 5V LAB PSU';
    g.appendChild(title);

    const statusDot = svgEl('circle', {
      cx: def.w - 18, cy: 20, r: 4.5, fill: '#22c55e', stroke: '#0f172a', 'stroke-width': 1,
    });
    g.appendChild(statusDot);

    // Digital LED meter screen
    g.appendChild(svgEl('rect', {
      x: 14, y: 42, width: def.w - 28, height: 82, rx: 6,
      fill: '#05080f', stroke: '#334155', 'stroke-width': 1.4,
    }));

    const voltText = svgEl('text', {
      x: def.w - 26, y: 76, 'text-anchor': 'end', fill: '#4ade80',
      'font-size': 24, 'font-weight': 800, 'font-family': 'ui-monospace, Consolas, monospace',
    });
    voltText.textContent = '5.00 V';
    g.appendChild(voltText);

    const currText = svgEl('text', {
      x: def.w - 26, y: 108, 'text-anchor': 'end', fill: '#fbbf24',
      'font-size': 18, 'font-weight': 700, 'font-family': 'ui-monospace, Consolas, monospace',
    });
    currText.textContent = '0 mA';
    g.appendChild(currText);

    const cvBadge = svgEl('text', {
      x: 24, y: 62, fill: '#22c55e', 'font-size': 9, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    cvBadge.textContent = 'CV';
    g.appendChild(cvBadge);

    const ccBadge = svgEl('text', {
      x: 24, y: 106, fill: '#94a3b8', 'font-size': 9, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    ccBadge.textContent = 'OUT';
    g.appendChild(ccBadge);

    // Power note on right of binding posts
    const note1 = svgEl('text', {
      x: 78, y: 158, fill: '#fca5a5', 'font-size': 9.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    note1.textContent = 'RED  → +5V Rail';
    const note2 = svgEl('text', {
      x: 78, y: 201, fill: '#cbd5e1', 'font-size': 9.5, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    note2.textContent = 'BLK  → Common GND';
    g.append(note1, note2);

    // Binding post pins
    for (const p of def.pins) {
      this._appendModulePin(g, p, 'right');
    }

    return { statusDot, voltText, currText };
  }

  _buildLcd1602Svg(layer) {
    const def = MODULE_DEFS.lcd1602_i2c;
    const g = this._createModuleShell(layer, def.id);

    // Green LCD1602 PCB
    g.appendChild(svgEl('rect', {
      x: 0, y: 0, width: def.w, height: def.h, rx: 10,
      fill: 'url(#vbb-lcd-pcb)', stroke: '#4ade80', 'stroke-opacity': 0.45, 'stroke-width': 1.4,
    }));

    // Corner mounting holes
    for (const [mx, my] of [[12, 12], [def.w - 12, 12], [12, def.h - 12], [def.w - 12, def.h - 12]]) {
      g.appendChild(svgEl('circle', { cx: mx, cy: my, r: 4, fill: '#052e16', stroke: '#eab308', 'stroke-width': 1.4 }));
    }

    // Silkscreen header
    const title = svgEl('text', {
      x: 204, y: 22, fill: '#f0fdf4', 'font-size': 11, 'font-weight': 700,
      'font-family': 'ui-monospace, Consolas, monospace',
    });
    title.textContent = 'LCD1602 3.3V I2C · PCF8574 @ 0x27';
    g.appendChild(title);

    const statusDot = svgEl('circle', {
      cx: def.w - 28, cy: 18, r: 5, fill: '#64748b', stroke: '#052e16', 'stroke-width': 1.2,
    });
    g.appendChild(statusDot);

    // Black metal bezel
    g.appendChild(svgEl('rect', {
      x: 22, y: 44, width: def.w - 44, height: 112, rx: 6,
      fill: '#0f172a', stroke: '#334155', 'stroke-width': 1.4,
    }));

    // Backlit green 16x2 glass
    const glass = svgEl('rect', {
      x: 34, y: 56, width: def.w - 68, height: 88, rx: 4,
      fill: '#84cc16', stroke: '#365314', 'stroke-width': 1.5,
    });
    g.appendChild(glass);

    // Subtle 16x2 character cell grid hint
    const line0 = svgEl('text', {
      x: 48, y: 92, fill: '#1a2e05', 'font-size': 21, 'font-weight': 700,
      'font-family': 'ui-monospace, SFMono-Regular, Consolas, monospace',
      'letter-spacing': '0.09em', 'xml:space': 'preserve',
    });
    line0.textContent = '                ';

    const line1 = svgEl('text', {
      x: 48, y: 126, fill: '#1a2e05', 'font-size': 21, 'font-weight': 700,
      'font-family': 'ui-monospace, SFMono-Regular, Consolas, monospace',
      'letter-spacing': '0.09em', 'xml:space': 'preserve',
    });
    line1.textContent = '                ';

    g.append(line0, line1);

    // 4 I2C header pins along top-left edge
    for (const p of def.pins) {
      this._appendModulePin(g, p, 'below');
    }

    return { statusDot, glass, line0, line1 };
  }

  /* ------------------------------------------------------------------------ *
   * Rendering Wires, Diagnostics & Live Hardware State                       *
   * ------------------------------------------------------------------------ */

  _renderAll() {
    this._renderWires();
    this._renderDiagnostics();
    this._renderToolbarState();
    this._updateViewBox();
    if (this._lastTelemetry) {
      this._updateLiveHardwareVisuals(this._lastTelemetry);
    } else {
      this._updateLiveHardwareVisuals(this.runtime.getTelemetry?.() || {});
    }
  }

  _renderToolbarState() {
    if (!this._dom) return;
    const { swatchBtns, btnUndo, btnDeleteWire, btnPsuToggle, zoomReadout } = this._dom;

    for (const sw of swatchBtns) {
      sw.btn.classList.toggle('is-active', sw.hex.toLowerCase() === this._activeColor.toLowerCase());
    }
    btnUndo.disabled = this._undoStack.length === 0;
    btnDeleteWire.disabled = !this._selectedWireId;

    btnPsuToggle.textContent = this._psuEnabled ? '5V PSU: ON' : '5V PSU: OFF';
    btnPsuToggle.classList.toggle('is-on', this._psuEnabled);
    btnPsuToggle.classList.toggle('is-off', !this._psuEnabled);

    zoomReadout.textContent = `${Math.round(this._zoom * 100)}%`;
  }

  _renderWires() {
    if (!this._dom) return;
    const layer = this._dom.wiresLayer;
    layer.innerHTML = '';

    const wires = this._getWires();
    const faultSet = new Set(this._solution?.faultWireIds || []);

    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      const p0 = this._getPinPosition(w.from);
      const p1 = this._getPinPosition(w.to);
      if (!p0 || !p1) continue;

      const d = buildWirePath(p0, w.waypoints, p1, i);
      const isSelected = w.id === this._selectedWireId;
      const isFault = faultSet.has(w.id);
      const color = w.color || '#ef4444';

      const wg = svgEl('g', { 'data-wire-id': w.id });

      // Drop shadow
      wg.appendChild(svgEl('path', {
        d, fill: 'none', stroke: 'rgba(0,0,0,0.28)', 'stroke-width': 5.2,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        transform: 'translate(0, 2)', 'pointer-events': 'none',
      }));

      // Fault pulsing halo
      if (isFault) {
        wg.appendChild(svgEl('path', { d, class: 'vbb-wire-fault-halo' }));
      }

      // Selection halo
      if (isSelected) {
        wg.appendChild(svgEl('path', { d, class: 'vbb-wire-halo' }));
      }

      // Outer dark contrast border (makes white/yellow wires pop on white breadboard)
      wg.appendChild(svgEl('path', {
        d, fill: 'none', stroke: 'rgba(15,23,42,0.52)', 'stroke-width': 4.8,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none',
      }));

      // Main colored insulation
      wg.appendChild(svgEl('path', {
        d, fill: 'none', stroke: color, 'stroke-width': 3.4,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none',
      }));

      // Subtle glossy specular highlight
      wg.appendChild(svgEl('path', {
        d, fill: 'none', stroke: 'rgba(255,255,255,0.28)', 'stroke-width': 1.0,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'pointer-events': 'none',
      }));

      // Pin termination caps
      for (const pt of [p0, p1]) {
        wg.appendChild(svgEl('circle', {
          cx: pt.x, cy: pt.y, r: 3.3, fill: color, stroke: '#0f172a', 'stroke-width': 1.2,
          'pointer-events': 'none',
        }));
      }

      // Wide transparent click/right-click hit target
      const hit = svgEl('path', {
        d, class: 'vbb-wire-hit', 'data-wire-id': w.id,
      });
      wg.appendChild(hit);

      layer.appendChild(wg);
    }

    if (this._dom.wireCountPill) {
      this._dom.wireCountPill.textContent = `${wires.length} Wire${wires.length === 1 ? '' : 's'}`;
    }
  }

  _renderDiagnostics() {
    if (!this._dom) return;
    const sol = this._solution || {};
    const tel = this._lastTelemetry || {};
    const errors = Array.isArray(sol.errors) ? sol.errors : [];
    const warnings = Array.isArray(sol.warnings) ? sol.warnings : [];

    // Update per-device status badges + module PCB LEDs
    for (const dev of DEVICE_BADGE_LIST) {
      const st = normalizeDeviceStatus(sol, tel, dev.key);
      const badge = this._dom.deviceBadgeEls.get(dev.key);
      if (badge) {
        badge.pill.className = `vbb-pill is-${st.state}`;
        badge.text.textContent = `${badge.label}: ${st.text}`;
        if (st.detail) badge.pill.title = st.detail;
      }
      const modRef = this._dom.modLiveRefs?.[dev.key];
      if (modRef?.statusDot) {
        const dotColor = st.state === 'ok' ? '#22c55e'
          : (st.state === 'err' ? '#ef4444'
          : (st.state === 'warn' ? '#f59e0b' : '#64748b'));
        modRef.statusDot.setAttribute('fill', dotColor);
      }
    }

    // Render ERC error & warning rows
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
        : 'Blank breadboard ready — click any pin/hole to start wiring, or apply a preset above.';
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
    if (!this._dom?.modLiveRefs || !tel) return;
    const refs = this._dom.modLiveRefs;

    // 1. 5V Lab PSU digital readout & toolbar mA pill
    const psuOn = typeof tel.psuEnabled === 'boolean' ? tel.psuEnabled : this._psuEnabled;
    const mA = Number(tel.psuCurrentMa ?? tel.currentMa ?? this._solution?.psuCurrentMa ?? 0);
    const mARounded = Number.isFinite(mA) ? Math.max(0, Math.round(mA)) : 0;
    const volts = psuOn ? Number(tel.psuVoltage ?? 5.0).toFixed(2) : '0.00';

    if (refs.psu_5v) {
      refs.psu_5v.voltText.textContent = `${volts} V`;
      refs.psu_5v.voltText.setAttribute('fill', psuOn ? '#4ade80' : '#475569');
      refs.psu_5v.currText.textContent = `${mARounded} mA`;
      refs.psu_5v.currText.setAttribute('fill', psuOn ? '#fbbf24' : '#475569');
    }
    if (this._dom.psuCurrentBadge) {
      this._dom.psuCurrentBadge.textContent = `${mARounded} mA`;
    }

    // 2. INMP441 live VU meter
    const micLvl = clamp(Number(tel.micLevel ?? 0), 0, 1);
    if (refs.inmp441) {
      const barW = Math.max(3, Math.round(micLvl * 122));
      refs.inmp441.vuBar.setAttribute('width', String(barW));
      refs.inmp441.vuBar.setAttribute('fill', micLvl > 0.8 ? '#ef4444' : (micLvl > 0.45 ? '#eab308' : '#22c55e'));
    }

    // 3. MAX98357A mini speaker oscilloscope
    const wave = tel.spkWaveform || tel.speakerWaveform || tel.waveform || null;
    if (refs.max98357a?.scopePath && wave && wave.length > 1) {
      const x0 = 100;
      const wSpan = 166;
      const yMid = 80;
      const amp = 24;
      const step = Math.max(1, Math.floor(wave.length / 64));
      const pts = [];
      let count = 0;
      const totalPts = Math.ceil(wave.length / step);
      for (let i = 0; i < wave.length; i += step) {
        const px = x0 + (totalPts > 1 ? (count / (totalPts - 1)) * wSpan : 0);
        const py = yMid - clamp(Number(wave[i]) || 0, -1, 1) * amp;
        pts.push(`${count === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
        count++;
      }
      refs.max98357a.scopePath.setAttribute('d', pts.join(' '));
    }

    // 4. 8Ω Speaker cone animation
    const spkLvl = clamp(Number(tel.spkLevel ?? 0), 0, 1);
    if (refs.speaker_8ohm) {
      const scale = 1 + spkLvl * 0.16;
      refs.speaker_8ohm.coneGroup.setAttribute(
        'transform',
        `translate(${refs.speaker_8ohm.cx}, ${refs.speaker_8ohm.cy}) scale(${scale.toFixed(3)})`
      );
      refs.speaker_8ohm.waves.setAttribute('opacity', (0.1 + spkLvl * 0.85).toFixed(2));
    }

    // 5. LCD1602 16x2 character display
    const lines = tel.lcdLines || tel.lcd?.lines || null;
    const backlight = tel.lcdBacklight ?? tel.lcd?.backlight ?? true;
    const lcdPowered = Boolean(this._solution?.devices?.lcd1602?.powered);
    const l0 = (Array.isArray(lines) && typeof lines[0] === 'string' ? lines[0] : '').padEnd(16, ' ').slice(0, 16);
    const l1 = (Array.isArray(lines) && typeof lines[1] === 'string' ? lines[1] : '').padEnd(16, ' ').slice(0, 16);
    const key = `${l0}|${l1}|${backlight ? 1 : 0}|${lcdPowered ? 1 : 0}`;
    if (key !== this._lastLcdKey && refs.lcd1602_i2c) {
      this._lastLcdKey = key;
      refs.lcd1602_i2c.line0.textContent = lcdPowered ? l0 : '                ';
      refs.lcd1602_i2c.line1.textContent = lcdPowered ? l1 : '                ';
      refs.lcd1602_i2c.glass.setAttribute(
        'fill',
        !lcdPowered ? '#3f4f28' : (backlight ? '#9be12b' : '#587822')
      );
    }
  }

  /* ------------------------------------------------------------------------ *
   * SVG Pointer Interaction: Wiring, Strip Hover, Drag Modules, Pan & Zoom   *
   * ------------------------------------------------------------------------ */

  _clientToSvg(clientX, clientY) {
    const svg = this._dom?.svg;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM?.();
    if (ctm && typeof svg.createSVGPoint === 'function') {
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const mapped = pt.matrixTransform(ctm.inverse());
      return { x: mapped.x, y: mapped.y };
    }
    const rect = svg.getBoundingClientRect();
    const vw = VIEW_W / this._zoom;
    const vh = VIEW_H / this._zoom;
    return {
      x: this._vx + ((clientX - rect.left) / Math.max(1, rect.width)) * vw,
      y: this._vy + ((clientY - rect.top) / Math.max(1, rect.height)) * vh,
    };
  }

  _updateViewBox() {
    if (!this._dom?.svg) return;
    const vw = VIEW_W / this._zoom;
    const vh = VIEW_H / this._zoom;
    this._vx = clamp(this._vx, -vw * 0.25, VIEW_W - vw * 0.75);
    this._vy = clamp(this._vy, -vh * 0.25, VIEW_H - vh * 0.75);
    this._dom.svg.setAttribute('viewBox', `${this._vx.toFixed(1)} ${this._vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`);
    if (this._dom.zoomReadout) {
      this._dom.zoomReadout.textContent = `${Math.round(this._zoom * 100)}%`;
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

  _clearStripHighlight() {
    for (const el of this._litStripHoles) {
      el.classList.remove('is-strip-lit');
    }
    this._litStripHoles.length = 0;
    if (this._hoveredPinEl) {
      this._hoveredPinEl.classList.remove('is-pin-hover');
      this._hoveredPinEl = null;
    }
  }

  _highlightPinOrStrip(pinId, pinEl) {
    this._clearStripHighlight();
    if (!pinId) return;

    if (pinEl) {
      pinEl.classList.add('is-pin-hover');
      this._hoveredPinEl = pinEl;
    }

    if (pinId.startsWith('bb:')) {
      let holes = [];
      try {
        holes = getBreadboardStripHoles(pinId) || [];
      } catch {
        holes = [];
      }
      for (const hId of holes) {
        const el = this._bbHoleEls.get(hId);
        if (el) {
          el.classList.add('is-strip-lit');
          this._litStripHoles.push(el);
        }
      }
    }
  }

  _showTooltip(pinId, clientX, clientY) {
    if (!this._dom) return;
    const { tooltip, stageWrap } = this._dom;
    const meta = this._pinMeta.get(pinId);
    if (!meta) {
      tooltip.classList.remove('is-visible');
      return;
    }

    let extra = '';
    if (meta.isBreadboard) {
      try {
        const strip = getBreadboardStripId(pinId);
        if (strip) extra = ` · Net Strip: ${strip}`;
      } catch {
        // Ignore
      }
    }

    const wiringMsg = this._wiring
      ? (this._wiring.from === pinId ? ' (Start pin)' : ' — Click to finish wire')
      : ' — Click to start wire';

    tooltip.innerHTML = '';
    const t1 = document.createElement('div');
    t1.className = 'vbb-tooltip-title';
    t1.textContent = `${meta.title}${extra}`;
    const t2 = document.createElement('div');
    t2.className = 'vbb-tooltip-sub';
    t2.textContent = `${meta.desc}${wiringMsg}`;
    tooltip.append(t1, t2);

    const rect = stageWrap.getBoundingClientRect();
    const x = clamp(clientX - rect.left, 8, Math.max(8, rect.width - 260));
    const y = clamp(clientY - rect.top, 8, Math.max(8, rect.height - 64));
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
    tooltip.classList.add('is-visible');
  }

  _hideTooltip() {
    this._dom?.tooltip?.classList.remove('is-visible');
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
      return;
    }

    const p0 = this._getPinPosition(this._wiring.from);
    if (!p0) {
      this._cancelWiring();
      return;
    }

    svg.classList.add('is-wiring');
    activePinRing.setAttribute('cx', String(p0.x));
    activePinRing.setAttribute('cy', String(p0.y));
    activePinRing.setAttribute('visibility', 'visible');

    const d = buildWirePath(p0, this._wiring.waypoints, this._wiring.cursor, 0);
    previewPath.setAttribute('d', d);
    previewPath.setAttribute('stroke', this._activeColor);
    previewPath.setAttribute('visibility', 'visible');

    previewNodesGroup.innerHTML = '';
    for (const wp of this._wiring.waypoints) {
      previewNodesGroup.appendChild(svgEl('circle', {
        cx: wp.x, cy: wp.y, r: 3.5, fill: this._activeColor, stroke: '#ffffff', 'stroke-width': 1.2,
        'pointer-events': 'none',
      }));
    }

    const fromMeta = this._pinMeta.get(this._wiring.from);
    wiringHint.textContent = `Wiring from ${fromMeta?.title || this._wiring.from} — Click canvas to add bend · Click target pin to connect · Esc/Right-Click to cancel`;
    wiringHint.classList.add('is-visible');
  }

  _cancelWiring() {
    this._wiring = null;
    this._updateWiringPreview();
  }

  _setActiveColor(hex) {
    this._activeColor = hex;
    if (this._selectedWireId) {
      this._pushUndoSnapshot();
      this.circuit.updateWireColor(this._selectedWireId, hex);
      this._onCircuitMutated('Updated wire color');
    } else {
      this._renderToolbarState();
      if (this._wiring) this._updateWiringPreview();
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

  _bindSvgEvents(svg) {
    // Mouse wheel zoom centered on cursor
    svg.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const pt = this._clientToSvg(ev.clientX, ev.clientY);
      const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
      this._zoomBy(factor, pt);
    }, { passive: false });

    // Hover: Tinkercad strip highlight + tooltip + live preview wire
    svg.addEventListener('pointermove', (ev) => {
      if (this._panning) {
        const rect = svg.getBoundingClientRect();
        const scaleX = (VIEW_W / this._zoom) / Math.max(1, rect.width);
        const scaleY = (VIEW_H / this._zoom) / Math.max(1, rect.height);
        this._vx = this._panning.startVx - (ev.clientX - this._panning.startClientX) * scaleX;
        this._vy = this._panning.startVy - (ev.clientY - this._panning.startClientY) * scaleY;
        this._updateViewBox();
        return;
      }

      if (this._draggingModule) {
        const pt = this._clientToSvg(ev.clientX, ev.clientY);
        const def = MODULE_DEFS[this._draggingModule.id];
        const nx = clamp(Math.round(pt.x - this._draggingModule.offsetX), 4, VIEW_W - (def?.w || 100) - 4);
        const ny = clamp(Math.round(pt.y - this._draggingModule.offsetY), 4, VIEW_H - (def?.h || 80) - 4);
        this._modulePositions[this._draggingModule.id] = { x: nx, y: ny };
        this._draggingModule.moved = true;
        const grp = this._moduleGroups.get(this._draggingModule.id);
        if (grp) grp.setAttribute('transform', `translate(${nx}, ${ny})`);
        this._renderWires();
        if (this._wiring) this._updateWiringPreview();
        return;
      }

      const target = ev.target;
      const pinEl = target?.closest?.('[data-pin-id]');
      if (pinEl) {
        const pinId = pinEl.getAttribute('data-pin-id');
        this._highlightPinOrStrip(pinId, pinEl);
        this._showTooltip(pinId, ev.clientX, ev.clientY);
      } else {
        this._clearStripHighlight();
        this._hideTooltip();
      }

      if (this._wiring) {
        const pt = this._clientToSvg(ev.clientX, ev.clientY);
        this._wiring.cursor = pinEl ? (this._getPinPosition(pinEl.getAttribute('data-pin-id')) || pt) : pt;
        this._updateWiringPreview();
      }
    });

    svg.addEventListener('pointerleave', () => {
      this._clearStripHighlight();
      this._hideTooltip();
    });

    // Pointer down: pan, pin wiring, wire selection, bend waypoints, or drag external modules
    svg.addEventListener('pointerdown', (ev) => {
      // Middle mouse button or Space+left drag => pan
      if (ev.button === 1 || (ev.button === 0 && this._spaceDown)) {
        ev.preventDefault();
        this._panning = {
          startClientX: ev.clientX,
          startClientY: ev.clientY,
          startVx: this._vx,
          startVy: this._vy,
        };
        svg.classList.add('is-panning');
        return;
      }

      if (ev.button !== 0) return;

      const target = ev.target;

      // 1. Clicked a pin or breadboard hole
      const pinEl = target?.closest?.('[data-pin-id]');
      if (pinEl) {
        ev.stopPropagation();
        const pinId = pinEl.getAttribute('data-pin-id');
        if (!pinId) return;

        if (!this._wiring) {
          this._selectedWireId = null;
          const pos = this._getPinPosition(pinId);
          this._wiring = { from: pinId, waypoints: [], cursor: pos ? { ...pos } : { x: 0, y: 0 } };
          this._renderToolbarState();
          this._updateWiringPreview();
        } else if (this._wiring.from === pinId) {
          // Clicking same start pin cancels wiring cleanly
          this._cancelWiring();
        } else {
          // Finish point-to-point wire!
          const from = this._wiring.from;
          const waypoints = this._wiring.waypoints.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
          this._pushUndoSnapshot();
          this.circuit.addWire({ from, to: pinId, color: this._activeColor, waypoints });
          this._cancelWiring();
          this._onCircuitMutated(`Wired ${from} → ${pinId}`);
        }
        return;
      }

      // 2. If currently wiring and clicked empty canvas => drop a Tinkercad bend waypoint!
      if (this._wiring) {
        const pt = this._clientToSvg(ev.clientX, ev.clientY);
        const snapped = { x: Math.round(pt.x / 4) * 4, y: Math.round(pt.y / 4) * 4 };
        this._wiring.waypoints.push(snapped);
        this._updateWiringPreview();
        return;
      }

      // 3. Clicked an existing wire => select it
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

      // 4. Clicked a draggable external module body => start dragging it
      const modEl = target?.closest?.('[data-module-id]');
      if (modEl) {
        const modId = modEl.getAttribute('data-module-id');
        const pos = this._modulePositions[modId];
        if (pos) {
          const pt = this._clientToSvg(ev.clientX, ev.clientY);
          this._draggingModule = {
            id: modId,
            offsetX: pt.x - pos.x,
            offsetY: pt.y - pos.y,
            moved: false,
          };
          modEl.classList.add('is-dragging');
          return;
        }
      }

      // 5. Clicked empty canvas => deselect wire and allow smooth pan-drag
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
    });

    // Right-click: cancel in-progress wire OR delete clicked wire immediately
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

    add(window, 'pointerup', () => {
      if (this._panning) {
        this._panning = null;
        this._dom?.svg?.classList.remove('is-panning');
      }
      if (this._draggingModule) {
        const grp = this._moduleGroups.get(this._draggingModule.id);
        grp?.classList.remove('is-dragging');
        if (this._draggingModule.moved) {
          this._saveModulePositions();
        }
        this._draggingModule = null;
      }
    });

    add(window, 'keydown', (ev) => {
      const tag = ev.target?.tagName?.toLowerCase?.() || '';
      const inEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || ev.target?.isContentEditable;

      if (ev.key === 'Escape' && this._wiring) {
        this._cancelWiring();
        return;
      }
      if (inEditable) return;

      if (ev.code === 'Space') {
        this._spaceDown = true;
      }
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && this._selectedWireId) {
        ev.preventDefault();
        this._deleteSelectedWire();
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && this._undoStack.length > 0) {
        // Only intercept undo when pointer/focus is inside the breadboard studio
        if (this._dom?.root?.contains(document.activeElement) || this._selectedWireId) {
          ev.preventDefault();
          this._undo();
        }
      }
    });

    add(window, 'keyup', (ev) => {
      if (ev.code === 'Space') {
        this._spaceDown = false;
      }
    });
  }

  /* ------------------------------------------------------------------------ *
   * Web Audio Integration: Mic Sources, WAV/MP3 Upload & Speaker Playback    *
   * ------------------------------------------------------------------------ */

  async _handleMicSourceChange(mode) {
    this._micSource = mode;
    if (mode === 'live_mic') {
      const ok = await this._startLiveMic();
      if (ok) {
        this.runtime.setMicSource('live_mic');
        if (this._dom?.modLiveRefs?.inmp441?.vuText) {
          this._dom.modLiveRefs.inmp441.vuText.textContent = 'Source: Live Browser Mic';
        }
        this._onLog?.('[Breadboard] Live browser microphone connected to INMP441', 'info');
      } else {
        this._micSource = 'voice_burst';
        if (this._dom?.micSelect) this._dom.micSelect.value = 'voice_burst';
        this.runtime.setMicSource('voice_burst');
      }
      return;
    }

    this._stopLiveMic();
    this.runtime.setMicSource(mode);
    const opt = MIC_SOURCE_OPTIONS.find((o) => o.id === mode);
    if (this._dom?.modLiveRefs?.inmp441?.vuText) {
      this._dom.modLiveRefs.inmp441.vuText.textContent = `Source: ${opt?.label || mode}`;
    }
  }

  async _startLiveMic() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this._onLog?.('[Breadboard] Browser microphone API unavailable in this environment', 'warn');
      return false;
    }
    try {
      this._stopLiveMic();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(1024, 1, 1);

      proc.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        if (input && input.length > 0) {
          // Resample cleanly to 48 kHz (BreadboardDeviceRuntime AUDIO_SR)
          const targetRate = 48000;
          if (Math.abs(ctx.sampleRate - targetRate) < 100) {
            this.runtime.pushExternalMicSamples(new Float32Array(input));
          } else {
            const ratio = ctx.sampleRate / targetRate;
            const len = Math.max(1, Math.floor(input.length / ratio));
            const out = new Float32Array(len);
            for (let i = 0; i < len; i++) {
              out[i] = input[Math.min(input.length - 1, Math.floor(i * ratio))];
            }
            this.runtime.pushExternalMicSamples(out);
          }
        }
      };

      src.connect(proc);
      proc.connect(ctx.destination);

      this._liveMicStream = stream;
      this._liveMicCtx = ctx;
      this._liveMicProc = proc;
      return true;
    } catch (err) {
      this._onLog?.(`[Breadboard] Microphone permission denied: ${err?.message || err}`, 'warn');
      return false;
    }
  }

  _stopLiveMic() {
    if (this._liveMicProc) {
      try {
        this._liveMicProc.disconnect();
      } catch {
        // Ignore
      }
      this._liveMicProc = null;
    }
    if (this._liveMicStream) {
      for (const track of this._liveMicStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this._liveMicStream = null;
    }
    if (this._liveMicCtx) {
      try {
        this._liveMicCtx.close();
      } catch {
        // Ignore
      }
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
      this._stopLiveMic();
      const arrayBuf = await file.arrayBuffer();
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const ch0 = decoded.getChannelData(0);
      const targetRate = 48000;
      const ratio = decoded.sampleRate / targetRate;
      const outLen = Math.max(1, Math.floor(ch0.length / ratio));
      const mono = new Float32Array(outLen);

      for (let i = 0; i < outLen; i++) {
        const srcIdx = Math.min(ch0.length - 1, Math.floor(i * ratio));
        mono[i] = ch0[srcIdx];
      }
      try {
        await ctx.close();
      } catch {
        // Ignore
      }

      this._micSource = 'custom_pcm';
      this.runtime.setMicSource('custom_pcm');
      this.runtime.pushExternalMicSamples(mono);
      if (this._dom?.modLiveRefs?.inmp441?.vuText) {
        const shortName = file.name.length > 18 ? `${file.name.slice(0, 15)}...` : file.name;
        this._dom.modLiveRefs.inmp441.vuText.textContent = `WAV: ${shortName}`;
      }
      this._onLog?.(`[Breadboard] Loaded "${file.name}" (${(outLen / targetRate).toFixed(2)}s @ 48 kHz) into INMP441`, 'info');
    } catch (err) {
      this._onLog?.(`[Breadboard] Failed to decode audio file: ${err?.message || err}`, 'error');
    }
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

  _playSpeakerBuffer() {
    const raw = this.runtime.popSpeakerAudioBuffer?.(48000);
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
}
