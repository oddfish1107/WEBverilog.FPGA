/**
 * WEBverilog.FPGA — AMD Vivado 2025.2 Netlist Hierarchy Tree & Multi-Tab Properties Inspector
 * File: public/js/ui/netlist-properties.js
 *
 * Exports:
 *  - VivadoNetlistTree: Authentic Vivado Netlist Hierarchy pane (Ports, Nets, Internal Nets,
 *    grouped Leaf Cells with LOC badges, recursive Submodules, stage toggle, live search,
 *    selection callbacks, double-click cross-probe, right-click context menu).
 *  - VivadoPropertiesInspector: Multi-Tab Vivado 2025.2 Properties window (General, Properties,
 *    Cell Pins, Truth Table, Statistics) with bounded Back/Forward history (max 40),
 *    Options filter + empty-property toggle, click-to-copy, and cross-probe buttons.
 *
 * Zero top-level DOM access so ESM import() works cleanly in Node.js.
 */

import {
  analyzeLutCell,
  decodeYosysParam,
  parseYosysSrc,
} from './schematic-viewer.js';

const VNP_STYLE_ID = 'vnp-styles';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function injectVnpStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(VNP_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = VNP_STYLE_ID;
  style.textContent = `
    /* ======================================================================
     * Vivado 2025.2 Netlist Tree & Multi-Tab Properties Scoped Styles
     * ====================================================================== */
    .vnp-netlist-root {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      min-height: 0;
      background: var(--viv-bg-panel, #ffffff);
      color: var(--viv-text-primary, #181c23);
      font-family: var(--viv-font-sans, "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, sans-serif);
      font-size: 11.5px;
      user-select: none;
    }

    .vnp-nl-toolbar {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px 6px;
      background: var(--viv-bg-panel-subbar, #f3f4f6);
      border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
      flex-shrink: 0;
    }

    .vnp-nl-search {
      flex: 1 1 auto;
      min-width: 72px;
      height: 22px;
      padding: 2px 7px;
      font-size: 11px;
      border: 1px solid var(--viv-border, #cfd4dc);
      border-radius: 3px;
      background: var(--viv-bg-input, #ffffff);
      color: var(--viv-text-primary, #181c23);
      outline: none;
    }
    .vnp-nl-search:focus {
      border-color: var(--viv-accent, #1d6fd8);
      box-shadow: 0 0 0 1.5px rgba(29, 111, 216, 0.18);
    }

    .vnp-nl-stage-toggle {
      display: inline-flex;
      border: 1px solid var(--viv-border, #cfd4dc);
      border-radius: 3px;
      overflow: hidden;
      flex-shrink: 0;
      background: var(--viv-bg-input, #ffffff);
    }
    .vnp-nl-stage-btn {
      border: none;
      background: transparent;
      color: var(--viv-text-secondary, #475467);
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      height: 20px;
      cursor: pointer;
    }
    .vnp-nl-stage-btn + .vnp-nl-stage-btn {
      border-left: 1px solid var(--viv-border, #cfd4dc);
    }
    .vnp-nl-stage-btn:hover {
      background: var(--viv-bg-row-hover, #eef5ff);
    }
    .vnp-nl-stage-btn.is-active {
      background: var(--viv-accent, #1d6fd8);
      color: #ffffff;
    }

    .vnp-nl-tree {
      flex: 1 1 auto;
      overflow: auto;
      padding: 4px 2px 8px;
      min-height: 0;
    }

    .vnp-nl-empty {
      padding: 18px 12px;
      text-align: center;
      color: var(--viv-text-muted, #667085);
      font-size: 11.5px;
      line-height: 1.45;
    }

    .vnp-tree-row {
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 21px;
      padding: 1px 6px;
      cursor: pointer;
      white-space: nowrap;
      border-radius: 2px;
      color: var(--viv-text-primary, #181c23);
    }
    .vnp-tree-row:hover {
      background: var(--viv-bg-row-hover, #eef5ff);
    }
    .vnp-tree-row.vnp-selected {
      background: var(--viv-bg-row-selected, #dbeafe);
      font-weight: 600;
    }

    .vnp-chevron {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 13px;
      height: 13px;
      font-size: 9px;
      color: var(--viv-text-muted, #667085);
      flex-shrink: 0;
      transition: transform 0.1s ease;
    }
    .vnp-chevron.is-collapsed {
      transform: rotate(-90deg);
    }
    .vnp-chevron-spacer {
      width: 13px;
      flex-shrink: 0;
    }

    .vnp-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      font-size: 11px;
      flex-shrink: 0;
    }
    .vnp-node-label {
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .vnp-node-label.mono {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 11px;
    }
    .vnp-count {
      color: var(--viv-text-muted, #667085);
      font-size: 10.5px;
      font-weight: 500;
      margin-left: 2px;
    }
    .vnp-meta-right {
      margin-left: auto;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .vnp-pill {
      display: inline-flex;
      align-items: center;
      padding: 0 5px;
      height: 15px;
      border-radius: 3px;
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 9.5px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: 0.01em;
    }
    .vnp-pill-stage-rtl {
      background: #dcfce7;
      color: #166534;
      border: 1px solid #86efac;
    }
    .vnp-pill-stage-xc7 {
      background: #dbeafe;
      color: #1e40af;
      border: 1px solid #93c5fd;
    }
    .vnp-pill-stage-impl {
      background: #ede9fe;
      color: #5b21b6;
      border: 1px solid #c4b5fd;
    }
    .vnp-pill-in {
      background: #fef3c7;
      color: #b45309;
    }
    .vnp-pill-out {
      background: #ccfbf1;
      color: #0f766e;
    }
    .vnp-pill-inout {
      background: #ede9fe;
      color: #6d28d9;
    }
    .vnp-pill-type {
      background: var(--viv-bg-badge, #eef2f6);
      color: var(--viv-text-secondary, #475467);
      font-weight: 600;
      max-width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vnp-pill-loc {
      background: #e0f2fe;
      color: #0369a1;
      border: 1px solid #bae6fd;
    }
    .vnp-pill-sub {
      background: #dbeafe;
      color: #1d4ed8;
      max-width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vnp-sub-type {
      color: var(--viv-text-muted, #667085);
      font-weight: 400;
    }
    .vnp-pill-dim {
      color: var(--viv-text-muted, #667085);
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10px;
    }

    /* Context Menu for Netlist Tree */
    .vnp-ctx-menu {
      position: fixed;
      z-index: 10060;
      min-width: 196px;
      max-width: 280px;
      padding: 4px 0;
      background: var(--viv-bg-dropdown, #ffffff);
      color: var(--viv-text-primary, #181c23);
      border: 1px solid var(--viv-border-strong, #b6beca);
      border-radius: 4px;
      box-shadow: var(--viv-shadow-dropdown, 0 8px 24px rgba(16, 24, 40, 0.18));
      font-family: var(--viv-font-sans, "Segoe UI", sans-serif);
      font-size: 12px;
      user-select: none;
    }
    .vnp-ctx-hdr {
      padding: 4px 10px 5px;
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10.5px;
      font-weight: 700;
      color: var(--viv-accent, #1d6fd8);
      border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
      margin-bottom: 3px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vnp-ctx-item {
      display: flex;
      align-items: center;
      gap: 7px;
      width: 100%;
      padding: 5px 12px;
      border: none;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .vnp-ctx-item:hover:not(:disabled) {
      background: var(--viv-bg-row-selected, #dbeafe);
    }
    .vnp-ctx-item:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .vnp-ctx-hint {
      margin-left: auto;
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10px;
      color: var(--viv-text-muted, #667085);
    }
    .vnp-ctx-sep {
      height: 1px;
      margin: 4px 8px;
      background: var(--viv-border-subtle, #e4e7ec);
    }

    /* ======================================================================
     * Vivado 2025.2 Multi-Tab Properties Inspector
     * ====================================================================== */
    .vnp-prop-shell {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      min-height: 0;
      background: var(--viv-bg-panel, #ffffff);
      color: var(--viv-text-primary, #181c23);
      font-family: var(--viv-font-sans, "Segoe UI", -apple-system, Roboto, sans-serif);
      font-size: 11.5px;
    }

    .vnp-prop-options-bar {
      display: none;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      padding: 4px 6px;
      background: var(--viv-bg-panel-subbar, #f3f4f6);
      border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
      flex-shrink: 0;
    }
    .vnp-prop-options-bar.is-open {
      display: flex;
    }
    .vnp-prop-filter-input {
      flex: 1 1 110px;
      height: 21px;
      padding: 2px 6px;
      font-size: 11px;
      border: 1px solid var(--viv-border, #cfd4dc);
      border-radius: 3px;
      background: var(--viv-bg-input, #ffffff);
      color: var(--viv-text-primary, #181c23);
      outline: none;
    }
    .vnp-prop-filter-input:focus {
      border-color: var(--viv-accent, #1d6fd8);
    }
    .vnp-prop-opt-check {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 10.5px;
      color: var(--viv-text-secondary, #475467);
      cursor: pointer;
      white-space: nowrap;
    }

    .vnp-prop-tabs {
      display: flex;
      align-items: stretch;
      gap: 1px;
      padding: 2px 4px 0;
      background: var(--viv-bg-tab-strip, #e3e5e8);
      border-bottom: 1px solid var(--viv-border, #cfd4dc);
      flex-shrink: 0;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .vnp-prop-tabs::-webkit-scrollbar {
      display: none;
    }
    .vnp-prop-tab {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      border: 1px solid transparent;
      border-bottom: none;
      border-radius: 3px 3px 0 0;
      background: transparent;
      color: var(--viv-text-secondary, #475467);
      font-size: 10.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }
    .vnp-prop-tab:hover {
      background: var(--viv-bg-tab-hover, #eef0f3);
      color: var(--viv-text-primary, #181c23);
    }
    .vnp-prop-tab.is-active {
      background: var(--viv-bg-tab-active, #ffffff);
      color: var(--viv-accent, #1d6fd8);
      border-color: var(--viv-border, #cfd4dc);
      margin-bottom: -1px;
      padding-bottom: 5px;
    }
    .vnp-prop-tab-dot {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--viv-accent, #1d6fd8);
      flex-shrink: 0;
    }

    .vnp-prop-body {
      flex: 1 1 auto;
      overflow: auto;
      min-height: 0;
    }

    .vnp-prop-empty {
      padding: 16px 12px;
      text-align: center;
      color: var(--viv-text-muted, #667085);
      font-size: 11px;
      line-height: 1.45;
    }

    /* General Tab Card */
    .vnp-gen-wrap {
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .vnp-gen-card {
      padding: 8px 10px;
      border: 1px solid var(--viv-border-subtle, #e4e7ec);
      border-radius: 4px;
      background: var(--viv-bg-panel-alt, #f8f9fb);
      min-width: 0;
      overflow: hidden;
    }
    .vnp-gen-title {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 12px;
      font-weight: 700;
      color: var(--viv-text-primary, #181c23);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-bottom: 5px;
    }
    .vnp-gen-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-bottom: 7px;
    }
    .vnp-gen-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .vnp-action-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      font-size: 10.5px;
      font-weight: 600;
      border: 1px solid var(--viv-border-strong, #b6beca);
      border-radius: 3px;
      background: var(--viv-bg-panel, #ffffff);
      color: var(--viv-accent, #1d6fd8);
      cursor: pointer;
    }
    .vnp-action-btn:hover {
      background: var(--viv-bg-row-selected, #dbeafe);
      border-color: var(--viv-accent, #1d6fd8);
    }

    /* Properties & Pins Tables */
    .vnp-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
    }
    .vnp-table thead th {
      position: sticky;
      top: 0;
      z-index: 1;
      background: var(--viv-bg-table-head, #eceef2);
      color: var(--viv-text-secondary, #475467);
      font-weight: 700;
      text-align: left;
      padding: 4px 7px;
      border-bottom: 1px solid var(--viv-border, #cfd4dc);
      border-right: 1px solid var(--viv-border-subtle, #e4e7ec);
      font-size: 10.5px;
    }
    .vnp-table tbody tr:nth-child(odd) {
      background: var(--viv-bg-row-even, #ffffff);
    }
    .vnp-table tbody tr:nth-child(even) {
      background: var(--viv-bg-row-odd, #f9fafb);
    }
    .vnp-table tbody tr:hover {
      background: var(--viv-bg-row-hover, #eef5ff);
    }
    .vnp-table td {
      padding: 3.5px 7px;
      border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
      border-right: 1px solid var(--viv-border-subtle, #e4e7ec);
      vertical-align: top;
      word-break: break-word;
    }
    .vnp-table td.vnp-k {
      font-weight: 600;
      color: var(--viv-text-secondary, #475467);
      width: 42%;
    }
    .vnp-table td.vnp-v {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10.5px;
      cursor: pointer;
      position: relative;
    }
    .vnp-table td.vnp-v:hover::after {
      content: "copy";
      position: absolute;
      right: 4px;
      top: 3px;
      font-size: 9px;
      font-family: var(--viv-font-sans, sans-serif);
      padding: 0 4px;
      border-radius: 2px;
      background: var(--viv-accent-soft, #dbeafe);
      color: var(--viv-accent, #1d6fd8);
    }
    .vnp-table td.vnp-v.is-copied::after {
      content: "copied!";
      position: absolute;
      right: 4px;
      top: 3px;
      font-size: 9px;
      font-family: var(--viv-font-sans, sans-serif);
      padding: 0 4px;
      border-radius: 2px;
      background: #dcfce7;
      color: #166534;
    }

    /* Truth Table Tab */
    .vnp-tt-wrap {
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .vnp-tt-eq {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10.5px;
      padding: 5px 7px;
      border-radius: 3px;
      background: var(--viv-bg-panel-alt, #f8f9fb);
      border: 1px solid var(--viv-border-subtle, #e4e7ec);
      word-break: break-word;
    }
    .vnp-tt-grid {
      width: 100%;
      border-collapse: collapse;
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 10.5px;
    }
    .vnp-tt-grid th,
    .vnp-tt-grid td {
      border: 1px solid var(--viv-border-subtle, #e4e7ec);
      padding: 2px 5px;
      text-align: center;
    }
    .vnp-tt-grid th {
      background: var(--viv-bg-table-head, #eceef2);
      font-weight: 700;
    }
    .vnp-tt-grid tr.is-high {
      background: rgba(34, 197, 94, 0.14);
      font-weight: 700;
      color: #15803d;
    }

    /* Statistics Tab */
    .vnp-stats-wrap {
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .vnp-stats-cards {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 5px;
    }
    .vnp-stat-card {
      padding: 6px;
      border: 1px solid var(--viv-border-subtle, #e4e7ec);
      border-radius: 4px;
      background: var(--viv-bg-panel-alt, #f8f9fb);
      text-align: center;
    }
    .vnp-stat-val {
      font-family: var(--viv-font-mono, Consolas, monospace);
      font-size: 13px;
      font-weight: 700;
      color: var(--viv-accent, #1d6fd8);
    }
    .vnp-stat-lbl {
      font-size: 9.5px;
      color: var(--viv-text-muted, #667085);
      margin-top: 2px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .vnp-btn-disabled {
      opacity: 0.38 !important;
      cursor: default !important;
      pointer-events: none;
    }
    .vnp-btn-toggled {
      background: var(--viv-accent-soft, #dbeafe) !important;
      color: var(--viv-accent, #1d6fd8) !important;
      border-color: var(--viv-accent, #1d6fd8) !important;
    }

    /* Dark Theme Overrides */
    :root[data-theme="dark"] .vnp-pill-stage-rtl,
    body[data-theme="dark"] .vnp-pill-stage-rtl,
    #vivado-app[data-theme="dark"] .vnp-pill-stage-rtl,
    body.dark-theme .vnp-pill-stage-rtl {
      background: #14532d;
      color: #86efac;
      border-color: #22c55e;
    }
    :root[data-theme="dark"] .vnp-pill-stage-xc7,
    body[data-theme="dark"] .vnp-pill-stage-xc7,
    #vivado-app[data-theme="dark"] .vnp-pill-stage-xc7,
    body.dark-theme .vnp-pill-stage-xc7 {
      background: #1e3a8a;
      color: #93c5fd;
      border-color: #3b82f6;
    }
    :root[data-theme="dark"] .vnp-pill-stage-impl,
    body[data-theme="dark"] .vnp-pill-stage-impl,
    #vivado-app[data-theme="dark"] .vnp-pill-stage-impl,
    body.dark-theme .vnp-pill-stage-impl {
      background: #4c1d95;
      color: #ddd6fe;
      border-color: #8b5cf6;
    }
    :root[data-theme="dark"] .vnp-pill-in,
    body[data-theme="dark"] .vnp-pill-in,
    #vivado-app[data-theme="dark"] .vnp-pill-in,
    body.dark-theme .vnp-pill-in {
      background: #452708;
      color: #fbbf24;
    }
    :root[data-theme="dark"] .vnp-pill-out,
    body[data-theme="dark"] .vnp-pill-out,
    #vivado-app[data-theme="dark"] .vnp-pill-out,
    body.dark-theme .vnp-pill-out {
      background: #083344;
      color: #2dd4bf;
    }
    :root[data-theme="dark"] .vnp-pill-inout,
    body[data-theme="dark"] .vnp-pill-inout,
    #vivado-app[data-theme="dark"] .vnp-pill-inout,
    body.dark-theme .vnp-pill-inout {
      background: #3b0764;
      color: #d8b4fe;
    }
    :root[data-theme="dark"] .vnp-pill-loc,
    body[data-theme="dark"] .vnp-pill-loc,
    #vivado-app[data-theme="dark"] .vnp-pill-loc,
    body.dark-theme .vnp-pill-loc {
      background: #0c4a6e;
      color: #7dd3fc;
      border-color: #0284c7;
    }
    :root[data-theme="dark"] .vnp-pill-sub,
    body[data-theme="dark"] .vnp-pill-sub,
    #vivado-app[data-theme="dark"] .vnp-pill-sub,
    body.dark-theme .vnp-pill-sub {
      background: #172554;
      color: #93c5fd;
    }
    :root[data-theme="dark"] .vnp-tt-grid tr.is-high,
    body[data-theme="dark"] .vnp-tt-grid tr.is-high,
    #vivado-app[data-theme="dark"] .vnp-tt-grid tr.is-high,
    body.dark-theme .vnp-tt-grid tr.is-high {
      background: rgba(34, 197, 94, 0.22);
      color: #4ade80;
    }
  `;
  document.head.appendChild(style);
}

/* ============================================================================
 * Netlist Classification & Yosys JSON Inspection Helpers
 * ============================================================================ */

function decodeParamodLiteral(rawVal) {
  const raw = String(rawVal ?? '').trim();
  if (!raw) {
    return { display: '', dec: null, hex: null, width: null, isSigned: false, raw: '' };
  }

  // Yosys $paramod binary bit-string: s32'0000... or 32'0000...
  const binMatch = raw.match(/^(s)?(\d+)'([01xXzZ?_]+)$/);
  if (binMatch) {
    const isSigned = Boolean(binMatch[1]);
    const width = parseInt(binMatch[2], 10);
    const bits = binMatch[3].replace(/_/g, '');
    if (/^[01]+$/.test(bits)) {
      const bitLen = bits.length;
      const effWidth = width || bitLen;
      const unsignedVal = BigInt(`0b${bits}`);
      const hexDigits = Math.max(1, Math.ceil(effWidth / 4));
      const hexLiteral = `${effWidth}'h${unsignedVal.toString(16).toUpperCase().padStart(hexDigits, '0')}`;
      const signedVal =
        isSigned && bitLen > 0 && bits[0] === '1'
          ? unsignedVal - (1n << BigInt(bitLen))
          : unsignedVal;
      const fitsCompactInt =
        effWidth <= 32 || (signedVal >= -2147483648n && signedVal <= 4294967295n);
      return {
        display: fitsCompactInt ? signedVal.toString(10) : hexLiteral,
        dec: signedVal.toString(10),
        hex: hexLiteral,
        width: effWidth,
        isSigned,
        raw,
      };
    }
    return { display: `${width}'b${bits}`, dec: null, hex: null, width, isSigned, raw };
  }

  // Explicit Verilog sized literal: s32'b..., 32'h..., 32'd..., 32'o...
  const verilogMatch = raw.match(/^(s)?(\d+)'([bBhHdDoO])([0-9a-fA-FxXzZ?_]+)$/);
  if (verilogMatch) {
    const isSigned = Boolean(verilogMatch[1]);
    const width = parseInt(verilogMatch[2], 10);
    const base = verilogMatch[3].toLowerCase();
    const digits = verilogMatch[4].replace(/_/g, '');
    if (!/[xXzZ?]/.test(digits)) {
      try {
        const prefix = base === 'b' ? '0b' : base === 'h' ? '0x' : base === 'o' ? '0o' : '';
        const unsignedVal = BigInt(prefix ? `${prefix}${digits}` : digits);
        const hexDigits = Math.max(1, Math.ceil(width / 4));
        const hexLiteral = `${width}'h${unsignedVal.toString(16).toUpperCase().padStart(hexDigits, '0')}`;
        const msbMask = width > 0 ? (1n << BigInt(width - 1)) : 0n;
        const signedVal =
          isSigned && width > 0 && (unsignedVal & msbMask) !== 0n
            ? unsignedVal - (1n << BigInt(width))
            : unsignedVal;
        const fitsCompactInt =
          width <= 32 || (signedVal >= -2147483648n && signedVal <= 4294967295n);
        const display = base === 'h' && !fitsCompactInt
          ? hexLiteral
          : (fitsCompactInt ? signedVal.toString(10) : hexLiteral);
        return {
          display,
          dec: signedVal.toString(10),
          hex: hexLiteral,
          width,
          isSigned,
          raw,
        };
      } catch (_err) {
        // Fall through to raw string
      }
    }
  }

  return { display: raw, dec: null, hex: null, width: null, isSigned: false, raw };
}

/**
 * Self-contained Yosys type / $paramod demangler.
 * Handles:
 *  - `$paramod\<base>\<P>=<V>...` (inline parameterized module names with `s32'000...` / `32'000...`)
 *  - `$paramod$<hash>\<base>` (hashed parameterized module names)
 *  - Leading `\` on Yosys escaped identifiers
 * Returns `{ baseName, paramsSummary, params, hash, isParamod, rawType }`.
 */
export function formatYosysTypeName(rawType) {
  const original = String(rawType ?? '').trim();
  if (!original) {
    return {
      baseName: '',
      paramsSummary: '',
      params: [],
      hash: null,
      isParamod: false,
      rawType: '',
    };
  }

  const stripped = original.replace(/^\\+/, '');
  const paramodMatch = stripped.match(/^\$paramod(?:\$([^\\]+))?\\(.+)$/);
  if (!paramodMatch) {
    return {
      baseName: stripped,
      paramsSummary: '',
      params: [],
      hash: null,
      isParamod: false,
      rawType: original,
    };
  }

  const hash = paramodMatch[1] || null;
  const rest = paramodMatch[2];
  const segments = rest.split('\\').filter(Boolean);

  let baseName = '';
  const params = [];

  for (const seg of segments) {
    const eqIdx = seg.indexOf('=');
    if (eqIdx === -1) {
      if (/^\$paramod(?:\$[^\\]+)?$/.test(seg)) continue;
      baseName = baseName ? `${baseName}/${seg}` : seg;
    } else {
      const pName = seg.slice(0, eqIdx).trim();
      const pRawVal = seg.slice(eqIdx + 1).trim();
      if (!pName) continue;
      const decoded = decodeParamodLiteral(pRawVal);
      params.push({
        name: pName,
        value: decoded.display,
        dec: decoded.dec,
        hex: decoded.hex,
        raw: pRawVal,
      });
    }
  }

  if (!baseName) {
    baseName = hash ? `paramod_${hash.slice(0, 8)}` : stripped;
  }

  const paramsSummary = params.map((p) => `${p.name} = ${p.value}`).join(', ');

  return {
    baseName,
    paramsSummary,
    params,
    hash,
    isParamod: true,
    rawType: original,
  };
}

function demangleEmbeddedParamodText(text) {
  const str = String(text ?? '');
  if (!str) return '';
  const direct = formatYosysTypeName(str);
  if (direct.isParamod) return direct.baseName;
  if (!str.includes('$paramod')) {
    return str.replace(/^\\+/, '');
  }
  return str
    .replace(/\\?\$paramod(?:\$[^\\\s)]+)?\\[^\s)]+/g, (m) => formatYosysTypeName(m).baseName)
    .replace(/^\\+/, '');
}

const PRIMITIVE_GROUP_ORDER = [
  'LUT',
  'FF / Registers',
  'RTL Operators',
  'IOB',
  'BUFG',
  'CARRY4',
  'BRAM / DSP',
  'Other',
];

function classifyPrimitiveFamily(cellType) {
  const t = String(cellType || '').trim();
  const upper = t.toUpperCase();

  if (/^LUT[1-6]$/i.test(t) || t === '$lut' || t === '\\$lut') {
    return 'LUT';
  }
  if (
    /^(FDRE|FDCE|FDSE|FDPE|FDRE_1|FDCE_1|FDSE_1|FDPE_1|LDCE|LDPE|ODDR|IDDR|RTL_REG_ASYNC|RTL_REG_SYNC)$/i.test(t) ||
    /^\$(dff|dffe|adff|adffe|sdff|sdffe|sdffce|dffsr|dffsre|aldff|aldffe|dlatch|dlatchsr)$/i.test(t) ||
    /^\$_(DFF|DFFE|SDFF|SDFFE|DFFSR|DFFSRE|ALDFF|ALDFFE|DLATCH)_/i.test(t)
  ) {
    return 'FF / Registers';
  }
  if (/^(IBUF|IBUFG|IBUFDS|OBUF|OBUFT|OBUFDS|IOBUF)$/i.test(t)) {
    return 'IOB';
  }
  if (/^(BUFG|BUFGCE|BUFGCTRL|BUFH|BUFHCE|BUFMR|BUFIO|BUFR)$/i.test(t)) {
    return 'BUFG';
  }
  if (/^(CARRY4|MUXF7|MUXF8|MUXF9|MUXCY|XORCY)$/i.test(t)) {
    return 'CARRY4';
  }
  if (
    /^(RAMB18E1|RAMB36E1|RAM32M|RAM64M|RAM128X1D|RAM32X1S|RAM64X1S|DSP48E1)$/i.test(t) ||
    t.startsWith('$mem')
  ) {
    return 'BRAM / DSP';
  }
  if (
    t.startsWith('$') ||
    upper.startsWith('RTL_') ||
    upper === 'INV'
  ) {
    return 'RTL Operators';
  }
  return 'Other';
}

function inferPinDir(pinName) {
  const p = String(pinName || '').toUpperCase();
  if (/^(Y|O|Q|CO|LO|CASC_OUT|DOPADOP|DOPBDOP|DOADO|DOBDO|P|PCOUT|ACOUT|BCOUT|CARRYOUT|CARRYCASCOUT)$/.test(p)) {
    return 'output';
  }
  if (/^O\d+$/.test(p) || /^Q\d+$/.test(p)) return 'output';
  return 'input';
}

function isBlackboxModule(modObj) {
  if (!modObj || typeof modObj !== 'object') return true;
  const bb = modObj.attributes?.blackbox;
  if (bb !== undefined && decodeYosysParam(bb).bigInt === 1n) {
    const hasCells = modObj.cells && Object.keys(modObj.cells).length > 0;
    if (!hasCells) return true;
  }
  return false;
}

function resolveTargetModuleName(yosysJson, requestedTop = '') {
  const modules = yosysJson?.modules;
  if (!modules || typeof modules !== 'object') return '';
  const names = Object.keys(modules);
  if (names.length === 0) return '';
  if (requestedTop && modules[requestedTop]) return requestedTop;
  for (const name of names) {
    const topAttr = modules[name]?.attributes?.top;
    if (topAttr !== undefined && decodeYosysParam(topAttr).bigInt === 1n) return name;
  }
  const nonBb = names.find((n) => !isBlackboxModule(modules[n]));
  return nonBb || names[0];
}

function cleanCellShortName(rawName) {
  const s = String(rawName || '').replace(/^\\/, '');
  if (!s.startsWith('$')) return s;
  const parts = s.split('$').filter(Boolean);
  const tailNum = parts[parts.length - 1]?.match(/^\d+$/) ? parts[parts.length - 1] : '';
  const meaningful = parts.find((p) => !p.startsWith('auto') && !p.startsWith('abc') && !p.includes('.cc') && !/^\d+$/.test(p));
  if (meaningful && tailNum) {
    return `${meaningful.replace(/[^a-zA-Z0-9_[\]]/g, '_')}_${tailNum}`;
  }
  return tailNum ? `U_${tailNum}` : s;
}

function isInternalNetName(name, netObj) {
  if (netObj?.hide_name) return true;
  const clean = String(name || '').replace(/^\\/, '');
  return (
    clean.startsWith('$') ||
    clean.includes('$abc$') ||
    clean.startsWith('0\\') ||
    clean.startsWith('$0\\')
  );
}

function formatRangeStr(bitsLen, offset = 0, upto = false) {
  if (!bitsLen || bitsLen <= 1) return '';
  const lsb = Number(offset || 0);
  const msb = lsb + bitsLen - 1;
  return upto ? `[${lsb}:${msb}]` : `[${msb}:${lsb}]`;
}

function analyzeModuleStructure(yosysJson, moduleName, placementsByName = null) {
  const mod = yosysJson?.modules?.[moduleName];
  if (!mod) return null;

  const rawPorts = mod.ports || {};
  const rawCells = mod.cells || {};
  const rawNets = mod.netnames || {};

  // Index bit -> human-readable net name + driver/load counts
  const bitToNetName = new Map();
  const bitDrivers = new Map(); // bitId -> Set<string>
  const bitLoads = new Map();   // bitId -> Set<string>

  const addBitDriver = (b, label) => {
    if (typeof b !== 'number') return;
    if (!bitDrivers.has(b)) bitDrivers.set(b, new Set());
    bitDrivers.get(b).add(label);
  };
  const addBitLoad = (b, label) => {
    if (typeof b !== 'number') return;
    if (!bitLoads.has(b)) bitLoads.set(b, new Set());
    bitLoads.get(b).add(label);
  };

  for (const [netName, netObj] of Object.entries(rawNets)) {
    const clean = String(netName).replace(/^\\/, '');
    const isInt = isInternalNetName(netName, netObj);
    const bits = Array.isArray(netObj?.bits) ? netObj.bits : [];
    const offset = Number(netObj?.offset || 0);
    const upto = Number(netObj?.upto || 0) === 1;
    bits.forEach((b, i) => {
      if (typeof b !== 'number') return;
      if (!isInt || !bitToNetName.has(b)) {
        const bitIdx = upto ? (offset + bits.length - 1 - i) : (offset + i);
        const full = bits.length > 1 ? `${clean}[${bitIdx}]` : clean;
        bitToNetName.set(b, { baseName: clean, full, width: bits.length, priority: isInt ? 0 : 1 });
      }
    });
  }
  for (const [portName, portObj] of Object.entries(rawPorts)) {
    const bits = Array.isArray(portObj?.bits) ? portObj.bits : [];
    const offset = Number(portObj?.offset || 0);
    const upto = Number(portObj?.upto || 0) === 1;
    const dir = portObj?.direction || 'input';
    bits.forEach((b, i) => {
      if (typeof b !== 'number') return;
      const bitIdx = upto ? (offset + bits.length - 1 - i) : (offset + i);
      const full = bits.length > 1 ? `${portName}[${bitIdx}]` : portName;
      bitToNetName.set(b, { baseName: portName, full, width: bits.length, priority: 2 });
      if (dir === 'input' || dir === 'inout') addBitDriver(b, `PORT:${portName}`);
      if (dir === 'output' || dir === 'inout') addBitLoad(b, `PORT:${portName}`);
    });
  }

  for (const [cellName, cellObj] of Object.entries(rawCells)) {
    const shortN = cleanCellShortName(cellName);
    const dirs = cellObj.port_directions || {};
    for (const [pinName, bits] of Object.entries(cellObj.connections || {})) {
      const dir = dirs[pinName] || inferPinDir(pinName);
      for (const b of Array.isArray(bits) ? bits : []) {
        if (typeof b !== 'number') continue;
        if (dir === 'output' || dir === 'inout') addBitDriver(b, `${shortN}.${pinName}`);
        if (dir === 'input' || dir === 'inout') addBitLoad(b, `${shortN}.${pinName}`);
      }
    }
  }

  const summarizeBits = (bits) => {
    if (!Array.isArray(bits) || bits.length === 0) return 'unconnected';
    const isConst = (b) => typeof b === 'string';
    if (bits.every(isConst)) {
      if (bits.length === 1) return `1'b${bits[0]}`;
      const bin = [...bits].reverse().join('');
      return `${bits.length}'b${bin.slice(0, 12)}${bin.length > 12 ? '..' : ''}`;
    }
    const infos = bits.map((b) => (typeof b === 'number' ? bitToNetName.get(b) : null));
    if (infos.every(Boolean)) {
      const base = infos[0].baseName;
      if (infos.every((inf) => inf.baseName === base)) {
        return bits.length === 1 ? infos[0].full : `${base}[${bits.length - 1}:0]`;
      }
    }
    if (bits.length <= 3) {
      return bits
        .map((b) => (typeof b === 'string' ? `1'b${b}` : (bitToNetName.get(b)?.full || `n${b}`)))
        .reverse()
        .join(', ');
    }
    return `{${bits.length} bits}`;
  };

  // 1. Ports
  const ports = Object.entries(rawPorts).map(([portName, portObj]) => {
    const bits = Array.isArray(portObj?.bits) ? portObj.bits : [];
    const width = bits.length || 1;
    const offset = Number(portObj?.offset || 0);
    const upto = Number(portObj?.upto || 0) === 1;
    const range = formatRangeStr(width, offset, upto);
    const direction = portObj?.direction || 'input';
    const src = parseYosysSrc(portObj?.attributes?.src);
    const placement = placementsByName?.[portName] || placementsByName?.[`${portName}[0]`] || null;
    const drivers = new Set();
    const loads = new Set();
    for (const b of bits) {
      for (const d of bitDrivers.get(b) || []) drivers.add(d);
      for (const l of bitLoads.get(b) || []) loads.add(l);
    }
    return {
      kind: 'port',
      name: portName,
      displayName: `${portName}${range}`,
      direction,
      width,
      range,
      srcFile: src.srcFile,
      srcLine: src.srcLine,
      loc: placement?.loc || null,
      pin: placement?.pin || null,
      bank: placement?.bank || null,
      drivers: [...drivers],
      loads: [...loads],
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  // 2. Nets (user-named vs internal)
  const namedNets = [];
  const internalNets = [];
  for (const [netName, netObj] of Object.entries(rawNets)) {
    const cleanName = String(netName).replace(/^\\/, '');
    const bits = Array.isArray(netObj?.bits) ? netObj.bits : [];
    const width = bits.length || 1;
    const offset = Number(netObj?.offset || 0);
    const upto = Number(netObj?.upto || 0) === 1;
    const range = formatRangeStr(width, offset, upto);
    const src = parseYosysSrc(netObj?.attributes?.src);
    const drivers = new Set();
    const loads = new Set();
    for (const b of bits) {
      for (const d of bitDrivers.get(b) || []) drivers.add(d);
      for (const l of bitLoads.get(b) || []) loads.add(l);
    }
    const rec = {
      kind: 'net',
      name: cleanName,
      rawName: netName,
      displayName: `${cleanName}${range}`,
      width,
      range,
      driverCount: drivers.size,
      loadCount: loads.size,
      drivers: [...drivers],
      loads: [...loads],
      srcFile: src.srcFile,
      srcLine: src.srcLine,
      isInternal: isInternalNetName(netName, netObj),
    };
    if (rec.isInternal) internalNets.push(rec);
    else namedNets.push(rec);
  }
  namedNets.sort((a, b) => a.name.localeCompare(b.name));
  internalNets.sort((a, b) => a.name.localeCompare(b.name));

  // 3. Leaf Cells vs Submodules
  const leafGroups = new Map();
  for (const g of PRIMITIVE_GROUP_ORDER) leafGroups.set(g, []);
  const submodules = [];

  for (const [cellName, cellObj] of Object.entries(rawCells)) {
    const rawType = String(cellObj?.type || 'CELL');
    const typeInfo = formatYosysTypeName(rawType);
    const displayType = typeInfo.baseName || rawType;
    const cleanName = String(cellName).replace(/^\\/, '');
    const shortName = cleanCellShortName(cellName);
    const params = cellObj?.parameters || {};
    const dirs = cellObj?.port_directions || {};
    const conns = cellObj?.connections || {};
    const src = parseYosysSrc(cellObj?.attributes?.src);

    const placement =
      placementsByName?.[cellName] ||
      placementsByName?.[cleanName] ||
      placementsByName?.[shortName] ||
      null;

    const pins = [];
    let fanin = 0;
    let fanout = 0;
    for (const [pinName, rawBits] of Object.entries(conns)) {
      const bits = Array.isArray(rawBits) ? rawBits : [];
      const dir = dirs[pinName] || inferPinDir(pinName);
      const netLabel = summarizeBits(bits);
      pins.push({
        name: pinName,
        dir,
        width: bits.length || 1,
        net: netLabel,
      });
      if (dir === 'input' || dir === 'inout') {
        if (bits.some((b) => typeof b === 'number')) fanin++;
      }
      if (dir === 'output' || dir === 'inout') {
        const loadSet = new Set();
        for (const b of bits) {
          for (const l of bitLoads.get(b) || []) {
            if (!l.startsWith(`${shortName}.`)) loadSet.add(l);
          }
        }
        fanout += loadSet.size;
      }
    }

    const lutInfo = analyzeLutCell(rawType, params);
    const decodedParams = {};
    if (typeInfo.isParamod && typeInfo.params.length > 0) {
      for (const p of typeInfo.params) {
        decodedParams[p.name] = p.value;
      }
    }
    for (const [pk, pv] of Object.entries(params)) {
      if (lutInfo && (pk === 'INIT' || pk === 'LUT')) {
        decodedParams[pk] = lutInfo.initLiteral;
      } else {
        const dec = decodeYosysParam(pv);
        decodedParams[pk] = dec.isNumeric
          ? (dec.bitWidth <= 16 ? `${Number(dec.bigInt)} (${dec.bitWidth}'h${dec.hex})` : `${dec.bitWidth}'h${dec.hex}`)
          : dec.raw;
      }
    }

    const subModDef = yosysJson?.modules?.[rawType];
    const isSubmodule = Boolean(
      subModDef &&
      rawType !== moduleName &&
      !isBlackboxModule(subModDef) &&
      (Object.keys(subModDef.cells || {}).length > 0 || Object.keys(subModDef.ports || {}).length > 0)
    );

    const family = isSubmodule ? 'Submodule' : classifyPrimitiveFamily(displayType);
    const estDelayNs =
      family === 'LUT' ? 0.124 :
      family === 'CARRY4' ? 0.114 :
      family === 'FF / Registers' ? 0.456 :
      family === 'IOB' ? 0.92 :
      family === 'BRAM / DSP' ? 1.45 :
      0.18;

    const cellRec = {
      kind: 'cell',
      name: cleanName,
      rawName: cellName,
      shortName,
      type: displayType,
      displayType,
      rawType,
      typeInfo,
      isParamod: typeInfo.isParamod,
      paramsSummary: typeInfo.paramsSummary,
      family,
      isSubmodule,
      submoduleName: isSubmodule ? rawType : null,
      pins,
      parameters: decodedParams,
      lutInfo: lutInfo || null,
      initHex: lutInfo?.initLiteral || null,
      srcFile: src.srcFile,
      srcLine: src.srcLine,
      loc: placement?.loc || null,
      bel: placement?.bel || null,
      clockRegion: placement?.clockRegion || null,
      pin: placement?.pin || null,
      stats: {
        fanin,
        fanout,
        logicLevel: family === 'FF / Registers' ? 0 : 1,
        loc: placement?.loc || null,
        bel: placement?.bel || null,
        clockRegion: placement?.clockRegion || null,
        pin: placement?.pin || null,
        estimatedDelayNs: estDelayNs,
      },
    };

    if (isSubmodule) {
      submodules.push(cellRec);
    } else {
      leafGroups.get(family)?.push(cellRec);
    }
  }

  for (const list of leafGroups.values()) {
    list.sort((a, b) => a.shortName.localeCompare(b.shortName));
  }
  submodules.sort((a, b) => a.shortName.localeCompare(b.shortName));

  let totalLeafCells = 0;
  for (const list of leafGroups.values()) totalLeafCells += list.length;

  return {
    moduleName,
    ports,
    namedNets,
    internalNets,
    totalNets: namedNets.length + internalNets.length,
    leafGroups,
    totalLeafCells,
    submodules,
  };
}

/* ============================================================================
 * 1. VivadoNetlistTree
 * ============================================================================ */

export class VivadoNetlistTree {
  constructor(mountEl, {
    onSelectCell = null,
    onSelectNet = null,
    onSelectPort = null,
    onGoToSource = null,
    onFocusSchematic = null,
    onFocusDevice = null,
  } = {}) {
    this.mountEl = mountEl || null;
    this.onSelectCell = typeof onSelectCell === 'function' ? onSelectCell : null;
    this.onSelectNet = typeof onSelectNet === 'function' ? onSelectNet : null;
    this.onSelectPort = typeof onSelectPort === 'function' ? onSelectPort : null;
    this.onGoToSource = typeof onGoToSource === 'function' ? onGoToSource : null;
    this.onFocusSchematic = typeof onFocusSchematic === 'function' ? onFocusSchematic : null;
    this.onFocusDevice = typeof onFocusDevice === 'function' ? onFocusDevice : null;

    this.rtlJson = null;
    this.xc7Json = null;
    this.topModule = '';
    this.stage = 'rtl';
    this.implResult = null;
    this.topPorts = [];
    this.filterQuery = '';
    this.selectedKey = null;

    this._collapsed = new Set();
    this._itemByKey = new Map();
    this._ctxMenuEl = null;
    this._boundCloseCtx = null;

    if (this.mountEl && typeof document !== 'undefined') {
      injectVnpStyles();
      this._buildShell();
      this._bindEvents();
    }
  }

  _buildShell() {
    this.mountEl.innerHTML = `
      <div class="vnp-netlist-root">
        <div class="vnp-nl-toolbar">
          <input type="search" class="vnp-nl-search" placeholder="Filter cells, nets, ports..." aria-label="Filter Netlist Hierarchy"/>
          <div class="vnp-nl-stage-toggle" style="display:none;">
            <button type="button" class="vnp-nl-stage-btn" data-vnp-stage="rtl" title="Elaborated RTL Netlist">RTL</button>
            <button type="button" class="vnp-nl-stage-btn" data-vnp-stage="xc7" title="Synthesized / Implemented Artix-7 Netlist">Synth</button>
          </div>
        </div>
        <div class="vnp-nl-tree" role="tree" aria-label="Vivado Netlist Hierarchy">
          <div class="vnp-nl-empty">Run <b>Open Elaborated Design</b>, <b>Run Synthesis</b>, or <b>Run Implementation</b> to browse the design netlist.</div>
        </div>
      </div>
    `;
    this.els = {
      root: this.mountEl.querySelector('.vnp-netlist-root'),
      searchInput: this.mountEl.querySelector('.vnp-nl-search'),
      stageToggle: this.mountEl.querySelector('.vnp-nl-stage-toggle'),
      stageBtns: [...this.mountEl.querySelectorAll('[data-vnp-stage]')],
      treeEl: this.mountEl.querySelector('.vnp-nl-tree'),
    };
  }

  _bindEvents() {
    if (!this.els) return;

    this.els.searchInput.addEventListener('input', () => {
      this.filterQuery = this.els.searchInput.value.trim();
      this._renderTree();
    });

    this.els.stageToggle.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-vnp-stage]');
      if (!btn) return;
      const target = btn.getAttribute('data-vnp-stage');
      if (target === 'rtl') {
        this.stage = 'rtl';
      } else {
        this.stage = this.implResult?.cellPlacementsByName ? 'impl' : 'xc7';
      }
      this._updateStageToggle();
      this._renderTree();
    });

    this.els.treeEl.addEventListener('click', (ev) => {
      const row = ev.target.closest('.vnp-tree-row');
      if (!row) return;

      const toggleKey = row.getAttribute('data-toggle-key');
      if (toggleKey && (ev.target.closest('.vnp-chevron') || !row.hasAttribute('data-item-key'))) {
        if (this._collapsed.has(toggleKey)) this._collapsed.delete(toggleKey);
        else this._collapsed.add(toggleKey);
        this._renderTree();
        return;
      }

      const itemKey = row.getAttribute('data-item-key');
      if (!itemKey) return;
      this.selectedKey = itemKey;
      this.els.treeEl.querySelectorAll('.vnp-selected').forEach((el) => el.classList.remove('vnp-selected'));
      row.classList.add('vnp-selected');

      const entry = this._itemByKey.get(itemKey);
      if (entry) this._dispatchSelection(entry);
    });

    this.els.treeEl.addEventListener('dblclick', (ev) => {
      const row = ev.target.closest('.vnp-tree-row');
      if (!row) return;
      const itemKey = row.getAttribute('data-item-key');
      if (!itemKey) return;
      const entry = this._itemByKey.get(itemKey);
      if (!entry) return;
      ev.preventDefault();
      if (entry.kind === 'cell') {
        if (this.onFocusSchematic) {
          this.onFocusSchematic(entry.data.rawName || entry.data.name);
        } else if (entry.data.srcFile && this.onGoToSource) {
          this.onGoToSource({ file: entry.data.srcFile, line: entry.data.srcLine || 1, symbol: entry.data.name });
        }
      } else if (entry.kind === 'port') {
        if (this.onFocusSchematic) {
          this.onFocusSchematic(entry.data.name);
        } else if (entry.data.srcFile && this.onGoToSource) {
          this.onGoToSource({ file: entry.data.srcFile, line: entry.data.srcLine || 1, symbol: entry.data.name });
        }
      } else if (entry.kind === 'net') {
        if (this.onFocusSchematic) {
          this.onFocusSchematic(entry.data.name);
        } else if (entry.data.srcFile && this.onGoToSource) {
          this.onGoToSource({ file: entry.data.srcFile, line: entry.data.srcLine || 1, symbol: entry.data.name });
        }
      }
    });

    this.els.treeEl.addEventListener('contextmenu', (ev) => {
      const row = ev.target.closest('.vnp-tree-row[data-item-key]');
      if (!row) {
        this._closeContextMenu();
        return;
      }
      const itemKey = row.getAttribute('data-item-key');
      const entry = this._itemByKey.get(itemKey);
      if (!entry) return;
      ev.preventDefault();
      ev.stopPropagation();

      this.selectedKey = itemKey;
      this.els.treeEl.querySelectorAll('.vnp-selected').forEach((el) => el.classList.remove('vnp-selected'));
      row.classList.add('vnp-selected');
      this._dispatchSelection(entry);
      this._openContextMenu(entry, ev.clientX, ev.clientY);
    });

    this._boundCloseCtx = (ev) => {
      if (this._ctxMenuEl && !this._ctxMenuEl.contains(ev.target)) {
        this._closeContextMenu();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', this._boundCloseCtx, true);
    }
  }

  setNetlist({ rtlJson = null, xc7Json = null, topModule = '', stage = 'rtl', implResult = null, topPorts = [] } = {}) {
    if (rtlJson !== undefined) this.rtlJson = rtlJson;
    if (xc7Json !== undefined) this.xc7Json = xc7Json;
    if (topModule) this.topModule = topModule;
    if (stage) this.stage = stage;
    if (implResult !== undefined) this.implResult = implResult;
    if (Array.isArray(topPorts)) this.topPorts = topPorts;

    this._collapsed.clear();
    // Collapse Internal Nets by default for clean Vivado browsing
    this._collapsed.add('root:internal-nets');
    this._updateStageToggle();
    this._renderTree();
  }

  setFilter(query = '') {
    this.filterQuery = String(query || '').trim();
    if (this.els?.searchInput && this.els.searchInput.value !== this.filterQuery) {
      this.els.searchInput.value = this.filterQuery;
    }
    this._renderTree();
  }

  clear() {
    this.rtlJson = null;
    this.xc7Json = null;
    this.topModule = '';
    this.implResult = null;
    this.topPorts = [];
    this.selectedKey = null;
    this._itemByKey.clear();
    this._closeContextMenu();
    this._updateStageToggle();
    if (this.els?.treeEl) {
      this.els.treeEl.innerHTML =
        `<div class="vnp-nl-empty">Run <b>Open Elaborated Design</b>, <b>Run Synthesis</b>, or <b>Run Implementation</b> to browse the design netlist.</div>`;
    }
  }

  _updateStageToggle() {
    if (!this.els?.stageToggle) return;
    const hasBoth = Boolean(this.rtlJson && this.xc7Json);
    this.els.stageToggle.style.display = hasBoth ? 'inline-flex' : 'none';
    if (!hasBoth) return;

    const isRtl = this.stage === 'rtl';
    for (const btn of this.els.stageBtns) {
      const s = btn.getAttribute('data-vnp-stage');
      if (s === 'rtl') {
        btn.classList.toggle('is-active', isRtl);
      } else {
        btn.textContent = this.implResult?.cellPlacementsByName ? 'Impl' : 'Synth';
        btn.classList.toggle('is-active', !isRtl);
      }
    }
  }

  _getActiveJson() {
    if (this.stage === 'rtl') {
      return this.rtlJson || this.xc7Json;
    }
    return this.xc7Json || this.rtlJson;
  }

  _renderTree() {
    if (!this.els?.treeEl) return;
    this._itemByKey.clear();

    const activeJson = this._getActiveJson();
    if (!activeJson || !activeJson.modules || Object.keys(activeJson.modules).length === 0) {
      this.els.treeEl.innerHTML =
        `<div class="vnp-nl-empty">No netlist loaded for the active stage. Run <b>Elaboration</b> or <b>Synthesis</b> in Flow Navigator.</div>`;
      return;
    }

    const rootModName = resolveTargetModuleName(activeJson, this.topModule);
    if (!rootModName) {
      this.els.treeEl.innerHTML = `<div class="vnp-nl-empty">Top module not found in netlist JSON.</div>`;
      return;
    }

    const placements = (this.stage === 'impl' || this.stage === 'xc7')
      ? (this.implResult?.cellPlacementsByName || null)
      : null;

    const filter = this.filterQuery.toLowerCase();
    const rootDisplayName = formatYosysTypeName(rootModName).baseName || rootModName;
    const htmlParts = [];
    this._renderModuleBranch(activeJson, rootModName, {
      pathPrefix: 'root',
      displayLabel: rootDisplayName,
      isRoot: true,
      depth: 0,
      placements,
      filter,
      visited: new Set([rootModName]),
      out: htmlParts,
    });

    if (htmlParts.length === 0) {
      this.els.treeEl.innerHTML = `<div class="vnp-nl-empty">No netlist objects match "${escapeHtml(this.filterQuery)}".</div>`;
    } else {
      this.els.treeEl.innerHTML = htmlParts.join('');
    }
  }

  _renderModuleBranch(yosysJson, moduleName, {
    pathPrefix,
    displayLabel,
    isRoot,
    depth,
    placements,
    filter,
    visited,
    out,
  }) {
    const info = analyzeModuleStructure(yosysJson, moduleName, isRoot ? placements : null);
    if (!info) return;

    const matchText = (txt) => !filter || String(txt || '').toLowerCase().includes(filter);
    const forceExpand = Boolean(filter);
    const indentPx = (d) => 6 + d * 14;

    const modToggleKey = `${pathPrefix}:mod`;
    const isModCollapsed = !forceExpand && this._collapsed.has(modToggleKey);

    const stageLabel = this.stage === 'impl' ? 'Implemented' : this.stage === 'xc7' ? 'Synthesized' : 'Elaborated';
    const stageCls = this.stage === 'impl' ? 'vnp-pill-stage-impl' : this.stage === 'xc7' ? 'vnp-pill-stage-xc7' : 'vnp-pill-stage-rtl';

    if (isRoot) {
      out.push(
        `<div class="vnp-tree-row" style="padding-left:${indentPx(depth)}px;font-weight:700;" data-toggle-key="${escapeHtml(modToggleKey)}">` +
          `<span class="vnp-chevron${isModCollapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
          `<span class="vnp-icon">&#9635;</span>` +
          `<span class="vnp-node-label mono">${escapeHtml(displayLabel)}</span>` +
          `<span class="vnp-meta-right"><span class="vnp-pill ${stageCls}">${stageLabel}</span></span>` +
        `</div>`
      );
      if (isModCollapsed) return;
    }

    const childDepth = depth + 1;

    // 1. Ports (P)
    const filteredPorts = info.ports.filter((p) => matchText(`${p.name} ${p.direction} ${p.pin || ''}`));
    if (!filter || filteredPorts.length > 0) {
      const gKey = `${pathPrefix}:ports`;
      const collapsed = !forceExpand && this._collapsed.has(gKey);
      out.push(
        `<div class="vnp-tree-row" style="padding-left:${indentPx(childDepth)}px;" data-toggle-key="${escapeHtml(gKey)}">` +
          `<span class="vnp-chevron${collapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
          `<span class="vnp-icon">&#8644;</span>` +
          `<span class="vnp-node-label">Ports</span>` +
          `<span class="vnp-count">(${filteredPorts.length})</span>` +
        `</div>`
      );
      if (!collapsed) {
        for (const port of filteredPorts) {
          const itemKey = `${pathPrefix}:port:${port.name}`;
          this._itemByKey.set(itemKey, { kind: 'port', moduleName, data: port });
          const dirBadge = port.direction === 'input' ? 'IN' : port.direction === 'output' ? 'OUT' : 'INOUT';
          const dirCls = port.direction === 'input' ? 'vnp-pill-in' : port.direction === 'output' ? 'vnp-pill-out' : 'vnp-pill-inout';
          const selCls = this.selectedKey === itemKey ? ' vnp-selected' : '';
          out.push(
            `<div class="vnp-tree-row${selCls}" style="padding-left:${indentPx(childDepth + 1)}px;" data-item-key="${escapeHtml(itemKey)}">` +
              `<span class="vnp-chevron-spacer"></span>` +
              `<span class="vnp-pill ${dirCls}">${dirBadge}</span>` +
              `<span class="vnp-node-label mono">${escapeHtml(port.displayName)}</span>` +
              `<span class="vnp-meta-right">` +
                (port.pin ? `<span class="vnp-pill vnp-pill-loc">${escapeHtml(port.pin)}</span>` : '') +
              `</span>` +
            `</div>`
          );
        }
      }
    }

    // 2. Nets (N)
    const filteredNamedNets = info.namedNets.filter((n) => matchText(n.displayName));
    const filteredIntNets = info.internalNets.filter((n) => matchText(n.displayName));
    const visibleNetTotal = filteredNamedNets.length + filteredIntNets.length;
    if (!filter || visibleNetTotal > 0) {
      const gKey = `${pathPrefix}:nets`;
      const collapsed = !forceExpand && this._collapsed.has(gKey);
      out.push(
        `<div class="vnp-tree-row" style="padding-left:${indentPx(childDepth)}px;" data-toggle-key="${escapeHtml(gKey)}">` +
          `<span class="vnp-chevron${collapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
          `<span class="vnp-icon">&#8767;</span>` +
          `<span class="vnp-node-label">Nets</span>` +
          `<span class="vnp-count">(${visibleNetTotal})</span>` +
        `</div>`
      );
      if (!collapsed) {
        const renderNetRow = (net, rowDepth) => {
          const itemKey = `${pathPrefix}:net:${net.rawName}`;
          this._itemByKey.set(itemKey, { kind: 'net', moduleName, data: net });
          const selCls = this.selectedKey === itemKey ? ' vnp-selected' : '';
          out.push(
            `<div class="vnp-tree-row${selCls}" style="padding-left:${indentPx(rowDepth)}px;" data-item-key="${escapeHtml(itemKey)}">` +
              `<span class="vnp-chevron-spacer"></span>` +
              `<span class="vnp-icon" style="color:var(--viv-text-muted);">&#9472;</span>` +
              `<span class="vnp-node-label mono" title="${escapeHtml(net.rawName)}">${escapeHtml(net.displayName)}</span>` +
              `<span class="vnp-meta-right">` +
                `<span class="vnp-pill-dim">${net.driverCount}d/${net.loadCount}l</span>` +
              `</span>` +
            `</div>`
          );
        };

        for (const net of filteredNamedNets) {
          renderNetRow(net, childDepth + 1);
        }

        if (filteredIntNets.length > 0) {
          const intKey = `${pathPrefix}:internal-nets`;
          const intCollapsed = !forceExpand && (this._collapsed.has(intKey) || (!this._collapsed.has(`${intKey}:opened`) && !isRoot));
          out.push(
            `<div class="vnp-tree-row" style="padding-left:${indentPx(childDepth + 1)}px;" data-toggle-key="${escapeHtml(intKey)}">` +
              `<span class="vnp-chevron${intCollapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
              `<span class="vnp-node-label" style="color:var(--viv-text-muted);">Internal Nets</span>` +
              `<span class="vnp-count">(${filteredIntNets.length})</span>` +
            `</div>`
          );
          if (!intCollapsed) {
            const cap = 150;
            for (const net of filteredIntNets.slice(0, cap)) {
              renderNetRow(net, childDepth + 2);
            }
            if (filteredIntNets.length > cap) {
              out.push(
                `<div class="vnp-tree-row" style="padding-left:${indentPx(childDepth + 2)}px;color:var(--viv-text-muted);cursor:default;">` +
                  `<span class="vnp-chevron-spacer"></span>... +${filteredIntNets.length - cap} more internal nets (use filter to narrow)` +
                `</div>`
              );
            }
          }
        }
      }
    }

    // 3. Leaf Cells (M) grouped by Vivado primitive family
    let visibleLeafCount = 0;
    const filteredGroups = [];
    for (const fam of PRIMITIVE_GROUP_ORDER) {
      const cells = (info.leafGroups.get(fam) || []).filter((c) =>
        matchText(`${c.name} ${c.shortName} ${c.displayType} ${c.rawType} ${c.paramsSummary} ${c.loc || ''} ${fam}`)
      );
      if (cells.length > 0) {
        visibleLeafCount += cells.length;
        filteredGroups.push({ fam, cells });
      }
    }

    if (!filter || visibleLeafCount > 0) {
      const gKey = `${pathPrefix}:leaf-cells`;
      const collapsed = !forceExpand && this._collapsed.has(gKey);
      out.push(
        `<div class="vnp-tree-row" style="padding-left:${indentPx(childDepth)}px;" data-toggle-key="${escapeHtml(gKey)}">` +
          `<span class="vnp-chevron${collapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
          `<span class="vnp-icon">&#9638;</span>` +
          `<span class="vnp-node-label">Leaf Cells</span>` +
          `<span class="vnp-count">(${visibleLeafCount})</span>` +
        `</div>`
      );
      if (!collapsed) {
        for (const { fam, cells } of filteredGroups) {
          const famKey = `${pathPrefix}:fam:${fam}`;
          const famCollapsed = !forceExpand && this._collapsed.has(famKey);
          out.push(
            `<div class="vnp-tree-row" style="padding-left:${indentPx(childDepth + 1)}px;" data-toggle-key="${escapeHtml(famKey)}">` +
              `<span class="vnp-chevron${famCollapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
              `<span class="vnp-node-label">${escapeHtml(fam)}</span>` +
              `<span class="vnp-count">(${cells.length})</span>` +
            `</div>`
          );
          if (!famCollapsed) {
            for (const cell of cells) {
              const itemKey = `${pathPrefix}:cell:${cell.rawName}`;
              this._itemByKey.set(itemKey, { kind: 'cell', moduleName, data: cell });
              const selCls = this.selectedKey === itemKey ? ' vnp-selected' : '';
              const cellTooltip = `${cell.name} (${cell.displayType}${cell.paramsSummary ? ` #(${cell.paramsSummary})` : ''})${cell.loc ? ` @ ${cell.loc}` : ''}`;
              out.push(
                `<div class="vnp-tree-row${selCls}" style="padding-left:${indentPx(childDepth + 2)}px;" data-item-key="${escapeHtml(itemKey)}" data-raw-type="${escapeHtml(cell.rawType)}" title="${escapeHtml(cellTooltip)}">` +
                  `<span class="vnp-chevron-spacer"></span>` +
                  `<span class="vnp-node-label mono">${escapeHtml(cell.shortName)}</span>` +
                  `<span class="vnp-meta-right">` +
                    `<span class="vnp-pill vnp-pill-type" title="${escapeHtml(cell.paramsSummary ? `${cell.displayType} — ${cell.paramsSummary}` : cell.displayType)}">${escapeHtml(cell.displayType)}</span>` +
                    (cell.loc ? `<span class="vnp-pill vnp-pill-loc">${escapeHtml(cell.loc)}</span>` : '') +
                  `</span>` +
                `</div>`
              );
            }
          }
        }
      }
    }

    // 4. Submodules / Hierarchy (K) — expandable recursively
    const filteredSubs = info.submodules.filter((s) =>
      matchText(`${s.name} ${s.shortName} ${s.displayType} ${s.rawType} ${s.paramsSummary}`) ||
      this._submoduleHasMatch(yosysJson, s.submoduleName, filter, new Set(visited))
    );
    if (filteredSubs.length > 0) {
      const gKey = `${pathPrefix}:submodules`;
      const collapsed = !forceExpand && this._collapsed.has(gKey);
      out.push(
        `<div class="vnp-tree-row" style="padding-left:${indentPx(childDepth)}px;" data-toggle-key="${escapeHtml(gKey)}">` +
          `<span class="vnp-chevron${collapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
          `<span class="vnp-icon">&#9707;</span>` +
          `<span class="vnp-node-label">Submodules / Hierarchy</span>` +
          `<span class="vnp-count">(${filteredSubs.length})</span>` +
        `</div>`
      );
      if (!collapsed) {
        for (const sub of filteredSubs) {
          const subPath = `${pathPrefix}/sub:${sub.rawName}`;
          const itemKey = `${subPath}:inst`;
          const subToggleKey = `${subPath}:expand`;
          this._itemByKey.set(itemKey, { kind: 'cell', moduleName, data: sub });
          const selCls = this.selectedKey === itemKey ? ' vnp-selected' : '';
          // Collapse recursive submodules by default unless expanded or actively searching
          const isSubCollapsed = !forceExpand && !this._collapsed.has(`${subToggleKey}:open`);
          const canRecurse = !visited.has(sub.submoduleName);
          const subTooltip = sub.paramsSummary
            ? `${sub.shortName} (${sub.displayType}) — ${sub.paramsSummary}`
            : `${sub.shortName} (${sub.displayType})`;
          out.push(
            `<div class="vnp-tree-row${selCls}" style="padding-left:${indentPx(childDepth + 1)}px;" data-item-key="${escapeHtml(itemKey)}" data-toggle-key="${escapeHtml(`${subToggleKey}:open`)}" data-raw-type="${escapeHtml(sub.rawType)}" title="${escapeHtml(subTooltip)}">` +
              `<span class="vnp-chevron${isSubCollapsed ? ' is-collapsed' : ''}">&#9662;</span>` +
              `<span class="vnp-icon">&#9635;</span>` +
              `<span class="vnp-node-label mono">${escapeHtml(sub.shortName)} <span class="vnp-sub-type">(${escapeHtml(sub.displayType)})</span></span>` +
            `</div>`
          );
          if (!isSubCollapsed && canRecurse) {
            const nextVisited = new Set(visited);
            nextVisited.add(sub.submoduleName);
            this._renderModuleBranch(yosysJson, sub.submoduleName, {
              pathPrefix: subPath,
              displayLabel: `${sub.shortName} (${sub.displayType})`,
              isRoot: false,
              depth: childDepth + 1,
              placements: null,
              filter,
              visited: nextVisited,
              out,
            });
          }
        }
      }
    }
  }

  _submoduleHasMatch(yosysJson, modName, filter, visited) {
    if (!filter || !modName || visited.has(modName)) return false;
    visited.add(modName);
    const mod = yosysJson?.modules?.[modName];
    if (!mod) return false;
    for (const p of Object.keys(mod.ports || {})) {
      if (p.toLowerCase().includes(filter)) return true;
    }
    for (const n of Object.keys(mod.netnames || {})) {
      if (n.toLowerCase().includes(filter)) return true;
    }
    for (const [cName, cObj] of Object.entries(mod.cells || {})) {
      const cTypeInfo = formatYosysTypeName(cObj.type || '');
      if (
        cName.toLowerCase().includes(filter) ||
        String(cObj.type || '').toLowerCase().includes(filter) ||
        cTypeInfo.baseName.toLowerCase().includes(filter) ||
        cTypeInfo.paramsSummary.toLowerCase().includes(filter)
      ) {
        return true;
      }
      if (yosysJson.modules[cObj.type] && this._submoduleHasMatch(yosysJson, cObj.type, filter, visited)) {
        return true;
      }
    }
    return false;
  }

  _dispatchSelection(entry) {
    if (!entry) return;
    if (entry.kind === 'cell' && this.onSelectCell) {
      const c = entry.data;
      const cleanModName = formatYosysTypeName(entry.moduleName).baseName || entry.moduleName;
      const stageText = this.stage === 'impl' ? 'Implemented' : this.stage === 'xc7' ? 'Synthesized' : 'Elaborated';
      const rows = [
        ['NAME', c.name],
        [c.isSubmodule || c.isParamod ? 'Module Type' : 'REF_NAME', c.displayType],
        ['PRIMITIVE_GROUP', c.family],
        ['MODULE', cleanModName],
        ['STAGE', stageText],
      ];
      if (c.paramsSummary) rows.push(['Parameters', c.paramsSummary]);
      if (c.srcFile) rows.push(['SOURCE', `${c.srcFile}${c.srcLine ? `:${c.srcLine}` : ''}`]);
      if (c.loc) rows.push(['LOC', c.loc]);
      if (c.bel) rows.push(['BEL', c.bel]);
      if (c.clockRegion) rows.push(['CLOCK_REGION', c.clockRegion]);
      if (c.pin) rows.push(['PACKAGE_PIN', c.pin]);
      if (c.lutInfo) {
        rows.push(['INIT', c.lutInfo.initLiteral]);
        rows.push(['FUNCTION', c.lutInfo.classification]);
        rows.push(['EQUATION', c.lutInfo.sopExpression]);
      }
      for (const [pk, pv] of Object.entries(c.parameters || {})) {
        if (c.lutInfo && pk === 'INIT') continue;
        rows.push([`param.${pk}`, pv]);
      }

      const cellProps = {};
      if (c.isSubmodule || c.isParamod) {
        cellProps['Module Type'] = c.displayType;
      }
      if (c.paramsSummary) {
        cellProps.Parameters = c.paramsSummary;
      }
      if (c.family) {
        cellProps['Primitive Group'] = c.family;
      }

      this.onSelectCell({
        kind: 'cell',
        name: c.name,
        rawName: c.rawName,
        shortName: c.shortName,
        type: c.displayType,
        rawType: c.rawType,
        isSubmodule: c.isSubmodule,
        isParamod: c.isParamod,
        paramsSummary: c.paramsSummary,
        family: c.family,
        module: cleanModName,
        moduleName: entry.moduleName,
        stage: this.stage,
        file: c.srcFile || null,
        line: c.srcLine || null,
        src: c.srcFile ? `${c.srcFile}${c.srcLine ? `:${c.srcLine}` : ''}` : null,
        loc: c.loc,
        bel: c.bel,
        parameters: c.parameters,
        properties: cellProps,
        rows,
        meta: {
          kind: c.isSubmodule ? 'submodule' : 'cell',
          cellName: c.rawName || c.name,
          shortName: c.shortName,
          type: c.displayType,
          rawType: c.rawType,
          isSubmodule: c.isSubmodule,
          isParamod: c.isParamod,
          paramsSummary: c.paramsSummary,
          paramodParams: c.typeInfo?.params || [],
          stage: this.stage,
          pins: c.pins,
          initHex: c.initHex,
          truthTable: c.lutInfo,
          srcFile: c.srcFile || null,
          srcLine: c.srcLine || null,
          loc: c.loc,
          bel: c.bel,
          clockRegion: c.clockRegion,
          pin: c.pin,
          stats: c.stats,
        },
      });
    } else if (entry.kind === 'net' && this.onSelectNet) {
      const n = entry.data;
      const cleanModName = formatYosysTypeName(entry.moduleName).baseName || entry.moduleName;
      const rows = [
        ['NAME', n.displayName],
        ['WIDTH', `${n.width} bit${n.width > 1 ? 's' : ''}`],
        ['DRIVERS', `${n.driverCount}${n.drivers.length ? ` (${n.drivers.slice(0, 4).join(', ')})` : ''}`],
        ['LOADS', `${n.loadCount}${n.loads.length ? ` (${n.loads.slice(0, 6).join(', ')})` : ''}`],
        ['MODULE', cleanModName],
      ];
      if (n.srcFile) rows.push(['SOURCE', `${n.srcFile}${n.srcLine ? `:${n.srcLine}` : ''}`]);
      this.onSelectNet({
        kind: 'net',
        name: n.name,
        rawName: n.rawName,
        displayName: n.displayName,
        width: n.width,
        driverCount: n.driverCount,
        loadCount: n.loadCount,
        module: cleanModName,
        moduleName: entry.moduleName,
        rows,
        meta: {
          kind: 'net',
          netName: n.name,
          type: n.width > 1 ? `BUS_NET [${n.width}]` : 'WIRE_NET',
          stage: this.stage,
          srcFile: n.srcFile || null,
          srcLine: n.srcLine || null,
          stats: {
            fanin: n.driverCount,
            fanout: n.loadCount,
            logicLevel: null,
            loc: null,
            bel: null,
            clockRegion: null,
            estimatedDelayNs: null,
          },
        },
      });
    } else if (entry.kind === 'port' && this.onSelectPort) {
      const p = entry.data;
      const cleanModName = formatYosysTypeName(entry.moduleName).baseName || entry.moduleName;
      const rows = [
        ['NAME', p.displayName],
        ['DIRECTION', p.direction.toUpperCase()],
        ['WIDTH', `${p.width} bit${p.width > 1 ? 's' : ''}`],
        ['MODULE', cleanModName],
      ];
      if (p.pin) rows.push(['PACKAGE_PIN', p.pin]);
      if (p.loc) rows.push(['LOC', p.loc]);
      if (p.bank) rows.push(['IO_BANK', `Bank ${p.bank}`]);
      if (p.srcFile) rows.push(['SOURCE', `${p.srcFile}${p.srcLine ? `:${p.srcLine}` : ''}`]);
      this.onSelectPort({
        kind: 'port',
        name: p.name,
        displayName: p.displayName,
        direction: p.direction,
        width: p.width,
        range: p.range,
        module: cleanModName,
        moduleName: entry.moduleName,
        rows,
        meta: {
          kind: 'port',
          portName: p.name,
          cellName: p.name,
          type: `${p.direction.toUpperCase()}_PORT`,
          stage: this.stage,
          srcFile: p.srcFile || null,
          srcLine: p.srcLine || null,
          loc: p.loc,
          pin: p.pin,
          stats: {
            fanin: p.drivers.length,
            fanout: p.loads.length,
            logicLevel: 0,
            loc: p.loc,
            pin: p.pin,
            estimatedDelayNs: null,
          },
        },
      });
    }
  }

  _closeContextMenu() {
    if (this._ctxMenuEl) {
      this._ctxMenuEl.remove();
      this._ctxMenuEl = null;
    }
  }

  _openContextMenu(entry, clientX, clientY) {
    if (typeof document === 'undefined') return;
    this._closeContextMenu();

    const menu = document.createElement('div');
    menu.className = 'vnp-ctx-menu';
    menu.setAttribute('role', 'menu');

    const d = entry.data;
    const hdr = document.createElement('div');
    hdr.className = 'vnp-ctx-hdr';
    hdr.textContent = entry.kind === 'cell' ? `${d.shortName} (${d.displayType || d.type})` : (d.displayName || d.name);
    menu.appendChild(hdr);

    const addItem = ({ label, hint = '', disabled = false, onClick }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vnp-ctx-item';
      btn.setAttribute('role', 'menuitem');
      if (disabled) btn.disabled = true;
      const sp = document.createElement('span');
      sp.textContent = label;
      btn.appendChild(sp);
      if (hint) {
        const h = document.createElement('span');
        h.className = 'vnp-ctx-hint';
        h.textContent = hint;
        btn.appendChild(h);
      }
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._closeContextMenu();
        if (!disabled && typeof onClick === 'function') onClick();
      });
      menu.appendChild(btn);
    };

    const targetSym = d.rawName || d.name;
    addItem({
      label: 'Highlight in Schematic',
      disabled: !this.onFocusSchematic,
      onClick: () => this.onFocusSchematic?.(targetSym),
    });

    if (entry.kind === 'cell' && this.implResult) {
      addItem({
        label: 'Highlight in Device',
        hint: d.loc || '',
        disabled: !this.onFocusDevice,
        onClick: () => this.onFocusDevice?.(targetSym),
      });
    }

    if (d.srcFile) {
      addItem({
        label: 'Go to Source',
        hint: `${d.srcFile.split('/').pop()}${d.srcLine ? `:${d.srcLine}` : ''}`,
        disabled: !this.onGoToSource,
        onClick: () => this.onGoToSource?.({ file: d.srcFile, line: d.srcLine || 1, symbol: d.name }),
      });
    }

    const sep = document.createElement('div');
    sep.className = 'vnp-ctx-sep';
    menu.appendChild(sep);

    addItem({
      label: 'Copy Name',
      onClick: () => {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(d.name).catch(() => {});
        }
      },
    });

    document.body.appendChild(menu);
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const mw = menu.offsetWidth || 200;
    const mh = menu.offsetHeight || 160;
    menu.style.left = `${Math.max(6, Math.min(clientX, vw - mw - 8))}px`;
    menu.style.top = `${Math.max(6, Math.min(clientY, vh - mh - 8))}px`;
    this._ctxMenuEl = menu;
  }

  destroy() {
    this._closeContextMenu();
    if (this._boundCloseCtx && typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this._boundCloseCtx, true);
      this._boundCloseCtx = null;
    }
    if (this.mountEl) {
      this.mountEl.innerHTML = '';
    }
    this.els = null;
  }
}

/* ============================================================================
 * 2. VivadoPropertiesInspector (Multi-Tab + Back/Forward History + Options)
 * ============================================================================ */

const MAX_HISTORY_ENTRIES = 40;

const PROP_TABS = [
  { id: 'general', label: 'General' },
  { id: 'properties', label: 'Properties' },
  { id: 'pins', label: 'Cell Pins' },
  { id: 'truth-table', label: 'Truth Table' },
  { id: 'statistics', label: 'Statistics' },
];

export class VivadoPropertiesInspector {
  constructor({
    titleEl = null,
    contentEl = null,
    backBtnEl = null,
    forwardBtnEl = null,
    optionsBtnEl = null,
    onGoToSource = null,
    onFocusSchematic = null,
    onFocusDevice = null,
  } = {}) {
    this.titleEl = titleEl || null;
    this.contentEl = contentEl || null;
    this.backBtnEl = backBtnEl || null;
    this.forwardBtnEl = forwardBtnEl || null;
    this.optionsBtnEl = optionsBtnEl || null;

    this.onGoToSource = typeof onGoToSource === 'function' ? onGoToSource : null;
    this.onFocusSchematic = typeof onFocusSchematic === 'function' ? onFocusSchematic : null;
    this.onFocusDevice = typeof onFocusDevice === 'function' ? onFocusDevice : null;

    this._history = [];
    this._historyIndex = -1;
    this.activeTab = 'properties';
    this.optionsOpen = false;
    this.filterText = '';
    this.showEmptyProps = true;
    this._currentEntry = null;

    this._boundBack = () => this.back();
    this._boundForward = () => this.forward();
    this._boundOptions = () => this._toggleOptions();

    if (typeof document !== 'undefined') {
      injectVnpStyles();
      this._wireToolbarButtons();
      if (this.contentEl) {
        this._buildDom();
      }
      this._syncHistoryButtons();
    }
  }

  _wireToolbarButtons() {
    // Ensure parent toolbar group isn't aria-hidden if buttons are wired live
    const parentGroup = this.backBtnEl?.parentElement || this.forwardBtnEl?.parentElement || this.optionsBtnEl?.parentElement;
    if (parentGroup && parentGroup.getAttribute('aria-hidden') === 'true') {
      parentGroup.removeAttribute('aria-hidden');
    }
    if (this.backBtnEl) this.backBtnEl.addEventListener('click', this._boundBack);
    if (this.forwardBtnEl) this.forwardBtnEl.addEventListener('click', this._boundForward);
    if (this.optionsBtnEl) this.optionsBtnEl.addEventListener('click', this._boundOptions);
  }

  _buildDom() {
    this.contentEl.innerHTML = `
      <div class="vnp-prop-shell">
        <div class="vnp-prop-options-bar">
          <input type="search" class="vnp-prop-filter-input" placeholder="Filter properties..." aria-label="Filter properties"/>
          <label class="vnp-prop-opt-check">
            <input type="checkbox" class="vnp-prop-empty-cb" checked/>
            <span>Show Empty/Default</span>
          </label>
        </div>
        <div class="vnp-prop-tabs" role="tablist" aria-label="Object Properties Tabs"></div>
        <div class="vnp-prop-body"></div>
      </div>
    `;
    this.els = {
      shell: this.contentEl.querySelector('.vnp-prop-shell'),
      optionsBar: this.contentEl.querySelector('.vnp-prop-options-bar'),
      filterInput: this.contentEl.querySelector('.vnp-prop-filter-input'),
      emptyCb: this.contentEl.querySelector('.vnp-prop-empty-cb'),
      tabBar: this.contentEl.querySelector('.vnp-prop-tabs'),
      body: this.contentEl.querySelector('.vnp-prop-body'),
    };

    this.els.filterInput.addEventListener('input', () => {
      this.filterText = this.els.filterInput.value.trim();
      this._renderActiveTabBody();
    });
    this.els.emptyCb.addEventListener('change', () => {
      this.showEmptyProps = Boolean(this.els.emptyCb.checked);
      this._renderActiveTabBody();
    });
    this.els.tabBar.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-vnp-tab]');
      if (!btn) return;
      const tabId = btn.getAttribute('data-vnp-tab');
      if (tabId && tabId !== this.activeTab) {
        this.activeTab = tabId;
        this._renderTabs();
        this._renderActiveTabBody();
      }
    });
    this.els.body.addEventListener('click', (ev) => {
      const actionBtn = ev.target.closest('[data-vnp-action]');
      if (actionBtn) {
        const act = actionBtn.getAttribute('data-vnp-action');
        this._handleQuickAction(act);
        return;
      }
      const valCell = ev.target.closest('td.vnp-v[data-copy-val]');
      if (valCell) {
        const txt = valCell.getAttribute('data-copy-val') || '';
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(txt).catch(() => {});
        }
        valCell.classList.add('is-copied');
        setTimeout(() => valCell.classList.remove('is-copied'), 900);
      }
    });
  }

  _toggleOptions() {
    this.optionsOpen = !this.optionsOpen;
    if (this.els?.optionsBar) {
      this.els.optionsBar.classList.toggle('is-open', this.optionsOpen);
      if (this.optionsOpen) {
        this.els.filterInput?.focus();
      }
    }
    if (this.optionsBtnEl) {
      this.optionsBtnEl.classList.toggle('vnp-btn-toggled', this.optionsOpen);
    }
  }

  _normalizeMeta(title, rows, meta) {
    const m = meta && typeof meta === 'object' ? { ...meta } : {};
    let detectedParamod = null;

    // Inspect meta.type / meta.cellType / meta.rawType for $paramod mangled names
    for (const typeField of ['type', 'cellType', 'rawType']) {
      if (typeof m[typeField] === 'string' && m[typeField].trim()) {
        const parsed = formatYosysTypeName(m[typeField]);
        if (parsed.isParamod) {
          detectedParamod = detectedParamod || parsed;
          if (!m.rawType) m.rawType = m[typeField];
          m.isParamod = true;
          if (typeField !== 'rawType') m[typeField] = parsed.baseName;
        } else if (typeField !== 'rawType' && m[typeField].startsWith('\\')) {
          m[typeField] = parsed.baseName;
        }
      }
    }

    // Check title for direct or embedded $paramod tokens
    const rawTitle = String(title || 'Properties');
    const embeddedMatch = rawTitle.match(/\\?\$paramod(?:\$[^\\\s)]+)?\\[^\s)]+/);
    if (embeddedMatch) {
      const parsed = formatYosysTypeName(embeddedMatch[0]);
      if (parsed.isParamod) {
        detectedParamod = detectedParamod || parsed;
        if (!m.rawType) m.rawType = parsed.rawType;
        m.isParamod = true;
      }
    }
    const cleanTitle = demangleEmbeddedParamodText(rawTitle) || 'Properties';

    // Normalize rows: demangle any $paramod values, decode raw binary param.* values, deduplicate
    const rawRows = Array.isArray(rows) ? rows.map(([k, v]) => [String(k ?? ''), v]) : [];
    const normalizedRows = [];
    let moduleTypeValue = null;
    let existingParamsSummary = m.paramsSummary || '';
    const existingParamKeys = new Set();

    for (const [k, v] of rawRows) {
      let nextKey = k;
      let nextVal = v;

      if (typeof v === 'string') {
        const parsed = formatYosysTypeName(v);
        if (parsed.isParamod) {
          detectedParamod = detectedParamod || parsed;
          if (!m.rawType) m.rawType = v;
          m.isParamod = true;
          nextVal = parsed.baseName;
          if (/^(type|ref_name|cell_type|module_type|module type)$/i.test(k)) {
            nextKey = 'Module Type';
            moduleTypeValue = parsed.baseName;
          }
        } else if (/^param\./i.test(k)) {
          const lit = decodeParamodLiteral(v);
          nextVal = lit.display;
          existingParamKeys.add(k.slice(6).toLowerCase());
        } else if (/^(module|module type|type|ref_name)$/i.test(k) && v.startsWith('\\')) {
          nextVal = parsed.baseName;
        }
      }

      if (/^module type$/i.test(nextKey) && nextVal) {
        moduleTypeValue = String(nextVal);
        m.isSubmodule = true;
        if (!m.type) m.type = moduleTypeValue;
      }
      if (/^parameters$/i.test(nextKey) && nextVal && !existingParamsSummary) {
        existingParamsSummary = String(nextVal);
      }
      normalizedRows.push([nextKey, nextVal]);
    }

    if (detectedParamod) {
      if (!m.type) m.type = detectedParamod.baseName;
      if (!moduleTypeValue) moduleTypeValue = detectedParamod.baseName;
      if (detectedParamod.params.length > 0) {
        if (!existingParamsSummary) existingParamsSummary = detectedParamod.paramsSummary;
        if (!Array.isArray(m.paramodParams) || m.paramodParams.length === 0) {
          m.paramodParams = detectedParamod.params;
        }
      }
    }
    if (existingParamsSummary) {
      m.paramsSummary = existingParamsSummary;
    }

    // Deduplicate rows & promote Module Type / Parameters cleanly to the top
    const finalRows = [];
    const seenExact = new Set();
    let hasModuleTypeRow = false;
    let hasParametersRow = false;

    for (const [k, v] of normalizedRows) {
      const kLow = k.toLowerCase();
      // Drop redundant `Type` row if `Module Type` already carries the same value
      if (kLow === 'type' && moduleTypeValue && String(v) === moduleTypeValue) {
        if (!hasModuleTypeRow) {
          finalRows.push(['Module Type', moduleTypeValue]);
          seenExact.add(`module type::${moduleTypeValue}`);
          hasModuleTypeRow = true;
        }
        continue;
      }
      if (kLow === 'module type') hasModuleTypeRow = true;
      if (kLow === 'parameters') hasParametersRow = true;

      const sig = `${kLow}::${typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '')}`;
      if (seenExact.has(sig)) continue;
      seenExact.add(sig);
      finalRows.push([k, v]);
    }

    if (moduleTypeValue && !hasModuleTypeRow) {
      finalRows.unshift(['Module Type', moduleTypeValue]);
    }
    if (m.paramsSummary && !hasParametersRow) {
      const insertAt = finalRows.findIndex(([k]) => /^(module type|type|ref_name)$/i.test(k));
      if (insertAt >= 0) {
        finalRows.splice(insertAt + 1, 0, ['Parameters', m.paramsSummary]);
      } else {
        finalRows.unshift(['Parameters', m.paramsSummary]);
      }
    }
    if (detectedParamod && detectedParamod.params.length > 0) {
      for (const p of detectedParamod.params) {
        if (!existingParamKeys.has(p.name.toLowerCase())) {
          finalRows.push([`param.${p.name}`, p.value]);
          existingParamKeys.add(p.name.toLowerCase());
        }
      }
    }

    // Decode truth table on the fly if only initHex + LUT cellType were supplied
    if (!m.truthTable && m.initHex) {
      const lutType = m.type || m.cellType || '';
      const analyzed = analyzeLutCell(lutType, { INIT: m.initHex });
      if (analyzed) {
        m.truthTable = analyzed;
      }
    }
    if (m.truthTable && !m.initHex) {
      m.initHex = m.truthTable.initLiteral || m.truthTable.initHex || null;
    }
    return {
      title: cleanTitle,
      rows: finalRows,
      meta: m,
    };
  }

  _hasRichMeta(meta) {
    if (!meta) return false;
    return Boolean(
      (Array.isArray(meta.pins) && meta.pins.length > 0) ||
      meta.truthTable ||
      meta.initHex ||
      (meta.stats && Object.values(meta.stats).some((v) => v !== null && v !== undefined)) ||
      meta.srcFile ||
      meta.loc ||
      meta.cellName ||
      meta.netName ||
      meta.portName
    );
  }

  _tabHasData(tabId, entry) {
    if (!entry) return false;
    const m = entry.meta || {};
    if (tabId === 'general' || tabId === 'properties') return true;
    if (tabId === 'pins') return Array.isArray(m.pins) && m.pins.length > 0;
    if (tabId === 'truth-table') return Boolean(m.truthTable && Array.isArray(m.truthTable.truthTableRows || m.truthTable.rows));
    if (tabId === 'statistics') {
      const s = m.stats || {};
      return Boolean(
        s.fanin !== undefined && s.fanin !== null ||
        s.fanout !== undefined && s.fanout !== null ||
        s.logicLevel !== undefined && s.logicLevel !== null ||
        s.loc || m.loc || s.bel || m.bel || s.clockRegion || m.clockRegion || s.estimatedDelayNs
      );
    }
    return false;
  }

  showObject(title, rows = [], meta = {}) {
    const entry = this._normalizeMeta(title, rows, meta);

    // Push onto bounded history stack (max 40)
    if (this._historyIndex < this._history.length - 1) {
      this._history = this._history.slice(0, this._historyIndex + 1);
    }
    this._history.push(entry);
    if (this._history.length > MAX_HISTORY_ENTRIES) {
      this._history.shift();
    }
    this._historyIndex = this._history.length - 1;

    this._applyEntry(entry, { isNewSelection: true });
    this._syncHistoryButtons();
  }

  back() {
    if (this._historyIndex <= 0) return false;
    this._historyIndex--;
    this._applyEntry(this._history[this._historyIndex], { isNewSelection: false });
    this._syncHistoryButtons();
    return true;
  }

  forward() {
    if (this._historyIndex < 0 || this._historyIndex >= this._history.length - 1) return false;
    this._historyIndex++;
    this._applyEntry(this._history[this._historyIndex], { isNewSelection: false });
    this._syncHistoryButtons();
    return true;
  }

  resetHistory() {
    this._history = [];
    this._historyIndex = -1;
    this._currentEntry = null;
    this._syncHistoryButtons();
  }

  _syncHistoryButtons() {
    const canBack = this._historyIndex > 0;
    const canFwd = this._historyIndex >= 0 && this._historyIndex < this._history.length - 1;
    if (this.backBtnEl) {
      this.backBtnEl.disabled = !canBack;
      this.backBtnEl.setAttribute('aria-disabled', String(!canBack));
      this.backBtnEl.classList.toggle('vnp-btn-disabled', !canBack);
    }
    if (this.forwardBtnEl) {
      this.forwardBtnEl.disabled = !canFwd;
      this.forwardBtnEl.setAttribute('aria-disabled', String(!canFwd));
      this.forwardBtnEl.classList.toggle('vnp-btn-disabled', !canFwd);
    }
  }

  _applyEntry(entry, { isNewSelection = true } = {}) {
    this._currentEntry = entry;
    if (this.titleEl) {
      this.titleEl.textContent = entry.title || 'Properties';
      this.titleEl.title = entry.meta?.paramsSummary
        ? `${entry.title} (${entry.meta.type || 'Module'}: ${entry.meta.paramsSummary})`
        : (entry.title || 'Properties');
    }

    // Choose tab gracefully:
    // - Generic (title, rows) without rich meta -> Properties tab so legacy callers show table directly
    // - Rich object -> preserve user's active tab if it has data for this object, else fall back to General
    const rich = this._hasRichMeta(entry.meta);
    if (!rich) {
      if (isNewSelection || !this._tabHasData(this.activeTab, entry)) {
        this.activeTab = 'properties';
      }
    } else if (!this._tabHasData(this.activeTab, entry)) {
      this.activeTab = 'general';
    }

    if (this.els) {
      this._renderTabs();
      this._renderActiveTabBody();
    }
  }

  _renderTabs() {
    if (!this.els?.tabBar) return;
    const entry = this._currentEntry;
    const html = PROP_TABS.map((t) => {
      const activeCls = t.id === this.activeTab ? ' is-active' : '';
      let extra = '';
      if (entry) {
        if (t.id === 'pins' && Array.isArray(entry.meta?.pins) && entry.meta.pins.length > 0) {
          extra = `<span style="opacity:0.75;font-size:9.5px;">(${entry.meta.pins.length})</span>`;
        } else if ((t.id === 'truth-table' || t.id === 'statistics') && this._tabHasData(t.id, entry)) {
          extra = `<span class="vnp-prop-tab-dot"></span>`;
        }
      }
      return (
        `<button type="button" class="vnp-prop-tab${activeCls}" data-vnp-tab="${t.id}" role="tab" aria-selected="${t.id === this.activeTab}">` +
          `<span>${t.label}</span>${extra}` +
        `</button>`
      );
    }).join('');
    this.els.tabBar.innerHTML = html;
  }

  _renderActiveTabBody() {
    if (!this.els?.body) return;
    const entry = this._currentEntry;
    if (!entry) {
      this.els.body.innerHTML = `<div class="vnp-prop-empty">Select an object to inspect its properties.</div>`;
      return;
    }

    if (this.activeTab === 'general') {
      this._renderGeneralTab(entry);
    } else if (this.activeTab === 'properties') {
      this._renderPropertiesTab(entry);
    } else if (this.activeTab === 'pins') {
      this._renderPinsTab(entry);
    } else if (this.activeTab === 'truth-table') {
      this._renderTruthTableTab(entry);
    } else if (this.activeTab === 'statistics') {
      this._renderStatisticsTab(entry);
    }
  }

  _handleQuickAction(act) {
    const m = this._currentEntry?.meta || {};
    if (act === 'go-source' && m.srcFile && this.onGoToSource) {
      this.onGoToSource({ file: m.srcFile, line: m.srcLine || 1 });
    } else if (act === 'focus-schematic' && this.onFocusSchematic) {
      const target = m.cellName || m.portName || m.netName || this._currentEntry?.title;
      if (target) this.onFocusSchematic(target);
    } else if (act === 'focus-device' && this.onFocusDevice) {
      const target = m.cellName || m.portName || this._currentEntry?.title;
      if (target) this.onFocusDevice(target);
    }
  }

  _renderGeneralTab(entry) {
    const m = entry.meta || {};
    const kindBadge = m.isSubmodule || m.isParamod
      ? 'SUBMODULE'
      : (m.kind ? String(m.kind).toUpperCase() : 'OBJECT');
    const rawTypeBadge = m.type || entry.rows.find(([k]) => /^(module type|type|ref_name)$/i.test(k))?.[1] || '';
    const typeBadgeInfo = formatYosysTypeName(rawTypeBadge);
    const typeBadge = typeBadgeInfo.baseName || String(rawTypeBadge || '');
    const paramsSummary = m.paramsSummary || typeBadgeInfo.paramsSummary || entry.rows.find(([k]) => /^parameters$/i.test(k))?.[1] || '';
    const locVal = m.loc || m.stats?.loc || null;
    const belVal = m.bel || m.stats?.bel || null;

    const actionBtns = [];
    if (m.srcFile && this.onGoToSource) {
      actionBtns.push(
        `<button type="button" class="vnp-action-btn" data-vnp-action="go-source" title="${escapeHtml(`${m.srcFile}:${m.srcLine || 1}`)}">&#128196; Go to Source</button>`
      );
    }
    if ((m.cellName || m.netName || m.portName) && this.onFocusSchematic) {
      actionBtns.push(
        `<button type="button" class="vnp-action-btn" data-vnp-action="focus-schematic">&#8862; Schematic</button>`
      );
    }
    if ((locVal || belVal || m.kind === 'placed_site' || (m.cellName && m.stage === 'impl')) && this.onFocusDevice) {
      actionBtns.push(
        `<button type="button" class="vnp-action-btn" data-vnp-action="focus-device">&#9635; Device</button>`
      );
    }

    const summaryRows = [];
    if (typeBadge) summaryRows.push([m.isSubmodule || m.isParamod ? 'Module Type' : 'Type', typeBadge]);
    if (paramsSummary) summaryRows.push(['Parameters', paramsSummary]);
    if (m.srcFile) summaryRows.push(['Source', `${m.srcFile}${m.srcLine ? `:${m.srcLine}` : ''}`]);
    if (locVal) summaryRows.push(['LOC', locVal]);
    if (belVal) summaryRows.push(['BEL', belVal]);
    if (m.initHex) summaryRows.push(['LUT INIT', m.initHex]);
    if (m.truthTable?.classification) summaryRows.push(['Function', m.truthTable.classification]);

    const seenKeys = new Set(summaryRows.map(([k]) => k.toLowerCase()));
    if (typeBadge) {
      seenKeys.add('type');
      seenKeys.add('module type');
      seenKeys.add('ref_name');
    }
    for (const [k, v] of entry.rows) {
      if (summaryRows.length >= 10) break;
      if (!seenKeys.has(k.toLowerCase()) && !k.startsWith('pin.')) {
        summaryRows.push([k, v]);
        seenKeys.add(k.toLowerCase());
      }
    }

    const rowsHtml = summaryRows.map(([k, v]) => {
      const valStr = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '—');
      return `<tr><td class="vnp-k">${escapeHtml(k)}</td><td class="vnp-v" data-copy-val="${escapeHtml(valStr)}" title="Click to copy">${escapeHtml(valStr)}</td></tr>`;
    }).join('');

    const titleTooltip = paramsSummary ? `${entry.title} (${typeBadge}: ${paramsSummary})` : entry.title;

    this.els.body.innerHTML = `
      <div class="vnp-gen-wrap">
        <div class="vnp-gen-card">
          <div class="vnp-gen-title" title="${escapeHtml(titleTooltip)}">${escapeHtml(entry.title)}</div>
          <div class="vnp-gen-badges">
            <span class="vnp-pill vnp-pill-sub">${escapeHtml(kindBadge)}</span>
            ${typeBadge ? `<span class="vnp-pill vnp-pill-type" title="${escapeHtml(paramsSummary ? `${typeBadge} — ${paramsSummary}` : typeBadge)}">${escapeHtml(String(typeBadge))}</span>` : ''}
            ${locVal ? `<span class="vnp-pill vnp-pill-loc">${escapeHtml(String(locVal))}</span>` : ''}
          </div>
          ${actionBtns.length > 0 ? `<div class="vnp-gen-actions">${actionBtns.join('')}</div>` : ''}
        </div>
        ${rowsHtml ? `
          <table class="vnp-table">
            <thead><tr><th>Attribute</th><th>Value</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        ` : ''}
      </div>
    `;
  }

  _renderPropertiesTab(entry) {
    const needle = this.filterText.toLowerCase();
    const isEmptyVal = (v) => {
      if (v === null || v === undefined) return true;
      const s = String(v).trim().toLowerCase();
      return s === '' || s === '—' || s === '-' || s === 'n/a' || s === 'none' || s === 'unconnected';
    };

    const filtered = entry.rows.filter(([k, v]) => {
      if (!this.showEmptyProps && isEmptyVal(v)) return false;
      if (!needle) return true;
      const vs = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '');
      return k.toLowerCase().includes(needle) || vs.toLowerCase().includes(needle);
    });

    if (filtered.length === 0) {
      this.els.body.innerHTML = `<div class="vnp-prop-empty">No properties match the current filter.</div>`;
      return;
    }

    const rowsHtml = filtered.map(([k, v]) => {
      const valStr = typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '—');
      return `<tr><td class="vnp-k">${escapeHtml(k)}</td><td class="vnp-v" data-copy-val="${escapeHtml(valStr)}" title="Click to copy">${escapeHtml(valStr)}</td></tr>`;
    }).join('');

    this.els.body.innerHTML = `
      <table class="vnp-table">
        <thead><tr><th>Property</th><th>Value</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  _renderPinsTab(entry) {
    const pins = entry.meta?.pins;
    if (!Array.isArray(pins) || pins.length === 0) {
      this.els.body.innerHTML = `<div class="vnp-prop-empty">No cell pin connections available for this object.</div>`;
      return;
    }

    const needle = this.filterText.toLowerCase();
    const filtered = pins.filter((p) => {
      if (!needle) return true;
      return `${p.name} ${p.dir} ${p.net}`.toLowerCase().includes(needle);
    });

    const rowsHtml = filtered.map((p) => {
      const dirUp = String(p.dir || 'input').toUpperCase();
      const badgeCls = dirUp === 'INPUT' ? 'vnp-pill-in' : dirUp === 'OUTPUT' ? 'vnp-pill-out' : 'vnp-pill-inout';
      const dirShort = dirUp === 'INPUT' ? 'IN' : dirUp === 'OUTPUT' ? 'OUT' : 'IO';
      const netVal = String(p.net || 'unconnected');
      return (
        `<tr>` +
          `<td class="vnp-k" style="width:24%;font-family:var(--viv-font-mono,Consolas,monospace);">${escapeHtml(p.name)}</td>` +
          `<td style="width:16%;"><span class="vnp-pill ${badgeCls}">${dirShort}</span></td>` +
          `<td style="width:12%;font-family:var(--viv-font-mono,Consolas,monospace);text-align:center;">${escapeHtml(String(p.width ?? 1))}</td>` +
          `<td class="vnp-v" data-copy-val="${escapeHtml(netVal)}" title="Click to copy">${escapeHtml(netVal)}</td>` +
        `</tr>`
      );
    }).join('');

    this.els.body.innerHTML = `
      <table class="vnp-table">
        <thead><tr><th>Pin</th><th>Dir</th><th>W</th><th>Connected Net</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;
  }

  _renderTruthTableTab(entry) {
    const tt = entry.meta?.truthTable;
    const rows = tt?.truthTableRows || tt?.rows || null;
    if (!tt || !Array.isArray(rows) || rows.length === 0) {
      this.els.body.innerHTML = `<div class="vnp-prop-empty">Truth table decoding is available when inspecting Artix-7 LUT1–LUT6 primitives.</div>`;
      return;
    }

    const k = tt.k || (rows[0]?.inputs?.length || 1);
    const maxDisplay = Math.min(32, rows.length);
    const headers = Array.from({ length: k }, (_, i) => `<th>I${k - 1 - i}</th>`).join('');
    const bodyRows = rows.slice(0, maxDisplay).map((r) => {
      const cls = r.output === 1 ? ' class="is-high"' : '';
      const cells = (r.inputs || []).map((b) => `<td>${b}</td>`).join('');
      return `<tr${cls}>${cells}<td>${r.output}</td></tr>`;
    }).join('');

    const moreNote = rows.length > maxDisplay
      ? `<div style="font-size:10px;color:var(--viv-text-muted);text-align:center;">Showing first ${maxDisplay} of ${rows.length} entries (${tt.onesCount ?? '?'} high minterms)</div>`
      : '';

    this.els.body.innerHTML = `
      <div class="vnp-tt-wrap">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <span style="font-weight:700;color:var(--viv-text-primary);">${escapeHtml(tt.classification || `LUT${k}`)}</span>
          <span class="vnp-pill vnp-pill-loc">${escapeHtml(tt.initLiteral || entry.meta?.initHex || '')}</span>
        </div>
        ${tt.sopExpression ? `<div class="vnp-tt-eq">${escapeHtml(tt.sopExpression)}</div>` : ''}
        <table class="vnp-tt-grid">
          <thead><tr>${headers}<th>O</th></tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
        ${moreNote}
      </div>
    `;
  }

  _renderStatisticsTab(entry) {
    const m = entry.meta || {};
    const s = m.stats || {};
    if (!this._tabHasData('statistics', entry)) {
      this.els.body.innerHTML = `<div class="vnp-prop-empty">No cell/net placement or timing statistics available for this object.</div>`;
      return;
    }

    const faninStr = s.fanin !== undefined && s.fanin !== null ? String(s.fanin) : '—';
    const fanoutStr = s.fanout !== undefined && s.fanout !== null ? String(s.fanout) : '—';
    const lvlStr = s.logicLevel !== undefined && s.logicLevel !== null ? String(s.logicLevel) : '—';

    const detailRows = [];
    const loc = s.loc || m.loc;
    const bel = s.bel || m.bel;
    const clkReg = s.clockRegion || m.clockRegion;
    const pkgPin = s.pin || m.pin;
    if (loc) detailRows.push(['Placed LOC', loc]);
    if (bel) detailRows.push(['BEL Site', bel]);
    if (clkReg) detailRows.push(['Clock Region', clkReg]);
    if (pkgPin) detailRows.push(['Package Pin', pkgPin]);
    if (s.estimatedDelayNs !== undefined && s.estimatedDelayNs !== null) {
      detailRows.push(['Estimated Cell Delay', `${Number(s.estimatedDelayNs).toFixed(3)} ns`]);
    }
    if (detailRows.length === 0) {
      detailRows.push(['Placement Status', 'Unplaced (Pre-Implementation)']);
    }

    const rowsHtml = detailRows.map(([k, v]) =>
      `<tr><td class="vnp-k">${escapeHtml(k)}</td><td class="vnp-v" data-copy-val="${escapeHtml(String(v))}" title="Click to copy">${escapeHtml(String(v))}</td></tr>`
    ).join('');

    this.els.body.innerHTML = `
      <div class="vnp-stats-wrap">
        <div class="vnp-stats-cards">
          <div class="vnp-stat-card">
            <div class="vnp-stat-val">${escapeHtml(faninStr)}</div>
            <div class="vnp-stat-lbl">Fanin</div>
          </div>
          <div class="vnp-stat-card">
            <div class="vnp-stat-val">${escapeHtml(fanoutStr)}</div>
            <div class="vnp-stat-lbl">Fanout</div>
          </div>
          <div class="vnp-stat-card">
            <div class="vnp-stat-val">${escapeHtml(lvlStr)}</div>
            <div class="vnp-stat-lbl">Logic Lvl</div>
          </div>
        </div>
        <table class="vnp-table">
          <thead><tr><th>Metric</th><th>Value</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  destroy() {
    if (this.backBtnEl) this.backBtnEl.removeEventListener('click', this._boundBack);
    if (this.forwardBtnEl) this.forwardBtnEl.removeEventListener('click', this._boundForward);
    if (this.optionsBtnEl) this.optionsBtnEl.removeEventListener('click', this._boundOptions);
    if (this.contentEl) this.contentEl.innerHTML = '';
    this.els = null;
    this._history = [];
    this._historyIndex = -1;
  }
}
