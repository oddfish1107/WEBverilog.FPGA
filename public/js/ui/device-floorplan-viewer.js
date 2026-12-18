/**
 * WEBverilog.FPGA — Authentic AMD Vivado 2025.2 Device Floorplan Viewer
 * Target Device: Digilent Basys 3 — AMD Artix-7 xc7a35tcpg236-1
 *
 * High-DPI HTML5 Canvas die renderer on pure #000000 background featuring:
 *  - Artix-7 Clock Regions (X0Y0..X1Y2) with authentic colored borders & corner labels
 *  - Left & Right Orange I/O Bank columns (Bank 14, 16, 34, 35)
 *  - Central BUFGCTRL / MMCME2 Clock Spine & horizontal HROW dividers
 *  - Level-of-Detail dark-blue CLB/SLICE tile grid (individual A6LUT..D6LUT & AFF..DFF BELs at high zoom)
 *  - BRAM (RAMB36) & DSP (DSP48E1) silicon columns
 *  - Placed user sites, Manhattan routed nets, Critical Path highlight, Back/Forward history,
 *    Zoom-to-Cursor (0.6x..24x), Pan, Zoom Area drag-box, Cross-Probing & PNG Export.
 */

import {
  ARTIX7_DIE_SPEC,
  dieCoordsToSlice,
  getClockRegionForCoords,
  sliceToDieCoords
} from '../core/artix7-placer-router.js';

const STYLE_TAG_ID = 'vivado-device-floorplan-styles-v2025';
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 24.0;
const MAX_HISTORY = 40;

const CATEGORY_COLORS = {
  LUT: '#00e5ff',
  LUTRAM: '#06b6d4',
  CARRY4: '#22d3ee',
  MUXF: '#38bdf8',
  FF: '#84ff00',
  LATCH: '#facc15',
  IOB: '#ffab00',
  BUFG: '#ff40ff',
  MMCM: '#e879f9',
  BRAM: '#c084fc',
  DSP: '#a855f7'
};

function ensureViewerStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_TAG_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_TAG_ID;
  style.textContent = `
    .vdf-root {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 260px;
      background: #000000;
      color: #d4dce8;
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
      font-size: 12px;
      user-select: none;
      overflow: hidden;
      position: relative;
      box-sizing: border-box;
    }
    .vdf-root *, .vdf-root *::before, .vdf-root *::after {
      box-sizing: border-box;
    }
    .vdf-toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      padding: 4px 8px;
      background: #1a202c;
      border-bottom: 1px solid #2d3748;
      flex: 0 0 auto;
      z-index: 2;
    }
    .vdf-group {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding-right: 6px;
      margin-right: 4px;
      border-right: 1px solid #2f3a4e;
    }
    .vdf-group:last-of-type {
      border-right: none;
      margin-right: 0;
      padding-right: 0;
    }
    .vdf-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 24px;
      padding: 0 7px;
      border: 1px solid #334155;
      border-radius: 3px;
      background: #242d3d;
      color: #dbe4f0;
      font-size: 11px;
      font-weight: 500;
      line-height: 1;
      cursor: pointer;
      transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
      white-space: nowrap;
    }
    .vdf-btn:hover:not(:disabled) {
      background: #303d54;
      border-color: #4b5f7f;
      color: #ffffff;
    }
    .vdf-btn:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .vdf-btn.vdf-active {
      background: #1d4ed8;
      border-color: #60a5fa;
      color: #ffffff;
    }
    .vdf-btn.vdf-crit.vdf-active {
      background: #991b1b;
      border-color: #f87171;
      color: #ffffff;
    }
    .vdf-btn svg {
      width: 12px;
      height: 12px;
      stroke: currentColor;
      fill: none;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
      flex-shrink: 0;
    }
    .vdf-status {
      margin-left: auto;
      font-family: 'Cascadia Mono', 'Consolas', 'Courier New', monospace;
      font-size: 11px;
      color: #93c5fd;
      background: #0f172a;
      border: 1px solid #1e293b;
      border-radius: 3px;
      padding: 3px 8px;
      white-space: nowrap;
    }
    .vdf-stage {
      position: relative;
      flex: 1 1 auto;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #000000;
      cursor: grab;
    }
    .vdf-stage.vdf-panning {
      cursor: grabbing;
    }
    .vdf-stage.vdf-zoom-area {
      cursor: crosshair;
    }
    .vdf-canvas {
      display: block;
      width: 100%;
      height: 100%;
      background: #000000;
    }
    .vdf-legend {
      position: absolute;
      left: 10px;
      bottom: 10px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 5px 9px;
      background: rgba(9, 13, 22, 0.86);
      border: 1px solid #1e293b;
      border-radius: 4px;
      font-size: 10px;
      color: #cbd5e1;
      pointer-events: none;
      z-index: 2;
    }
    .vdf-legend-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .vdf-swatch {
      width: 8px;
      height: 8px;
      border-radius: 1px;
      display: inline-block;
    }
    .vdf-inspector {
      position: absolute;
      right: 10px;
      bottom: 10px;
      max-width: 310px;
      padding: 7px 10px;
      background: rgba(9, 13, 22, 0.92);
      border: 1px solid #334155;
      border-radius: 4px;
      font-family: 'Cascadia Mono', 'Consolas', monospace;
      font-size: 10.5px;
      line-height: 1.45;
      color: #e2e8f0;
      pointer-events: none;
      z-index: 2;
      display: none;
    }
    .vdf-inspector.vdf-visible {
      display: block;
    }
    .vdf-inspector-title {
      color: #38bdf8;
      font-weight: 700;
      margin-bottom: 2px;
      word-break: break-all;
    }
    .vdf-inspector-row {
      color: #cbd5e1;
    }
    .vdf-inspector-warn {
      color: #fbbf24;
      margin-top: 2px;
    }
  `;
  document.head.appendChild(style);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class VivadoDeviceFloorplanViewer {
  /**
   * @param {HTMLElement} mountEl
   * @param {object} [callbacks={}]
   * @param {function} [callbacks.onSelectSite]
   * @param {function} [callbacks.onCrossProbeCell]
   * @param {function} [callbacks.onZoomChange]
   */
  constructor(mountEl, callbacks = {}) {
    if (!mountEl) {
      throw new Error('VivadoDeviceFloorplanViewer requires a valid mountEl container.');
    }
    this.mountEl = mountEl;
    this.callbacks = callbacks || {};
    this.dieSpec = ARTIX7_DIE_SPEC;

    // Implementation data
    this.implResult = null;
    this.placements = [];
    this.routes = [];
    this.placementsBySlice = new Map(); // `${sliceX}_${sliceY}` -> Array<placement>
    this.criticalCellSet = new Set();
    this.selectedSite = null;

    // Display toggles
    this.toggles = {
      routing: true,
      siteDetails: true,
      clockRegions: true,
      criticalPath: true,
      zoomArea: false
    };

    // Viewport state: world coord -> screen coord = world * baseScale * zoom + pan
    this.canvasW = 800;
    this.canvasH = 600;
    this.dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.baseScale = 0.48;
    this.zoom = 1.0;
    this.panX = 0;
    this.panY = 0;

    // History stack for Back / Forward
    this.history = [];
    this.historyIndex = -1;

    // Pointer interaction state
    this.isPointerDown = false;
    this.dragMoved = false;
    this.dragStartScreen = { x: 0, y: 0 };
    this.dragCurrentScreen = { x: 0, y: 0 };
    this.dragStartPan = { x: 0, y: 0 };
    this.cursorStatusText = 'Cursor: --';

    // Animation / scheduling
    this._rafId = null;
    this._resizeObserver = null;
    this._destroyed = false;

    ensureViewerStyles();
    this._buildDom();
    this._bindEvents();
    this._syncCanvasSize();
    this.fitView(false);
    this._pushHistory();
  }

  // --------------------------------------------------------------------------
  // DOM & Toolbar Construction
  // --------------------------------------------------------------------------

  _buildDom() {
    this.mountEl.innerHTML = '';

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'vdf-root';

    const toolbar = document.createElement('div');
    toolbar.className = 'vdf-toolbar';

    const makeBtn = (label, title, svgPath, extraClass = '') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `vdf-btn${extraClass ? ` ${extraClass}` : ''}`;
      btn.title = title;
      if (svgPath) {
        btn.innerHTML = `<svg viewBox="0 0 16 16">${svgPath}</svg><span>${label}</span>`;
      } else {
        btn.textContent = label;
      }
      return btn;
    };

    // Navigation & Zoom Group
    const navGroup = document.createElement('div');
    navGroup.className = 'vdf-group';
    this.btnBack = makeBtn('Back', 'Previous view', '<polyline points="10 3 5 8 10 13"/>');
    this.btnForward = makeBtn('Forward', 'Next view', '<polyline points="6 3 11 8 6 13"/>');
    this.btnZoomIn = makeBtn('Zoom In', 'Zoom in', '<circle cx="7" cy="7" r="4.5"/><line x1="10.5" y1="10.5" x2="14" y2="14"/><line x1="5" y1="7" x2="9" y2="7"/><line x1="7" y1="5" x2="7" y2="9"/>');
    this.btnZoomOut = makeBtn('Zoom Out', 'Zoom out', '<circle cx="7" cy="7" r="4.5"/><line x1="10.5" y1="10.5" x2="14" y2="14"/><line x1="5" y1="7" x2="9" y2="7"/>');
    this.btnZoomFit = makeBtn('Zoom Fit', 'Fit full Artix-7 die', '<polyline points="2 6 2 2 6 2"/><polyline points="14 6 14 2 10 2"/><polyline points="2 10 2 14 6 14"/><polyline points="14 10 14 14 10 14"/>');
    this.btnZoomArea = makeBtn('Zoom Area', 'Drag rectangle to zoom into region', '<rect x="2.5" y="2.5" width="11" height="11" stroke-dasharray="2 2"/>');
    navGroup.append(this.btnBack, this.btnForward, this.btnZoomIn, this.btnZoomOut, this.btnZoomFit, this.btnZoomArea);

    // Layer Toggle Group
    const layerGroup = document.createElement('div');
    layerGroup.className = 'vdf-group';
    this.btnRouting = makeBtn('Routing', 'Toggle Manhattan routed nets', '', 'vdf-active');
    this.btnSiteDetails = makeBtn('Site Details', 'Toggle SLICE BEL boxes & site labels at zoom', '', 'vdf-active');
    this.btnClockRegions = makeBtn('Clock Regions', 'Toggle Clock Regions X0Y0..X1Y2 overlay', '', 'vdf-active');
    this.btnCriticalPath = makeBtn('Critical Path', 'Highlight post-route critical timing path', '', 'vdf-crit vdf-active');
    layerGroup.append(this.btnRouting, this.btnSiteDetails, this.btnClockRegions, this.btnCriticalPath);

    // Export Group
    const exportGroup = document.createElement('div');
    exportGroup.className = 'vdf-group';
    this.btnExportPng = makeBtn('Export PNG', 'Download high-resolution PNG snapshot', '<path d="M8 2v8"/><polyline points="4.5 6.5 8 10 11.5 6.5"/><path d="M2.5 13.5h11"/>');
    exportGroup.append(this.btnExportPng);

    // Status Readout
    this.statusEl = document.createElement('div');
    this.statusEl.className = 'vdf-status';
    this.statusEl.textContent = 'Zoom: 100% | Cursor: --';

    toolbar.append(navGroup, layerGroup, exportGroup, this.statusEl);

    // Canvas Stage
    this.stageEl = document.createElement('div');
    this.stageEl.className = 'vdf-stage';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'vdf-canvas';
    this.ctx = this.canvas.getContext('2d');

    // Compact Legend Overlay
    this.legendEl = document.createElement('div');
    this.legendEl.className = 'vdf-legend';
    this.legendEl.innerHTML = [
      ['#00e5ff', 'LUT/SLICE'],
      ['#84ff00', 'FF'],
      ['#ffab00', 'IOB'],
      ['#ff40ff', 'BUFG'],
      ['#c084fc', 'BRAM/DSP'],
      ['#22c55e', 'Net'],
      ['#38bdf8', 'Clock'],
      ['#ff2e2e', 'Crit Path']
    ]
      .map(([col, lbl]) => `<span class="vdf-legend-item"><span class="vdf-swatch" style="background:${col}"></span>${lbl}</span>`)
      .join('');

    // Selected Site HUD Overlay
    this.inspectorEl = document.createElement('div');
    this.inspectorEl.className = 'vdf-inspector';

    this.stageEl.append(this.canvas, this.legendEl, this.inspectorEl);
    this.rootEl.append(toolbar, this.stageEl);
    this.mountEl.appendChild(this.rootEl);
  }

  // --------------------------------------------------------------------------
  // Event Binding
  // --------------------------------------------------------------------------

  _bindEvents() {
    this._onBackClick = () => this._stepHistory(-1);
    this._onForwardClick = () => this._stepHistory(1);
    this._onZoomInClick = () => this.zoomIn();
    this._onZoomOutClick = () => this.zoomOut();
    this._onZoomFitClick = () => this.fitView(true);
    this._onZoomAreaClick = () => {
      this.toggles.zoomArea = !this.toggles.zoomArea;
      this.btnZoomArea.classList.toggle('vdf-active', this.toggles.zoomArea);
      this.stageEl.classList.toggle('vdf-zoom-area', this.toggles.zoomArea);
    };
    this._onRoutingClick = () => {
      this.toggles.routing = !this.toggles.routing;
      this.btnRouting.classList.toggle('vdf-active', this.toggles.routing);
      this._requestRender();
    };
    this._onSiteDetailsClick = () => {
      this.toggles.siteDetails = !this.toggles.siteDetails;
      this.btnSiteDetails.classList.toggle('vdf-active', this.toggles.siteDetails);
      this._requestRender();
    };
    this._onClockRegionsClick = () => {
      this.toggles.clockRegions = !this.toggles.clockRegions;
      this.btnClockRegions.classList.toggle('vdf-active', this.toggles.clockRegions);
      this._requestRender();
    };
    this._onCriticalPathClick = () => {
      this.highlightCriticalPath(!this.toggles.criticalPath);
    };
    this._onExportPngClick = () => this.exportPng();

    this.btnBack.addEventListener('click', this._onBackClick);
    this.btnForward.addEventListener('click', this._onForwardClick);
    this.btnZoomIn.addEventListener('click', this._onZoomInClick);
    this.btnZoomOut.addEventListener('click', this._onZoomOutClick);
    this.btnZoomFit.addEventListener('click', this._onZoomFitClick);
    this.btnZoomArea.addEventListener('click', this._onZoomAreaClick);
    this.btnRouting.addEventListener('click', this._onRoutingClick);
    this.btnSiteDetails.addEventListener('click', this._onSiteDetailsClick);
    this.btnClockRegions.addEventListener('click', this._onClockRegionsClick);
    this.btnCriticalPath.addEventListener('click', this._onCriticalPathClick);
    this.btnExportPng.addEventListener('click', this._onExportPngClick);

    this._onWheel = (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      this._zoomAtScreenPoint(sx, sy, factor, false);
    };

    this._onMouseDown = (e) => {
      if (e.button !== 0) return;
      const rect = this.canvas.getBoundingClientRect();
      this.isPointerDown = true;
      this.dragMoved = false;
      this.dragStartScreen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.dragCurrentScreen = { ...this.dragStartScreen };
      this.dragStartPan = { x: this.panX, y: this.panY };
      if (!this.toggles.zoomArea) {
        this.stageEl.classList.add('vdf-panning');
      }
    };

    this._onMouseMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      this._updateCursorStatus(sx, sy);

      if (!this.isPointerDown) return;
      this.dragCurrentScreen = { x: sx, y: sy };
      const dx = sx - this.dragStartScreen.x;
      const dy = sy - this.dragStartScreen.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        this.dragMoved = true;
      }

      if (this.toggles.zoomArea) {
        this._requestRender();
      } else {
        this.panX = this.dragStartPan.x + dx;
        this.panY = this.dragStartPan.y + dy;
        this._requestRender();
      }
    };

    this._onMouseUp = (e) => {
      if (!this.isPointerDown) return;
      this.isPointerDown = false;
      this.stageEl.classList.remove('vdf-panning');

      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.toggles.zoomArea && this.dragMoved) {
        this._applyZoomAreaBox(this.dragStartScreen, { x: sx, y: sy });
        // Automatically exit Zoom Area after completing box zoom for smooth UX
        this.toggles.zoomArea = false;
        this.btnZoomArea.classList.remove('vdf-active');
        this.stageEl.classList.remove('vdf-zoom-area');
        this._requestRender();
        return;
      }

      if (this.dragMoved) {
        this._pushHistory();
      } else {
        this._handleSiteClick(sx, sy, false);
      }
    };

    this._onMouseLeave = () => {
      if (this.isPointerDown) {
        this.isPointerDown = false;
        this.stageEl.classList.remove('vdf-panning');
        this._requestRender();
      }
    };

    this._onDblClick = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      this._handleSiteClick(sx, sy, true);
    };

    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    this.canvas.addEventListener('mousemove', this._onMouseMove);
    this.canvas.addEventListener('mouseup', this._onMouseUp);
    this.canvas.addEventListener('mouseleave', this._onMouseLeave);
    this.canvas.addEventListener('dblclick', this._onDblClick);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        if (this._destroyed) return;
        const prevFit = this._isAtFit();
        this._syncCanvasSize();
        if (prevFit) {
          this.fitView(false);
        } else {
          this._requestRender();
        }
      });
      this._resizeObserver.observe(this.stageEl);
    }
  }

  // --------------------------------------------------------------------------
  // Public API
  // --------------------------------------------------------------------------

  setImplementationResult(implResult) {
    this.implResult = implResult || null;
    this.placements = Array.isArray(implResult?.placements) ? implResult.placements : [];
    this.routes = Array.isArray(implResult?.routes) ? implResult.routes : [];
    this.criticalCellSet = new Set(implResult?.timing?.criticalCellNames || []);
    this.selectedSite = null;

    this.placementsBySlice.clear();
    for (const p of this.placements) {
      if (typeof p.sliceX === 'number' && typeof p.sliceY === 'number') {
        const key = `${p.sliceX}_${p.sliceY}`;
        if (!this.placementsBySlice.has(key)) this.placementsBySlice.set(key, []);
        this.placementsBySlice.get(key).push(p);
      }
    }

    this._updateInspectorHud();
    this._requestRender();
  }

  highlightCriticalPath(enabled) {
    this.toggles.criticalPath = Boolean(enabled);
    if (this.btnCriticalPath) {
      this.btnCriticalPath.classList.toggle('vdf-active', this.toggles.criticalPath);
    }
    this._requestRender();
  }

  focusCell(cellName) {
    if (!cellName) return false;
    const target = this.placements.find(
      (p) => p.cellName === cellName || p.portName === cellName || p.loc === cellName
    );
    if (!target) return false;

    this.selectedSite = target;
    this._updateInspectorHud();
    this.zoom = clamp(Math.max(this.zoom, 6.0), MIN_ZOOM, MAX_ZOOM);
    const scale = this.baseScale * this.zoom;
    this.panX = this.canvasW / 2 - target.x * scale;
    this.panY = this.canvasH / 2 - target.y * scale;
    this._pushHistory();
    this._emitZoomChange();
    this._updateStatusText();
    this._requestRender();
    return true;
  }

  fitView(recordHistory = true) {
    const pad = 22;
    const availW = Math.max(80, this.canvasW - pad * 2);
    const availH = Math.max(80, this.canvasH - pad * 2);
    this.baseScale = Math.min(availW / this.dieSpec.width, availH / this.dieSpec.height);
    this.zoom = 1.0;
    this.panX = (this.canvasW - this.dieSpec.width * this.baseScale) / 2;
    this.panY = (this.canvasH - this.dieSpec.height * this.baseScale) / 2;
    if (recordHistory) this._pushHistory();
    this._emitZoomChange();
    this._updateStatusText();
    this._requestRender();
  }

  zoomIn() {
    this._zoomAtScreenPoint(this.canvasW / 2, this.canvasH / 2, 1.4, true);
  }

  zoomOut() {
    this._zoomAtScreenPoint(this.canvasW / 2, this.canvasH / 2, 1 / 1.4, true);
  }

  exportPng(filename = 'artix7-device-floorplan.png') {
    this._render();
    let dataUrl = '';
    try {
      dataUrl = this.canvas.toDataURL('image/png');
      if (typeof document !== 'undefined' && dataUrl) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch {
      // Headless / tainted canvas fallback
    }
    return dataUrl;
  }

  destroy() {
    this._destroyed = true;
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    this.canvas?.removeEventListener('wheel', this._onWheel);
    this.canvas?.removeEventListener('mousedown', this._onMouseDown);
    this.canvas?.removeEventListener('mousemove', this._onMouseMove);
    this.canvas?.removeEventListener('mouseup', this._onMouseUp);
    this.canvas?.removeEventListener('mouseleave', this._onMouseLeave);
    this.canvas?.removeEventListener('dblclick', this._onDblClick);
    if (this.mountEl) {
      this.mountEl.innerHTML = '';
    }
  }

  // --------------------------------------------------------------------------
  // Coordinate Transforms, History & Hit-Testing
  // --------------------------------------------------------------------------

  _syncCanvasSize() {
    const rect = this.stageEl.getBoundingClientRect();
    const w = Math.max(120, Math.floor(rect.width || this.mountEl.clientWidth || 800));
    const h = Math.max(120, Math.floor(rect.height || this.mountEl.clientHeight || 600));
    this.dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.canvasW = w;
    this.canvasH = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    const pad = 22;
    this.baseScale = Math.min(
      Math.max(80, w - pad * 2) / this.dieSpec.width,
      Math.max(80, h - pad * 2) / this.dieSpec.height
    );
  }

  _isAtFit() {
    return Math.abs(this.zoom - 1.0) < 0.02;
  }

  _worldToScreen(wx, wy) {
    const scale = this.baseScale * this.zoom;
    return {
      x: wx * scale + this.panX,
      y: wy * scale + this.panY
    };
  }

  _screenToWorld(sx, sy) {
    const scale = this.baseScale * this.zoom;
    return {
      x: (sx - this.panX) / scale,
      y: (sy - this.panY) / scale
    };
  }

  _zoomAtScreenPoint(sx, sy, factor, recordHistory) {
    const before = this._screenToWorld(sx, sy);
    const nextZoom = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(nextZoom - this.zoom) < 1e-4) return;
    this.zoom = nextZoom;
    const scale = this.baseScale * this.zoom;
    this.panX = sx - before.x * scale;
    this.panY = sy - before.y * scale;
    if (recordHistory) this._pushHistory();
    this._emitZoomChange();
    this._updateStatusText();
    this._requestRender();
  }

  _applyZoomAreaBox(p1, p2) {
    const x0 = Math.min(p1.x, p2.x);
    const y0 = Math.min(p1.y, p2.y);
    const bw = Math.abs(p2.x - p1.x);
    const bh = Math.abs(p2.y - p1.y);
    if (bw < 10 || bh < 10) return;

    const w0 = this._screenToWorld(x0, y0);
    const w1 = this._screenToWorld(x0 + bw, y0 + bh);
    const worldW = Math.max(5, w1.x - w0.x);
    const worldH = Math.max(5, w1.y - w0.y);
    const worldCx = (w0.x + w1.x) / 2;
    const worldCy = (w0.y + w1.y) / 2;

    const targetScale = Math.min((this.canvasW * 0.92) / worldW, (this.canvasH * 0.92) / worldH);
    this.zoom = clamp(targetScale / this.baseScale, MIN_ZOOM, MAX_ZOOM);
    const scale = this.baseScale * this.zoom;
    this.panX = this.canvasW / 2 - worldCx * scale;
    this.panY = this.canvasH / 2 - worldCy * scale;
    this._pushHistory();
    this._emitZoomChange();
    this._updateStatusText();
  }

  _pushHistory() {
    const snap = { zoom: this.zoom, panX: this.panX, panY: this.panY };
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }
    this.history.push(snap);
    if (this.history.length > MAX_HISTORY) {
      this.history.shift();
    }
    this.historyIndex = this.history.length - 1;
    this._updateHistoryButtons();
  }

  _stepHistory(delta) {
    const nextIdx = this.historyIndex + delta;
    if (nextIdx < 0 || nextIdx >= this.history.length) return;
    this.historyIndex = nextIdx;
    const snap = this.history[nextIdx];
    this.zoom = snap.zoom;
    this.panX = snap.panX;
    this.panY = snap.panY;
    this._updateHistoryButtons();
    this._emitZoomChange();
    this._updateStatusText();
    this._requestRender();
  }

  _updateHistoryButtons() {
    if (this.btnBack) this.btnBack.disabled = this.historyIndex <= 0;
    if (this.btnForward) this.btnForward.disabled = this.historyIndex >= this.history.length - 1;
  }

  _emitZoomChange() {
    if (typeof this.callbacks.onZoomChange === 'function') {
      this.callbacks.onZoomChange({
        zoom: Number(this.zoom.toFixed(3)),
        zoomPercent: Math.round(this.zoom * 100)
      });
    }
  }

  _updateCursorStatus(sx, sy) {
    const w = this._screenToWorld(sx, sy);
    const b = this.dieSpec.activeBounds;
    if (w.x < b.x || w.x > b.x + b.w || w.y < b.y || w.y > b.y + b.h) {
      this.cursorStatusText = 'Cursor: Outside Die';
      this._updateStatusText();
      return;
    }

    const cr = getClockRegionForCoords(w.x, w.y);
    const spine = this.dieSpec.clockSpine;
    const leftBank = this.dieSpec.ioBanks[0];
    const rightBank = this.dieSpec.ioBanks[2];

    if (w.x >= leftBank.x && w.x <= leftBank.x + leftBank.w) {
      const { sliceY } = dieCoordsToSlice(w.x, w.y);
      const bankNum = sliceY >= 100 ? 16 : 14;
      this.cursorStatusText = `Cursor: IOB_X0Y${sliceY} (Bank ${bankNum}, ${cr})`;
    } else if (w.x >= rightBank.x && w.x <= rightBank.x + rightBank.w) {
      const { sliceY } = dieCoordsToSlice(w.x, w.y);
      const bankNum = sliceY < 50 ? 35 : 34;
      this.cursorStatusText = `Cursor: IOB_X1Y${sliceY} (Bank ${bankNum}, ${cr})`;
    } else if (w.x >= spine.x && w.x <= spine.x + spine.w) {
      const bufgIdx = clamp(Math.round(((b.y + b.h - w.y) / b.h) * 31), 0, 31);
      this.cursorStatusText = `Cursor: BUFGCTRL_X0Y${bufgIdx} (${cr})`;
    } else {
      const { sliceX, sliceY } = dieCoordsToSlice(w.x, w.y);
      this.cursorStatusText = `Cursor: SLICE_X${sliceX}Y${sliceY} (${cr})`;
    }
    this._updateStatusText();
  }

  _updateStatusText() {
    if (!this.statusEl) return;
    const pct = Math.round(this.zoom * 100);
    this.statusEl.textContent = `Zoom: ${pct}% | ${this.cursorStatusText}`;
  }

  _hitTestSite(sx, sy) {
    let best = null;
    let bestDistSq = Infinity;
    const hitRadiusPx = 11;
    const maxDistSq = hitRadiusPx * hitRadiusPx;

    for (const p of this.placements) {
      const sp = this._worldToScreen(p.x, p.y);
      const dx = sp.x - sx;
      const dy = sp.y - sy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= maxDistSq && d2 < bestDistSq) {
        bestDistSq = d2;
        best = p;
      }
    }
    return best;
  }

  _handleSiteClick(sx, sy, isDoubleClick) {
    const hit = this._hitTestSite(sx, sy);
    this.selectedSite = hit;
    this._updateInspectorHud();
    this._requestRender();

    if (hit) {
      if (isDoubleClick && typeof this.callbacks.onCrossProbeCell === 'function') {
        this.callbacks.onCrossProbeCell({ ...hit });
      } else if (!isDoubleClick && typeof this.callbacks.onSelectSite === 'function') {
        this.callbacks.onSelectSite({ ...hit });
      }
    } else if (!isDoubleClick && typeof this.callbacks.onSelectSite === 'function') {
      this.callbacks.onSelectSite(null);
    }
  }

  _updateInspectorHud() {
    if (!this.inspectorEl) return;
    const s = this.selectedSite;
    if (!s) {
      this.inspectorEl.classList.remove('vdf-visible');
      this.inspectorEl.innerHTML = '';
      return;
    }

    const lines = [
      `<div class="vdf-inspector-title">${s.portName ? `${s.portName} (${s.cellType})` : `${s.cellName} (${s.cellType})`}</div>`,
      `<div class="vdf-inspector-row">Site: ${s.loc} | BEL: ${s.bel}</div>`,
      `<div class="vdf-inspector-row">Clock Region: ${s.clockRegion} | Type: ${s.siteType}</div>`
    ];
    if (s.bank !== null && s.bank !== undefined) {
      lines.push(`<div class="vdf-inspector-row">I/O Bank: ${s.bank} | Package Pin: ${s.pin || 'UNCONSTRAINED'}</div>`);
    }
    if (s.clockDomain) {
      lines.push(`<div class="vdf-inspector-row">Clock Domain: ${s.clockDomain}</div>`);
    }
    if (s.temporaryAutoPlaced) {
      lines.push(`<div class="vdf-inspector-warn">Temporarily auto-placed (no XDC PACKAGE_PIN)</div>`);
    }
    this.inspectorEl.innerHTML = lines.join('');
    this.inspectorEl.classList.add('vdf-visible');
  }

  // --------------------------------------------------------------------------
  // High-DPI Canvas Renderer
  // --------------------------------------------------------------------------

  _requestRender() {
    if (this._destroyed || this._rafId !== null) return;
    if (typeof requestAnimationFrame !== 'undefined') {
      this._rafId = requestAnimationFrame(() => {
        this._rafId = null;
        this._render();
      });
    } else {
      this._render();
    }
  }

  _render() {
    if (this._destroyed || !this.ctx) return;
    const ctx = this.ctx;
    const W = this.canvasW;
    const H = this.canvasH;
    const scale = this.baseScale * this.zoom;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Pure #000000 Vivado Device canvas background
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);

    // Apply world-to-screen transform
    ctx.translate(this.panX, this.panY);
    ctx.scale(scale, scale);

    // Compute visible world viewport for culling
    const viewMinX = -this.panX / scale;
    const viewMinY = -this.panY / scale;
    const viewMaxX = (W - this.panX) / scale;
    const viewMaxY = (H - this.panY) / scale;

    this._drawDieFrame(ctx, scale);
    this._drawClbTileGrid(ctx, scale, viewMinX, viewMinY, viewMaxX, viewMaxY);
    this._drawBramAndDspColumns(ctx, scale);
    this._drawIoBankColumns(ctx, scale);
    this._drawClockSpine(ctx, scale);

    if (this.toggles.clockRegions) {
      this._drawClockRegions(ctx, scale);
    }
    if (this.toggles.routing) {
      this._drawRoutedNets(ctx, scale);
    }
    this._drawPlacedSites(ctx, scale, viewMinX, viewMinY, viewMaxX, viewMaxY);

    ctx.restore();

    // Screen-space Zoom Area selection box
    if (this.isPointerDown && this.toggles.zoomArea && this.dragMoved) {
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const x = Math.min(this.dragStartScreen.x, this.dragCurrentScreen.x);
      const y = Math.min(this.dragStartScreen.y, this.dragCurrentScreen.y);
      const w = Math.abs(this.dragCurrentScreen.x - this.dragStartScreen.x);
      const h = Math.abs(this.dragCurrentScreen.y - this.dragStartScreen.y);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  }

  _drawDieFrame(ctx, scale) {
    const b = this.dieSpec.activeBounds;
    // Outer silicon package perimeter
    ctx.fillStyle = '#030711';
    ctx.fillRect(b.x - 10, b.y - 10, b.w + 20, b.h + 20);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1 / scale, 1.5);
    ctx.strokeRect(b.x - 10, b.y - 10, b.w + 20, b.h + 20);

    // Die header label
    ctx.fillStyle = '#64748b';
    ctx.font = `600 ${Math.max(9, Math.min(13, 11 / Math.sqrt(this.zoom)))}px "Cascadia Mono", Consolas, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    const topLabel = this.implResult?.topModule
      ? `AMD Artix-7 ${this.dieSpec.part}  |  Top: ${this.implResult.topModule}`
      : `AMD Artix-7 ${this.dieSpec.part} (Basys 3 Die Floorplan)`;
    ctx.fillText(topLabel, b.x, b.y - 13);
  }

  _drawClbTileGrid(ctx, scale, viewMinX, viewMinY, viewMaxX, viewMaxY) {
    const sg = this.dieSpec.sliceGrid;
    const yTop = sg.yTop;
    const yBot = sg.yBottom;
    const fabricH = yBot - yTop;

    // Base dark-blue silicon CLB fabric regions (left & right of clock spine)
    ctx.fillStyle = '#061326';
    ctx.fillRect(sg.leftFabric.x0 - 4, yTop - 4, sg.leftFabric.x1 - sg.leftFabric.x0 + 8, fabricH + 8);
    ctx.fillRect(sg.rightFabric.x0 - 4, yTop - 4, sg.rightFabric.x1 - sg.rightFabric.x0 + 8, fabricH + 8);

    if (this.zoom < 2.2) {
      // Fast coarse CLB column/row texture at low zoom (authentic Vivado blue tile fabric)
      const leftColStep = (sg.leftFabric.x1 - sg.leftFabric.x0) / 32;
      const rightColStep = (sg.rightFabric.x1 - sg.rightFabric.x0) / 32;
      const rowStep = fabricH / 75;

      ctx.fillStyle = '#0b2242';
      for (let c = 0; c <= 32; c += 2) {
        ctx.fillRect(sg.leftFabric.x0 + c * leftColStep - 1.5, yTop, leftColStep * 0.72, fabricH);
        ctx.fillRect(sg.rightFabric.x0 + c * rightColStep - 1.5, yTop, rightColStep * 0.72, fabricH);
      }

      ctx.strokeStyle = '#113059';
      ctx.lineWidth = Math.max(0.6 / scale, 0.5);
      ctx.beginPath();
      for (let c = 0; c <= 32; c += 4) {
        const lx = sg.leftFabric.x0 + c * leftColStep;
        const rx = sg.rightFabric.x0 + c * rightColStep;
        ctx.moveTo(lx, yTop);
        ctx.lineTo(lx, yBot);
        ctx.moveTo(rx, yTop);
        ctx.lineTo(rx, yBot);
      }
      for (let r = 0; r <= 75; r += 3) {
        const ry = yTop + r * rowStep;
        ctx.moveTo(sg.leftFabric.x0, ry);
        ctx.lineTo(sg.leftFabric.x1, ry);
        ctx.moveTo(sg.rightFabric.x0, ry);
        ctx.lineTo(sg.rightFabric.x1, ry);
      }
      ctx.stroke();
      return;
    }

    // Medium & High Zoom: Viewport-culled individual SLICE_XmYn tiles
    const cellW = (sg.leftFabric.x1 - sg.leftFabric.x0) / 32;
    const cellH = fabricH / 149;
    const showBels = this.toggles.siteDetails && this.zoom >= 7.0;

    // Determine visible sliceY range
    const syMax = clamp(Math.ceil(((yBot - viewMinY) / fabricH) * 149) + 1, 0, 149);
    const syMin = clamp(Math.floor(((yBot - viewMaxY) / fabricH) * 149) - 1, 0, 149);

    ctx.lineWidth = Math.max(0.55 / scale, 0.2);

    for (let sx = 0; sx <= 65; sx++) {
      const sample = sliceToDieCoords(sx, 0);
      if (sample.x + cellW < viewMinX || sample.x - cellW > viewMaxX) continue;

      for (let sy = syMin; sy <= syMax; sy++) {
        const pt = sliceToDieCoords(sx, sy);
        const rx = pt.x - cellW * 0.44;
        const ry = pt.y - cellH * 0.44;
        const rw = cellW * 0.88;
        const rh = cellH * 0.88;

        ctx.fillStyle = sx % 4 === 0 ? '#0c274a' : '#091d38';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#1b477a';
        ctx.strokeRect(rx, ry, rw, rh);

        if (showBels) {
          const occ = this.placementsBySlice.get(`${sx}_${sy}`) || [];
          const lutOcc = new Set(occ.filter((p) => p.bel && p.bel.includes('LUT')).map((p) => p.bel));
          const ffOcc = new Set(occ.filter((p) => p.bel && p.bel.endsWith('FF')).map((p) => p.bel));
          const hasCarry = occ.some((p) => p.category === 'CARRY4');

          // 4 LUT BELs on left half (A6LUT..D6LUT), 4 FF BELs on right half (AFF..DFF)
          const belW = rw * 0.36;
          const belH = (rh - 0.6) / 4.4;
          for (let bi = 0; bi < 4; bi++) {
            const by = ry + 0.3 + bi * (rh / 4);
            const lutBel = sg.lutBels[bi];
            const ffBel = sg.ffBels[bi];

            ctx.fillStyle = lutOcc.has(lutBel) ? '#00e5ff' : '#102d54';
            ctx.fillRect(rx + rw * 0.06, by, belW, belH);

            ctx.fillStyle = ffOcc.has(ffBel) ? '#84ff00' : '#102d54';
            ctx.fillRect(rx + rw * 0.58, by, belW, belH);
          }
          // Central CARRY4 strip
          ctx.fillStyle = hasCarry ? '#22d3ee' : '#163b6b';
          ctx.fillRect(rx + rw * 0.46, ry + 0.3, rw * 0.08, rh - 0.6);

          if (this.zoom >= 13.0) {
            ctx.fillStyle = '#60a5fa';
            ctx.font = `500 ${Math.max(1.2, 8 / scale)}px "Cascadia Mono", Consolas, monospace`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(`X${sx}Y${sy}`, rx + 0.4, ry + 0.3);
          }
        }
      }
    }
  }

  _drawBramAndDspColumns(ctx, scale) {
    const yTop = this.dieSpec.activeBounds.y + 12;
    const yBot = this.dieSpec.activeBounds.y + this.dieSpec.activeBounds.h - 12;
    const h = yBot - yTop;

    // BRAM columns (RAMB36_X0..2)
    for (const col of this.dieSpec.bramColumns) {
      ctx.fillStyle = '#141236';
      ctx.fillRect(col.x, yTop, col.w, h);
      ctx.strokeStyle = '#312e81';
      ctx.lineWidth = Math.max(0.7 / scale, 0.5);
      ctx.strokeRect(col.x, yTop, col.w, h);

      const tileH = h / col.rows;
      for (let r = 0; r < col.rows; r++) {
        const ty = yTop + r * tileH;
        ctx.strokeStyle = '#1e1b4b';
        ctx.beginPath();
        ctx.moveTo(col.x, ty);
        ctx.lineTo(col.x + col.w, ty);
        ctx.stroke();
      }
    }

    // DSP columns (DSP48_X0..2)
    for (const col of this.dieSpec.dspColumns) {
      ctx.fillStyle = '#1f1133';
      ctx.fillRect(col.x, yTop, col.w, h);
      ctx.strokeStyle = '#4c1d95';
      ctx.lineWidth = Math.max(0.7 / scale, 0.5);
      ctx.strokeRect(col.x, yTop, col.w, h);

      const tileH = h / col.rows;
      for (let r = 0; r < col.rows; r++) {
        const ty = yTop + r * tileH;
        ctx.strokeStyle = '#2e1065';
        ctx.beginPath();
        ctx.moveTo(col.x, ty);
        ctx.lineTo(col.x + col.w, ty);
        ctx.stroke();
      }
    }
  }

  _drawIoBankColumns(ctx, scale) {
    for (const bank of this.dieSpec.ioBanks) {
      // Authentic Vivado orange I/O bank column strip
      ctx.fillStyle = 'rgba(194, 98, 22, 0.28)';
      ctx.fillRect(bank.x, bank.y + 2, bank.w, bank.h - 4);
      ctx.strokeStyle = '#ea8c2e';
      ctx.lineWidth = Math.max(1.0 / scale, 0.8);
      ctx.strokeRect(bank.x, bank.y + 2, bank.w, bank.h - 4);

      // Individual IOB pad ticks
      const count = bank.iobYMax - bank.iobYMin + 1;
      const step = (bank.h - 8) / count;
      ctx.fillStyle = 'rgba(234, 140, 46, 0.55)';
      const stride = this.zoom < 1.8 ? 3 : 1;
      for (let i = 0; i < count; i += stride) {
        const py = bank.y + 4 + i * step;
        ctx.fillRect(bank.x + 4, py, bank.w - 8, Math.max(1.2, step * 0.55));
      }

      // Vertical Bank label
      ctx.save();
      ctx.translate(bank.x + bank.w / 2, bank.y + bank.h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#fdba74';
      ctx.font = `700 ${clamp(11 / Math.sqrt(this.zoom), 6, 11)}px "Cascadia Mono", Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bank.label, 0, 0);
      ctx.restore();
    }
  }

  _drawClockSpine(ctx, scale) {
    const sp = this.dieSpec.clockSpine;
    ctx.fillStyle = '#071c29';
    ctx.fillRect(sp.x, sp.y, sp.w, sp.h);
    ctx.strokeStyle = '#0e7490';
    ctx.lineWidth = Math.max(0.9 / scale, 0.7);
    ctx.strokeRect(sp.x, sp.y, sp.w, sp.h);

    // BUFGCTRL_X0Y0..31 cells along center spine
    const yTop = sp.y + 18;
    const yBot = sp.y + sp.h - 18;
    const step = (yBot - yTop) / 31;
    ctx.fillStyle = '#155e75';
    for (let i = 0; i < 32; i++) {
      const y = yBot - i * step;
      ctx.fillRect(sp.centerX - 8, y - 3, 16, 6);
    }

    // MMCM CMT markers flanking the spine
    ctx.fillStyle = '#3b0764';
    ctx.strokeStyle = '#9333ea';
    ctx.lineWidth = Math.max(0.8 / scale, 0.5);
    for (const mm of sp.mmcmSites) {
      ctx.fillRect(mm.x - 6, mm.y - 10, 12, 20);
      ctx.strokeRect(mm.x - 6, mm.y - 10, 12, 20);
    }

    // Horizontal Clock Region Row Spines (HROW)
    const b = this.dieSpec.activeBounds;
    const rowH = b.h / 3;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = Math.max(0.9 / scale, 0.6);
    ctx.beginPath();
    for (let r = 0; r < 3; r++) {
      const midY = b.y + rowH * (r + 0.5);
      ctx.moveTo(b.x + 38, midY);
      ctx.lineTo(b.x + b.w - 38, midY);
    }
    ctx.stroke();
  }

  _drawClockRegions(ctx, scale) {
    for (const cr of this.dieSpec.clockRegions) {
      // Very subtle corner tint + crisp Vivado colored outline
      ctx.fillStyle = `${cr.color}0d`;
      ctx.fillRect(cr.x + 1, cr.y + 1, cr.w - 2, cr.h - 2);

      ctx.strokeStyle = cr.color;
      ctx.lineWidth = Math.max(1.5 / scale, 1.1);
      ctx.strokeRect(cr.x + 1, cr.y + 1, cr.w - 2, cr.h - 2);

      // Bottom-left Clock Region Label (X0Y0..X1Y2) sized in screen pixels to match Vivado Desktop
      const screenFontPx = clamp(14 + Math.min(4, Math.log2(Math.max(1, this.zoom)) * 1.4), 14, 18);
      const worldFontSize = clamp(screenFontPx / Math.max(0.08, scale), 9, 64);
      const padX = Math.max(6 / Math.max(0.08, scale), 5);
      const padY = Math.max(4 / Math.max(0.08, scale), 4);
      ctx.font = `700 ${worldFontSize.toFixed(2)}px "Segoe UI", "Cascadia Mono", Consolas, sans-serif`;
      ctx.fillStyle = cr.color;
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'left';
      ctx.fillText(cr.name, cr.x + padX, cr.y + cr.h - padY);
    }
  }

  _drawRoutedNets(ctx, scale) {
    if (!this.routes || this.routes.length === 0) return;

    const selectedCell = this.selectedSite?.cellName || null;
    const critRoutes = [];
    const selectedRoutes = [];

    // Pass 1: Regular data nets (green) & clock nets (blue)
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';

    for (const r of this.routes) {
      if (!r.segments || r.segments.length === 0) continue;
      if (this.toggles.criticalPath && r.isCritical) {
        critRoutes.push(r);
        continue;
      }
      if (selectedCell && (r.driverCell === selectedCell || (r.sinkCells && r.sinkCells.includes(selectedCell)))) {
        selectedRoutes.push(r);
        continue;
      }

      ctx.strokeStyle = r.isClock ? 'rgba(56, 189, 248, 0.78)' : 'rgba(34, 197, 94, 0.64)';
      ctx.lineWidth = Math.max((r.isClock ? 1.35 : 0.95) / scale, r.isClock ? 0.9 : 0.6);
      ctx.beginPath();
      for (const seg of r.segments) {
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
      }
      ctx.stroke();
    }

    // Pass 2: Selected site's connected nets (gold highlight)
    if (selectedRoutes.length > 0) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = Math.max(2.0 / scale, 1.3);
      ctx.beginPath();
      for (const r of selectedRoutes) {
        for (const seg of r.segments) {
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
        }
      }
      ctx.stroke();
    }

    // Pass 3: Critical Path nets (bold glowing bright red)
    if (critRoutes.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 42, 42, 0.35)';
      ctx.lineWidth = Math.max(5.5 / scale, 3.2);
      ctx.beginPath();
      for (const r of critRoutes) {
        for (const seg of r.segments) {
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
        }
      }
      ctx.stroke();

      ctx.strokeStyle = '#ff2a2a';
      ctx.lineWidth = Math.max(2.4 / scale, 1.5);
      ctx.beginPath();
      for (const r of critRoutes) {
        for (const seg of r.segments) {
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawPlacedSites(ctx, scale, viewMinX, viewMinY, viewMaxX, viewMaxY) {
    if (!this.placements || this.placements.length === 0) return;

    // Maintain crisp minimum visual footprint at low zoom so small 1-LUT designs pop immediately
    const minPx = this.zoom < 2.0 ? 5.0 : 6.0;
    const showLabels = this.toggles.siteDetails && this.zoom >= 3.8;

    for (const p of this.placements) {
      if (p.x < viewMinX - 30 || p.x > viewMaxX + 30 || p.y < viewMinY - 30 || p.y > viewMaxY + 30) {
        continue;
      }

      let w = Math.max(minPx / scale, 5.2);
      let h = Math.max(minPx / scale, 4.6);
      if (p.category === 'IOB') {
        w = Math.max(7.0 / scale, 11.0);
        h = Math.max(5.5 / scale, 5.5);
      } else if (p.category === 'BUFG' || p.category === 'MMCM') {
        w = Math.max(7.5 / scale, 13.0);
        h = Math.max(6.5 / scale, 7.5);
      } else if (p.category === 'BRAM' || p.category === 'DSP') {
        w = Math.max(8.0 / scale, 14.0);
        h = Math.max(10.0 / scale, 18.0);
      }

      const color = CATEGORY_COLORS[p.category] || '#00e5ff';
      const isCrit = this.toggles.criticalPath && this.criticalCellSet.has(p.cellName);
      const isSelected = this.selectedSite && this.selectedSite.cellName === p.cellName;

      // Critical path glow ring
      if (isCrit) {
        ctx.fillStyle = 'rgba(255, 42, 42, 0.35)';
        ctx.fillRect(p.x - w / 2 - 2.5 / scale, p.y - h / 2 - 2.5 / scale, w + 5 / scale, h + 5 / scale);
      }

      ctx.fillStyle = color;
      ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);

      ctx.lineWidth = Math.max(1.0 / scale, 0.6);
      if (isCrit) {
        ctx.strokeStyle = '#ff2a2a';
        ctx.lineWidth = Math.max(1.8 / scale, 1.1);
        ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
      } else if (p.temporaryAutoPlaced) {
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.setLineDash([2 / scale, 2 / scale]);
        ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
        ctx.restore();
      } else {
        ctx.strokeStyle = '#000000';
        ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
      }

      // Selection reticle
      if (isSelected) {
        const pad = 3.5 / scale;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.8 / scale, 1.0);
        ctx.strokeRect(p.x - w / 2 - pad, p.y - h / 2 - pad, w + pad * 2, h + pad * 2);
      }

      if (showLabels) {
        const label = p.category === 'IOB'
          ? `${p.portName || p.loc}${p.pin ? ` [${p.pin}]` : ' [AUTO]'}`
          : `${p.loc} (${p.bel})`;
        ctx.fillStyle = isSelected ? '#ffffff' : '#e2e8f0';
        ctx.font = `600 ${Math.max(2.0, 9.5 / scale)}px "Cascadia Mono", Consolas, monospace`;
        ctx.textAlign = p.category === 'IOB' && p.iobX === 1 ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        const lx = p.category === 'IOB' && p.iobX === 1 ? p.x - w / 2 - 3 / scale : p.x + w / 2 + 3 / scale;
        ctx.fillText(label, lx, p.y);
      }
    }
  }
}
