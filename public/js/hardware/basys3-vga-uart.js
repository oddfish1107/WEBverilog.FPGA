/**
 * WEBverilog.FPGA — Virtual Digilent Basys 3 Peripherals (Agent 06)
 * - Basys3VgaMonitor: Hardware-accurate VESA 640x480 @ 60Hz (25 MHz pixel clock) CRT Monitor
 * - Basys3UartTerminal: Cycle-accurate Async 8N1 USB-UART Bridge Console (RsTx A18 / RsRx B18)
 * - Basys3PmodInspector: Quad 12-Pin PMOD Logic Analyzer & Input Stimulus Panel (JA, JB, JC, JXADC)
 *
 * Works in both Browser DOM and headless Node.js test environments.
 */

const VGA_WIDTH = 640;
const VGA_HEIGHT = 480;
const VGA_H_BACK_PORCH = 48;
const VGA_V_BACK_PORCH = 33;
const VGA_NOMINAL_LINE_PX = 800;   // 640 active + 16 front + 96 sync + 48 back
const VGA_NOMINAL_LINES = 525;     // 480 active + 10 front + 2 sync + 33 back
const VGA_PIXEL_CLOCK_HZ = 25_000_000;

const STANDARD_BAUD_RATES = [115200, 57600, 38400, 19200, 9600, 230400, 460800, 921600, 1000000];
const TURBO_BAUD_SCALES = [1, 10, 100, 1000];

export const PMOD_HEADER_SPECS = {
  JA: {
    name: 'JA',
    label: 'PMOD JA (General Purpose)',
    pins: ['J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3'],
  },
  JB: {
    name: 'JB',
    label: 'PMOD JB (General Purpose)',
    pins: ['A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16'],
  },
  JC: {
    name: 'JC',
    label: 'PMOD JC (General Purpose)',
    pins: ['K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18'],
  },
  JXADC: {
    name: 'JXADC',
    label: 'PMOD JXADC (Dual Analog / Digital)',
    pins: ['J3', 'L3', 'M2', 'N2', 'K3', 'M3', 'M1', 'N1'],
  },
};

// Detect platform byte order once for direct Uint32Array -> RGBA ImageData writes
const IS_LITTLE_ENDIAN = (() => {
  const u32 = new Uint32Array([0x11223344]);
  const u8 = new Uint8Array(u32.buffer);
  return u8[0] === 0x44;
})();

// Precomputed 12-bit RGB444 ((r4<<8)|(g4<<4)|b4) -> 32-bit RGBA pixel word LUT (4 KB)
const COLOR12_TO_PIXEL32 = (() => {
  const lut = new Uint32Array(4096);
  for (let c = 0; c < 4096; c++) {
    const r8 = ((c >>> 8) & 0x0f) * 17;
    const g8 = ((c >>> 4) & 0x0f) * 17;
    const b8 = (c & 0x0f) * 17;
    lut[c] = IS_LITTLE_ENDIAN
      ? ((0xff000000 | (b8 << 16) | (g8 << 8) | r8) >>> 0)
      : (((r8 << 24) | (g8 << 16) | (b8 << 8) | 0xff) >>> 0);
  }
  return lut;
})();

const BLACK_PIXEL32 = COLOR12_TO_PIXEL32[0];

const PERIPHERAL_STYLES_ID = 'basys3-vga-uart-pmod-styles';

function ensurePeripheralStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(PERIPHERAL_STYLES_ID)) return;
  const style = document.createElement('style');
  style.id = PERIPHERAL_STYLES_ID;
  style.textContent = `
    .b3p-card {
      background: #141820;
      border: 1px solid #2a3140;
      border-radius: 6px;
      color: #d7dee9;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      font-size: 12px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
    }
    .b3p-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 6px 10px;
      background: #1b212c;
      border-bottom: 1px solid #2a3140;
    }
    .b3p-title-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .b3p-title {
      font-weight: 600;
      color: #edf2f7;
      letter-spacing: 0.2px;
    }
    .b3p-pin-tag {
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 10.5px;
      padding: 1px 5px;
      border-radius: 3px;
      background: #232b3a;
      color: #93c5fd;
      border: 1px solid #334155;
    }
    .b3p-badge {
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 3px;
      letter-spacing: 0.3px;
    }
    .b3p-badge-locked {
      background: rgba(16, 185, 129, 0.16);
      color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.45);
    }
    .b3p-badge-nosig {
      background: rgba(245, 158, 11, 0.14);
      color: #fbbf24;
      border: 1px solid rgba(245, 158, 11, 0.4);
    }
    .b3p-badge-warn {
      background: rgba(239, 68, 68, 0.16);
      color: #f87171;
      border: 1px solid rgba(239, 68, 68, 0.45);
    }
    .b3p-controls {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .b3p-btn, .b3p-select, .b3p-input {
      background: #222938;
      color: #dce3ee;
      border: 1px solid #364156;
      border-radius: 4px;
      font-size: 11px;
      padding: 3px 7px;
      line-height: 1.3;
    }
    .b3p-btn {
      cursor: pointer;
      user-select: none;
      transition: background 0.12s ease, border-color 0.12s ease;
    }
    .b3p-btn:hover {
      background: #2d374b;
      border-color: #4f6080;
    }
    .b3p-btn.is-active {
      background: #1d4ed8;
      border-color: #3b82f6;
      color: #ffffff;
    }
    .b3p-vga-bezel {
      position: relative;
      background: #07090d;
      padding: 8px;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .b3p-vga-screen-wrap {
      position: relative;
      width: 100%;
      max-width: 360px;
      aspect-ratio: 4 / 3;
      background: #000000;
      border: 2px solid #262e3d;
      border-radius: 6px;
      overflow: hidden;
      box-shadow: inset 0 0 18px rgba(0, 0, 0, 0.9);
      transition: max-width 0.18s ease;
    }
    .b3p-card.is-expanded .b3p-vga-screen-wrap {
      max-width: 640px;
    }
    .b3p-vga-canvas {
      display: block;
      width: 100%;
      height: 100%;
      image-rendering: pixelated;
      image-rendering: crisp-edges;
    }
    .b3p-vga-scanlines {
      position: absolute;
      inset: 0;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.15s ease;
      background:
        repeating-linear-gradient(
          to bottom,
          rgba(0, 0, 0, 0) 0px,
          rgba(0, 0, 0, 0) 2px,
          rgba(0, 0, 0, 0.34) 2px,
          rgba(0, 0, 0, 0.34) 4px
        ),
        radial-gradient(circle at center, transparent 68%, rgba(0, 0, 0, 0.38) 100%);
    }
    .b3p-vga-screen-wrap.has-scanlines .b3p-vga-scanlines {
      opacity: 1;
    }
    .b3p-vga-nosig-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      background: rgba(5, 8, 14, 0.72);
      color: #94a3b8;
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 11px;
      text-align: center;
      padding: 12px;
      pointer-events: none;
    }
    .b3p-vga-nosig-overlay.is-hidden {
      display: none;
    }
    .b3p-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 5px 10px;
      background: #171c26;
      border-top: 1px solid #252c3b;
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 10.5px;
      color: #94a3b8;
    }
    .b3p-led-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 10.5px;
      color: #94a3b8;
    }
    .b3p-led-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #27303f;
      border: 1px solid #3b475e;
      transition: background 0.08s ease, box-shadow 0.08s ease;
    }
    .b3p-led-dot.tx-on {
      background: #22c55e;
      box-shadow: 0 0 7px #22c55e;
    }
    .b3p-led-dot.rx-on {
      background: #38bdf8;
      box-shadow: 0 0 7px #38bdf8;
    }
    .b3p-uart-screen {
      background: #0a0e14;
      color: #4ade80;
      font-family: 'JetBrains Mono', Consolas, 'Courier New', monospace;
      font-size: 11.5px;
      line-height: 1.45;
      min-height: 130px;
      max-height: 210px;
      overflow-y: auto;
      padding: 8px 10px;
      white-space: pre-wrap;
      word-break: break-all;
      outline: none;
      border-bottom: 1px solid #232a38;
    }
    .b3p-uart-screen:focus {
      box-shadow: inset 0 0 0 1px #3b82f6;
    }
    .b3p-uart-screen.is-hex {
      color: #93c5fd;
      white-space: pre;
      overflow-x: auto;
    }
    .b3p-uart-txbar {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 6px 10px;
      background: #181e29;
    }
    .b3p-uart-txbar .b3p-input {
      flex: 1;
      min-width: 90px;
      font-family: 'JetBrains Mono', Consolas, monospace;
    }
    .b3p-uart-bridgebar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
      padding: 5px 10px;
      background: #151b26;
      border-bottom: 1px solid #232a38;
    }
    .b3p-uart-bridge-group {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }
    .b3p-bridge-pill {
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      background: #232b3a;
      color: #94a3b8;
      border: 1px solid #334155;
    }
    .b3p-bridge-pill.is-on {
      background: rgba(16, 185, 129, 0.16);
      color: #34d399;
      border-color: rgba(16, 185, 129, 0.45);
    }
    .b3p-uart-notice {
      padding: 4px 10px;
      background: rgba(245, 158, 11, 0.12);
      border-bottom: 1px solid rgba(245, 158, 11, 0.3);
      color: #fbbf24;
      font-size: 11px;
      display: none;
    }
    .b3p-uart-notice.is-visible {
      display: block;
    }
    .b3p-python-drawer {
      display: none;
      background: #0d121b;
      border-bottom: 1px solid #263144;
      padding: 7px 10px;
    }
    .b3p-python-drawer.is-open {
      display: block;
    }
    .b3p-python-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 5px;
      font-size: 10.5px;
      color: #93c5fd;
    }
    .b3p-python-pre {
      margin: 0;
      padding: 7px 8px;
      background: #070a10;
      border: 1px solid #1e293b;
      border-radius: 4px;
      color: #cbd5e1;
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 10.5px;
      line-height: 1.45;
      overflow-x: auto;
      white-space: pre;
      user-select: all;
    }
    .b3p-uart-ext-line {
      display: inline-block;
      margin: 1px 0;
      padding: 0 5px;
      border-radius: 3px;
      background: rgba(56, 189, 248, 0.12);
      border: 1px solid rgba(56, 189, 248, 0.28);
      color: #7dd3fc;
      font-size: 10.5px;
    }
    .b3p-uart-ext-tag {
      font-weight: 700;
      color: #38bdf8;
      margin-right: 4px;
    }
    .b3p-pmod-tabs {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .b3p-pmod-body {
      padding: 8px 10px;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 8px;
    }
    .b3p-pmod-box {
      background: #181e29;
      border: 1px solid #2b3447;
      border-radius: 5px;
      padding: 6px 8px;
    }
    .b3p-pmod-box-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 6px;
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 11px;
    }
    .b3p-pmod-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 4px;
    }
    .b3p-pmod-pin {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 4px 2px;
      background: #11161f;
      border: 1px solid #283244;
      border-radius: 4px;
      cursor: pointer;
      user-select: none;
      font-family: 'JetBrains Mono', Consolas, monospace;
      font-size: 10px;
      color: #cbd5e1;
      transition: border-color 0.1s ease, background 0.1s ease;
    }
    .b3p-pmod-pin:hover {
      border-color: #4b5d7e;
      background: #192131;
    }
    .b3p-pmod-pin.is-high {
      border-color: rgba(34, 197, 94, 0.6);
      background: rgba(22, 163, 74, 0.14);
    }
    .b3p-pmod-pin.is-stim-on {
      box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.55);
    }
    .b3p-pmod-pin-ball {
      font-size: 9.5px;
      color: #64748b;
    }
    .b3p-pmod-pin-led {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: #232b38;
      border: 1px solid #3c485e;
    }
    .b3p-pmod-pin.is-high .b3p-pmod-pin-led {
      background: #22c55e;
      border-color: #86efac;
      box-shadow: 0 0 6px #22c55e;
    }
  `;
  document.head.appendChild(style);
}

/* ========================================================================== *
 * 1. Basys3VgaMonitor — Hardware-Accurate VESA 640x480 @ 60Hz CRT Monitor    *
 * ========================================================================== */

export class Basys3VgaMonitor {
  /**
   * @param {HTMLElement|null} containerEl
   */
  constructor(containerEl = null) {
    this.containerEl = containerEl;
    this.width = VGA_WIDTH;
    this.height = VGA_HEIGHT;

    // Backing RGBA buffer works identically in Browser & headless Node.js
    this.rgbaBytes = new Uint8ClampedArray(VGA_WIDTH * VGA_HEIGHT * 4);
    this.pixelWords = new Uint32Array(this.rgbaBytes.buffer);
    this.imageData = null;

    this.scanlinesEnabled = true;
    this.expanded = false;

    this._dom = null;
    if (containerEl && typeof document !== 'undefined') {
      ensurePeripheralStyles();
      this._buildDom(containerEl);
    }

    this.reset();
  }

  _buildDom(containerEl) {
    containerEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'b3p-card';

    const header = document.createElement('div');
    header.className = 'b3p-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'b3p-title-group';

    const title = document.createElement('span');
    title.className = 'b3p-title';
    title.textContent = 'VGA 640×480 @ 60Hz';

    const syncBadge = document.createElement('span');
    syncBadge.className = 'b3p-badge b3p-badge-nosig';
    syncBadge.textContent = 'NO SIGNAL / CHECK HSYNC P19 & VSYNC R19';

    titleGroup.append(title, syncBadge);

    const controls = document.createElement('div');
    controls.className = 'b3p-controls';

    const btnScanlines = document.createElement('button');
    btnScanlines.type = 'button';
    btnScanlines.className = 'b3p-btn is-active';
    btnScanlines.textContent = 'CRT Scanlines';
    btnScanlines.title = 'Toggle CRT phosphor scanline filter';
    btnScanlines.addEventListener('click', () => {
      this.scanlinesEnabled = !this.scanlinesEnabled;
      btnScanlines.classList.toggle('is-active', this.scanlinesEnabled);
      screenWrap.classList.toggle('has-scanlines', this.scanlinesEnabled);
    });

    const btnZoom = document.createElement('button');
    btnZoom.type = 'button';
    btnZoom.className = 'b3p-btn';
    btnZoom.textContent = 'Expand 2×';
    btnZoom.title = 'Toggle expanded 640×480 1:1 CRT view';
    btnZoom.addEventListener('click', () => {
      this.expanded = !this.expanded;
      btnZoom.classList.toggle('is-active', this.expanded);
      btnZoom.textContent = this.expanded ? 'Compact 1×' : 'Expand 2×';
      card.classList.toggle('is-expanded', this.expanded);
    });

    const btnPng = document.createElement('button');
    btnPng.type = 'button';
    btnPng.className = 'b3p-btn';
    btnPng.textContent = '📷 Save PNG';
    btnPng.title = 'Save current 640×480 VGA frame as PNG';
    btnPng.addEventListener('click', () => this.savePng());

    controls.append(btnScanlines, btnZoom, btnPng);
    header.append(titleGroup, controls);

    const bezel = document.createElement('div');
    bezel.className = 'b3p-vga-bezel';

    const screenWrap = document.createElement('div');
    screenWrap.className = 'b3p-vga-screen-wrap has-scanlines';

    const canvas = document.createElement('canvas');
    canvas.className = 'b3p-vga-canvas';
    canvas.width = VGA_WIDTH;
    canvas.height = VGA_HEIGHT;

    const ctx = typeof canvas.getContext === 'function'
      ? canvas.getContext('2d', { alpha: false })
      : null;

    if (ctx && typeof ctx.createImageData === 'function') {
      try {
        this.imageData = new ImageData(this.rgbaBytes, VGA_WIDTH, VGA_HEIGHT);
      } catch {
        this.imageData = ctx.createImageData(VGA_WIDTH, VGA_HEIGHT);
        this.rgbaBytes = this.imageData.data;
        this.pixelWords = new Uint32Array(this.rgbaBytes.buffer);
      }
    }

    const scanlinesOverlay = document.createElement('div');
    scanlinesOverlay.className = 'b3p-vga-scanlines';

    const noSigOverlay = document.createElement('div');
    noSigOverlay.className = 'b3p-vga-nosig-overlay';
    noSigOverlay.innerHTML =
      '<div>NO VGA SYNC SIGNAL</div>' +
      '<div style="color:#64748b;font-size:10px;">HSYNC: P19 • VSYNC: R19 • RGB444: 25 MHz</div>';

    screenWrap.append(canvas, scanlinesOverlay, noSigOverlay);
    bezel.appendChild(screenWrap);

    const footer = document.createElement('div');
    footer.className = 'b3p-footer';

    const timingInfo = document.createElement('span');
    timingInfo.textContent = 'Line: -- px | Frame: -- lines';

    const frameInfo = document.createElement('span');
    frameInfo.textContent = 'Frames: 0 | RGB: #000';

    footer.append(timingInfo, frameInfo);
    card.append(header, bezel, footer);
    containerEl.appendChild(card);

    this._dom = {
      card,
      canvas,
      ctx,
      syncBadge,
      screenWrap,
      noSigOverlay,
      timingInfo,
      frameInfo,
    };
  }

  /**
   * Resets CRT beam position, sync lock metrics, and clears the 640x480 screen.
   */
  reset() {
    this._hPos = 0;
    this._vPos = 0;
    this._prevHsync = -1;
    this._prevVsync = -1;

    this._pixelsSinceHsyncRise = 0;
    this._linesSinceVsyncRise = 0;
    this._samplesWithoutHsync = 0;
    this._samplesWithoutVsync = 0;

    this.linePeriodPx = 0;
    this.frameLines = 0;
    this.frameCount = 0;
    this.totalSamples = 0;
    this.activePixelsWritten = 0;
    this.lastColor12 = 0;

    this._hsyncSeen = false;
    this._vsyncSeen = false;
    this.hSyncLocked = false;
    this.syncLocked = false;

    this.pixelWords.fill(BLACK_PIXEL32);
    this._blitCanvas();
    this._updateStatusDom();
  }

  /**
   * Processes 25 MHz packed VGA pixel samples:
   *   packed = (hsync << 13) | (vsync << 12) | (r4 << 8) | (g4 << 4) | b4
   *
   * Uses real CRT blanking recovery from rising edge of Hsync (+48 back-porch px)
   * and rising edge of Vsync (+33 back-porch lines), which aligns (0..639, 0..479)
   * down to the exact pixel regardless of whether the Verilog counter outputs
   * active video first (0..639) or sync pulse first (0..95).
   *
   * @param {Uint32Array|ArrayLike<number>|null} packedUint32Array
   */
  feedPackedSamples(packedUint32Array) {
    if (!packedUint32Array || packedUint32Array.length === 0) return;

    const len = packedUint32Array.length;
    const pixels = this.pixelWords;

    let hPos = this._hPos;
    let vPos = this._vPos;
    let prevH = this._prevHsync;
    let prevV = this._prevVsync;
    let pxSinceHRise = this._pixelsSinceHsyncRise;
    let linesSinceVRise = this._linesSinceVsyncRise;
    let noH = this._samplesWithoutHsync;
    let noV = this._samplesWithoutVsync;

    let completedFramesInBatch = 0;
    let dirtyPixels = 0;
    let lastColor12 = this.lastColor12;

    for (let i = 0; i < len; i++) {
      const sample = packedUint32Array[i] >>> 0;
      const hsync = (sample >>> 13) & 1;
      const vsync = (sample >>> 12) & 1;

      if (prevH === -1) {
        prevH = hsync;
        prevV = vsync;
      }

      pxSinceHRise++;
      noH++;
      noV++;

      // 1. Horizontal sync rising edge (0 -> 1): start of 48-pixel back porch
      if (prevH === 0 && hsync === 1) {
        if (this._hsyncSeen) {
          this.linePeriodPx = pxSinceHRise;
          this.hSyncLocked = pxSinceHRise >= 750 && pxSinceHRise <= 850;
        }
        this._hsyncSeen = true;
        pxSinceHRise = 0;
        noH = 0;

        hPos = -VGA_H_BACK_PORCH; // -48.. -1 back porch, then 0..639 active!
        vPos++;
        linesSinceVRise++;
      } else if (prevH !== hsync) {
        noH = 0;
      }

      // 2. Vertical sync falling edge (1 -> 0): active frame just finished
      if (prevV === 1 && vsync === 0) {
        noV = 0;
        if (this._hsyncSeen) {
          this.frameCount++;
          completedFramesInBatch++;
          this._blitCanvas();
        }
      }

      // 3. Vertical sync rising edge (0 -> 1): start of 33-line vertical back porch
      if (prevV === 0 && vsync === 1) {
        if (this._vsyncSeen && linesSinceVRise > 0) {
          this.frameLines = linesSinceVRise;
        }
        this._vsyncSeen = true;
        linesSinceVRise = 0;
        noV = 0;

        // If Hsync is currently low or in front porch (>= 640), this line's Hsync
        // rising edge hasn't fired yet and will increment vPos by +1 shortly.
        vPos = (hsync === 0 || hPos >= VGA_WIDTH)
          ? -(VGA_V_BACK_PORCH + 1)
          : -VGA_V_BACK_PORCH;
      }

      // 4. Active CRT raster scan (blanked whenever Hsync=0 or Vsync=0)
      if (
        hsync === 1 &&
        vsync === 1 &&
        hPos >= 0 &&
        hPos < VGA_WIDTH &&
        vPos >= 0 &&
        vPos < VGA_HEIGHT
      ) {
        const color12 = sample & 0x0fff;
        pixels[vPos * VGA_WIDTH + hPos] = COLOR12_TO_PIXEL32[color12];
        dirtyPixels++;
        if (color12 !== 0) {
          lastColor12 = color12;
        }
      }

      hPos++;
      prevH = hsync;
      prevV = vsync;
    }

    this._hPos = hPos;
    this._vPos = vPos;
    this._prevHsync = prevH;
    this._prevVsync = prevV;
    this._pixelsSinceHsyncRise = pxSinceHRise;
    this._linesSinceVsyncRise = linesSinceVRise;
    this._samplesWithoutHsync = noH;
    this._samplesWithoutVsync = noV;
    this.totalSamples += len;
    this.activePixelsWritten += dirtyPixels;
    this.lastColor12 = lastColor12;

    // Update sync lock state (timeout if >2 frames pass without sync edges)
    if (noH > 4000 || noV > 900_000) {
      this.hSyncLocked = noH <= 4000 && this.hSyncLocked;
      this.syncLocked = false;
    } else {
      const vValid = this.frameLines === 0
        ? this._vsyncSeen
        : (this.frameLines >= 490 && this.frameLines <= 560);
      this.syncLocked = this.hSyncLocked && vValid;
    }

    // Progressive scan update when stepping or running sub-frame batches
    if (completedFramesInBatch === 0 && dirtyPixels > 0) {
      this._blitCanvas();
    }

    this._updateStatusDom();
  }

  _blitCanvas() {
    if (!this._dom || !this._dom.ctx || !this.imageData) return;
    this._dom.ctx.putImageData(this.imageData, 0, 0);
  }

  _updateStatusDom() {
    if (!this._dom) return;
    const { syncBadge, noSigOverlay, timingInfo, frameInfo } = this._dom;

    const hasSignal = this.syncLocked || (this.hSyncLocked && this.activePixelsWritten > 0);
    noSigOverlay.classList.toggle('is-hidden', hasSignal || this.activePixelsWritten > 0);

    if (this.syncLocked) {
      const fps = (this.linePeriodPx > 0 && this.frameLines > 0)
        ? (VGA_PIXEL_CLOCK_HZ / (this.linePeriodPx * this.frameLines)).toFixed(1)
        : '60.0';
      syncBadge.className = 'b3p-badge b3p-badge-locked';
      syncBadge.textContent = `SYNC LOCKED (${fps} Hz)`;
    } else if (this.hSyncLocked) {
      syncBadge.className = 'b3p-badge b3p-badge-nosig';
      syncBadge.textContent = `H-SYNC ${this.linePeriodPx}px (WAIT V-SYNC)`;
    } else if (this._hsyncSeen && this.linePeriodPx > 0 && this._samplesWithoutHsync <= 4000) {
      syncBadge.className = 'b3p-badge b3p-badge-warn';
      syncBadge.textContent = `OUT OF RANGE (${this.linePeriodPx}px/line)`;
    } else {
      syncBadge.className = 'b3p-badge b3p-badge-nosig';
      syncBadge.textContent = 'NO SIGNAL / CHECK HSYNC P19 & VSYNC R19';
    }

    const lineStr = this.linePeriodPx > 0
      ? `${this.linePeriodPx} px (${(VGA_PIXEL_CLOCK_HZ / 1000 / this.linePeriodPx).toFixed(2)} kHz)`
      : '-- px';
    const frameLinesStr = this.frameLines > 0 ? `${this.frameLines} lines` : '-- lines';
    timingInfo.textContent = `Line: ${lineStr} | Frame: ${frameLinesStr}`;

    const hexRgb = this.lastColor12.toString(16).toUpperCase().padStart(3, '0');
    frameInfo.textContent = `Frames: ${this.frameCount} | RGB444: #${hexRgb}`;
  }

  /**
   * Returns [r8, g8, b8] (0..255) at pixel coordinate (x, y).
   */
  getPixelRgb(x, y) {
    if (x < 0 || x >= VGA_WIDTH || y < 0 || y >= VGA_HEIGHT) return [0, 0, 0];
    const idx = (y * VGA_WIDTH + x) * 4;
    return [this.rgbaBytes[idx], this.rgbaBytes[idx + 1], this.rgbaBytes[idx + 2]];
  }

  getFrameBuffer() {
    return this.pixelWords;
  }

  getState() {
    return {
      syncLocked: this.syncLocked,
      hSyncLocked: this.hSyncLocked,
      frameCount: this.frameCount,
      linePeriodPx: this.linePeriodPx || VGA_NOMINAL_LINE_PX,
      frameLines: this.frameLines || VGA_NOMINAL_LINES,
      hPos: this._hPos,
      vPos: this._vPos,
      activePixelsWritten: this.activePixelsWritten,
    };
  }

  /**
   * Exports the 640x480 canvas to a downloadable PNG file in Browser.
   */
  savePng() {
    if (!this._dom || !this._dom.canvas || typeof document === 'undefined') return null;
    this._blitCanvas();
    const dataUrl = this._dom.canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `basys3-vga-frame-${this.frameCount}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return dataUrl;
  }

  destroy() {
    if (this.containerEl) {
      this.containerEl.innerHTML = '';
    }
    this._dom = null;
  }
}

/* ========================================================================== *
 * 2. Basys3UartTerminal — Exact Cycle-Timestamp Async 8N1 UART Console       *
 * ========================================================================== */

export class Basys3UartTerminal {
  /**
   * @param {HTMLElement|null} containerEl
   * @param {{
   *   onSendBytes?: (bytes: Uint8Array, baudRate: number) => void,
   *   defaultBaud?: number,
   *   onToggleTcpBridge?: (enable: boolean, port: number) => Promise<{ running?: boolean, host?: string, tcpPort?: number, tcpClients?: number }>,
   *   onRequestBridgeStatus?: () => Promise<{ running?: boolean, host?: string, tcpPort?: number, tcpClients?: number }>,
   *   onWebSerialRxBytes?: (bytes: Uint8Array, baudRate: number) => void,
   *   onExternalTxByte?: (byteVal: number) => void,
   *   tcpBridgePort?: number,
   * }} options
   */
  constructor(containerEl = null, {
    onSendBytes = null,
    defaultBaud = 115200,
    onToggleTcpBridge = null,
    onRequestBridgeStatus = null,
    onWebSerialRxBytes = null,
    onExternalTxByte = null,
    tcpBridgePort = 7777,
  } = {}) {
    this.containerEl = containerEl;
    this.onSendBytes = typeof onSendBytes === 'function' ? onSendBytes : null;
    this.onToggleTcpBridge = typeof onToggleTcpBridge === 'function' ? onToggleTcpBridge : null;
    this.onRequestBridgeStatus = typeof onRequestBridgeStatus === 'function' ? onRequestBridgeStatus : null;
    this.onWebSerialRxBytes = typeof onWebSerialRxBytes === 'function' ? onWebSerialRxBytes : null;
    this.onExternalTxByte = typeof onExternalTxByte === 'function' ? onExternalTxByte : null;
    this.baudRate = Number(defaultBaud) > 0 ? Number(defaultBaud) : 115200;
    this.baudScale = 1; // Turbo/Scaled Baud multiplier (1x, 10x, 100x, 1000x)
    this.displayMode = 'ascii'; // 'ascii' | 'hex'
    this.lineEnding = '\r\n';
    this.directKeyCapture = false;
    this._lastClockHz = 100_000_000;

    this._txBlinkTimer = null;
    this._rxBlinkTimer = null;
    this._dom = null;

    // External WebSerial & Local TCP Python/PuTTY Bridge state
    this._serialPort = null;
    this._serialReader = null;
    this._serialWriter = null;
    this._serialConnected = false;
    this._serialClosing = false;
    this._pythonDrawerOpen = false;
    this._bridgeBusy = false;
    this._bridgeStatus = {
      running: false,
      host: '127.0.0.1',
      tcpPort: Number(tcpBridgePort) > 0 ? Number(tcpBridgePort) : 7777,
      tcpClients: 0,
    };

    // Persistent terminal buffers & decoder state
    this._rxFromFpgaBytes = [];
    this._displayEntries = []; // Interleaved DOM-only log: { kind: 'tx', text } | { kind: 'ext', source, text }
    this.txByteCount = 0; // FPGA -> PC (RsTx A18)
    this.rxByteCount = 0; // PC -> FPGA (RsRx B18)
    this.framingErrors = 0;

    this._resetDecoderTimeline();

    if (containerEl && typeof document !== 'undefined') {
      ensurePeripheralStyles();
      this._buildDom(containerEl);
      if (this.onRequestBridgeStatus) {
        Promise.resolve()
          .then(() => this.onRequestBridgeStatus())
          .then((status) => {
            if (status && typeof status === 'object') {
              this.setTcpBridgeStatus(status);
            }
          })
          .catch(() => {});
      }
    }
  }

  _resetDecoderTimeline() {
    this._currentCycle = 0;
    this._lineLevel = 1; // UART idle high
    this._rxState = 'IDLE'; // 'IDLE' | 'START' | 'DATA' | 'STOP'
    this._startEdgeCycle = 0;
    this._nextSampleCycle = Infinity;
    this._bitIndex = 0;
    this._shiftReg = 0;
  }

  get effectiveBaudRate() {
    return this.baudRate * this.baudScale;
  }

  _buildDom(containerEl) {
    containerEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'b3p-card';

    const header = document.createElement('div');
    header.className = 'b3p-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'b3p-title-group';

    const title = document.createElement('span');
    title.className = 'b3p-title';
    title.textContent = 'USB-UART Bridge (8N1)';

    const pinTag = document.createElement('span');
    pinTag.className = 'b3p-pin-tag';
    pinTag.textContent = 'RsTx:A18 • RsRx:B18';

    const txLedWrap = document.createElement('span');
    txLedWrap.className = 'b3p-led-pill';
    const txDot = document.createElement('span');
    txDot.className = 'b3p-led-dot';
    txLedWrap.append(txDot, document.createTextNode('TX'));

    const rxLedWrap = document.createElement('span');
    rxLedWrap.className = 'b3p-led-pill';
    const rxDot = document.createElement('span');
    rxDot.className = 'b3p-led-dot';
    rxLedWrap.append(rxDot, document.createTextNode('RX'));

    titleGroup.append(title, pinTag, txLedWrap, rxLedWrap);

    const controls = document.createElement('div');
    controls.className = 'b3p-controls';

    const baudSelect = document.createElement('select');
    baudSelect.className = 'b3p-select';
    baudSelect.title = 'UART Baud Rate';
    const rates = STANDARD_BAUD_RATES.includes(this.baudRate)
      ? STANDARD_BAUD_RATES
      : [this.baudRate, ...STANDARD_BAUD_RATES];
    for (const rate of rates) {
      const opt = document.createElement('option');
      opt.value = String(rate);
      opt.textContent = `${rate} baud`;
      if (rate === this.baudRate) opt.selected = true;
      baudSelect.appendChild(opt);
    }
    baudSelect.addEventListener('change', () => {
      this.setBaudRate(Number(baudSelect.value));
    });

    const scaleSelect = document.createElement('select');
    scaleSelect.className = 'b3p-select';
    scaleSelect.title = 'Turbo / Scaled Baud Multiplier';
    for (const factor of TURBO_BAUD_SCALES) {
      const opt = document.createElement('option');
      opt.value = String(factor);
      opt.textContent = factor === 1 ? '1× Baud' : `${factor}× Turbo`;
      if (factor === this.baudScale) opt.selected = true;
      scaleSelect.appendChild(opt);
    }
    scaleSelect.addEventListener('change', () => {
      this.setBaudScale(Number(scaleSelect.value));
    });

    const btnMode = document.createElement('button');
    btnMode.type = 'button';
    btnMode.className = 'b3p-btn';
    btnMode.textContent = 'HEX Inspector';
    btnMode.title = 'Switch between ASCII Terminal and HEX Inspector';
    btnMode.addEventListener('click', () => {
      this.displayMode = this.displayMode === 'ascii' ? 'hex' : 'ascii';
      btnMode.classList.toggle('is-active', this.displayMode === 'hex');
      btnMode.textContent = this.displayMode === 'hex' ? 'ASCII View' : 'HEX Inspector';
      this._renderScreen();
    });

    const btnKeyCap = document.createElement('button');
    btnKeyCap.type = 'button';
    btnKeyCap.className = 'b3p-btn';
    btnKeyCap.textContent = 'Keypress';
    btnKeyCap.title = 'Forward direct keypresses inside terminal directly to FPGA RsRx (B18)';
    btnKeyCap.addEventListener('click', () => {
      this.directKeyCapture = !this.directKeyCapture;
      btnKeyCap.classList.toggle('is-active', this.directKeyCapture);
      if (this.directKeyCapture) screen.focus();
    });

    const btnClear = document.createElement('button');
    btnClear.type = 'button';
    btnClear.className = 'b3p-btn';
    btnClear.textContent = 'Clear';
    btnClear.addEventListener('click', () => this.clearScreen());

    controls.append(baudSelect, scaleSelect, btnMode, btnKeyCap, btnClear);
    header.append(titleGroup, controls);

    // ---- External Hardware Bridge Toolbar (WebSerial COM + Local Python/PuTTY TCP) ----
    const bridgeBar = document.createElement('div');
    bridgeBar.className = 'b3p-uart-bridgebar';

    const bridgeLeft = document.createElement('div');
    bridgeLeft.className = 'b3p-uart-bridge-group';

    const btnWebSerial = document.createElement('button');
    btnWebSerial.type = 'button';
    btnWebSerial.className = 'b3p-btn';
    btnWebSerial.textContent = 'WebSerial (COM)';
    btnWebSerial.title = 'Connect a physical COM / USB-UART device directly to FPGA RsTx & RsRx';
    btnWebSerial.addEventListener('click', () => {
      this._toggleWebSerial();
    });

    const btnTcpBridge = document.createElement('button');
    btnTcpBridge.type = 'button';
    btnTcpBridge.className = 'b3p-btn';
    btnTcpBridge.textContent = 'Python / PuTTY Bridge';
    btnTcpBridge.title = 'Start/stop local TCP UART bridge for Python scripts & PuTTY Raw TCP';
    btnTcpBridge.addEventListener('click', () => {
      this._toggleTcpBridge();
    });

    const btnPythonCode = document.createElement('button');
    btnPythonCode.type = 'button';
    btnPythonCode.className = 'b3p-btn';
    btnPythonCode.textContent = 'Python Code';
    btnPythonCode.title = 'Show copyable Python / PuTTY Raw TCP connection snippet';
    btnPythonCode.addEventListener('click', () => {
      this._pythonDrawerOpen = !this._pythonDrawerOpen;
      btnPythonCode.classList.toggle('is-active', this._pythonDrawerOpen);
      pythonDrawer.classList.toggle('is-open', this._pythonDrawerOpen);
    });

    bridgeLeft.append(btnWebSerial, btnTcpBridge, btnPythonCode);

    const bridgeStatusPill = document.createElement('span');
    bridgeStatusPill.className = 'b3p-bridge-pill';
    bridgeStatusPill.textContent = 'Bridge: OFF';

    bridgeBar.append(bridgeLeft, bridgeStatusPill);

    const noticeBar = document.createElement('div');
    noticeBar.className = 'b3p-uart-notice';

    const pythonDrawer = document.createElement('div');
    pythonDrawer.className = 'b3p-python-drawer';

    const pyHead = document.createElement('div');
    pyHead.className = 'b3p-python-head';

    const pyLabel = document.createElement('span');
    pyLabel.textContent = 'VoiceBridge Python / PuTTY Raw TCP Snippet (127.0.0.1:7777)';

    const btnCopyPy = document.createElement('button');
    btnCopyPy.type = 'button';
    btnCopyPy.className = 'b3p-btn';
    btnCopyPy.textContent = 'Copy';
    btnCopyPy.addEventListener('click', async () => {
      const code = this._buildPythonSnippet();
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(code);
          btnCopyPy.textContent = 'Copied!';
          setTimeout(() => { btnCopyPy.textContent = 'Copy'; }, 1200);
        }
      } catch {
        // Ignore clipboard denial; snippet has user-select: all
      }
    });

    pyHead.append(pyLabel, btnCopyPy);

    const pythonPre = document.createElement('pre');
    pythonPre.className = 'b3p-python-pre';
    pythonPre.textContent = this._buildPythonSnippet();

    pythonDrawer.append(pyHead, pythonPre);

    const screen = document.createElement('div');
    screen.className = 'b3p-uart-screen';
    screen.tabIndex = 0;
    screen.setAttribute('role', 'log');
    screen.setAttribute('aria-label', 'Basys 3 UART Console Output');
    screen.addEventListener('keydown', (ev) => {
      if (!this.directKeyCapture) return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      let byte = -1;
      if (ev.key === 'Enter') byte = 0x0d;
      else if (ev.key === 'Backspace') byte = 0x08;
      else if (ev.key === 'Tab') byte = 0x09;
      else if (ev.key === 'Escape') byte = 0x1b;
      else if (ev.key.length === 1) byte = ev.key.charCodeAt(0) & 0xff;
      if (byte >= 0) {
        ev.preventDefault();
        this.sendBytes(new Uint8Array([byte]));
      }
    });

    const txBar = document.createElement('div');
    txBar.className = 'b3p-uart-txbar';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'b3p-input';
    input.placeholder = 'Send string to FPGA RsRx (B18)...';

    const eolSelect = document.createElement('select');
    eolSelect.className = 'b3p-select';
    eolSelect.title = 'Line ending appended on Send';
    for (const [label, val] of [['+ \\r\\n', '\r\n'], ['+ \\n', '\n'], ['+ \\r', '\r'], ['Raw', '']]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = label;
      eolSelect.appendChild(opt);
    }
    eolSelect.addEventListener('change', () => {
      this.lineEnding = eolSelect.value;
      btnSend.textContent = eolSelect.value === '\r\n'
        ? 'Send (\\r\\n)'
        : eolSelect.value === '\n'
          ? 'Send (\\n)'
          : eolSelect.value === '\r'
            ? 'Send (\\r)'
            : 'Send';
    });

    const btnSend = document.createElement('button');
    btnSend.type = 'button';
    btnSend.className = 'b3p-btn is-active';
    btnSend.textContent = 'Send (\\r\\n)';

    const triggerInputSend = () => {
      const raw = input.value;
      if (!raw && !this.lineEnding) return;
      this.sendString(raw + this.lineEnding);
      input.value = '';
    };

    btnSend.addEventListener('click', triggerInputSend);
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        triggerInputSend();
      }
    });

    txBar.append(input, eolSelect, btnSend);

    const footer = document.createElement('div');
    footer.className = 'b3p-footer';

    const statsEl = document.createElement('span');
    const bitClkEl = document.createElement('span');
    footer.append(statsEl, bitClkEl);

    card.append(header, bridgeBar, noticeBar, pythonDrawer, screen, txBar, footer);
    containerEl.appendChild(card);

    this._dom = {
      card,
      screen,
      baudSelect,
      scaleSelect,
      txDot,
      rxDot,
      statsEl,
      bitClkEl,
      btnWebSerial,
      btnTcpBridge,
      btnPythonCode,
      bridgeStatusPill,
      noticeBar,
      pythonDrawer,
      pythonPre,
      pyLabel,
    };

    this._syncBridgeDom();
    this._renderScreen();
    this._updateFooterDom();
  }

  _buildPythonSnippet() {
    const host = this._bridgeStatus.host || '127.0.0.1';
    const port = this._bridgeStatus.tcpPort || 7777;
    return [
      'import socket',
      `# VoiceBridge Python / PuTTY (Raw TCP) -> Virtual Basys 3 UART`,
      `with socket.create_connection(("${host}", ${port})) as sock:`,
      '    sock.settimeout(2.0)',
      '    sock.sendall(b"HELLO BASYS3\\r\\n")',
      '    data = sock.recv(256)',
      '    print("FPGA RsTx:", data.decode("utf-8", errors="replace"))',
    ].join('\n');
  }

  _showNotice(message, durationMs = 4500) {
    if (!this._dom?.noticeBar) return;
    this._dom.noticeBar.textContent = message;
    this._dom.noticeBar.classList.add('is-visible');
    if (this._noticeTimer) clearTimeout(this._noticeTimer);
    if (durationMs > 0) {
      this._noticeTimer = setTimeout(() => {
        if (this._dom?.noticeBar) {
          this._dom.noticeBar.classList.remove('is-visible');
        }
      }, durationMs);
    }
  }

  _syncBridgeDom() {
    if (!this._dom) return;
    const { running, host, tcpPort, tcpClients } = this._bridgeStatus;
    const { btnTcpBridge, bridgeStatusPill, pythonPre, pyLabel, btnWebSerial } = this._dom;

    if (btnTcpBridge) {
      btnTcpBridge.classList.toggle('is-active', Boolean(running));
      btnTcpBridge.textContent = running ? 'Stop TCP Bridge' : 'Python / PuTTY Bridge';
    }
    if (bridgeStatusPill) {
      bridgeStatusPill.classList.toggle('is-on', Boolean(running));
      bridgeStatusPill.textContent = running
        ? `Bridge: ${host || '127.0.0.1'}:${tcpPort || 7777} (${Number(tcpClients) || 0} clients)`
        : 'Bridge: OFF';
    }
    if (pythonPre) {
      pythonPre.textContent = this._buildPythonSnippet();
    }
    if (pyLabel) {
      pyLabel.textContent = `VoiceBridge Python / PuTTY Raw TCP Snippet (${host || '127.0.0.1'}:${tcpPort || 7777})`;
    }
    if (btnWebSerial) {
      btnWebSerial.classList.toggle('is-active', this._serialConnected);
      btnWebSerial.textContent = this._serialConnected
        ? `COM Connected (${this.baudRate})`
        : 'WebSerial (COM)';
    }
  }

  async _toggleTcpBridge() {
    if (this._bridgeBusy) return;
    if (!this.onToggleTcpBridge) {
      this._showNotice('Local Python / PuTTY TCP bridge requires the Node.js backend server.');
      return;
    }

    this._bridgeBusy = true;
    try {
      const nextEnable = !this._bridgeStatus.running;
      const res = await this.onToggleTcpBridge(nextEnable, this._bridgeStatus.tcpPort);
      if (res && typeof res === 'object') {
        this.setTcpBridgeStatus(res);
      }
    } catch (err) {
      this._showNotice(`TCP Bridge error: ${err?.message || String(err)}`);
    } finally {
      this._bridgeBusy = false;
    }
  }

  async _toggleWebSerial() {
    if (this._serialConnected) {
      await this._disconnectWebSerial();
      return;
    }

    if (typeof navigator === 'undefined' || !('serial' in navigator)) {
      this._showNotice('WebSerial is not supported in this browser. Use Chrome or Edge over localhost/HTTPS.');
      return;
    }

    try {
      const port = await navigator.serial.requestPort();
      await port.open({ baudRate: this.baudRate });
      this._serialPort = port;
      this._serialConnected = true;
      this._serialClosing = false;
      this._serialWriter = port.writable ? port.writable.getWriter() : null;
      this._syncBridgeDom();
      this._showNotice(`WebSerial COM port opened @ ${this.baudRate} baud (8N1).`, 3000);
      this._runWebSerialReadLoop(port);
    } catch (err) {
      if (err?.name !== 'NotFoundError') {
        this._showNotice(`WebSerial connection failed: ${err?.message || String(err)}`);
      }
      await this._disconnectWebSerial();
    }
  }

  async _runWebSerialReadLoop(port) {
    if (!port || !port.readable) return;
    try {
      const reader = port.readable.getReader();
      this._serialReader = reader;
      while (this._serialConnected && !this._serialClosing) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.length > 0) {
          const chunk = value instanceof Uint8Array ? value : Uint8Array.from(value);
          if (this.onWebSerialRxBytes) {
            this._recordExternalRxBadge(chunk, 'COM');
            this.rxByteCount += chunk.length;
            this._blinkLed('rx');
            this._updateFooterDom();
            this._renderScreen();
            this.onWebSerialRxBytes(chunk, this.baudRate);
          } else {
            this.injectExternalRxBytes(chunk, 'COM');
          }
        }
      }
    } catch (err) {
      if (!this._serialClosing) {
        this._showNotice(`WebSerial read stopped: ${err?.message || String(err)}`);
      }
    } finally {
      if (this._serialReader) {
        try {
          this._serialReader.releaseLock();
        } catch {
          // Ignore
        }
        this._serialReader = null;
      }
      if (!this._serialClosing && this._serialConnected) {
        await this._disconnectWebSerial();
      }
    }
  }

  async _disconnectWebSerial() {
    this._serialClosing = true;
    this._serialConnected = false;

    if (this._serialReader) {
      try {
        await this._serialReader.cancel();
      } catch {
        // Ignore
      }
      try {
        this._serialReader.releaseLock();
      } catch {
        // Ignore
      }
      this._serialReader = null;
    }

    if (this._serialWriter) {
      try {
        this._serialWriter.releaseLock();
      } catch {
        // Ignore
      }
      this._serialWriter = null;
    }

    if (this._serialPort) {
      try {
        await this._serialPort.close();
      } catch {
        // Ignore
      }
      this._serialPort = null;
    }

    this._syncBridgeDom();
  }

  /**
   * Updates the Python / PuTTY Local TCP Bridge status badge and controls.
   * @param {{ running?: boolean, host?: string, tcpPort?: number, tcpClients?: number }} status
   */
  setTcpBridgeStatus({ running = false, host = '127.0.0.1', tcpPort = 7777, tcpClients = 0 } = {}) {
    this._bridgeStatus = {
      running: Boolean(running),
      host: host || this._bridgeStatus.host || '127.0.0.1',
      tcpPort: Number(tcpPort) > 0 ? Number(tcpPort) : (this._bridgeStatus.tcpPort || 7777),
      tcpClients: Number.isFinite(Number(tcpClients)) ? Number(tcpClients) : 0,
    };
    this._syncBridgeDom();
  }

  _recordExternalRxBadge(payload, sourceLabel = 'Bridge') {
    let text = '';
    for (let i = 0; i < payload.length; i++) {
      const b = payload[i];
      if (b >= 0x20 && b <= 0x7e) text += String.fromCharCode(b);
      else if (b === 0x0d) text += '\\r';
      else if (b === 0x0a) text += '\\n';
      else text += `\\x${b.toString(16).toUpperCase().padStart(2, '0')}`;
    }
    this._displayEntries.push({
      kind: 'ext',
      source: String(sourceLabel || 'Bridge'),
      text,
    });
    if (this._displayEntries.length > 512) {
      this._displayEntries.splice(0, this._displayEntries.length - 512);
    }
  }

  /**
   * Injects external RX bytes (e.g. from Local Python/PuTTY TCP Bridge or WebSerial COM),
   * displays them in the terminal with a subtle source badge, and forwards them to FPGA RsRx.
   *
   * @param {Uint8Array|ArrayLike<number>|string} uint8Array
   * @param {string} [sourceLabel='Bridge']
   */
  injectExternalRxBytes(uint8Array, sourceLabel = 'Bridge') {
    let payload;
    if (typeof uint8Array === 'string') {
      payload = typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(uint8Array)
        : Uint8Array.from(Array.from(uint8Array, (ch) => ch.charCodeAt(0) & 0xff));
    } else if (uint8Array instanceof Uint8Array) {
      payload = uint8Array;
    } else {
      payload = Uint8Array.from(uint8Array || []);
    }
    if (payload.length === 0) return;

    this._recordExternalRxBadge(payload, sourceLabel);
    this.sendBytes(payload);
    this._renderScreen();
  }

  /**
   * Forwards one decoded FPGA RsTx byte to any connected WebSerial COM port
   * and notifies `this.onExternalTxByte(byteVal)` (e.g. for TCP Python/PuTTY Bridge).
   *
   * @param {number} byteVal
   */
  forwardTxByteToExternal(byteVal) {
    const b = byteVal & 0xff;
    if (this._serialConnected && this._serialWriter) {
      this._serialWriter.write(new Uint8Array([b])).catch(() => {});
    }
    if (typeof this.onExternalTxByte === 'function') {
      this.onExternalTxByte(b);
    }
  }

  /**
   * Sets the nominal UART baud rate (e.g. 115200, 57600, 38400, 19200, 9600).
   */
  setBaudRate(baud) {
    const numeric = Number(baud);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    this.baudRate = numeric;
    if (this._dom && this._dom.baudSelect) {
      let matched = false;
      for (const opt of this._dom.baudSelect.options) {
        if (Number(opt.value) === numeric) {
          opt.selected = true;
          matched = true;
          break;
        }
      }
      if (!matched) {
        const opt = document.createElement('option');
        opt.value = String(numeric);
        opt.textContent = `${numeric} baud`;
        opt.selected = true;
        this._dom.baudSelect.prepend(opt);
      }
    }
    this._updateFooterDom();
  }

  /**
   * Sets Turbo / Scaled Baud multiplier (e.g. 1, 10, 100, 1000).
   */
  setBaudScale(scaleFactor) {
    const numeric = Number(scaleFactor);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    this.baudScale = numeric;
    if (this._dom && this._dom.scaleSelect) {
      this._dom.scaleSelect.value = String(numeric);
    }
    this._updateFooterDom();
  }

  /**
   * Clears visible terminal history while preserving live mid-frame decoder sync.
   */
  clearScreen() {
    this._rxFromFpgaBytes.length = 0;
    this._displayEntries.length = 0;
    this.txByteCount = 0;
    this.rxByteCount = 0;
    this.framingErrors = 0;
    this._renderScreen();
    this._updateFooterDom();
  }

  /**
   * Full hardware + console reset.
   */
  reset() {
    this._resetDecoderTimeline();
    this.clearScreen();
  }

  /**
   * Sends raw bytes from PC -> FPGA RsRx (B18) via onSendBytes callback.
   * @param {Uint8Array|ArrayLike<number>} bytes
   */
  sendBytes(bytes) {
    const payload = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes || []);
    if (payload.length === 0) return;
    this.rxByteCount += payload.length;
    this._blinkLed('rx');
    this._updateFooterDom();
    if (this.onSendBytes) {
      this.onSendBytes(payload, this.effectiveBaudRate);
    }
  }

  /**
   * Encodes UTF-8/ASCII text and sends to FPGA RsRx (B18).
   * @param {string} text
   */
  sendString(text) {
    if (!text) return;
    const bytes = typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(text)
      : Uint8Array.from(Array.from(text, (ch) => ch.charCodeAt(0) & 0xff));
    this.sendBytes(bytes);
  }

  /**
   * Exact Cycle-Timestamp Async 8N1 Decoder on RsTx (A18):
   * - Reconstructs piecewise-constant line waveform across stepCycles() batches
   *   without losing mid-frame state across batch boundaries.
   * - Detects 1 -> 0 falling edge (start bit), verifies mid-start at +0.5 * bitCycles
   *   to reject glitches, samples 8 data bits LSB-first at +1.5 .. +8.5 * bitCycles,
   *   and validates stop bit (1) at +9.5 * bitCycles.
   *
   * @param {Array<[number, number]>|null} transitions - [cycle, bitVal] pairs
   * @param {number} totalCycles - cumulative simulated clock cycles at end of batch
   * @param {number} clockHz - Basys 3 system clock in Hz (default 100_000_000)
   * @returns {Uint8Array} newly decoded bytes in this batch
   */
  feedTxTransitions(transitions, totalCycles, clockHz = 100_000_000) {
    if (clockHz > 0) this._lastClockHz = clockHz;
    const effBaud = this.effectiveBaudRate;
    const bitCycles = this._lastClockHz / effBaud;

    const list = Array.isArray(transitions) ? transitions : [];

    // Handle simulator reset where cumulative totalCycles moved backwards
    if (
      (typeof totalCycles === 'number' && totalCycles < this._currentCycle) ||
      (list.length > 0 && list[0][0] < this._currentCycle)
    ) {
      this._resetDecoderTimeline();
    }

    const decodedNow = [];

    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      if (!entry) continue;
      const edgeCycle = Number(entry[0]);
      const bitVal = entry[1] ? 1 : 0;
      if (!Number.isFinite(edgeCycle)) continue;

      if (edgeCycle > this._currentCycle) {
        this._advanceWaveformTo(edgeCycle, bitCycles, decodedNow);
      }

      // Detect 1 -> 0 falling edge while UART receiver is idle
      if (this._lineLevel === 1 && bitVal === 0 && this._rxState === 'IDLE') {
        this._rxState = 'START';
        this._startEdgeCycle = edgeCycle;
        this._nextSampleCycle = edgeCycle + 0.5 * bitCycles;
      }

      this._lineLevel = bitVal;
      if (edgeCycle > this._currentCycle) {
        this._currentCycle = edgeCycle;
      }
    }

    const endCycle = Number.isFinite(totalCycles)
      ? Number(totalCycles)
      : this._currentCycle;

    if (endCycle > this._currentCycle) {
      this._advanceWaveformTo(endCycle, bitCycles, decodedNow);
    }

    if (list.length > 0 || decodedNow.length > 0) {
      this._blinkLed('tx');
    }

    if (decodedNow.length > 0) {
      let chunkText = '';
      for (let i = 0; i < decodedNow.length; i++) {
        const b = decodedNow[i];
        this._rxFromFpgaBytes.push(b);
        this.forwardTxByteToExternal(b);
        if (b === 0x0d) {
          if (decodedNow[i + 1] !== 0x0a) chunkText += '\n';
        } else if (b === 0x0a || b === 0x09 || (b >= 0x20 && b <= 0x7e)) {
          chunkText += String.fromCharCode(b);
        } else {
          chunkText += `\\x${b.toString(16).toUpperCase().padStart(2, '0')}`;
        }
      }
      if (chunkText) {
        const prev = this._displayEntries[this._displayEntries.length - 1];
        if (prev && prev.kind === 'tx') {
          prev.text += chunkText;
          if (prev.text.length > 16384) prev.text = prev.text.slice(-16384);
        } else {
          this._displayEntries.push({ kind: 'tx', text: chunkText });
          if (this._displayEntries.length > 512) {
            this._displayEntries.splice(0, this._displayEntries.length - 512);
          }
        }
      }
      // Cap retained display buffer to 16 KB so long runs stay snappy
      if (this._rxFromFpgaBytes.length > 16384) {
        this._rxFromFpgaBytes.splice(0, this._rxFromFpgaBytes.length - 16384);
      }
      this.txByteCount += decodedNow.length;
      this._renderScreen();
      this._updateFooterDom();
    } else if (list.length > 0) {
      this._updateFooterDom();
    }

    return Uint8Array.from(decodedNow);
  }

  _advanceWaveformTo(targetCycle, bitCycles, outBytes) {
    while (this._rxState !== 'IDLE' && this._nextSampleCycle <= targetCycle) {
      this._currentCycle = this._nextSampleCycle;
      const sampledBit = this._lineLevel;

      if (this._rxState === 'START') {
        if (sampledBit === 0) {
          this._rxState = 'DATA';
          this._bitIndex = 0;
          this._shiftReg = 0;
          this._nextSampleCycle = this._startEdgeCycle + 1.5 * bitCycles;
        } else {
          // Narrow start glitch rejected at +0.5 bit period
          this._rxState = 'IDLE';
          this._nextSampleCycle = Infinity;
        }
      } else if (this._rxState === 'DATA') {
        if (sampledBit === 1) {
          this._shiftReg |= (1 << this._bitIndex);
        }
        this._bitIndex++;
        if (this._bitIndex < 8) {
          this._nextSampleCycle = this._startEdgeCycle + (1.5 + this._bitIndex) * bitCycles;
        } else {
          this._rxState = 'STOP';
          this._nextSampleCycle = this._startEdgeCycle + 9.5 * bitCycles;
        }
      } else if (this._rxState === 'STOP') {
        if (sampledBit === 1) {
          outBytes.push(this._shiftReg & 0xff);
        } else {
          this.framingErrors++;
        }
        this._rxState = 'IDLE';
        this._nextSampleCycle = Infinity;
      }
    }
    this._currentCycle = targetCycle;
  }

  _blinkLed(which) {
    if (!this._dom) return;
    if (which === 'tx') {
      this._dom.txDot.classList.add('tx-on');
      if (this._txBlinkTimer) clearTimeout(this._txBlinkTimer);
      this._txBlinkTimer = setTimeout(() => {
        if (this._dom) this._dom.txDot.classList.remove('tx-on');
      }, 90);
    } else {
      this._dom.rxDot.classList.add('rx-on');
      if (this._rxBlinkTimer) clearTimeout(this._rxBlinkTimer);
      this._rxBlinkTimer = setTimeout(() => {
        if (this._dom) this._dom.rxDot.classList.remove('rx-on');
      }, 90);
    }
  }

  _renderScreen() {
    if (!this._dom) return;
    const { screen } = this._dom;
    screen.classList.toggle('is-hex', this.displayMode === 'hex');

    if (this._rxFromFpgaBytes.length === 0 && this._displayEntries.length === 0) {
      screen.textContent = this.displayMode === 'hex'
        ? '// Waiting for 8N1 frames on RsTx (A18)...'
        : 'Waiting for UART output on RsTx (A18)...';
      return;
    }

    if (this.displayMode === 'hex') {
      screen.textContent = this._rxFromFpgaBytes.length > 0
        ? this._formatHexDump(this._rxFromFpgaBytes)
        : '// Waiting for 8N1 frames on RsTx (A18)...';
    } else if (this._displayEntries.some((e) => e.kind === 'ext')) {
      screen.innerHTML = '';
      for (let i = 0; i < this._displayEntries.length; i++) {
        const entry = this._displayEntries[i];
        if (entry.kind === 'tx') {
          screen.appendChild(document.createTextNode(entry.text));
        } else {
          const line = document.createElement('span');
          line.className = 'b3p-uart-ext-line';
          const tag = document.createElement('span');
          tag.className = 'b3p-uart-ext-tag';
          tag.textContent = `[${entry.source} → RsRx]`;
          line.append(tag, document.createTextNode(entry.text));
          screen.appendChild(line);
          screen.appendChild(document.createTextNode('\n'));
        }
      }
    } else {
      screen.textContent = this.getDecodedText();
    }
    screen.scrollTop = screen.scrollHeight;
  }

  _formatHexDump(bytes) {
    const lines = [];
    for (let offset = 0; offset < bytes.length; offset += 16) {
      const slice = bytes.slice(offset, offset + 16);
      const addr = offset.toString(16).toUpperCase().padStart(4, '0');
      const hexCols = slice
        .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
        .join(' ')
        .padEnd(47, ' ');
      const asciiCols = slice
        .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.'))
        .join('');
      lines.push(`${addr}: ${hexCols} | ${asciiCols}`);
    }
    return lines.join('\n');
  }

  _updateFooterDom() {
    if (!this._dom) return;
    const bitClks = Math.round(this._lastClockHz / this.effectiveBaudRate);
    const errPart = this.framingErrors > 0 ? ` | Framing Err: ${this.framingErrors}` : '';
    this._dom.statsEl.textContent = `TX(A18): ${this.txByteCount} B | RX(B18): ${this.rxByteCount} B${errPart}`;
    this._dom.bitClkEl.textContent = `${bitClks} clk/bit @ ${(this._lastClockHz / 1e6).toFixed(0)}MHz`;
  }

  /**
   * Returns all currently retained decoded bytes from FPGA RsTx (A18).
   */
  getDecodedBytes() {
    return Uint8Array.from(this._rxFromFpgaBytes);
  }

  /**
   * Returns decoded ASCII/Latin-1 string (normalizing \r\n cleanly for display/tests).
   */
  getDecodedText() {
    let out = '';
    for (let i = 0; i < this._rxFromFpgaBytes.length; i++) {
      const b = this._rxFromFpgaBytes[i];
      if (b === 0x0d) {
        if (this._rxFromFpgaBytes[i + 1] === 0x0a) continue;
        out += '\n';
      } else if (b === 0x0a || b === 0x09 || (b >= 0x20 && b <= 0x7e)) {
        out += String.fromCharCode(b);
      } else {
        out += `\\x${b.toString(16).toUpperCase().padStart(2, '0')}`;
      }
    }
    return out;
  }

  destroy() {
    if (this._txBlinkTimer) clearTimeout(this._txBlinkTimer);
    if (this._rxBlinkTimer) clearTimeout(this._rxBlinkTimer);
    if (this._noticeTimer) clearTimeout(this._noticeTimer);
    if (this._serialConnected || this._serialPort) {
      this._disconnectWebSerial().catch(() => {});
    }
    if (this.containerEl) {
      this.containerEl.innerHTML = '';
    }
    this._dom = null;
  }
}

/* ========================================================================== *
 * 3. Basys3PmodInspector — JA, JB, JC, JXADC Logic LEDs & Input Stimulus     *
 * ========================================================================== */

export class Basys3PmodInspector {
  /**
   * @param {HTMLElement|null} containerEl
   * @param {{ onToggleInput?: (header: string, bitIndex: number, val: number) => void }} options
   */
  constructor(containerEl = null, { onToggleInput = null } = {}) {
    this.containerEl = containerEl;
    this.onToggleInput = typeof onToggleInput === 'function' ? onToggleInput : null;
    this.activeTab = 'ALL'; // 'ALL' | 'JA' | 'JB' | 'JC' | 'JXADC'

    this.outputState = { JA: 0, JB: 0, JC: 0, JXADC: 0 };
    this.inputStimulus = { JA: 0, JB: 0, JC: 0, JXADC: 0 };

    this._dom = null;
    if (containerEl && typeof document !== 'undefined') {
      ensurePeripheralStyles();
      this._buildDom(containerEl);
    }
  }

  _buildDom(containerEl) {
    containerEl.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'b3p-card';

    const header = document.createElement('div');
    header.className = 'b3p-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'b3p-title-group';

    const title = document.createElement('span');
    title.className = 'b3p-title';
    title.textContent = 'PMOD Headers Inspector';

    const sub = document.createElement('span');
    sub.className = 'b3p-pin-tag';
    sub.textContent = 'Click pin to toggle input stimulus';

    titleGroup.append(title, sub);

    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'b3p-pmod-tabs';

    const tabButtons = {};
    for (const tabName of ['ALL', 'JA', 'JB', 'JC', 'JXADC']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `b3p-btn${tabName === this.activeTab ? ' is-active' : ''}`;
      btn.textContent = tabName;
      btn.addEventListener('click', () => {
        this.activeTab = tabName;
        for (const [k, b] of Object.entries(tabButtons)) {
          b.classList.toggle('is-active', k === tabName);
        }
        this._updateVisibilityDom();
      });
      tabButtons[tabName] = btn;
      tabsWrap.appendChild(btn);
    }

    header.append(titleGroup, tabsWrap);

    const body = document.createElement('div');
    body.className = 'b3p-pmod-body';

    const boxes = {};
    const hexLabels = {};
    const pinCells = {};

    for (const [hdrKey, spec] of Object.entries(PMOD_HEADER_SPECS)) {
      const box = document.createElement('div');
      box.className = 'b3p-pmod-box';

      const boxHead = document.createElement('div');
      boxHead.className = 'b3p-pmod-box-head';

      const nameEl = document.createElement('span');
      nameEl.style.fontWeight = '600';
      nameEl.style.color = '#e2e8f0';
      nameEl.textContent = `${hdrKey} [7:0]`;

      const hexEl = document.createElement('span');
      hexEl.style.color = '#93c5fd';
      hexEl.textContent = '0x00';

      boxHead.append(nameEl, hexEl);

      const grid = document.createElement('div');
      grid.className = 'b3p-pmod-grid';

      pinCells[hdrKey] = [];

      // Top row JA[0..3] (PMOD physical pins 1..4), bottom row JA[4..7] (physical pins 7..10)
      for (let bit = 0; bit < 8; bit++) {
        const ball = spec.pins[bit];
        const physPin = bit < 4 ? bit + 1 : bit + 3;
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'b3p-pmod-pin';
        cell.title = `${hdrKey}[${bit}] — Package Pin ${ball} (PMOD Pin ${physPin}) — Click to toggle stimulus`;

        const bitLabel = document.createElement('span');
        bitLabel.textContent = `${hdrKey}[${bit}]`;

        const led = document.createElement('span');
        led.className = 'b3p-pmod-pin-led';

        const logicText = document.createElement('span');
        logicText.textContent = '0';

        const ballLabel = document.createElement('span');
        ballLabel.className = 'b3p-pmod-pin-ball';
        ballLabel.textContent = ball;

        cell.append(bitLabel, led, logicText, ballLabel);
        cell.addEventListener('click', () => {
          this.toggleInput(hdrKey, bit);
        });

        pinCells[hdrKey].push({ cell, logicText });
        grid.appendChild(cell);
      }

      box.append(boxHead, grid);
      body.appendChild(box);
      boxes[hdrKey] = box;
      hexLabels[hdrKey] = hexEl;
    }

    card.append(header, body);
    containerEl.appendChild(card);

    this._dom = {
      card,
      boxes,
      hexLabels,
      pinCells,
    };

    this._refreshPinsDom();
  }

  _updateVisibilityDom() {
    if (!this._dom) return;
    for (const [hdrKey, box] of Object.entries(this._dom.boxes)) {
      box.style.display = (this.activeTab === 'ALL' || this.activeTab === hdrKey) ? '' : 'none';
    }
  }

  /**
   * Toggles (or sets) input stimulus on `header` ('JA'|'JB'|'JC'|'JXADC') bit `0..7`
   * and invokes `onToggleInput(header, bitIndex, val)`.
   */
  toggleInput(header, bitIndex, explicitVal = undefined) {
    const hdr = String(header || '').toUpperCase();
    if (!(hdr in PMOD_HEADER_SPECS)) return 0;
    const bit = Number(bitIndex);
    if (!Number.isInteger(bit) || bit < 0 || bit > 7) return 0;

    const curBit = (this.inputStimulus[hdr] >>> bit) & 1;
    const nextVal = explicitVal === undefined ? (curBit ^ 1) : (explicitVal ? 1 : 0);

    if (nextVal) {
      this.inputStimulus[hdr] |= (1 << bit);
      this.outputState[hdr] |= (1 << bit);
    } else {
      this.inputStimulus[hdr] &= ~(1 << bit);
      this.outputState[hdr] &= ~(1 << bit);
    }

    this._refreshPinsDom();

    if (this.onToggleInput) {
      this.onToggleInput(hdr, bit, nextVal);
    }
    return nextVal;
  }

  /**
   * Updates live logic levels across JA, JB, JC, JXADC from simulator snapshot:
   *   pmodState = { JA: uint8, JB: uint8, JC: uint8, JXADC: uint8 }
   */
  updateOutputs(pmodState = {}) {
    if (!pmodState || typeof pmodState !== 'object') return;

    for (const hdrKey of Object.keys(PMOD_HEADER_SPECS)) {
      const raw = pmodState[hdrKey] !== undefined
        ? pmodState[hdrKey]
        : pmodState[hdrKey.toLowerCase()];

      if (typeof raw === 'number') {
        this.outputState[hdrKey] = raw & 0xff;
      } else if (Array.isArray(raw) || ArrayBuffer.isView(raw)) {
        let mask = 0;
        for (let b = 0; b < 8 && b < raw.length; b++) {
          if (raw[b]) mask |= (1 << b);
        }
        this.outputState[hdrKey] = mask;
      }
    }

    this._refreshPinsDom();
  }

  _refreshPinsDom() {
    if (!this._dom) return;
    for (const hdrKey of Object.keys(PMOD_HEADER_SPECS)) {
      const outMask = (this.outputState[hdrKey] | this.inputStimulus[hdrKey]) & 0xff;
      const stimMask = this.inputStimulus[hdrKey] & 0xff;
      this._dom.hexLabels[hdrKey].textContent = `0x${outMask.toString(16).toUpperCase().padStart(2, '0')}`;

      const cells = this._dom.pinCells[hdrKey];
      for (let bit = 0; bit < 8; bit++) {
        const val = (outMask >>> bit) & 1;
        const stim = (stimMask >>> bit) & 1;
        const { cell, logicText } = cells[bit];
        cell.classList.toggle('is-high', val === 1);
        cell.classList.toggle('is-stim-on', stim === 1);
        logicText.textContent = String(val);
      }
    }
  }

  reset() {
    this.outputState = { JA: 0, JB: 0, JC: 0, JXADC: 0 };
    this.inputStimulus = { JA: 0, JB: 0, JC: 0, JXADC: 0 };
    this._refreshPinsDom();
  }

  destroy() {
    if (this.containerEl) {
      this.containerEl.innerHTML = '';
    }
    this._dom = null;
  }
}
