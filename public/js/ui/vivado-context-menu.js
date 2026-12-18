/* ============================================================================
 * WEBverilog.FPGA — AMD Vivado 2025.2 Desktop Right-Click Context Menu Engine
 * File: public/js/ui/vivado-context-menu.js
 *
 * Replaces the browser default context menu inside #vivado-app with authentic,
 * context-aware Vivado 2025.2 desktop actions while preserving hardware
 * right-click interactions (Basys 3 pushbutton latch, Waveform C2 cursor)
 * and the Shift+Alt+Right-Click developer DevTools escape hatch.
 *
 * Zero top-level DOM access so ESM import() works cleanly in Node.js.
 * ============================================================================ */

const BASE_STYLE_ID = 'vivado-ctx-menu-base-style';

const BASE_CSS = `
.vivado-ctx-menu {
  position: fixed;
  z-index: 10000;
  min-width: 224px;
  max-width: 340px;
  max-height: calc(100vh - 12px);
  overflow-y: auto;
  padding: 4px 0;
  background: var(--viv-bg-dropdown, #ffffff);
  color: var(--viv-text-primary, #181c23);
  border: 1px solid var(--viv-border-strong, #b6beca);
  border-radius: 3px;
  box-shadow: var(--viv-shadow-dropdown, 0 8px 24px rgba(16, 24, 40, 0.16), 0 2px 6px rgba(16, 24, 40, 0.08));
  font-family: var(--viv-font-sans, "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif);
  font-size: 12px;
  line-height: 1.35;
  user-select: none;
  outline: none;
}

.vivado-ctx-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin: 0;
  padding: 5px 12px 5px 10px;
  border: 0;
  background: transparent;
  color: var(--viv-text-primary, #181c23);
  font: inherit;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
}

.vivado-ctx-item:hover:not(.is-disabled),
.vivado-ctx-item:focus-visible:not(.is-disabled),
.vivado-ctx-item.is-active:not(.is-disabled) {
  background: var(--viv-bg-row-selected, #dbeafe);
  outline: none;
}

.vivado-ctx-item.is-bold .vivado-ctx-label {
  font-weight: 600;
}

.vivado-ctx-item.is-danger {
  color: var(--viv-red-err, #dc2626);
}

.vivado-ctx-item.is-danger:hover:not(.is-disabled),
.vivado-ctx-item.is-danger:focus-visible:not(.is-disabled),
.vivado-ctx-item.is-danger.is-active:not(.is-disabled) {
  background: var(--viv-red-bg, #fee2e2);
  color: var(--viv-red-err, #dc2626);
}

.vivado-ctx-item.is-disabled {
  opacity: 0.45;
  cursor: default;
  pointer-events: none;
}

.vivado-ctx-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  flex-shrink: 0;
  font-size: 12px;
  line-height: 1;
}

.vivado-ctx-label {
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vivado-ctx-shortcut {
  margin-left: 16px;
  flex-shrink: 0;
  font-family: var(--viv-font-mono, Consolas, monospace);
  font-size: 10.5px;
  color: var(--viv-text-muted, #667085);
}

.vivado-ctx-sep {
  height: 1px;
  margin: 4px 6px;
  background: var(--viv-border-subtle, #e4e7ec);
}
`;

function extractFirstModuleName(sourceText) {
  if (typeof sourceText !== 'string' || !sourceText) return '';
  const cleaned = sourceText
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ');
  const m = /\bmodule\s+([A-Za-z_][A-Za-z0-9_$]*)/.exec(cleaned);
  return m ? m[1] : '';
}

function getBaseNameWithoutExt(filePath) {
  if (typeof filePath !== 'string' || !filePath) return '';
  const base = filePath.split('/').pop() || '';
  return base.replace(/\.[^.]+$/, '');
}

function normalizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  for (const raw of rawItems) {
    if (!raw) continue;
    if (raw === '-' || raw === 'separator' || raw.type === 'separator' || raw.separator === true) {
      // Avoid leading or consecutive separators
      if (out.length > 0 && out[out.length - 1].type !== 'separator') {
        out.push({ type: 'separator' });
      }
      continue;
    }
    if (typeof raw.label !== 'string' || !raw.label) continue;
    out.push({
      type: 'item',
      icon: raw.icon ?? '',
      label: raw.label,
      shortcut: raw.shortcut ?? '',
      bold: Boolean(raw.bold),
      danger: Boolean(raw.danger),
      disabled: Boolean(raw.disabled),
      action: typeof raw.action === 'function'
        ? raw.action
        : typeof raw.onClick === 'function'
          ? raw.onClick
          : null,
    });
  }
  while (out.length > 0 && out[out.length - 1].type === 'separator') {
    out.pop();
  }
  return out;
}

export class VivadoContextMenu {
  constructor(rootEl, handlers = {}) {
    this.rootEl =
      typeof rootEl === 'string' && typeof document !== 'undefined'
        ? document.querySelector(rootEl)
        : rootEl || null;
    this.handlers = handlers && typeof handlers === 'object' ? handlers : {};

    this.menuEl = null;
    this.isOpen = false;
    this.destroyed = false;
    this._actionEntries = [];
    this._activeIndex = -1;
    this._restoreFocusEl = null;

    this._onContextMenu = this._handleContextMenu.bind(this);
    this._onDocumentPointerDown = this._handleDocumentPointerDown.bind(this);
    this._onDocumentKeyDown = this._handleDocumentKeyDown.bind(this);
    this._onWindowDismiss = this._handleWindowDismiss.bind(this);
    this._onWindowScroll = this._handleWindowScroll.bind(this);

    if (typeof document !== 'undefined') {
      this._ensureBaseStyles();
      this._attachListeners();
    }
  }

  /* --------------------------------------------------------------------------
   * Public API
   * ------------------------------------------------------------------------ */

  show(x, y, items = []) {
    if (this.destroyed || typeof document === 'undefined' || !document.body) return;

    const normalized = normalizeItems(items);
    if (normalized.length === 0) {
      this.hide();
      return;
    }

    const menu = this._ensureMenuElement();
    this._restoreFocusEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    menu.innerHTML = '';
    this._actionEntries = [];
    this._activeIndex = -1;

    for (const entry of normalized) {
      if (entry.type === 'separator') {
        const sep = document.createElement('div');
        sep.className = 'vivado-ctx-sep';
        sep.setAttribute('role', 'separator');
        menu.appendChild(sep);
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vivado-ctx-item';
      btn.setAttribute('role', 'menuitem');
      if (entry.bold) btn.classList.add('is-bold');
      if (entry.danger) btn.classList.add('is-danger');
      if (entry.disabled) {
        btn.classList.add('is-disabled');
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
      }

      const iconSpan = document.createElement('span');
      iconSpan.className = 'vivado-ctx-icon';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.textContent = entry.icon;
      btn.appendChild(iconSpan);

      const labelSpan = document.createElement('span');
      labelSpan.className = 'vivado-ctx-label';
      labelSpan.textContent = entry.label;
      btn.appendChild(labelSpan);

      if (entry.shortcut) {
        const scSpan = document.createElement('span');
        scSpan.className = 'vivado-ctx-shortcut';
        scSpan.textContent = entry.shortcut;
        btn.appendChild(scSpan);
      }

      const actionIndex = this._actionEntries.length;
      if (!entry.disabled) {
        this._actionEntries.push({ el: btn, action: entry.action });

        // Prevent mousedown from clearing editor/console text selection before click fires
        btn.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
        });

        btn.addEventListener('pointerenter', () => {
          this._setActiveIndex(actionIndex, { focus: false });
        });

        btn.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this._executeEntry(actionIndex);
        });
      }

      menu.appendChild(btn);
    }

    if (!menu.isConnected) {
      document.body.appendChild(menu);
    }

    // Measure off-paint, then clamp strictly within viewport
    menu.style.display = 'block';
    menu.style.visibility = 'hidden';
    menu.style.left = '0px';
    menu.style.top = '0px';

    const pad = 6;
    const vw =
      (typeof window !== 'undefined' && window.innerWidth) ||
      document.documentElement?.clientWidth ||
      1024;
    const vh =
      (typeof window !== 'undefined' && window.innerHeight) ||
      document.documentElement?.clientHeight ||
      768;

    const rect = menu.getBoundingClientRect();
    let left = Number.isFinite(x) ? x : pad;
    let top = Number.isFinite(y) ? y : pad;

    if (left + rect.width + pad > vw) {
      left = vw - rect.width - pad;
    }
    if (top + rect.height + pad > vh) {
      top = vh - rect.height - pad;
    }
    left = Math.max(pad, left);
    top = Math.max(pad, top);

    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    menu.style.visibility = 'visible';
    this.isOpen = true;
  }

  hide() {
    if (!this.isOpen && (!this.menuEl || this.menuEl.style.display === 'none')) return;
    this.isOpen = false;
    this._activeIndex = -1;
    this._actionEntries = [];
    if (this.menuEl) {
      this.menuEl.style.display = 'none';
      this.menuEl.innerHTML = '';
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.hide();
    this.destroyed = true;

    if (this.rootEl && typeof this.rootEl.removeEventListener === 'function') {
      this.rootEl.removeEventListener('contextmenu', this._onContextMenu);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this._onDocumentPointerDown, true);
      document.removeEventListener('keydown', this._onDocumentKeyDown, true);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onWindowDismiss);
      window.removeEventListener('blur', this._onWindowDismiss);
      window.removeEventListener('scroll', this._onWindowScroll, true);
    }
    if (this.menuEl && this.menuEl.parentNode) {
      this.menuEl.parentNode.removeChild(this.menuEl);
    }
    this.menuEl = null;
  }

  /* --------------------------------------------------------------------------
   * Internal DOM & Listener Lifecycle
   * ------------------------------------------------------------------------ */

  _ensureBaseStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(BASE_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = BASE_STYLE_ID;
    style.textContent = BASE_CSS;
    // Prepend so vivado-theme.css rules naturally take precedence in the cascade
    document.head.insertBefore(style, document.head.firstChild);
  }

  _ensureMenuElement() {
    if (this.menuEl) return this.menuEl;
    const menu = document.createElement('div');
    menu.className = 'vivado-ctx-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Vivado Context Menu');
    menu.tabIndex = -1;
    menu.style.display = 'none';
    menu.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    this.menuEl = menu;
    return menu;
  }

  _attachListeners() {
    if (this.rootEl && typeof this.rootEl.addEventListener === 'function') {
      this.rootEl.addEventListener('contextmenu', this._onContextMenu);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', this._onDocumentPointerDown, true);
      document.addEventListener('keydown', this._onDocumentKeyDown, true);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onWindowDismiss);
      window.addEventListener('blur', this._onWindowDismiss);
      window.addEventListener('scroll', this._onWindowScroll, true);
    }
  }

  _getState() {
    try {
      if (typeof this.handlers.getState === 'function') {
        return this.handlers.getState() || {};
      }
    } catch (err) {
      console.error('[VivadoContextMenu] getState failed:', err);
    }
    return {};
  }

  _invoke(name, ...args) {
    const fn = this.handlers?.[name];
    if (typeof fn !== 'function') return;
    try {
      const result = fn(...args);
      if (result && typeof result.catch === 'function') {
        result.catch((err) => console.error(`[VivadoContextMenu] ${name} error:`, err));
      }
    } catch (err) {
      console.error(`[VivadoContextMenu] ${name} error:`, err);
    }
  }

  _executeEntry(index) {
    const entry = this._actionEntries[index];
    this.hide();
    if (!entry || typeof entry.action !== 'function') return;
    try {
      const result = entry.action();
      if (result && typeof result.catch === 'function') {
        result.catch((err) => console.error('[VivadoContextMenu] action error:', err));
      }
    } catch (err) {
      console.error('[VivadoContextMenu] action error:', err);
    }
  }

  _setActiveIndex(index, { focus = true } = {}) {
    const count = this._actionEntries.length;
    if (count === 0) {
      this._activeIndex = -1;
      return;
    }
    const next = ((index % count) + count) % count;
    if (this._activeIndex >= 0 && this._actionEntries[this._activeIndex]) {
      this._actionEntries[this._activeIndex].el.classList.remove('is-active');
    }
    this._activeIndex = next;
    const targetEntry = this._actionEntries[next];
    if (targetEntry) {
      targetEntry.el.classList.add('is-active');
      if (focus) {
        targetEntry.el.focus({ preventScroll: true });
      }
    }
  }

  /* --------------------------------------------------------------------------
   * Event Handlers
   * ------------------------------------------------------------------------ */

  _handleDocumentPointerDown(e) {
    if (!this.isOpen) return;
    if (this.menuEl && e.target instanceof Node && this.menuEl.contains(e.target)) {
      return;
    }
    this.hide();
  }

  _handleWindowDismiss() {
    if (this.isOpen) this.hide();
  }

  _handleWindowScroll(e) {
    if (!this.isOpen) return;
    if (this.menuEl && e.target instanceof Node && this.menuEl.contains(e.target)) {
      return;
    }
    this.hide();
  }

  _handleDocumentKeyDown(e) {
    if (!this.isOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      const prevEl = this._restoreFocusEl;
      this.hide();
      if (prevEl && prevEl.isConnected) {
        try {
          prevEl.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      }
      return;
    }

    if (e.key === 'Tab') {
      this.hide();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      const nextIdx = this._activeIndex < 0 ? 0 : this._activeIndex + 1;
      this._setActiveIndex(nextIdx, { focus: true });
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const nextIdx =
        this._activeIndex < 0 ? this._actionEntries.length - 1 : this._activeIndex - 1;
      this._setActiveIndex(nextIdx, { focus: true });
      return;
    }

    if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      this._setActiveIndex(0, { focus: true });
      return;
    }

    if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      this._setActiveIndex(this._actionEntries.length - 1, { focus: true });
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      if (this._activeIndex >= 0 && this._activeIndex < this._actionEntries.length) {
        e.preventDefault();
        e.stopPropagation();
        this._executeEntry(this._activeIndex);
      }
    }
  }

  _isStartPageActive(target) {
    if (
      target?.closest?.(
        '.vsp-root, .vsp-context-menu, .vsp-modal-backdrop, #vivado-start-page, #start-page-mount, #start-page-overlay'
      )
    ) {
      return true;
    }
    if (typeof document !== 'undefined') {
      if (
        document.getElementById('vivado-app')?.classList.contains('is-start-page') ||
        document.body?.classList.contains('vsp-start-page-open')
      ) {
        return true;
      }
      const startPageEl =
        document.getElementById('vivado-start-page') ||
        document.getElementById('start-page-mount') ||
        document.getElementById('start-page-overlay');
      if (
        startPageEl &&
        !startPageEl.hidden &&
        !startPageEl.hasAttribute('hidden') &&
        !startPageEl.classList.contains('vsp-hidden') &&
        !startPageEl.classList.contains('hidden')
      ) {
        return true;
      }
    }
    const state = this._getState();
    if (state?.inStartPage) return true;
    return false;
  }

  _handleContextMenu(e) {
    if (this.destroyed) return;

    // Developer DevTools escape hatch: Shift + Alt + Right-Click
    if (e.shiftKey && e.altKey) {
      this.hide();
      return;
    }

    // Respect child widgets that already handled contextmenu (e.g. Waveform signal row menu)
    if (e.defaultPrevented) {
      this.hide();
      return;
    }

    const target =
      e.target instanceof Element ? e.target : e.target?.parentElement || null;
    if (!target) return;

    // Never show Project Manager context menu when Start Page is active/visible
    if (this._isStartPageActive(target)) {
      this.hide();
      return;
    }

    // Preserve native/hardware right-click targets:
    // 1) Basys 3 pushbuttons (right-click sticky latch)
    // 2) Waveform viewer canvas (right-click sets Cursor C2)
    if (
      target.closest('.vb3-btn, [data-btn], .vb3-tactile-body, [data-btn-role]') ||
      target.closest('#waveform-mount canvas')
    ) {
      this.hide();
      return;
    }

    e.preventDefault();

    const items = this._resolveMenuForTarget(target);
    this.show(e.clientX, e.clientY, items);
  }

  /* --------------------------------------------------------------------------
   * Vivado 2025.2 Context-Aware Menu Resolution
   * ------------------------------------------------------------------------ */

  _resolveMenuForTarget(target) {
    // 1. File or module row inside #sources-tree
    const sourceRow = target.closest(
      '#sources-tree [data-open-file], #sources-tree [data-file-path], #sources-tree [data-select-mod]'
    );
    if (sourceRow) {
      const filePath = (
        sourceRow.getAttribute('data-file-path') ||
        sourceRow.getAttribute('data-open-file') ||
        ''
      ).trim();
      const modName = (sourceRow.getAttribute('data-select-mod') || '').trim();
      if (filePath || modName) {
        return this._buildSourceRowMenu(sourceRow, filePath, modName);
      }
    }

    // 2. Sources group header or empty #sources-tree / #sources-pane
    const sourceGroup = target.closest('[data-source-group], .sources-group-title');
    if (sourceGroup || target.closest('#sources-tree, #sources-pane')) {
      return this._buildSourcesPaneMenu(sourceGroup);
    }

    // 3. Code Editor mount (#code-editor-mount)
    if (target.closest('#code-editor-mount')) {
      return this._buildEditorMenu();
    }

    // 4. Design Runs dock (#dock-runs)
    if (target.closest('#dock-runs')) {
      return this._buildDesignRunsMenu();
    }

    // 5. Console / Log / Messages docks (#dock-tcl, #dock-log, #dock-messages)
    const consoleDock = target.closest('#dock-tcl, #dock-log, #dock-messages');
    if (consoleDock) {
      return this._buildConsoleDockMenu(consoleDock, target);
    }

    // 6. Virtual Basys 3 Hardware Manager panel (#panel-hardware)
    if (target.closest('#panel-hardware')) {
      return this._buildHardwareMenu();
    }

    // 7. Flow Navigator, Project Summary, or anywhere else in #vivado-app
    return this._buildDefaultVivadoMenu();
  }

  _buildSourceRowMenu(rowEl, filePath, explicitModName) {
    const state = this._getState();
    const files = state.project?.files || [];
    const fileObj = filePath ? files.find((f) => f.path === filePath) : null;

    const lowerPath = filePath.toLowerCase();
    const rowCat = (rowEl.getAttribute('data-file-category') || '').toLowerCase();
    const isXdc =
      rowCat === 'xdc' || fileObj?.type === 'xdc' || lowerPath.endsWith('.xdc');
    const isSim =
      !isXdc &&
      (rowCat === 'sim' ||
        fileObj?.type === 'sim' ||
        /(^|\/)(sim\/|tb_)/i.test(filePath) ||
        Boolean(rowEl.closest('[data-source-group="sim"]')));

    const defaultCategory = isXdc ? 'xdc' : isSim ? 'sim' : 'verilog';

    // Determine Verilog module name for "Set as Top"
    const verilogModName =
      explicitModName ||
      (!isSim && !isXdc && /\.(v|sv)$/i.test(filePath)
        ? extractFirstModuleName(fileObj?.content)
        : '');

    // Determine simulation top name for "Set as Simulation Top"
    const simTopName = isSim
      ? explicitModName ||
        extractFirstModuleName(fileObj?.content) ||
        getBaseNameWithoutExt(filePath)
      : '';

    const items = [
      {
        icon: '📄',
        label: 'Open in Source Editor',
        bold: true,
        disabled: !filePath,
        action: () => this._invoke('openFile', filePath),
      },
    ];

    if (verilogModName && !isSim) {
      items.push({
        icon: '🟩',
        label: 'Set as Top',
        action: () => this._invoke('setTopModule', verilogModName),
      });
    }

    if (isSim && simTopName) {
      items.push({
        icon: '🧪',
        label: 'Set as Simulation Top',
        action: () => this._invoke('setSimTop', simTopName),
      });
    }

    items.push(
      { type: 'separator' },
      {
        icon: '✏️',
        label: 'Rename File...',
        shortcut: 'F2',
        disabled: !filePath,
        action: () => this._invoke('renameFile', filePath),
      },
      {
        icon: '📋',
        label: 'Duplicate File',
        disabled: !filePath,
        action: () => this._invoke('duplicateFile', filePath),
      },
      {
        icon: '⬇',
        label: 'Download / Export File',
        disabled: !filePath,
        action: () => this._invoke('downloadFile', filePath),
      },
      { type: 'separator' },
      {
        icon: '📂',
        label: 'Add / Import Local Files...',
        shortcut: 'Ctrl+I',
        action: () => this._invoke('openImportModal', defaultCategory),
      },
      {
        icon: '🗑',
        label: 'Remove File from Project',
        shortcut: 'Del',
        danger: true,
        disabled: !filePath,
        action: () => this._invoke('deleteFile', filePath),
      }
    );

    return items;
  }

  _buildSourcesPaneMenu(groupEl) {
    let defaultCategory = 'verilog';
    if (groupEl) {
      const attr = (groupEl.getAttribute('data-source-group') || '').toLowerCase();
      const text = (groupEl.textContent || '').toLowerCase();
      if (attr.includes('xdc') || attr.includes('constr') || text.includes('constraint')) {
        defaultCategory = 'xdc';
      } else if (attr.includes('sim') || text.includes('simulation')) {
        defaultCategory = 'sim';
      }
    }

    return [
      {
        icon: '📂',
        label: 'Import Local Files (.v / .sv / .xdc)...',
        shortcut: 'Ctrl+I',
        action: () => this._invoke('openImportModal', defaultCategory),
      },
      {
        icon: '➕',
        label: 'Create New Verilog File...',
        shortcut: 'Ctrl+N',
        action: () => this._invoke('openCreateModal', 'verilog'),
      },
      {
        icon: '📌',
        label: 'Create New Constraints (.xdc)...',
        action: () => this._invoke('openCreateModal', 'xdc'),
      },
      {
        icon: '🧪',
        label: 'Create New Testbench...',
        action: () => this._invoke('openCreateModal', 'sim'),
      },
      { type: 'separator' },
      {
        icon: '⊞',
        label: 'Expand All',
        action: () => this._invoke('expandAllSources'),
      },
      {
        icon: '⊟',
        label: 'Collapse All',
        action: () => this._invoke('collapseAllSources'),
      },
      {
        icon: '↻',
        label: 'Refresh Hierarchy',
        action: () => this._invoke('refreshSources'),
      },
    ];
  }

  _buildEditorMenu() {
    return [
      {
        icon: '✂',
        label: 'Cut',
        shortcut: 'Ctrl+X',
        action: () => this._invoke('editorAction', 'cut'),
      },
      {
        icon: '📋',
        label: 'Copy',
        shortcut: 'Ctrl+C',
        action: () => this._invoke('editorAction', 'copy'),
      },
      {
        icon: '📥',
        label: 'Paste',
        shortcut: 'Ctrl+V',
        action: () => this._invoke('editorAction', 'paste'),
      },
      {
        icon: '⬚',
        label: 'Select All',
        shortcut: 'Ctrl+A',
        action: () => this._invoke('editorAction', 'selectAll'),
      },
      { type: 'separator' },
      {
        icon: '//',
        label: 'Toggle Line Comment',
        shortcut: 'Ctrl+/',
        action: () => this._invoke('editorAction', 'toggleComment'),
      },
      {
        icon: '☰',
        label: 'Insert Language Template...',
        action: () => this._invoke('openTemplates'),
      },
      { type: 'separator' },
      {
        icon: '🔍',
        label: 'Run RTL Linter',
        action: () => this._invoke('runLinter'),
      },
      {
        icon: '▶',
        label: 'Run Synthesis',
        shortcut: 'Shift+F11',
        action: () => this._invoke('runSynthesis'),
      },
      {
        icon: '〰',
        label: 'Run Simulation',
        action: () => this._invoke('runSimulation'),
      },
    ];
  }

  _buildDesignRunsMenu() {
    return [
      {
        icon: '▶',
        label: 'Launch Synthesis (synth_1)',
        action: () => this._invoke('runSynthesis'),
      },
      {
        icon: '▶',
        label: 'Launch Implementation (impl_1)',
        action: () => this._invoke('runImplementation'),
      },
      {
        icon: '⚙',
        label: 'Generate Bitstream',
        action: () => this._invoke('generateBitstream'),
      },
      { type: 'separator' },
      {
        icon: '⊞',
        label: 'Open Synthesized Design (Schematic)',
        action: () => this._invoke('openSchematic', 'xc7'),
      },
      {
        icon: '📊',
        label: 'View Utilization & Timing Reports',
        action: () => this._invoke('openReports'),
      },
      { type: 'separator' },
      {
        icon: '↺',
        label: 'Reset Runs (synth_1 / impl_1)',
        danger: true,
        action: () => this._invoke('resetRuns'),
      },
    ];
  }

  _captureDockCopyText(dockPanel, target) {
    try {
      const selText =
        typeof window !== 'undefined' && typeof window.getSelection === 'function'
          ? window.getSelection()?.toString()?.trim()
          : '';
      if (selText) return selText;
    } catch {
      /* ignore */
    }

    const lineEl = target.closest(
      '.msg-item, .tcl-line, .tcl-output-line, .tcl-entry, tr, li, pre'
    );
    if (lineEl && dockPanel.contains(lineEl)) {
      const txt = (lineEl.innerText || lineEl.textContent || '').trim();
      if (txt) return txt;
    }

    return (dockPanel.innerText || dockPanel.textContent || '').trim();
  }

  _copyDockText(text) {
    if (typeof this.handlers?.copyText === 'function') {
      this._invoke('copyText', text);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText && text) {
      navigator.clipboard.writeText(text).catch(() => {
        /* ignore clipboard permission errors */
      });
    }
  }

  _buildConsoleDockMenu(dockPanel, target) {
    const dockId = dockPanel.id;
    const capturedText = this._captureDockCopyText(dockPanel, target);

    const clearAction = () => {
      if (dockId === 'dock-tcl') this._invoke('clearTcl');
      else if (dockId === 'dock-log') this._invoke('clearLog');
      else if (dockId === 'dock-messages') this._invoke('clearMessages');
    };

    return [
      {
        icon: '📋',
        label: 'Copy Selected / Line Text',
        disabled: !capturedText,
        action: () => this._copyDockText(capturedText),
      },
      {
        icon: '🧹',
        label: 'Clear Panel Output',
        action: clearAction,
      },
      { type: 'separator' },
      {
        icon: '🔍',
        label: 'Run RTL Linter',
        action: () => this._invoke('runLinter'),
      },
      {
        icon: '▶',
        label: 'Run Synthesis',
        action: () => this._invoke('runSynthesis'),
      },
    ];
  }

  _buildHardwareMenu() {
    return [
      {
        icon: '⏯',
        label: 'Run / Pause 100 MHz Clock',
        action: () => this._invoke('hwAction', 'toggleRun'),
      },
      {
        icon: '⏭',
        label: 'Step +1 Clock Cycle',
        action: () => this._invoke('hwAction', 'step1'),
      },
      {
        icon: '↻',
        label: 'Reset FPGA (GSR)',
        action: () => this._invoke('hwAction', 'reset'),
      },
      { type: 'separator' },
      {
        icon: '🔘',
        label: 'Toggle Mechanical Button Bounce',
        action: () => this._invoke('hwAction', 'toggleBounce'),
      },
      {
        icon: '⚡',
        label: 'Toggle Smart Prescaler Turbo',
        action: () => this._invoke('hwAction', 'toggleTurbo'),
      },
    ];
  }

  _buildDefaultVivadoMenu() {
    return [
      {
        icon: '▶',
        label: 'Run Synthesis',
        shortcut: 'Shift+F11',
        action: () => this._invoke('runSynthesis'),
      },
      {
        icon: '〰',
        label: 'Run Behavioral Simulation',
        action: () => this._invoke('runSimulation'),
      },
      {
        icon: '🔍',
        label: 'Run RTL Linter',
        action: () => this._invoke('runLinter'),
      },
      {
        icon: '⊞',
        label: 'Open Elaborated RTL Schematic',
        action: () => this._invoke('openSchematic', 'rtl'),
      },
      {
        icon: '📌',
        label: 'Auto-Assign Basys 3 Pins',
        action: () => this._invoke('autoAssignPins'),
      },
      {
        icon: '🔌',
        label: 'Open Hardware Manager (Basys 3)',
        action: () => this._invoke('openHardwareManager'),
      },
      { type: 'separator' },
      {
        icon: '📂',
        label: 'Import Local Files...',
        shortcut: 'Ctrl+I',
        action: () => this._invoke('openImportModal', 'verilog'),
      },
      {
        icon: '⚙',
        label: 'Project Settings...',
        action: () => this._invoke('openSettings'),
      },
    ];
  }
}

export default VivadoContextMenu;
