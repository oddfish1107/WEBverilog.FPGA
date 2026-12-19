/**
 * WEBverilog.FPGA — Vivado 2025.2 Synthesis & Implementation Design Analysis Tools
 * File: public/js/ui/design-analysis-tools.js
 *
 * Exports:
 *   1. openConstraintsWizardModal(modalRoot, ctx, callbacks)
 *   2. openTimingConstraintsEditorModal(modalRoot, ctx, callbacks)
 *   3. renderDataflowView(mountEl, opts)
 *   4. renderAnalysisReportView(mountEl, reportKind, ctx)
 *   5. renderVivadoTimingDockPanel(mountEl, options)
 *
 * Works cleanly for both `stage: 'synth'` and `stage: 'impl'`, with zero emojis
 * in UI labels and full Light + Dark (`[data-theme="dark"]`) high-contrast support.
 */

import {
  BASYS3_PART,
  BASYS3_PINS,
  PIN_BY_PACKAGE,
  parseXdc,
  expandTopPortBits,
  autoAssignBasys3Pins,
  runVivadoDrc,
} from '../core/basys3-db.js';

/* ============================================================================
 * Shared Utilities
 * ============================================================================ */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value) {
  return escapeHtml(value);
}

function fmtNum(val, digits = 3, fallback = '0.000') {
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(digits) : fallback;
}

function isClockLikeName(name) {
  return /^(clk|clock|sys_?clk|gclk|mclk|pclk|aclk|sclk|clk_?\d+m?(hz)?|clk_?in\d*|clk_?out\d*|.*_clk|clk_.*|baud_?clk|pix_?clk|uart_?clk)$/i.test(
    String(name || '').trim()
  );
}

function isResetLikeName(name) {
  return /^(rst|reset|rst_?n|reset_?n|sys_?rst|arst|srst|aclr|sclr|btn_?c)$/i.test(
    String(name || '').trim()
  );
}

function isAsyncExternalPort(name, pin) {
  const clean = String(name || '').replace(/\[.*\]$/, '');
  const b3 = pin ? PIN_BY_PACKAGE.get(String(pin).toUpperCase()) : null;
  if (b3 && (b3.group === 'BTN' || b3.canonicalPort === 'RsRx' || b3.group === 'SW')) {
    return true;
  }
  return /^(btn[cudlr]?|rst|reset|rsrx|rx|uart_?rx|sw)$/i.test(clean);
}

function normalizeTopPorts(ctx = {}) {
  if (Array.isArray(ctx.topPorts) && ctx.topPorts.length > 0) return ctx.topPorts;
  if (Array.isArray(ctx.synthResult?.topPorts) && ctx.synthResult.topPorts.length > 0) {
    return ctx.synthResult.topPorts;
  }
  if (Array.isArray(ctx.implResult?.topPorts) && ctx.implResult.topPorts.length > 0) {
    return ctx.implResult.topPorts;
  }
  const topName = ctx.topModule || ctx.synthResult?.topModule || ctx.implResult?.topModule;
  const mod =
    ctx.synthResult?.rtlJson?.modules?.[topName] ||
    ctx.synthResult?.xc7Json?.modules?.[topName];
  if (mod?.ports) return mod.ports;
  return [];
}

function resolveParsedXdc(ctx = {}, topPorts = null) {
  if (ctx.parsedXdc && typeof ctx.parsedXdc === 'object' && ctx.parsedXdc.ports) {
    return ctx.parsedXdc;
  }
  try {
    return parseXdc(String(ctx.xdcText || ''), topPorts);
  } catch {
    return { ports: {}, wildcards: [], clocks: [], syntaxWarnings: [] };
  }
}

/* ============================================================================
 * Timing Constraints XDC Parser & Serializer (Preserves Physical I/O Lines)
 * ============================================================================ */

const TIMING_CMD_RE =
  /^\s*(create_clock|create_generated_clock|set_input_delay|set_output_delay|set_false_path|set_multicycle_path)\b/;

function extractFlagValue(line, flag) {
  const re = new RegExp(`(?:^|\\s)${flag}\\s+(?:\\{([^}]*)\\}|"([^"]*)"|\\[([^\\]]*)\\]|(\\S+))`);
  const m = line.match(re);
  if (!m) return '';
  if (m[1] !== undefined) return m[1].trim();
  if (m[2] !== undefined) return m[2].trim();
  if (m[3] !== undefined) return `[${m[3].trim()}]`;
  return (m[4] || '').trim();
}

function extractTrailingBracketObj(line) {
  const matches = [...line.matchAll(/\[(get_(?:ports|pins|nets|cells|clocks)[^\]]*)\]/g)];
  if (matches.length === 0) return '';
  return `[${matches[matches.length - 1][1].trim()}]`;
}

function extractInnerTargetName(bracketExpr) {
  const m = String(bracketExpr || '').match(/get_(?:ports|pins|nets|cells|clocks)\s+(?:-quiet\s+)?(?:\{([^}]*)\}|"([^"]*)"|([^\s\]]+))/);
  return (m ? (m[1] || m[2] || m[3] || '') : String(bracketExpr || '')).trim();
}

function parseTimingConstraintsFromXdc(xdcText = '') {
  const lines = String(xdcText || '').replace(/\r\n/g, '\n').split('\n');
  const rules = {
    create_clock: [],
    create_generated_clock: [],
    set_input_delay: [],
    set_output_delay: [],
    set_false_path: [],
    set_multicycle_path: [],
  };
  const nonTimingLines = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const m = trimmed.match(TIMING_CMD_RE);
    if (!m || trimmed.startsWith('#')) {
      nonTimingLines.push(raw);
      continue;
    }

    const cmd = m[1];
    const id = `${cmd}_${i}_${Math.random().toString(36).slice(2, 6)}`;

    if (cmd === 'create_clock') {
      const period = Number(extractFlagValue(trimmed, '-period')) || 10.0;
      const name = extractFlagValue(trimmed, '-name') || 'sys_clk_pin';
      const waveformRaw = extractFlagValue(trimmed, '-waveform');
      const waveform = waveformRaw ? `{${waveformRaw}}` : `{0 ${Number((period / 2).toFixed(3))}}`;
      const targetObj = extractTrailingBracketObj(trimmed) || '[get_ports {clk}]';
      const port = extractInnerTargetName(targetObj) || 'clk';
      rules.create_clock.push({
        id,
        enabled: true,
        name,
        periodNs: period,
        frequencyMhz: Number((1000 / Math.max(0.01, period)).toFixed(3)),
        waveform,
        target: targetObj,
        port,
        add: /-add\b/.test(trimmed),
      });
    } else if (cmd === 'create_generated_clock') {
      const name = extractFlagValue(trimmed, '-name') || 'gen_clk_0';
      const source = extractFlagValue(trimmed, '-source') || '[get_ports {clk}]';
      const divideBy = Number(extractFlagValue(trimmed, '-divide_by')) || 2;
      const multiplyBy = extractFlagValue(trimmed, '-multiply_by') || '';
      const target = extractTrailingBracketObj(trimmed) || '[get_nets {clk_div}]';
      rules.create_generated_clock.push({
        id,
        enabled: true,
        name,
        source,
        divideBy,
        multiplyBy,
        target,
      });
    } else if (cmd === 'set_input_delay') {
      const clock = extractFlagValue(trimmed, '-clock') || 'sys_clk_pin';
      const isMin = /(?:^|\s)-min\b/.test(trimmed);
      const isMax = /(?:^|\s)-max\b/.test(trimmed);
      const mode = isMin && !isMax ? 'min' : isMax && !isMin ? 'max' : 'max';
      const target = extractTrailingBracketObj(trimmed) || '[get_ports {sw[*]}]';
      const stripped = trimmed
        .replace(/^set_input_delay\b/, '')
        .replace(/-clock\s+(?:\{[^}]*\}|"[^"]*"|\S+)/g, '')
        .replace(/-(?:min|max|add_delay|clock_fall)\b/g, '')
        .replace(/\[get_[^\]]*\]/g, '')
        .trim();
      const delayNs = Number.parseFloat(stripped);
      rules.set_input_delay.push({
        id,
        clock,
        mode,
        delayNs: Number.isFinite(delayNs) ? delayNs : 2.0,
        target,
      });
    } else if (cmd === 'set_output_delay') {
      const clock = extractFlagValue(trimmed, '-clock') || 'sys_clk_pin';
      const isMin = /(?:^|\s)-min\b/.test(trimmed);
      const isMax = /(?:^|\s)-max\b/.test(trimmed);
      const mode = isMin && !isMax ? 'min' : isMax && !isMin ? 'max' : 'max';
      const target = extractTrailingBracketObj(trimmed) || '[get_ports {led[*]}]';
      const stripped = trimmed
        .replace(/^set_output_delay\b/, '')
        .replace(/-clock\s+(?:\{[^}]*\}|"[^"]*"|\S+)/g, '')
        .replace(/-(?:min|max|add_delay|clock_fall)\b/g, '')
        .replace(/\[get_[^\]]*\]/g, '')
        .trim();
      const delayNs = Number.parseFloat(stripped);
      rules.set_output_delay.push({
        id,
        clock,
        mode,
        delayNs: Number.isFinite(delayNs) ? delayNs : 2.0,
        target,
      });
    } else if (cmd === 'set_false_path') {
      const from = extractFlagValue(trimmed, '-from') || '';
      const through = extractFlagValue(trimmed, '-through') || '';
      const to = extractFlagValue(trimmed, '-to') || '';
      rules.set_false_path.push({ id, from, through, to });
    } else if (cmd === 'set_multicycle_path') {
      const from = extractFlagValue(trimmed, '-from') || '';
      const to = extractFlagValue(trimmed, '-to') || '';
      const type = /(?:^|\s)-hold\b/.test(trimmed) ? 'hold' : 'setup';
      const stripped = trimmed
        .replace(/^set_multicycle_path\b/, '')
        .replace(/-(?:from|to|through)\s+(?:\[[^\]]*\]|\{[^}]*\}|\S+)/g, '')
        .replace(/-(?:setup|hold|start|end)\b/g, '')
        .trim();
      const cycles = Number.parseInt(stripped, 10);
      rules.set_multicycle_path.push({
        id,
        cycles: Number.isFinite(cycles) && cycles > 0 ? cycles : 2,
        type,
        from,
        to,
      });
    }
  }

  return { rules, nonTimingLines };
}

function serializeTimingRule(kind, r) {
  if (kind === 'create_clock') {
    const period = Math.max(0.1, Number(r.periodNs) || 10.0);
    const wf = String(r.waveform || '').trim() || `{0 ${Number((period / 2).toFixed(3))}}`;
    const wfNorm = wf.startsWith('{') ? wf : `{${wf}}`;
    const target = r.target && r.target.startsWith('[') ? r.target : `[get_ports {${r.port || 'clk'}}]`;
    return `create_clock -add -name ${r.name || 'sys_clk_pin'} -period ${period.toFixed(2)} -waveform ${wfNorm} ${target}`;
  }
  if (kind === 'create_generated_clock') {
    const src = r.source && r.source.startsWith('[') ? r.source : `[get_ports {${r.source || 'clk'}}]`;
    const tgt = r.target && r.target.startsWith('[') ? r.target : `[get_nets {${r.target || 'clk_div'}}]`;
    const divPart = r.multiplyBy ? `-multiply_by ${r.multiplyBy}` : `-divide_by ${Math.max(1, Math.round(Number(r.divideBy) || 2))}`;
    return `create_generated_clock -name ${r.name || 'gen_clk'} -source ${src} ${divPart} ${tgt}`;
  }
  if (kind === 'set_input_delay') {
    const d = Number.isFinite(Number(r.delayNs)) ? Number(r.delayNs).toFixed(2) : '2.00';
    const flag = r.mode === 'min' ? '-min' : '-max';
    const tgt = r.target && r.target.startsWith('[') ? r.target : `[get_ports {${r.target || '*'}}]`;
    return `set_input_delay -clock ${r.clock || 'sys_clk_pin'} ${flag} ${d} ${tgt}`;
  }
  if (kind === 'set_output_delay') {
    const d = Number.isFinite(Number(r.delayNs)) ? Number(r.delayNs).toFixed(2) : '2.00';
    const flag = r.mode === 'min' ? '-min' : '-max';
    const tgt = r.target && r.target.startsWith('[') ? r.target : `[get_ports {${r.target || '*'}}]`;
    return `set_output_delay -clock ${r.clock || 'sys_clk_pin'} ${flag} ${d} ${tgt}`;
  }
  if (kind === 'set_false_path') {
    const parts = ['set_false_path'];
    if (String(r.from || '').trim()) parts.push(`-from ${r.from.trim()}`);
    if (String(r.through || '').trim()) parts.push(`-through ${r.through.trim()}`);
    if (String(r.to || '').trim()) parts.push(`-to ${r.to.trim()}`);
    if (parts.length === 1) parts.push('-from [get_ports {btnC}]');
    return parts.join(' ');
  }
  if (kind === 'set_multicycle_path') {
    const cyc = Math.max(1, Math.round(Number(r.cycles) || 2));
    const flag = r.type === 'hold' ? '-hold' : '-setup';
    const parts = [`set_multicycle_path ${cyc} ${flag}`];
    if (String(r.from || '').trim()) parts.push(`-from ${r.from.trim()}`);
    if (String(r.to || '').trim()) parts.push(`-to ${r.to.trim()}`);
    return parts.join(' ');
  }
  return '';
}

function assembleXdcWithTimingRules(nonTimingLines, rules) {
  // Trim trailing blank lines & remove old auto-generated timing section header if present
  const preserved = [...nonTimingLines];
  while (preserved.length > 0 && !preserved[preserved.length - 1].trim()) {
    preserved.pop();
  }
  const filteredPreserved = preserved.filter(
    (line) => !/^##\s*Timing Constraints\s*\(Vivado Constraints/i.test(line.trim())
  );

  const timingLines = [];
  const order = [
    'create_clock',
    'create_generated_clock',
    'set_input_delay',
    'set_output_delay',
    'set_false_path',
    'set_multicycle_path',
  ];

  for (const kind of order) {
    const list = Array.isArray(rules[kind]) ? rules[kind] : [];
    for (const r of list) {
      if (r.enabled === false) continue;
      const line = serializeTimingRule(kind, r);
      if (line) timingLines.push(line);
    }
  }

  const out = [...filteredPreserved];
  if (timingLines.length > 0) {
    if (out.length > 0) out.push('');
    out.push('## Timing Constraints (Vivado Constraints Wizard / Timing Editor)');
    out.push(...timingLines);
  }
  out.push('');
  return out.join('\n');
}

function buildLineDiffHtml(oldText, newText) {
  const oldLines = String(oldText || '').replace(/\r\n/g, '\n').split('\n');
  const newLines = String(newText || '').replace(/\r\n/g, '\n').split('\n');
  const oldSet = new Set(oldLines.map((l) => l.trim()).filter(Boolean));
  const newSet = new Set(newLines.map((l) => l.trim()).filter(Boolean));

  const diffRows = [];
  for (const line of oldLines) {
    const t = line.trim();
    if (t && !newSet.has(t)) {
      diffRows.push(`<span class="vcw-diff-line is-del">- ${escapeHtml(line)}</span>`);
    }
  }
  for (const line of newLines) {
    const t = line.trim();
    if (!t) {
      diffRows.push(`<span class="vcw-diff-line is-ctx"> </span>`);
    } else if (!oldSet.has(t)) {
      diffRows.push(`<span class="vcw-diff-line is-add">+ ${escapeHtml(line)}</span>`);
    } else {
      diffRows.push(`<span class="vcw-diff-line is-ctx">  ${escapeHtml(line)}</span>`);
    }
  }
  return diffRows.join('');
}

/* ============================================================================
 * Clock & Netlist Discovery Helpers (Shared by Wizard & Clock Reports)
 * ============================================================================ */

function discoverClockDomains(ctx = {}) {
  const topPorts = normalizeTopPorts(ctx);
  const expandedBits = expandTopPortBits(topPorts);
  const parsed = resolveParsedXdc(ctx, topPorts);
  const xdcParsedRules = parseTimingConstraintsFromXdc(ctx.xdcText || '').rules;
  const implClocks = ctx.implResult?.clockNetworks || ctx.implResult?.clocks || ctx.synthResult?.clockNetworks || null;
  const totalFf = Number(
    ctx.implResult?.utilization?.ff ??
    ctx.synthResult?.utilization?.ff ??
    ctx.synthResult?.utilization?.ffs ??
    0
  );

  const primary = [];
  const generated = [];
  const unconstrained = [];
  const seenNames = new Set();

  // 1. Ingest explicit clock networks from implResult / synthResult if provided
  if (Array.isArray(implClocks)) {
    for (const c of implClocks) {
      if (!c) continue;
      const name = String(c.name || c.net || c.port || 'clk').trim();
      const kind = String(c.type || c.kind || 'primary').toLowerCase();
      const periodNs = Number(c.periodNs) || (Number(c.freqMhz || c.frequencyMhz) > 0 ? 1000 / Number(c.freqMhz || c.frequencyMhz) : 10.0);
      const freqMhz = Number(c.freqMhz || c.frequencyMhz) || Number((1000 / periodNs).toFixed(3));
      const entry = {
        name,
        port: c.port || c.source || name,
        pin: c.pin || parsed.ports?.[c.port || name]?.pin || (isClockLikeName(c.port || name) ? 'W5' : 'Internal'),
        periodNs: Number(periodNs.toFixed(3)),
        frequencyMhz: Number(freqMhz.toFixed(4)),
        buffer: c.buffer || c.bufg || (kind.includes('gen') ? 'BUFG / Fabric Divider' : 'BUFGCTRL_X0Y0 (BUFG)'),
        fanout: Number(c.fanout ?? c.ffCount ?? c.loads ?? 0),
        masterClock: c.masterClock || c.sourceClock || (primary[0]?.name || 'sys_clk_pin'),
        divideBy: Number(c.divideBy) || Math.max(2, Math.round(100 / Math.max(0.0001, freqMhz))),
        constrained: c.constrained !== false && !kind.includes('unconstrained'),
      };
      seenNames.add(name.toLowerCase());
      if (kind.includes('unconstrained')) {
        unconstrained.push(entry);
      } else if (kind.includes('gen') || kind.includes('derived') || kind.includes('div')) {
        generated.push(entry);
      } else {
        primary.push(entry);
      }
    }
  } else if (implClocks && typeof implClocks === 'object') {
    const ingestList = (arr, bucket) => {
      if (!Array.isArray(arr)) return;
      for (const c of arr) {
        if (!c) continue;
        const name = String(c.name || c.net || c.port || 'clk');
        if (seenNames.has(name.toLowerCase())) continue;
        seenNames.add(name.toLowerCase());
        const periodNs = Number(c.periodNs) || (Number(c.freqMhz || c.frequencyMhz) > 0 ? 1000 / Number(c.freqMhz || c.frequencyMhz) : 10.0);
        const freqMhz = Number(c.freqMhz || c.frequencyMhz) || Number((1000 / periodNs).toFixed(3));
        bucket.push({
          name,
          port: c.port || c.source || name,
          pin: c.pin || parsed.ports?.[c.port || name]?.pin || 'Internal',
          periodNs: Number(periodNs.toFixed(3)),
          frequencyMhz: Number(freqMhz.toFixed(4)),
          buffer: c.buffer || c.bufg || 'BUFG',
          fanout: Number(c.fanout ?? c.ffCount ?? c.loads ?? 0),
          masterClock: c.masterClock || 'sys_clk_pin',
          divideBy: Number(c.divideBy) || 2,
          constrained: bucket !== unconstrained,
        });
      }
    };
    ingestList(implClocks.primary, primary);
    ingestList(implClocks.generated || implClocks.derived, generated);
    ingestList(implClocks.unconstrained, unconstrained);
  }

  // 2. Merge XDC create_clock rules
  for (const clk of parsed.clocks || []) {
    const key = String(clk.name || clk.port).toLowerCase();
    const portKey = String(clk.port || '').toLowerCase();
    if (seenNames.has(key) || seenNames.has(portKey)) continue;
    seenNames.add(key);
    seenNames.add(portKey);
    const pin = parsed.ports?.[clk.port]?.pin || (isClockLikeName(clk.port) ? 'W5' : 'Unassigned');
    primary.push({
      name: clk.name || clk.port,
      port: clk.port,
      pin,
      periodNs: Number(Number(clk.periodNs || 10).toFixed(3)),
      frequencyMhz: Number((1000 / Math.max(0.01, Number(clk.periodNs || 10))).toFixed(3)),
      buffer: 'BUFGCTRL_X0Y0 (BUFG)',
      fanout: totalFf,
      constrained: true,
    });
  }

  // 3. Merge XDC create_generated_clock rules
  for (const gc of xdcParsedRules.create_generated_clock || []) {
    const key = String(gc.name || '').toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    const basePeriod = primary[0]?.periodNs || 10.0;
    const div = Math.max(1, Number(gc.divideBy) || 2);
    const periodNs = Number((basePeriod * div).toFixed(3));
    generated.push({
      name: gc.name,
      port: extractInnerTargetName(gc.target) || gc.name,
      pin: 'Internal Net',
      periodNs,
      frequencyMhz: Number((1000 / periodNs).toFixed(4)),
      buffer: 'Fabric Divider / BUFG',
      fanout: Math.max(1, Math.round(totalFf * 0.15)),
      masterClock: primary[0]?.name || 'sys_clk_pin',
      divideBy: div,
      constrained: true,
    });
  }

  // 4. Scan netlist (rtlJson / xc7Json) for derived/divided clock nets (e.g. clk_115200, clk_div, pix_clk)
  const netlist = ctx.synthResult?.xc7Json || ctx.synthResult?.rtlJson || null;
  if (netlist?.modules) {
    for (const mod of Object.values(netlist.modules)) {
      for (const netName of Object.keys(mod?.netnames || {})) {
        const clean = netName.replace(/^\\/, '');
        if (clean.startsWith('$') || clean.length > 40) continue;
        if (/(clk_?\d{3,}|baud_?clk|clk_?div|clk_?out\d*|pix_?clk|slow_?clk|clk_?1hz|clk_?1khz|clk_?25m|clk_?50m)/i.test(clean)) {
          if (seenNames.has(clean.toLowerCase())) continue;
          seenNames.add(clean.toLowerCase());
          let estDiv = 4;
          let estFreqMhz = 25.0;
          if (/115200/i.test(clean)) {
            estDiv = 868;
            estFreqMhz = 0.1152;
          } else if (/9600/i.test(clean)) {
            estDiv = 10416;
            estFreqMhz = 0.0096;
          } else if (/25m/i.test(clean) || /pix/i.test(clean)) {
            estDiv = 4;
            estFreqMhz = 25.0;
          } else if (/50m/i.test(clean)) {
            estDiv = 2;
            estFreqMhz = 50.0;
          } else if (/1khz/i.test(clean)) {
            estDiv = 100000;
            estFreqMhz = 0.001;
          } else if (/1hz/i.test(clean)) {
            estDiv = 100000000;
            estFreqMhz = 0.000001;
          }
          const periodNs = Number((1000 / Math.max(0.000001, estFreqMhz)).toFixed(3));
          generated.push({
            name: clean,
            port: clean,
            pin: 'Internal Register',
            periodNs,
            frequencyMhz: Number(estFreqMhz.toFixed(4)),
            buffer: 'Local Routing (Divider Output)',
            fanout: Math.max(4, Math.round(totalFf * 0.18)),
            masterClock: primary[0]?.name || 'sys_clk_pin',
            divideBy: estDiv,
            constrained: false,
          });
        }
      }
    }
  }

  // 5. Check top-level clock ports missing create_clock -> unconstrained
  for (const bit of expandedBits) {
    if (bit.dir !== 'input') continue;
    const pin = parsed.ports?.[bit.bitName]?.pin;
    if (isClockLikeName(bit.bitName) || pin === 'W5') {
      const hasPrimary = primary.some(
        (c) => c.port === bit.bitName || c.name.toLowerCase() === bit.bitName.toLowerCase()
      );
      if (!hasPrimary && !seenNames.has(bit.bitName.toLowerCase())) {
        seenNames.add(bit.bitName.toLowerCase());
        unconstrained.push({
          name: bit.bitName,
          port: bit.bitName,
          pin: pin || 'Unassigned',
          periodNs: 10.0,
          frequencyMhz: 100.0,
          buffer: 'BUFG (Unconstrained)',
          fanout: totalFf,
          constrained: false,
        });
      }
    }
  }

  // Distribute fanout cleanly if primary has 0 fanout while totalFf > 0
  if (primary.length > 0 && primary[0].fanout === 0 && totalFf > 0) {
    const genSum = generated.reduce((s, g) => s + (g.fanout || 0), 0);
    primary[0].fanout = Math.max(1, totalFf - Math.min(genSum, Math.floor(totalFf * 0.4)));
  }

  return { primary, generated, unconstrained, parsedXdc: parsed, timingRules: xdcParsedRules };
}

/* ============================================================================
 * 1. CONSTRAINTS WIZARD MODAL (3-Step Vivado Wizard — No Backdrop Dismissal)
 * ============================================================================ */

export function openConstraintsWizardModal(modalRoot, ctx = {}, callbacks = {}) {
  const host = modalRoot || (typeof document !== 'undefined' ? document.body : null);
  if (!host || typeof document === 'undefined') return null;

  const topModule = ctx.topModule || ctx.synthResult?.topModule || ctx.implResult?.topModule || 'top';
  const topPorts = normalizeTopPorts(ctx);
  const expandedBits = expandTopPortBits(topPorts);
  const originalXdc = String(ctx.xdcText || '');
  const parsedXdc = resolveParsedXdc(ctx, topPorts);
  const { rules: parsedTiming, nonTimingLines } = parseTimingConstraintsFromXdc(originalXdc);
  const discovered = discoverClockDomains(ctx);

  // Step 1 State: Primary Clocks
  const primaryClocks = [];
  const seenPrimaryPorts = new Set();
  for (const rc of parsedTiming.create_clock) {
    seenPrimaryPorts.add(rc.port);
    primaryClocks.push({
      enabled: true,
      name: rc.name || 'sys_clk_pin',
      port: rc.port || 'clk',
      periodNs: Number(rc.periodNs) || 10.0,
      frequencyMhz: Number((1000 / Math.max(0.01, Number(rc.periodNs) || 10.0)).toFixed(3)),
      waveform: rc.waveform || `{0 ${Number(((Number(rc.periodNs) || 10) / 2).toFixed(3))}}`,
      pin: parsedXdc.ports?.[rc.port]?.pin || (rc.port === 'clk' ? 'W5' : ''),
      existing: true,
    });
  }
  for (const bit of expandedBits) {
    if (bit.dir !== 'input') continue;
    const pin = parsedXdc.ports?.[bit.bitName]?.pin || '';
    if ((isClockLikeName(bit.bitName) || pin === 'W5') && !seenPrimaryPorts.has(bit.bitName)) {
      seenPrimaryPorts.add(bit.bitName);
      primaryClocks.push({
        enabled: true,
        name: bit.bitName === 'clk' ? 'sys_clk_pin' : `${bit.bitName}_pin`,
        port: bit.bitName,
        periodNs: 10.0,
        frequencyMhz: 100.0,
        waveform: '{0 5}',
        pin: pin || 'W5',
        existing: false,
      });
    }
  }
  if (primaryClocks.length === 0) {
    primaryClocks.push({
      enabled: false,
      name: 'sys_clk_pin',
      port: 'clk',
      periodNs: 10.0,
      frequencyMhz: 100.0,
      waveform: '{0 5}',
      pin: 'W5',
      existing: false,
    });
  }

  // Step 2 State: Generated Clocks & CDC / Async Exceptions
  const derivedItems = [];
  const seenDerived = new Set();
  for (const gc of parsedTiming.create_generated_clock) {
    seenDerived.add(gc.name.toLowerCase());
    derivedItems.push({
      enabled: true,
      action: 'generated_clock',
      name: gc.name,
      target: extractInnerTargetName(gc.target) || gc.name,
      source: extractInnerTargetName(gc.source) || primaryClocks[0]?.port || 'clk',
      divideBy: Number(gc.divideBy) || 2,
      from: '',
      to: '',
      note: 'Existing generated clock constraint',
    });
  }
  for (const fp of parsedTiming.set_false_path) {
    const key = `fp:${fp.from}->${fp.to}`.toLowerCase();
    seenDerived.add(key);
    derivedItems.push({
      enabled: true,
      action: 'false_path',
      name: 'cdc_false_path',
      target: '',
      source: primaryClocks[0]?.port || 'clk',
      divideBy: 2,
      from: fp.from || '[get_ports {btnC}]',
      to: fp.to || '',
      note: 'Existing false path exception',
    });
  }
  for (const gen of discovered.generated) {
    if (seenDerived.has(gen.name.toLowerCase())) continue;
    seenDerived.add(gen.name.toLowerCase());
    derivedItems.push({
      enabled: true,
      action: 'generated_clock',
      name: gen.name,
      target: gen.port || gen.name,
      source: primaryClocks[0]?.port || 'clk',
      divideBy: gen.divideBy || 868,
      from: `[get_clocks ${primaryClocks[0]?.name || 'sys_clk_pin'}]`,
      to: `[get_clocks ${gen.name}]`,
      note: `Auto-detected derived clock (~${gen.frequencyMhz} MHz)`,
    });
  }
  // Auto-detect async external pushbuttons / UART RX for optional false-path exception
  const asyncPorts = expandedBits
    .filter((b) => b.dir === 'input' && !seenPrimaryPorts.has(b.bitName) && isAsyncExternalPort(b.bitName, parsedXdc.ports?.[b.bitName]?.pin))
    .map((b) => b.bitName);
  if (asyncPorts.length > 0 && !derivedItems.some((d) => d.action === 'false_path')) {
    const sample = asyncPorts.slice(0, 4).join(' ');
    derivedItems.push({
      enabled: false,
      action: 'false_path',
      name: 'async_io_cdc',
      target: sample,
      source: primaryClocks[0]?.port || 'clk',
      divideBy: 1,
      from: `[get_ports {${sample}}]`,
      to: '',
      note: `Detected ${asyncPorts.length} asynchronous external input(s) (buttons/switches/UART RX)`,
    });
  }

  // Step 3 State: Physical I/O Pins
  const portPins = {};
  for (const bit of expandedBits) {
    const existing = parsedXdc.ports?.[bit.bitName] || {};
    portPins[bit.bitName] = {
      pin: existing.pin ? String(existing.pin).toUpperCase() : '',
      iostandard: existing.iostandard ? String(existing.iostandard).toUpperCase() : 'LVCMOS33',
      dir: bit.dir || 'inout',
      wasConstrained: Boolean(existing.pin && existing.iostandard),
    };
  }

  let step = 1;
  let previewMode = 'diff'; // 'diff' | 'full'
  let step3Notice = '';

  const buildMergedXdc = () => {
    // Strip existing set_property lines ONLY for ports whose pin/iostandard we are explicitly writing/updating
    const activePortNames = new Set(
      Object.entries(portPins)
        .filter(([, spec]) => Boolean(spec.pin))
        .map(([p]) => p)
    );

    const keptPhysical = nonTimingLines.filter((line) => {
      const t = line.trim();
      if (!/^set_property\b/.test(t)) return true;
      for (const pName of activePortNames) {
        const escaped = pName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\[get_ports\\s+(?:\\{\\s*${escaped}\\s*\\}|${escaped})\\]`).test(t)) {
          return false;
        }
      }
      return true;
    });

    while (keptPhysical.length > 0 && !keptPhysical[keptPhysical.length - 1].trim()) {
      keptPhysical.pop();
    }

    // Ensure Artix-7 CFGBVS configuration voltage lines exist
    const hasCfgbvs = keptPhysical.some((l) => /\bCFGBVS\b/i.test(l));
    const hasCfgVolt = keptPhysical.some((l) => /\bCONFIG_VOLTAGE\b/i.test(l));
    const out = [];
    if (!hasCfgVolt || !hasCfgbvs) {
      out.push('## Basys 3 Artix-7 Configuration Voltage Options');
      if (!hasCfgVolt) out.push('set_property CONFIG_VOLTAGE 3.3 [current_design]');
      if (!hasCfgbvs) out.push('set_property CFGBVS VCCO [current_design]');
      out.push('');
    }
    out.push(...keptPhysical);

    // Append updated physical pin constraints
    const pinLines = [];
    for (const [portName, spec] of Object.entries(portPins)) {
      if (!spec.pin) continue;
      const b3 = PIN_BY_PACKAGE.get(spec.pin);
      const comment = b3 ? ` ; # ${b3.canonicalPort} (${b3.desc})` : '';
      pinLines.push(
        `set_property -dict { PACKAGE_PIN ${spec.pin.padEnd(4, ' ')} IOSTANDARD ${spec.iostandard || 'LVCMOS33'} } [get_ports {${portName}}]${comment}`
      );
    }
    if (pinLines.length > 0) {
      if (out.length > 0 && out[out.length - 1].trim() !== '') out.push('');
      out.push('## Physical I/O Pin & LVCMOS33 Constraints');
      out.push(...pinLines);
    }

    // Assemble timing rules from Step 1 + Step 2 + preserved input/output/multicycle rules
    const nextRules = {
      create_clock: primaryClocks
        .filter((c) => c.enabled && c.port)
        .map((c) => ({
          name: c.name || 'sys_clk_pin',
          port: c.port,
          target: `[get_ports {${c.port}}]`,
          periodNs: Number(c.periodNs) || 10.0,
          waveform: c.waveform || `{0 ${Number(((Number(c.periodNs) || 10) / 2).toFixed(3))}}`,
        })),
      create_generated_clock: derivedItems
        .filter((d) => d.enabled && d.action === 'generated_clock' && d.target)
        .map((d) => ({
          name: d.name || d.target,
          source: `[get_ports {${d.source || primaryClocks[0]?.port || 'clk'}}]`,
          divideBy: Math.max(1, Number(d.divideBy) || 2),
          target: `[get_nets {${d.target}}]`,
        })),
      set_input_delay: parsedTiming.set_input_delay,
      set_output_delay: parsedTiming.set_output_delay,
      set_false_path: derivedItems
        .filter((d) => d.enabled && d.action === 'false_path')
        .map((d) => ({
          from: d.from || `[get_ports {${d.target || 'btnC'}}]`,
          through: '',
          to: d.to || '',
        })),
      set_multicycle_path: parsedTiming.set_multicycle_path,
    };

    return assembleXdcWithTimingRules(out, nextRules);
  };

  const close = () => {
    document.removeEventListener('keydown', onEsc);
    host.innerHTML = '';
    callbacks.onClose?.();
  };

  const onEsc = (ev) => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  const buildPinOptionsHtml = (selectedPin) => {
    const opts = ['<option value="">-- Unassigned --</option>'];
    const byGroup = new Map();
    for (const p of BASYS3_PINS) {
      if (!byGroup.has(p.group)) byGroup.set(p.group, []);
      byGroup.get(p.group).push(p);
    }
    for (const [grp, list] of byGroup.entries()) {
      opts.push(`<optgroup label="Basys 3 ${escapeHtml(grp)}">`);
      for (const p of list) {
        const sel = selectedPin === p.pin ? ' selected' : '';
        opts.push(`<option value="${escapeHtml(p.pin)}"${sel}>${escapeHtml(p.pin)} - ${escapeHtml(p.canonicalPort)}</option>`);
      }
      opts.push('</optgroup>');
    }
    if (selectedPin && !PIN_BY_PACKAGE.has(selectedPin)) {
      opts.push(`<option value="${escapeHtml(selectedPin)}" selected>${escapeHtml(selectedPin)} (Custom)</option>`);
    }
    return opts.join('');
  };

  const render = () => {
    const stepsMeta = [
      { n: 1, title: 'Primary Clocks', desc: 'create_clock definitions' },
      { n: 2, title: 'Generated Clocks & Exceptions', desc: 'Dividers & CDC false paths' },
      { n: 3, title: 'Physical I/O Pins & LVCMOS33', desc: 'Basys 3 pinout & XDC diff' },
    ];

    const railHtml = stepsMeta
      .map((s) => {
        const cls = s.n === step ? 'is-active' : s.n < step ? 'is-done' : '';
        return `
          <button type="button" class="vcw-step ${cls}" data-wiz-jump="${s.n}">
            <span class="vcw-step-num">${s.n < step ? '&#10003;' : s.n}</span>
            <span>
              <div style="line-height:1.25;">${escapeHtml(s.title)}</div>
              <div style="font-size:10.5px;font-weight:400;opacity:0.8;">${escapeHtml(s.desc)}</div>
            </span>
          </button>
        `;
      })
      .join('');

    let mainHtml = '';
    if (step === 1) {
      const rows = primaryClocks
        .map(
          (c, idx) => `
          <tr>
            <td style="text-align:center;">
              <input type="checkbox" ${c.enabled ? 'checked' : ''} data-pclk-field="enabled" data-idx="${idx}" />
            </td>
            <td>
              <input type="text" class="vcw-input vcw-input-mono" style="width:130px;" value="${escapeHtml(c.name)}" data-pclk-field="name" data-idx="${idx}" />
            </td>
            <td>
              <input type="text" class="vcw-input vcw-input-mono" style="width:115px;" value="${escapeHtml(c.port)}" data-pclk-field="port" data-idx="${idx}" />
            </td>
            <td>
              <input type="number" step="0.1" min="0.5" max="10000" class="vcw-input vcw-input-mono" style="width:86px;" value="${escapeHtml(c.periodNs)}" data-pclk-field="periodNs" data-idx="${idx}" />
            </td>
            <td>
              <input type="number" step="0.5" min="0.1" max="1000" class="vcw-input vcw-input-mono" style="width:94px;" value="${escapeHtml(c.frequencyMhz)}" data-pclk-field="frequencyMhz" data-idx="${idx}" />
            </td>
            <td>
              <input type="text" class="vcw-input vcw-input-mono" style="width:100px;" value="${escapeHtml(c.waveform)}" data-pclk-field="waveform" data-idx="${idx}" />
            </td>
            <td class="vana-mono">${escapeHtml(c.pin || 'W5')}</td>
          </tr>`
        )
        .join('');

      mainHtml = `
        <div class="vcw-main-hdr">
          <div>
            <h3 class="vcw-heading">Step 1: Primary Clocks</h3>
            <p class="vcw-sub">Define primary clock periods, frequencies, and duty-cycle waveforms for top-level clock ports in <code>${escapeHtml(topModule)}</code>. Digilent Basys 3 provides a 100.000 MHz (10.00 ns) oscillator on pin <code>W5</code>.</p>
          </div>
          <button type="button" class="vcw-btn" data-wiz-add-pclk>+ Add Primary Clock</button>
        </div>

        <div class="vana-table-wrap">
          <table class="vana-table">
            <thead>
              <tr>
                <th style="width:48px;text-align:center;">Use</th>
                <th>Clock Name</th>
                <th>Target Port</th>
                <th>Period (ns)</th>
                <th>Frequency (MHz)</th>
                <th>Waveform</th>
                <th>Package Pin</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>

        <div class="vcw-cmd-preview" data-pclk-preview>
          ${escapeHtml(
            primaryClocks
              .filter((c) => c.enabled)
              .map((c) => serializeTimingRule('create_clock', c))
              .join(' ; ') || '# No primary clocks enabled'
          )}
        </div>
      `;
    } else if (step === 2) {
      const rows = derivedItems.length
        ? derivedItems
            .map(
              (d, idx) => `
              <tr>
                <td style="text-align:center;">
                  <input type="checkbox" ${d.enabled ? 'checked' : ''} data-dclk-field="enabled" data-idx="${idx}" />
                </td>
                <td>
                  <select class="vcw-select" data-dclk-field="action" data-idx="${idx}">
                    <option value="generated_clock"${d.action === 'generated_clock' ? ' selected' : ''}>create_generated_clock</option>
                    <option value="false_path"${d.action === 'false_path' ? ' selected' : ''}>set_false_path (CDC)</option>
                  </select>
                </td>
                <td>
                  ${
                    d.action === 'generated_clock'
                      ? `<input type="text" class="vcw-input vcw-input-mono" style="width:125px;" value="${escapeHtml(d.name)}" data-dclk-field="name" data-idx="${idx}" />`
                      : `<input type="text" class="vcw-input vcw-input-mono" style="width:160px;" value="${escapeHtml(d.from)}" placeholder="-from [get_clocks ...]" data-dclk-field="from" data-idx="${idx}" />`
                  }
                </td>
                <td>
                  ${
                    d.action === 'generated_clock'
                      ? `<input type="text" class="vcw-input vcw-input-mono" style="width:125px;" value="${escapeHtml(d.target)}" data-dclk-field="target" data-idx="${idx}" />`
                      : `<input type="text" class="vcw-input vcw-input-mono" style="width:150px;" value="${escapeHtml(d.to)}" placeholder="-to [get_clocks ...] (optional)" data-dclk-field="to" data-idx="${idx}" />`
                  }
                </td>
                <td>
                  ${
                    d.action === 'generated_clock'
                      ? `<input type="number" min="1" max="100000000" class="vcw-input vcw-input-mono" style="width:86px;" value="${escapeHtml(d.divideBy)}" data-dclk-field="divideBy" data-idx="${idx}" />`
                      : `<span class="vana-badge vana-badge-warn">CDC Exception</span>`
                  }
                </td>
                <td style="color:var(--vda-text-sec);font-size:11px;">${escapeHtml(d.note || '')}</td>
              </tr>`
            )
            .join('')
        : `<tr><td colspan="6" style="padding:20px;text-align:center;color:var(--vda-text-muted);">No derived clocks or CDC exceptions detected automatically. Use the buttons above to add one.</td></tr>`;

      mainHtml = `
        <div class="vcw-main-hdr">
          <div>
            <h3 class="vcw-heading">Step 2: Generated Clocks &amp; Timing Exceptions</h3>
            <p class="vcw-sub">Configure <code>create_generated_clock</code> rules for clock dividers (e.g., UART baud or VGA pixel clocks) and <code>set_false_path</code> constraints for asynchronous clock-domain crossings.</p>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="vcw-btn" data-wiz-add-gclk>+ Add Generated Clock</button>
            <button type="button" class="vcw-btn" data-wiz-add-fp>+ Add False Path</button>
          </div>
        </div>

        <div class="vana-table-wrap">
          <table class="vana-table">
            <thead>
              <tr>
                <th style="width:44px;text-align:center;">Use</th>
                <th>Constraint Type</th>
                <th>Name / -from</th>
                <th>Target Net / -to</th>
                <th>Divide By</th>
                <th>Detection Notes</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    } else {
      const portEntries = Object.entries(portPins);
      const unconstrainedCount = portEntries.filter(([, s]) => !s.pin || !s.iostandard).length;
      const mergedXdc = buildMergedXdc();

      const pinRows = portEntries.length
        ? portEntries
            .map(([portName, spec]) => {
              const ok = Boolean(spec.pin && spec.iostandard);
              return `
                <tr>
                  <td class="vana-mono"><strong>${escapeHtml(portName)}</strong></td>
                  <td><span class="vana-badge vana-badge-neutral">${escapeHtml(String(spec.dir || 'inout').toUpperCase())}</span></td>
                  <td>
                    <select class="vcw-select" style="max-width:190px;" data-pin-port="${escapeHtml(portName)}">
                      ${buildPinOptionsHtml(spec.pin)}
                    </select>
                  </td>
                  <td>
                    <select class="vcw-select" data-std-port="${escapeHtml(portName)}">
                      ${['LVCMOS33', 'LVCMOS25', 'LVCMOS18', 'LVTTL']
                        .map((s) => `<option value="${s}"${spec.iostandard === s ? ' selected' : ''}>${s}</option>`)
                        .join('')}
                    </select>
                  </td>
                  <td>
                    <span class="vana-badge ${ok ? 'vana-badge-ok' : 'vana-badge-err'}">${ok ? 'Constrained' : 'Unconstrained'}</span>
                  </td>
                </tr>
              `;
            })
            .join('')
        : `<tr><td colspan="5" style="padding:16px;text-align:center;color:var(--vda-text-muted);">No top-level ports discovered yet. Run RTL Linter or Synthesis first.</td></tr>`;

      mainHtml = `
        <div class="vcw-main-hdr">
          <div>
            <h3 class="vcw-heading">Step 3: Physical I/O Pins &amp; LVCMOS33</h3>
            <p class="vcw-sub">Assign Basys 3 (<code>${BASYS3_PART.part}</code>) package balls and <code>LVCMOS33</code> standards. Unconstrained ports: <strong>${unconstrainedCount}</strong> of ${portEntries.length}.</p>
          </div>
          <button type="button" class="vcw-btn vcw-btn-primary" data-wiz-auto-pins>Auto-Assign Unconstrained Basys 3 Pins</button>
        </div>

        ${step3Notice ? `<div class="vana-notice is-ok">${escapeHtml(step3Notice)}</div>` : ''}

        <div class="vana-table-wrap" style="max-height:215px;">
          <table class="vana-table">
            <thead>
              <tr>
                <th>Port</th>
                <th>Direction</th>
                <th>PACKAGE_PIN</th>
                <th>IOSTANDARD</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${pinRows}</tbody>
          </table>
        </div>

        <div class="vana-section">
          <div class="vana-section-hdr">
            <h4 class="vana-section-title">Generated XDC Preview</h4>
            <div class="vana-filter-bar">
              <button type="button" class="vana-chip ${previewMode === 'diff' ? 'is-active' : ''}" data-wiz-preview="diff">XDC Diff</button>
              <button type="button" class="vana-chip ${previewMode === 'full' ? 'is-active' : ''}" data-wiz-preview="full">Full XDC Output</button>
            </div>
          </div>
          <pre class="vcw-code-box">${previewMode === 'diff' ? buildLineDiffHtml(originalXdc, mergedXdc) : escapeHtml(mergedXdc)}</pre>
        </div>
      `;
    }

    host.innerHTML = `
      <div class="vcw-backdrop" data-vcw-backdrop>
        <div class="vcw-dialog" role="dialog" aria-label="Vivado Constraints Wizard">
          <div class="vcw-header">
            <span class="vcw-title">Constraints Wizard &mdash; ${escapeHtml(topModule)} (${BASYS3_PART.part}) &mdash; Step ${step} of 3</span>
            <button type="button" class="vcw-close" data-vcw-close title="Close">&times;</button>
          </div>
          <div class="vcw-body">
            <aside class="vcw-rail">${railHtml}</aside>
            <div class="vcw-main">${mainHtml}</div>
          </div>
          <div class="vcw-footer">
            <span class="vcw-footer-note">AMD Vivado 2025.2 Timing &amp; Physical Constraints Wizard (Closes only on X, Cancel, Finish, or Esc)</span>
            <div class="vcw-footer-actions">
              <button type="button" class="vcw-btn" data-vcw-close>Cancel</button>
              <button type="button" class="vcw-btn" data-wiz-back ${step === 1 ? 'disabled' : ''}>&lt; Back</button>
              ${
                step < 3
                  ? `<button type="button" class="vcw-btn vcw-btn-primary" data-wiz-next>Next &gt;</button>`
                  : `<button type="button" class="vcw-btn vcw-btn-primary" data-wiz-finish>Finish / Apply to XDC</button>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    // IMPORTANT: Never attach backdrop-click dismissal! Only close on explicit controls or Esc.
    host.querySelectorAll('[data-vcw-close]').forEach((b) => b.addEventListener('click', close));

    host.querySelectorAll('[data-wiz-jump]').forEach((b) => {
      b.addEventListener('click', () => {
        step = Number(b.getAttribute('data-wiz-jump')) || 1;
        render();
      });
    });

    host.querySelector('[data-wiz-back]')?.addEventListener('click', () => {
      step = Math.max(1, step - 1);
      render();
    });

    host.querySelector('[data-wiz-next]')?.addEventListener('click', () => {
      step = Math.min(3, step + 1);
      render();
    });

    host.querySelector('[data-wiz-finish]')?.addEventListener('click', () => {
      const nextXdc = buildMergedXdc();
      if (typeof callbacks.onApplyXdc === 'function') {
        callbacks.onApplyXdc(nextXdc);
      }
      close();
    });

    // Step 1 bindings
    host.querySelector('[data-wiz-add-pclk]')?.addEventListener('click', () => {
      primaryClocks.push({
        enabled: true,
        name: `clk_${primaryClocks.length}`,
        port: `clk_${primaryClocks.length}`,
        periodNs: 10.0,
        frequencyMhz: 100.0,
        waveform: '{0 5}',
        pin: '',
        existing: false,
      });
      render();
    });

    host.querySelectorAll('[data-pclk-field]').forEach((el) => {
      const field = el.getAttribute('data-pclk-field');
      const idx = Number(el.getAttribute('data-idx'));
      const evName = el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        const item = primaryClocks[idx];
        if (!item) return;
        if (field === 'enabled') {
          item.enabled = el.checked;
        } else if (field === 'periodNs') {
          const p = Math.max(0.1, Number(el.value) || 10.0);
          item.periodNs = p;
          item.frequencyMhz = Number((1000 / p).toFixed(3));
          item.waveform = `{0 ${Number((p / 2).toFixed(3))}}`;
          const freqEl = host.querySelector(`[data-pclk-field="frequencyMhz"][data-idx="${idx}"]`);
          const wfEl = host.querySelector(`[data-pclk-field="waveform"][data-idx="${idx}"]`);
          if (freqEl) freqEl.value = String(item.frequencyMhz);
          if (wfEl) wfEl.value = item.waveform;
        } else if (field === 'frequencyMhz') {
          const f = Math.max(0.01, Number(el.value) || 100.0);
          item.frequencyMhz = f;
          item.periodNs = Number((1000 / f).toFixed(3));
          item.waveform = `{0 ${Number((item.periodNs / 2).toFixed(3))}}`;
          const perEl = host.querySelector(`[data-pclk-field="periodNs"][data-idx="${idx}"]`);
          const wfEl = host.querySelector(`[data-pclk-field="waveform"][data-idx="${idx}"]`);
          if (perEl) perEl.value = String(item.periodNs);
          if (wfEl) wfEl.value = item.waveform;
        } else {
          item[field] = el.value;
        }
        const prev = host.querySelector('[data-pclk-preview]');
        if (prev) {
          prev.textContent =
            primaryClocks
              .filter((c) => c.enabled)
              .map((c) => serializeTimingRule('create_clock', c))
              .join(' ; ') || '# No primary clocks enabled';
        }
      });
    });

    // Step 2 bindings
    host.querySelector('[data-wiz-add-gclk]')?.addEventListener('click', () => {
      derivedItems.push({
        enabled: true,
        action: 'generated_clock',
        name: `gen_clk_${derivedItems.length}`,
        target: `clk_div_${derivedItems.length}`,
        source: primaryClocks[0]?.port || 'clk',
        divideBy: 4,
        from: `[get_clocks ${primaryClocks[0]?.name || 'sys_clk_pin'}]`,
        to: `[get_clocks gen_clk_${derivedItems.length}]`,
        note: 'User added generated clock',
      });
      render();
    });

    host.querySelector('[data-wiz-add-fp]')?.addEventListener('click', () => {
      derivedItems.push({
        enabled: true,
        action: 'false_path',
        name: 'cdc_false_path',
        target: '',
        source: primaryClocks[0]?.port || 'clk',
        divideBy: 1,
        from: `[get_clocks ${primaryClocks[0]?.name || 'sys_clk_pin'}]`,
        to: '[get_clocks clk_115200]',
        note: 'User added CDC false path',
      });
      render();
    });

    host.querySelectorAll('[data-dclk-field]').forEach((el) => {
      const field = el.getAttribute('data-dclk-field');
      const idx = Number(el.getAttribute('data-idx'));
      const evName = el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        const item = derivedItems[idx];
        if (!item) return;
        if (field === 'enabled') item.enabled = el.checked;
        else if (field === 'divideBy') item.divideBy = Math.max(1, Number(el.value) || 1);
        else item[field] = el.value;
        if (field === 'action') render();
      });
    });

    // Step 3 bindings
    host.querySelector('[data-wiz-auto-pins]')?.addEventListener('click', () => {
      const auto = autoAssignBasys3Pins(topPorts) || {};
      const usedPins = new Set(
        Object.values(portPins)
          .map((s) => s.pin)
          .filter(Boolean)
      );
      let assigned = 0;
      for (const [pName, spec] of Object.entries(portPins)) {
        if (!spec.pin && auto[pName]?.pin && !usedPins.has(auto[pName].pin)) {
          spec.pin = auto[pName].pin;
          spec.iostandard = auto[pName].iostandard || 'LVCMOS33';
          usedPins.add(spec.pin);
          assigned++;
        } else if (spec.pin && (!spec.iostandard || spec.iostandard === 'DEFAULT')) {
          spec.iostandard = 'LVCMOS33';
          assigned++;
        }
      }
      step3Notice =
        assigned > 0
          ? `Auto-assigned ${assigned} unconstrained Basys 3 port(s) with LVCMOS33.`
          : 'All matching Basys 3 ports already have pin assignments.';
      render();
    });

    host.querySelectorAll('[data-pin-port]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const pName = sel.getAttribute('data-pin-port');
        if (portPins[pName]) {
          portPins[pName].pin = sel.value;
          if (!portPins[pName].iostandard) portPins[pName].iostandard = 'LVCMOS33';
          render();
        }
      });
    });

    host.querySelectorAll('[data-std-port]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const pName = sel.getAttribute('data-std-port');
        if (portPins[pName]) {
          portPins[pName].iostandard = sel.value;
          render();
        }
      });
    });

    host.querySelectorAll('[data-wiz-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        previewMode = btn.getAttribute('data-wiz-preview') || 'diff';
        render();
      });
    });
  };

  render();
  return { close };
}

/* ============================================================================
 * 2. TIMING CONSTRAINTS EDITOR MODAL (No Backdrop Dismissal)
 * ============================================================================ */

export function openTimingConstraintsEditorModal(modalRoot, ctx = {}, callbacks = {}) {
  const host = modalRoot || (typeof document !== 'undefined' ? document.body : null);
  if (!host || typeof document === 'undefined') return null;

  const originalXdc = String(ctx.xdcText || '');
  const topPorts = normalizeTopPorts(ctx);
  const expandedBits = expandTopPortBits(topPorts);
  const { rules, nonTimingLines } = parseTimingConstraintsFromXdc(originalXdc);

  const categories = [
    { group: 'Clocks', key: 'create_clock', label: 'Create Clock' },
    { group: 'Clocks', key: 'create_generated_clock', label: 'Create Generated Clock' },
    { group: 'Inputs', key: 'set_input_delay', label: 'Set Input Delay' },
    { group: 'Outputs', key: 'set_output_delay', label: 'Set Output Delay' },
    { group: 'Exceptions', key: 'set_false_path', label: 'Set False Path' },
    { group: 'Exceptions', key: 'set_multicycle_path', label: 'Set Multicycle Path' },
    { group: 'Summary', key: 'all_preview', label: 'All Constraints (XDC Preview)' },
  ];

  let activeCat = 'create_clock';

  const close = () => {
    document.removeEventListener('keydown', onEsc);
    host.innerHTML = '';
    callbacks.onClose?.();
  };

  const onEsc = (ev) => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onEsc);

  const defaultClockName = () => rules.create_clock[0]?.name || 'sys_clk_pin';
  const defaultInputPort = () => {
    const inp = expandedBits.find((b) => b.dir === 'input' && !isClockLikeName(b.bitName));
    return inp ? `[get_ports {${inp.bitName}}]` : '[get_ports {sw[0]}]';
  };
  const defaultOutputPort = () => {
    const outp = expandedBits.find((b) => b.dir === 'output');
    return outp ? `[get_ports {${outp.bitName}}]` : '[get_ports {led[0]}]';
  };

  const addRuleForCategory = (cat) => {
    const id = `${cat}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    if (cat === 'create_clock') {
      rules.create_clock.push({
        id,
        name: rules.create_clock.length === 0 ? 'sys_clk_pin' : `clk_${rules.create_clock.length}`,
        periodNs: 10.0,
        waveform: '{0 5}',
        target: '[get_ports {clk}]',
        port: 'clk',
      });
    } else if (cat === 'create_generated_clock') {
      rules.create_generated_clock.push({
        id,
        name: `gen_clk_${rules.create_generated_clock.length}`,
        source: '[get_ports {clk}]',
        divideBy: 4,
        multiplyBy: '',
        target: '[get_nets {clk_div}]',
      });
    } else if (cat === 'set_input_delay') {
      rules.set_input_delay.push({
        id,
        clock: defaultClockName(),
        mode: 'max',
        delayNs: 2.0,
        target: defaultInputPort(),
      });
    } else if (cat === 'set_output_delay') {
      rules.set_output_delay.push({
        id,
        clock: defaultClockName(),
        mode: 'max',
        delayNs: 2.0,
        target: defaultOutputPort(),
      });
    } else if (cat === 'set_false_path') {
      rules.set_false_path.push({
        id,
        from: defaultInputPort(),
        through: '',
        to: '',
      });
    } else if (cat === 'set_multicycle_path') {
      rules.set_multicycle_path.push({
        id,
        cycles: 2,
        type: 'setup',
        from: `[get_clocks ${defaultClockName()}]`,
        to: `[get_clocks ${defaultClockName()}]`,
      });
    }
  };

  const renderCategoryTable = () => {
    if (activeCat === 'all_preview') {
      const fullXdc = assembleXdcWithTimingRules(nonTimingLines, rules);
      return `
        <div class="vcw-main-hdr">
          <div>
            <h3 class="vcw-heading">All Constraints (XDC Preview)</h3>
            <p class="vcw-sub">All physical <code>PACKAGE_PIN</code> / <code>IOSTANDARD</code> lines are preserved intact alongside your updated SDC timing constraints.</p>
          </div>
          <button type="button" class="vcw-btn" data-tce-copy>Copy XDC</button>
        </div>
        <pre class="vcw-code-box vcw-code-box--tall">${escapeHtml(fullXdc)}</pre>
      `;
    }

    const list = rules[activeCat] || [];
    const meta = categories.find((c) => c.key === activeCat) || categories[0];

    let headers = '';
    let bodyRows = '';

    if (activeCat === 'create_clock') {
      headers = '<tr><th>Clock Name</th><th>Period (ns)</th><th>Waveform</th><th>Target Object</th><th style="width:74px;">Action</th></tr>';
      bodyRows = list
        .map(
          (r, i) => `
          <tr>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:130px;" value="${escapeHtml(r.name)}" data-tce-field="name" data-idx="${i}" /></td>
            <td><input type="number" step="0.1" min="0.1" class="vcw-input vcw-input-mono" style="width:90px;" value="${escapeHtml(r.periodNs)}" data-tce-field="periodNs" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:105px;" value="${escapeHtml(r.waveform)}" data-tce-field="waveform" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:170px;" value="${escapeHtml(r.target)}" data-tce-field="target" data-idx="${i}" /></td>
            <td><button type="button" class="vcw-btn vcw-btn-sm vcw-btn-danger" data-tce-del="${i}">Delete</button></td>
          </tr>`
        )
        .join('');
    } else if (activeCat === 'create_generated_clock') {
      headers = '<tr><th>Generated Name</th><th>Source Object</th><th>Divide By</th><th>Target Pin / Net</th><th style="width:74px;">Action</th></tr>';
      bodyRows = list
        .map(
          (r, i) => `
          <tr>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:125px;" value="${escapeHtml(r.name)}" data-tce-field="name" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:150px;" value="${escapeHtml(r.source)}" data-tce-field="source" data-idx="${i}" /></td>
            <td><input type="number" min="1" class="vcw-input vcw-input-mono" style="width:82px;" value="${escapeHtml(r.divideBy)}" data-tce-field="divideBy" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:165px;" value="${escapeHtml(r.target)}" data-tce-field="target" data-idx="${i}" /></td>
            <td><button type="button" class="vcw-btn vcw-btn-sm vcw-btn-danger" data-tce-del="${i}">Delete</button></td>
          </tr>`
        )
        .join('');
    } else if (activeCat === 'set_input_delay' || activeCat === 'set_output_delay') {
      headers = '<tr><th>Reference Clock</th><th>Min / Max</th><th>Delay (ns)</th><th>Target Ports</th><th style="width:74px;">Action</th></tr>';
      bodyRows = list
        .map(
          (r, i) => `
          <tr>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:130px;" value="${escapeHtml(r.clock)}" data-tce-field="clock" data-idx="${i}" /></td>
            <td>
              <select class="vcw-select" data-tce-field="mode" data-idx="${i}">
                <option value="max"${r.mode !== 'min' ? ' selected' : ''}>-max (Setup)</option>
                <option value="min"${r.mode === 'min' ? ' selected' : ''}>-min (Hold)</option>
              </select>
            </td>
            <td><input type="number" step="0.1" class="vcw-input vcw-input-mono" style="width:86px;" value="${escapeHtml(r.delayNs)}" data-tce-field="delayNs" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:170px;" value="${escapeHtml(r.target)}" data-tce-field="target" data-idx="${i}" /></td>
            <td><button type="button" class="vcw-btn vcw-btn-sm vcw-btn-danger" data-tce-del="${i}">Delete</button></td>
          </tr>`
        )
        .join('');
    } else if (activeCat === 'set_false_path') {
      headers = '<tr><th>-from</th><th>-through (Optional)</th><th>-to (Optional)</th><th style="width:74px;">Action</th></tr>';
      bodyRows = list
        .map(
          (r, i) => `
          <tr>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:155px;" value="${escapeHtml(r.from)}" data-tce-field="from" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:130px;" value="${escapeHtml(r.through)}" data-tce-field="through" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:155px;" value="${escapeHtml(r.to)}" data-tce-field="to" data-idx="${i}" /></td>
            <td><button type="button" class="vcw-btn vcw-btn-sm vcw-btn-danger" data-tce-del="${i}">Delete</button></td>
          </tr>`
        )
        .join('');
    } else {
      headers = '<tr><th>Cycles</th><th>Type</th><th>-from</th><th>-to</th><th style="width:74px;">Action</th></tr>';
      bodyRows = list
        .map(
          (r, i) => `
          <tr>
            <td><input type="number" min="1" max="100" class="vcw-input vcw-input-mono" style="width:72px;" value="${escapeHtml(r.cycles)}" data-tce-field="cycles" data-idx="${i}" /></td>
            <td>
              <select class="vcw-select" data-tce-field="type" data-idx="${i}">
                <option value="setup"${r.type !== 'hold' ? ' selected' : ''}>-setup</option>
                <option value="hold"${r.type === 'hold' ? ' selected' : ''}>-hold</option>
              </select>
            </td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:150px;" value="${escapeHtml(r.from)}" data-tce-field="from" data-idx="${i}" /></td>
            <td><input type="text" class="vcw-input vcw-input-mono" style="width:100%;min-width:150px;" value="${escapeHtml(r.to)}" data-tce-field="to" data-idx="${i}" /></td>
            <td><button type="button" class="vcw-btn vcw-btn-sm vcw-btn-danger" data-tce-del="${i}">Delete</button></td>
          </tr>`
        )
        .join('');
    }

    const previewLines = list.map((r) => serializeTimingRule(activeCat, r)).filter(Boolean);

    return `
      <div class="vcw-main-hdr">
        <div>
          <h3 class="vcw-heading">${escapeHtml(meta.group)} &rarr; ${escapeHtml(meta.label)}</h3>
          <p class="vcw-sub">Edit <code>${escapeHtml(activeCat)}</code> timing constraints. Physical <code>PACKAGE_PIN</code> and <code>IOSTANDARD</code> constraints remain untouched when applying.</p>
        </div>
        <button type="button" class="vcw-btn vcw-btn-primary" data-tce-add>+ Add Rule</button>
      </div>

      <div class="vana-table-wrap">
        <table class="vana-table">
          <thead>${headers}</thead>
          <tbody>
            ${
              bodyRows ||
              `<tr><td colspan="5" style="padding:24px;text-align:center;color:var(--vda-text-muted);">No <code>${escapeHtml(activeCat)}</code> constraints defined. Click <strong>+ Add Rule</strong> to create one.</td></tr>`
            }
          </tbody>
        </table>
      </div>

      <div class="vcw-cmd-preview" data-tce-cmd-preview>
        ${escapeHtml(previewLines.join(' ; ') || `# No ${activeCat} statements`)}
      </div>
    `;
  };

  const render = () => {
    const groups = [...new Set(categories.map((c) => c.group))];
    const totalTimingCount =
      rules.create_clock.length +
      rules.create_generated_clock.length +
      rules.set_input_delay.length +
      rules.set_output_delay.length +
      rules.set_false_path.length +
      rules.set_multicycle_path.length;

    const treeHtml = groups
      .map((grp) => {
        const items = categories
          .filter((c) => c.group === grp)
          .map((c) => {
            const count = c.key === 'all_preview' ? totalTimingCount : (rules[c.key]?.length || 0);
            return `
              <button type="button" class="vcw-tree-item ${activeCat === c.key ? 'is-active' : ''}" data-tce-cat="${c.key}">
                <span>${escapeHtml(c.label)}</span>
                <span class="vcw-tree-count">${count}</span>
              </button>
            `;
          })
          .join('');
        return `<div class="vcw-tree-group">${escapeHtml(grp)}</div>${items}`;
      })
      .join('');

    host.innerHTML = `
      <div class="vcw-backdrop" data-vcw-backdrop>
        <div class="vcw-dialog" role="dialog" aria-label="Timing Constraints Editor">
          <div class="vcw-header">
            <span class="vcw-title">Timing Constraints Editor &mdash; Vivado 2025.2 (${BASYS3_PART.part})</span>
            <button type="button" class="vcw-close" data-vcw-close title="Close">&times;</button>
          </div>
          <div class="vcw-body">
            <aside class="vcw-rail">${treeHtml}</aside>
            <div class="vcw-main">${renderCategoryTable()}</div>
          </div>
          <div class="vcw-footer">
            <span class="vcw-footer-note">Total Timing Rules: ${totalTimingCount} | Non-timing physical I/O lines preserved: ${nonTimingLines.filter((l) => l.trim()).length}</span>
            <div class="vcw-footer-actions">
              <button type="button" class="vcw-btn" data-vcw-close>Cancel</button>
              <button type="button" class="vcw-btn vcw-btn-primary" data-tce-apply>Apply to XDC</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // NEVER dismiss on backdrop click
    host.querySelectorAll('[data-vcw-close]').forEach((b) => b.addEventListener('click', close));

    host.querySelectorAll('[data-tce-cat]').forEach((b) => {
      b.addEventListener('click', () => {
        activeCat = b.getAttribute('data-tce-cat') || 'create_clock';
        render();
      });
    });

    host.querySelector('[data-tce-add]')?.addEventListener('click', () => {
      addRuleForCategory(activeCat);
      render();
    });

    host.querySelectorAll('[data-tce-del]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.getAttribute('data-tce-del'));
        if (Array.isArray(rules[activeCat])) {
          rules[activeCat].splice(idx, 1);
          render();
        }
      });
    });

    host.querySelectorAll('[data-tce-field]').forEach((el) => {
      const field = el.getAttribute('data-tce-field');
      const idx = Number(el.getAttribute('data-idx'));
      const evName = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evName, () => {
        const list = rules[activeCat];
        if (!list || !list[idx]) return;
        const val = el.type === 'number' ? Number(el.value) : el.value;
        list[idx][field] = val;
        if (activeCat === 'create_clock' && field === 'periodNs' && Number.isFinite(val) && val > 0) {
          list[idx].waveform = `{0 ${Number((val / 2).toFixed(3))}}`;
          const wfEl = host.querySelector(`[data-tce-field="waveform"][data-idx="${idx}"]`);
          if (wfEl) wfEl.value = list[idx].waveform;
        }
        const prev = host.querySelector('[data-tce-cmd-preview]');
        if (prev) {
          const lines = list.map((r) => serializeTimingRule(activeCat, r)).filter(Boolean);
          prev.textContent = lines.join(' ; ') || `# No ${activeCat} statements`;
        }
      });
    });

    host.querySelector('[data-tce-copy]')?.addEventListener('click', async (ev) => {
      const fullXdc = assembleXdcWithTimingRules(nonTimingLines, rules);
      try {
        await navigator.clipboard.writeText(fullXdc);
        ev.currentTarget.textContent = 'Copied';
      } catch {
        ev.currentTarget.textContent = 'Copy Unavailable';
      }
    });

    host.querySelector('[data-tce-apply]')?.addEventListener('click', () => {
      const nextXdc = assembleXdcWithTimingRules(nonTimingLines, rules);
      if (typeof callbacks.onApplyXdc === 'function') {
        callbacks.onApplyXdc(nextXdc);
      }
      close();
    });
  };

  render();
  return { close };
}

/* ============================================================================
 * 3. INTERACTIVE VIVADO DATAFLOW DESIGN VIEWER (ELK.js + SVG Fallback)
 * ============================================================================ */

async function resolveElkEngine() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.ELK) {
      const Ctor = typeof globalThis.ELK === 'function' ? globalThis.ELK : globalThis.ELK.default;
      if (typeof Ctor === 'function') return new Ctor();
    }
    if (typeof window !== 'undefined' && window.ELK) {
      const Ctor = typeof window.ELK === 'function' ? window.ELK : window.ELK.default;
      if (typeof Ctor === 'function') return new Ctor();
    }
  } catch {
    // Graceful fallback below
  }
  return null;
}

function classifyCellToDataflowKind(cellType, userModules) {
  const t = String(cellType || '').replace(/^\\/, '');
  if (userModules.has(t)) return 'submodule';
  if (/^(BUFG|BUFGCTRL|BUFH|MMCME2|PLLE2)/i.test(t)) return 'clock';
  if (/^(FD[RSCP]E|FD[RSCP]E_1|LDCE|LDPE|\$dff|\$sdff|\$adff|\$dffe|\$sdffe|\$adffe|\$dlatch)/i.test(t)) return 'register';
  if (/^(RAMB18|RAMB36|DSP48|\$mem|\$mul|\$div)/i.test(t)) return 'memory';
  if (/^(IBUF|OBUF|IOBUF|OBUFT|IBUFDS)/i.test(t)) return 'iobuf';
  return 'logic';
}

function buildDataflowGraphModel({ rtlJson, xc7Json, topModule, implResult, stage }) {
  const json = stage === 'synth' || stage === 'impl' ? (rtlJson || xc7Json) : (rtlJson || xc7Json);
  const modules = json?.modules || {};
  const userModules = new Set(Object.keys(modules));
  const resolvedTop =
    (topModule && modules[topModule] ? topModule : null) ||
    Object.keys(modules)[0] ||
    topModule ||
    'top';
  const mod = modules[resolvedTop] || null;

  const nodes = [];
  const edgesMap = new Map(); // "src->dst" -> { id, src, dst, bits: Set, isClock }
  const bitDrivers = new Map(); // bitId -> nodeId
  const bitSinks = new Map(); // bitId -> Set<nodeId>

  const registerDriver = (bit, nodeId) => {
    if (typeof bit !== 'number') return;
    if (!bitDrivers.has(bit)) bitDrivers.set(bit, nodeId);
  };
  const registerSink = (bit, nodeId) => {
    if (typeof bit !== 'number') return;
    if (!bitSinks.has(bit)) bitSinks.set(bit, new Set());
    bitSinks.get(bit).add(nodeId);
  };

  if (!mod) {
    // Minimal illustrative fallback when netlist hasn't been elaborated yet
    const fallbackNodes = [
      { id: 'clk_dom', kind: 'clock', title: 'Clock & Reset Domain', subtitle: 'clk (W5, 100 MHz)', count: 1, ports: ['clk'], layer: 0 },
      { id: 'in_bus', kind: 'input', title: 'Primary Inputs', subtitle: 'Design Input Ports', count: 0, ports: [], layer: 0 },
      { id: 'reg_blk', kind: 'register', title: 'Sequential Registers / FSM', subtitle: 'Run Synthesis to populate', count: 0, ports: [], layer: 1 },
      { id: 'logic_blk', kind: 'logic', title: 'Combinational Datapath', subtitle: 'Arithmetic & Logic Cluster', count: 0, ports: [], layer: 2 },
      { id: 'out_bus', kind: 'output', title: 'Primary Outputs', subtitle: 'Design Output Ports', count: 0, ports: [], layer: 3 },
    ];
    return {
      topModule: resolvedTop,
      nodes: fallbackNodes,
      edges: [
        { id: 'e0', src: 'clk_dom', dst: 'reg_blk', width: 1, isClock: true, label: '1b clk' },
        { id: 'e1', src: 'in_bus', dst: 'reg_blk', width: 1, isClock: false, label: 'ctrl' },
        { id: 'e2', src: 'reg_blk', dst: 'logic_blk', width: 1, isClock: false, label: 'state' },
        { id: 'e3', src: 'logic_blk', dst: 'out_bus', width: 1, isClock: false, label: 'out' },
      ],
    };
  }

  // 1. Partition top-level ports into Clock/Reset, Primary Inputs, and Primary Outputs
  const clkPorts = [];
  const inPorts = [];
  const outPorts = [];
  for (const [pName, pInfo] of Object.entries(mod.ports || {})) {
    const dir = String(pInfo?.direction || 'input').toLowerCase();
    const bits = Array.isArray(pInfo?.bits) ? pInfo.bits : [];
    const entry = { name: pName, width: bits.length || 1, bits, dir };
    if (dir === 'input' && (isClockLikeName(pName) || isResetLikeName(pName))) {
      clkPorts.push(entry);
    } else if (dir === 'output') {
      outPorts.push(entry);
    } else {
      inPorts.push(entry);
    }
  }

  // Create Clock & Reset Domain block
  if (clkPorts.length > 0) {
    const id = 'df_clock_domain';
    nodes.push({
      id,
      kind: 'clock',
      title: 'Clock & Reset Domain',
      subtitle: clkPorts.map((p) => (p.width > 1 ? `${p.name}[${p.width - 1}:0]` : p.name)).join(', '),
      count: clkPorts.reduce((s, p) => s + p.width, 0),
      ports: clkPorts.map((p) => p.name),
      details: `Global clock & reset distribution (${clkPorts.length} port(s))`,
      layer: 0,
    });
    for (const p of clkPorts) {
      for (const b of p.bits) registerDriver(b, id);
    }
  }

  // Create Primary Input Bus blocks (up to 6 crisp blocks, grouping excess into Misc Inputs)
  const primaryInSelected = inPorts.slice(0, 6);
  const extraIn = inPorts.slice(6);
  for (const p of primaryInSelected) {
    const id = `df_in_${p.name}`;
    nodes.push({
      id,
      kind: 'input',
      title: p.width > 1 ? `${p.name}[${p.width - 1}:0]` : p.name,
      subtitle: `Primary Input (${p.width}-bit)`,
      count: p.width,
      ports: [p.name],
      details: `Top-level input port ${p.name}, width ${p.width} bit(s)`,
      layer: 0,
    });
    for (const b of p.bits) registerDriver(b, id);
  }
  if (extraIn.length > 0) {
    const id = 'df_in_other';
    const totalW = extraIn.reduce((s, p) => s + p.width, 0);
    nodes.push({
      id,
      kind: 'input',
      title: `Other Inputs (${extraIn.length})`,
      subtitle: extraIn.map((p) => p.name).slice(0, 3).join(', ') + (extraIn.length > 3 ? '...' : ''),
      count: totalW,
      ports: extraIn.map((p) => p.name),
      details: `Grouped inputs: ${extraIn.map((p) => `${p.name}[${p.width}]`).join(', ')}`,
      layer: 0,
    });
    for (const p of extraIn) {
      for (const b of p.bits) registerDriver(b, id);
    }
  }

  // 2. Group internal cells into high-level Dataflow functional blocks
  const groups = new Map(); // blockId -> { id, kind, title, cellTypes: Map, cellCount, layer, inBits, outBits }
  const ensureGroup = (id, kind, title, layer) => {
    if (!groups.has(id)) {
      groups.set(id, {
        id,
        kind,
        title,
        cellTypes: new Map(),
        cellCount: 0,
        layer,
        inBits: [],
        outBits: [],
      });
    }
    return groups.get(id);
  };

  for (const [cellName, cell] of Object.entries(mod.cells || {})) {
    const cType = String(cell?.type || '').replace(/^\\/, '');
    const kind = classifyCellToDataflowKind(cType, userModules);
    if (kind === 'iobuf') continue;

    let grp;
    if (kind === 'submodule') {
      const cleanInst = cellName.replace(/^\\/, '');
      grp = ensureGroup(`df_sub_${cleanInst}`, 'submodule', `${cleanInst} (${cType})`, 2);
    } else if (kind === 'clock') {
      grp = ensureGroup('df_clock_buf', 'clock', 'Clock Buffers & Dividers', 1);
    } else if (kind === 'memory') {
      const isDsp = /DSP|\$mul|\$div/i.test(cType);
      grp = ensureGroup(
        isDsp ? 'df_dsp_blk' : 'df_mem_blk',
        'memory',
        isDsp ? 'DSP48E1 / Multiplier Block' : 'Block RAM / Memory Array',
        2
      );
    } else if (kind === 'register') {
      grp = ensureGroup('df_reg_cluster', 'register', 'Registers / FSM / Counters', 1);
    } else {
      const isArith = /^(CARRY4|\$add|\$sub|\$eq|\$ne|\$lt|\$gt|\$le|\$ge)/i.test(cType);
      const isMux = /^(MUXF7|MUXF8|\$mux|\$pmux)/i.test(cType);
      if (isArith) {
        grp = ensureGroup('df_arith_blk', 'logic', 'Arithmetic & Comparators', 2);
      } else if (isMux) {
        grp = ensureGroup('df_mux_blk', 'logic', 'Multiplexer / Steering Logic', 2);
      } else {
        grp = ensureGroup('df_comb_blk', 'logic', 'Combinational LUT Logic', 2);
      }
    }

    grp.cellCount++;
    grp.cellTypes.set(cType, (grp.cellTypes.get(cType) || 0) + 1);

    const pDirs = cell?.port_directions || {};
    for (const [pName, pBits] of Object.entries(cell?.connections || {})) {
      const dir = String(pDirs[pName] || (pName === 'Y' || pName === 'Q' || pName === 'O' ? 'output' : 'input')).toLowerCase();
      if (!Array.isArray(pBits)) continue;
      for (const b of pBits) {
        if (dir === 'output') {
          registerDriver(b, grp.id);
          grp.outBits.push(b);
        } else {
          registerSink(b, grp.id);
          grp.inBits.push(b);
        }
      }
    }
  }

  for (const grp of groups.values()) {
    const topTypes = [...grp.cellTypes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([t, c]) => `${t} x${c}`)
      .join(', ');
    nodes.push({
      id: grp.id,
      kind: grp.kind,
      title: grp.title,
      subtitle: topTypes || `${grp.cellCount} cell(s)`,
      count: grp.cellCount,
      ports: [],
      details: `${grp.cellCount} primitive/block instance(s): ${[...grp.cellTypes.entries()].map(([t, c]) => `${t}(${c})`).join(', ')}`,
      layer: grp.layer,
    });
  }

  // 3. Primary Output Bus blocks (up to 6 + Misc Outputs)
  const primaryOutSelected = outPorts.slice(0, 6);
  const extraOut = outPorts.slice(6);
  for (const p of primaryOutSelected) {
    const id = `df_out_${p.name}`;
    nodes.push({
      id,
      kind: 'output',
      title: p.width > 1 ? `${p.name}[${p.width - 1}:0]` : p.name,
      subtitle: `Primary Output (${p.width}-bit)`,
      count: p.width,
      ports: [p.name],
      details: `Top-level output port ${p.name}, width ${p.width} bit(s)`,
      layer: 3,
    });
    for (const b of p.bits) registerSink(b, id);
  }
  if (extraOut.length > 0) {
    const id = 'df_out_other';
    const totalW = extraOut.reduce((s, p) => s + p.width, 0);
    nodes.push({
      id,
      kind: 'output',
      title: `Other Outputs (${extraOut.length})`,
      subtitle: extraOut.map((p) => p.name).slice(0, 3).join(', ') + (extraOut.length > 3 ? '...' : ''),
      count: totalW,
      ports: extraOut.map((p) => p.name),
      details: `Grouped outputs: ${extraOut.map((p) => `${p.name}[${p.width}]`).join(', ')}`,
      layer: 3,
    });
    for (const p of extraOut) {
      for (const b of p.bits) registerSink(b, id);
    }
  }

  // 4. Build aggregated bus edges with bit-width annotations
  const nodeKindMap = new Map(nodes.map((n) => [n.id, n.kind]));
  for (const [bit, srcId] of bitDrivers.entries()) {
    const sinks = bitSinks.get(bit);
    if (!sinks) continue;
    for (const dstId of sinks) {
      if (srcId === dstId) continue;
      const key = `${srcId}->${dstId}`;
      if (!edgesMap.has(key)) {
        edgesMap.set(key, {
          id: `e_${edgesMap.size}`,
          src: srcId,
          dst: dstId,
          bits: new Set(),
          isClock: nodeKindMap.get(srcId) === 'clock',
        });
      }
      edgesMap.get(key).bits.add(bit);
    }
  }

  const edges = [...edgesMap.values()].map((e) => ({
    id: e.id,
    src: e.src,
    dst: e.dst,
    width: e.bits.size,
    isClock: e.isClock,
    label: e.isClock ? `${e.bits.size}b clk/rst` : `${e.bits.size}b`,
  }));

  // Include implementation site count info on subtitle if post-impl
  if (stage === 'impl' && implResult?.utilization) {
    const u = implResult.utilization;
    const regNode = nodes.find((n) => n.id === 'df_reg_cluster');
    if (regNode && u.ff) regNode.subtitle = `${u.ff} Placed FFs (Slice Regs)`;
  }

  return { topModule: resolvedTop, nodes, edges };
}

function computeDeterministicLayeredLayout(graph) {
  const colW = 248;
  const colGap = 92;
  const nodeH = 66;
  const rowGap = 24;
  const padX = 36;
  const padY = 36;

  const layers = new Map();
  for (const n of graph.nodes) {
    const l = Number.isFinite(n.layer) ? n.layer : 1;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l).push(n);
  }
  const sortedLayers = [...layers.keys()].sort((a, b) => a - b);

  const positioned = [];
  const posById = new Map();
  let maxX = 400;
  let maxY = 260;

  sortedLayers.forEach((lKey, colIdx) => {
    const list = layers.get(lKey);
    const x = padX + colIdx * (colW + colGap);
    list.forEach((n, rowIdx) => {
      const y = padY + rowIdx * (nodeH + rowGap);
      const item = { ...n, x, y, width: colW, height: nodeH };
      positioned.push(item);
      posById.set(n.id, item);
      maxX = Math.max(maxX, x + colW + padX);
      maxY = Math.max(maxY, y + nodeH + padY);
    });
  });

  const routedEdges = graph.edges
    .map((e, idx) => {
      const s = posById.get(e.src);
      const t = posById.get(e.dst);
      if (!s || !t) return null;
      const sx = s.x + s.width;
      const sy = s.y + s.height * 0.5;
      const tx = t.x;
      const ty = t.y + t.height * 0.5;
      const midX = sx + (tx - sx) * (0.4 + (idx % 5) * 0.05);
      return {
        ...e,
        points:
          tx >= sx
            ? [
                { x: sx, y: sy },
                { x: midX, y: sy },
                { x: midX, y: ty },
                { x: tx, y: ty },
              ]
            : [
                { x: sx, y: sy },
                { x: sx + 22, y: sy },
                { x: sx + 22, y: Math.min(sy, ty) - 36 },
                { x: tx - 22, y: Math.min(sy, ty) - 36 },
                { x: tx - 22, y: ty },
                { x: tx, y: ty },
              ],
      };
    })
    .filter(Boolean);

  return { width: maxX, height: maxY, nodes: positioned, edges: routedEdges };
}

async function layoutDataflowGraph(graph) {
  const elk = await resolveElkEngine();
  if (!elk || graph.nodes.length === 0) {
    return computeDeterministicLayeredLayout(graph);
  }

  try {
    const elkGraph = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.edgeRouting': 'ORTHOGONAL',
        'elk.spacing.nodeNode': '26',
        'elk.layered.spacing.nodeNodeBetweenLayers': '86',
        'elk.padding': '[top=36,left=36,bottom=36,right=36]',
      },
      children: graph.nodes.map((n) => ({
        id: n.id,
        width: 236,
        height: 66,
      })),
      edges: graph.edges.map((e) => ({
        id: e.id,
        sources: [e.src],
        targets: [e.dst],
      })),
    };

    const laidOut = await elk.layout(elkGraph);
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
    const positioned = (laidOut.children || []).map((c) => ({
      ...nodeById.get(c.id),
      x: c.x || 0,
      y: c.y || 0,
      width: c.width || 236,
      height: c.height || 66,
    }));

    const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
    const routedEdges = (laidOut.edges || []).map((le) => {
      const orig = edgeById.get(le.id) || {};
      const pts = [];
      for (const sec of le.sections || []) {
        if (sec.startPoint) pts.push(sec.startPoint);
        if (Array.isArray(sec.bendPoints)) pts.push(...sec.bendPoints);
        if (sec.endPoint) pts.push(sec.endPoint);
      }
      return { ...orig, points: pts };
    });

    return {
      width: Math.max(520, (laidOut.width || 640) + 32),
      height: Math.max(300, (laidOut.height || 340) + 32),
      nodes: positioned,
      edges: routedEdges,
    };
  } catch {
    return computeDeterministicLayeredLayout(graph);
  }
}

function getDataflowBlockPalette(kind) {
  switch (kind) {
    case 'input':
      return { bg: 'var(--vdf-blk-in-bg)', stroke: 'var(--vdf-blk-in-stroke)', hdr: 'var(--vdf-blk-in-hdr)', tag: 'INPUT' };
    case 'output':
      return { bg: 'var(--vdf-blk-out-bg)', stroke: 'var(--vdf-blk-out-stroke)', hdr: 'var(--vdf-blk-out-hdr)', tag: 'OUTPUT' };
    case 'clock':
      return { bg: 'var(--vdf-blk-clk-bg)', stroke: 'var(--vdf-blk-clk-stroke)', hdr: 'var(--vdf-blk-clk-hdr)', tag: 'CLOCK' };
    case 'register':
      return { bg: 'var(--vdf-blk-reg-bg)', stroke: 'var(--vdf-blk-reg-stroke)', hdr: 'var(--vdf-blk-reg-hdr)', tag: 'SEQ / FSM' };
    case 'memory':
      return { bg: 'var(--vdf-blk-mem-bg)', stroke: 'var(--vdf-blk-mem-stroke)', hdr: 'var(--vdf-blk-mem-hdr)', tag: 'MEM / DSP' };
    case 'submodule':
      return { bg: 'var(--vdf-blk-sub-bg)', stroke: 'var(--vdf-blk-sub-stroke)', hdr: 'var(--vdf-blk-sub-hdr)', tag: 'SUBMODULE' };
    default:
      return { bg: 'var(--vdf-blk-logic-bg)', stroke: 'var(--vdf-blk-logic-stroke)', hdr: 'var(--vdf-blk-logic-hdr)', tag: 'DATAPATH' };
  }
}

export function renderDataflowView(
  mountEl,
  { rtlJson = null, xc7Json = null, topModule = 'top', implResult = null, stage = 'synth', onSelectBlock = null } = {}
) {
  if (!mountEl || typeof document === 'undefined') return null;

  const isImpl = stage === 'impl';
  const stageLabel = isImpl
    ? 'Implemented Dataflow'
    : stage === 'synth'
      ? 'Synthesized Dataflow'
      : 'Elaborated Dataflow';

  const graph = buildDataflowGraphModel({ rtlJson, xc7Json, topModule, implResult, stage });
  let zoom = 1;
  let panX = 16;
  let panY = 16;
  let selectedId = null;
  let layoutResult = null;
  let destroyed = false;

  mountEl.innerHTML = `
    <div class="vdf-root">
      <div class="vdf-toolbar">
        <div class="vdf-toolbar-left">
          <span class="vdf-stage-pill ${isImpl ? 'is-impl' : ''}">${escapeHtml(stageLabel)}</span>
          <span class="vdf-meta-chip">Top: ${escapeHtml(graph.topModule)}</span>
          <span class="vdf-meta-chip">${graph.nodes.length} Blocks &middot; ${graph.edges.length} Bus Channels</span>
        </div>
        <div class="vdf-toolbar-right">
          <button type="button" class="vdf-btn" data-vdf-action="fit">Fit</button>
          <button type="button" class="vdf-btn" data-vdf-action="zoom-in">Zoom In</button>
          <button type="button" class="vdf-btn" data-vdf-action="zoom-out">Zoom Out</button>
          <button type="button" class="vdf-btn vdf-btn-primary" data-vdf-action="export-svg">Export .SVG</button>
        </div>
      </div>
      <div class="vdf-stage" data-vdf-stage>
        <div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--vda-text-muted);">
          Computing Vivado Dataflow block layout...
        </div>
      </div>
      <div class="vdf-footer-bar">
        <div class="vdf-legend">
          <span class="vdf-legend-item"><span class="vdf-legend-swatch" style="background:var(--vdf-blk-in-hdr);"></span>Inputs</span>
          <span class="vdf-legend-item"><span class="vdf-legend-swatch" style="background:var(--vdf-blk-clk-hdr);"></span>Clock/Reset</span>
          <span class="vdf-legend-item"><span class="vdf-legend-swatch" style="background:var(--vdf-blk-reg-hdr);"></span>Registers/FSM</span>
          <span class="vdf-legend-item"><span class="vdf-legend-swatch" style="background:var(--vdf-blk-logic-hdr);"></span>Datapath/Logic</span>
          <span class="vdf-legend-item"><span class="vdf-legend-swatch" style="background:var(--vdf-blk-mem-hdr);"></span>BRAM/DSP</span>
          <span class="vdf-legend-item"><span class="vdf-legend-swatch" style="background:var(--vdf-blk-out-hdr);"></span>Outputs</span>
        </div>
        <div class="vdf-selected-summary" data-vdf-selected>Click any Dataflow block to inspect bus connections</div>
      </div>
    </div>
  `;

  const stageEl = mountEl.querySelector('[data-vdf-stage]');
  const selSummaryEl = mountEl.querySelector('[data-vdf-selected]');

  const applyTransform = () => {
    const g = stageEl?.querySelector('[data-vdf-viewport]');
    if (g) g.setAttribute('transform', `translate(${panX.toFixed(1)}, ${panY.toFixed(1)}) scale(${zoom.toFixed(3)})`);
  };

  const fit = () => {
    if (!layoutResult || !stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const vw = Math.max(300, rect.width || 800);
    const vh = Math.max(220, rect.height || 420);
    const scaleX = (vw - 32) / Math.max(1, layoutResult.width);
    const scaleY = (vh - 32) / Math.max(1, layoutResult.height);
    zoom = Math.max(0.3, Math.min(1.35, Math.min(scaleX, scaleY)));
    panX = (vw - layoutResult.width * zoom) * 0.5;
    panY = (vh - layoutResult.height * zoom) * 0.5;
    applyTransform();
  };

  const zoomIn = () => {
    zoom = Math.min(3.0, zoom * 1.2);
    applyTransform();
  };

  const zoomOut = () => {
    zoom = Math.max(0.25, zoom / 1.2);
    applyTransform();
  };

  const exportSvg = () => {
    const svg = stageEl?.querySelector('svg');
    if (!svg) return '';
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const serialized = new XMLSerializer().serializeToString(clone);
    if (typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${graph.topModule}_${stage}_dataflow.svg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return serialized;
  };

  const updateSelection = (nodeId) => {
    selectedId = nodeId;
    const nodeEls = stageEl?.querySelectorAll('.vdf-node') || [];
    const edgeEls = stageEl?.querySelectorAll('.vdf-edge-path') || [];
    nodeEls.forEach((el) => el.classList.toggle('is-selected', el.getAttribute('data-node-id') === selectedId));
    edgeEls.forEach((el) => {
      const s = el.getAttribute('data-src');
      const d = el.getAttribute('data-dst');
      const connected = selectedId && (s === selectedId || d === selectedId);
      el.classList.toggle('is-highlight', Boolean(connected));
      el.classList.toggle('is-dim', Boolean(selectedId && !connected));
    });

    const node = layoutResult?.nodes.find((n) => n.id === selectedId);
    if (node && selSummaryEl) {
      const fanIn = layoutResult.edges.filter((e) => e.dst === node.id).reduce((s, e) => s + e.width, 0);
      const fanOut = layoutResult.edges.filter((e) => e.src === node.id).reduce((s, e) => s + e.width, 0);
      selSummaryEl.textContent = `${node.title} | ${node.details || node.subtitle} | In: ${fanIn}b, Out: ${fanOut}b`;
      if (typeof onSelectBlock === 'function') {
        onSelectBlock({ ...node, fanInBits: fanIn, fanOutBits: fanOut, stage });
      }
    }
  };

  const renderSvg = (layout) => {
    if (destroyed || !stageEl) return;
    layoutResult = layout;

    const edgesMarkup = layout.edges
      .map((e) => {
        if (!e.points || e.points.length < 2) return '';
        const d = e.points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
        const mid = e.points[Math.floor(e.points.length / 2)];
        const prev = e.points[Math.max(0, Math.floor(e.points.length / 2) - 1)];
        const lx = (mid.x + prev.x) * 0.5;
        const ly = (mid.y + prev.y) * 0.5 - 6;
        const stroke = e.isClock
          ? 'var(--vdf-edge-clk)'
          : e.width > 1
            ? 'var(--vdf-edge-bus)'
            : 'var(--vdf-edge)';
        const strokeW = e.width > 1 ? 2.5 : 1.4;
        return `
          <g class="vdf-edge-group">
            <path class="vdf-edge-path" data-src="${escapeXml(e.src)}" data-dst="${escapeXml(e.dst)}" d="${d}" stroke="${stroke}" stroke-width="${strokeW}" marker-end="url(#vdf-arrow)" />
            <rect x="${(lx - 19).toFixed(1)}" y="${(ly - 8).toFixed(1)}" width="38" height="14" rx="3" fill="var(--vda-bg)" stroke="${stroke}" stroke-width="0.9" opacity="0.94" />
            <text x="${lx.toFixed(1)}" y="${(ly + 2).toFixed(1)}" text-anchor="middle" font-family="var(--vda-font-mono)" font-size="9" font-weight="700" fill="var(--vda-text)">${escapeXml(e.width > 1 ? `${e.width}b` : e.isClock ? 'clk' : '1b')}</text>
          </g>
        `;
      })
      .join('');

    const nodesMarkup = layout.nodes
      .map((n) => {
        const pal = getDataflowBlockPalette(n.kind);
        const titleTrim = n.title.length > 26 ? `${n.title.slice(0, 24)}..` : n.title;
        const subTrim = String(n.subtitle || '').length > 32 ? `${String(n.subtitle).slice(0, 30)}..` : String(n.subtitle || '');
        return `
          <g class="vdf-node" data-node-id="${escapeXml(n.id)}" transform="translate(${n.x.toFixed(1)}, ${n.y.toFixed(1)})">
            <rect class="vdf-node-rect" x="0" y="0" width="${n.width}" height="${n.height}" rx="4" fill="${pal.bg}" stroke="${pal.stroke}" stroke-width="1.5" />
            <rect x="0" y="0" width="${n.width}" height="22" rx="4" fill="${pal.hdr}" />
            <rect x="0" y="16" width="${n.width}" height="6" fill="${pal.hdr}" />
            <text x="9" y="15" font-family="var(--vda-font-sans)" font-size="10.5" font-weight="700" fill="#ffffff">${escapeXml(titleTrim)}</text>
            <text x="${n.width - 8}" y="14.5" text-anchor="end" font-family="var(--vda-font-mono)" font-size="8.5" font-weight="700" fill="rgba(255,255,255,0.88)">${escapeXml(pal.tag)}</text>
            <text x="10" y="40" font-family="var(--vda-font-mono)" font-size="10" fill="var(--vdf-node-text)">${escapeXml(subTrim)}</text>
            <text x="10" y="56" font-family="var(--vda-font-sans)" font-size="9.5" fill="var(--vdf-node-sub)">${escapeXml(n.kind === 'input' || n.kind === 'output' ? `Bus Width: ${n.count} bit(s)` : `Elements: ${n.count}`)}</text>
          </g>
        `;
      })
      .join('');

    stageEl.innerHTML = `
      <svg class="vdf-svg" viewBox="0 0 ${Math.max(600, layout.width)} ${Math.max(340, layout.height)}" preserveAspectRatio="xMidYMid meet">
        <defs>
          <marker id="vdf-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--vdf-edge-bus)" />
          </marker>
        </defs>
        <g data-vdf-viewport>
          ${edgesMarkup}
          ${nodesMarkup}
        </g>
      </svg>
    `;

    // Wire node click selection
    stageEl.querySelectorAll('.vdf-node').forEach((g) => {
      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        updateSelection(g.getAttribute('data-node-id'));
      });
    });

    fit();
  };

  // Pan & Wheel Zoom handlers
  let dragging = null;
  const onMouseDown = (ev) => {
    if (ev.button !== 0 || ev.target.closest('.vdf-node')) return;
    dragging = { startX: ev.clientX, startY: ev.clientY, origX: panX, origY: panY };
  };
  const onMouseMove = (ev) => {
    if (!dragging) return;
    panX = dragging.origX + (ev.clientX - dragging.startX);
    panY = dragging.origY + (ev.clientY - dragging.startY);
    applyTransform();
  };
  const onMouseUp = () => {
    dragging = null;
  };
  const onWheel = (ev) => {
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoom = Math.max(0.25, Math.min(3.5, zoom * factor));
    applyTransform();
  };

  stageEl?.addEventListener('mousedown', onMouseDown);
  stageEl?.addEventListener('wheel', onWheel, { passive: false });
  if (typeof window !== 'undefined') {
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }

  mountEl.querySelector('[data-vdf-action="fit"]')?.addEventListener('click', fit);
  mountEl.querySelector('[data-vdf-action="zoom-in"]')?.addEventListener('click', zoomIn);
  mountEl.querySelector('[data-vdf-action="zoom-out"]')?.addEventListener('click', zoomOut);
  mountEl.querySelector('[data-vdf-action="export-svg"]')?.addEventListener('click', exportSvg);

  layoutDataflowGraph(graph).then(renderSvg);

  return {
    fit,
    zoomIn,
    zoomOut,
    exportSvg,
    destroy() {
      destroyed = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      }
    },
  };
}

/* ============================================================================
 * 4. VIVADO ANALYSIS REPORTS VIEWER (All 7 Reports: synth & impl)
 * ============================================================================ */

const SYNTH_FF_CELL_RE =
  /^(FDRE|FDCE|FDPE|FDSE|FDRE_1|FDCE_1|FDPE_1|FDSE_1|LDCE|LDPE|LDCE_1|LDPE_1|\$dff|\$adff|\$sdff|\$dffe|\$adffe|\$sdffe)$/i;
const SYNTH_IOB_CELL_RE = /^(IBUF|IBUFDS|IBUFG|IOBUF|OBUF|OBUFT|OBUFDS)$/i;
const SYNTH_OBUF_CELL_RE = /^(OBUF|OBUFT|OBUFDS)$/i;
const SYNTH_BUFG_CELL_RE = /^(BUFG|BUFGCTRL|BUFH|BUFMR|BUFR|BUFIO)$/i;
const SYNTH_KNOWN_OUT_PIN_RE = /^(Q|O|Y|CO|LO|DO|DOUT|P|CLKOUT\d*|LOCKED)$/i;
const SYNTH_FF_NON_DATA_PIN_RE = /^(C|CLK|G|GE|CP|CLR|PRE|ARST|ALOAD)$/i;

/**
 * Estimates exact Synthesis-stage unique intra-clock Setup/Hold endpoints by
 * inspecting `xc7Json.modules[topModule]` (recursively flattening any non-blackbox
 * submodules) and counting unique FF cells that have at least one FF startpoint
 * in the combinational fanin cone of their synchronous data/control inputs.
 *
 * Returns null if `xc7Json` is unavailable or has no FF cells; returns 0 if
 * FF cells exist but none have an FF startpoint in their fanin cone.
 */
export function estimateSynthIntraClockEndpoints(xc7Json, topModule = '') {
  const modules = xc7Json?.modules;
  if (!modules || typeof modules !== 'object') return null;

  const cleanName = (s) => String(s || '').replace(/^\\/, '');
  const resolvedTop = modules[topModule]
    ? topModule
    : Object.keys(modules).find((m) => cleanName(m) === topModule) ||
      Object.keys(modules).find((m) => Number(modules[m]?.attributes?.top) === 1 || modules[m]?.attributes?.top === '00000000000000000000000000000001') ||
      Object.keys(modules)[0];

  const topMod = resolvedTop ? modules[resolvedTop] : null;
  if (!topMod || !topMod.cells) return null;

  const leafCells = [];
  let syntheticNetId = 1_000_000;

  const visitModule = (modData, prefix, netRemap) => {
    const rawCells = modData?.cells || {};
    for (const [rawCellName, cellDef] of Object.entries(rawCells)) {
      if (!cellDef || typeof cellDef !== 'object') continue;
      const rawType = String(cellDef.type || '');
      const cellType = cleanName(rawType);
      const subMod =
        (modules[rawType] && !modules[rawType]?.attributes?.blackbox && modules[rawType]) ||
        (modules[cellType] && !modules[cellType]?.attributes?.blackbox && modules[cellType]) ||
        null;

      if (subMod) {
        const subRemap = new Map();
        for (const [pName, pBits] of Object.entries(cellDef.connections || {})) {
          const subPortBits = subMod.ports?.[pName]?.bits || [];
          const parentBits = Array.isArray(pBits) ? pBits : [pBits];
          for (let bi = 0; bi < Math.min(subPortBits.length, parentBits.length); bi++) {
            const sb = subPortBits[bi];
            const pb = parentBits[bi];
            if (typeof sb === 'number') {
              const mappedParent = typeof pb === 'number' && netRemap ? (netRemap.get(pb) ?? pb) : pb;
              subRemap.set(sb, mappedParent);
            }
          }
        }
        visitModule(subMod, prefix ? `${prefix}/${cleanName(rawCellName)}` : cleanName(rawCellName), subRemap);
        continue;
      }

      const dirs = cellDef.port_directions || {};
      const inputs = [];
      const outputs = [];
      for (const [pin, rawBits] of Object.entries(cellDef.connections || {})) {
        const bits = Array.isArray(rawBits) ? rawBits : [rawBits];
        const dir = String(dirs[pin] || '').toLowerCase();
        const isOut = dir === 'output' || (!dir && SYNTH_KNOWN_OUT_PIN_RE.test(pin));
        for (const b of bits) {
          if (typeof b !== 'number') continue;
          let netId = b;
          if (netRemap) {
            if (!netRemap.has(b)) netRemap.set(b, syntheticNetId++);
            netId = netRemap.get(b);
          }
          if (isOut) outputs.push({ pin, netId });
          else inputs.push({ pin, netId });
        }
      }

      leafCells.push({
        id: leafCells.length,
        name: prefix ? `${prefix}/${cleanName(rawCellName)}` : cleanName(rawCellName),
        cellType,
        isFf: SYNTH_FF_CELL_RE.test(cellType),
        isIob: SYNTH_IOB_CELL_RE.test(cellType),
        isObuf: SYNTH_OBUF_CELL_RE.test(cellType),
        isBufg: SYNTH_BUFG_CELL_RE.test(cellType),
        inputs,
        outputs,
      });
    }
  };

  visitModule(topMod, '', null);

  const ffCells = leafCells.filter((c) => c.isFf);
  if (ffCells.length === 0) return null;

  const driverByNetId = new Map();
  for (const cell of leafCells) {
    if (cell.isObuf) continue;
    for (const out of cell.outputs) {
      const prev = driverByNetId.get(out.netId);
      if (!prev || (prev.isIob && !cell.isIob)) {
        driverByNetId.set(out.netId, cell);
      }
    }
  }

  let ffDrivenEndpoints = 0;
  for (const ffCell of ffCells) {
    const syncInputNets = ffCell.inputs
      .filter((inp) => !SYNTH_FF_NON_DATA_PIN_RE.test(inp.pin))
      .map((inp) => inp.netId);
    if (syncInputNets.length === 0) continue;

    const visitedNets = new Set();
    const visitedCombCells = new Set();
    const queue = [];
    for (const nid of syncInputNets) {
      if (!visitedNets.has(nid)) {
        visitedNets.add(nid);
        queue.push(nid);
      }
    }

    let hasFfFanin = false;
    let steps = 0;
    while (queue.length > 0 && steps < 2000) {
      steps++;
      const nid = queue.shift();
      const drv = driverByNetId.get(nid);
      if (!drv) continue;
      if (drv.isFf) {
        hasFfFanin = true;
        break;
      }
      if (drv.isIob || drv.isBufg) continue;
      if (visitedCombCells.has(drv.id)) continue;
      visitedCombCells.add(drv.id);
      for (const inp of drv.inputs) {
        if (!visitedNets.has(inp.netId)) {
          visitedNets.add(inp.netId);
          queue.push(inp.netId);
        }
      }
    }

    if (hasFfFanin) ffDrivenEndpoints++;
  }

  return ffDrivenEndpoints;
}

export function normalizeAnalysisMetrics(ctx = {}) {
  const stage = ctx.stage === 'impl' ? 'impl' : 'synth';
  const topModule = ctx.topModule || ctx.implResult?.topModule || ctx.synthResult?.topModule || ctx.synthesisResult?.topModule || 'top';
  const synthRes = ctx.synthResult || ctx.synthesisResult || null;
  const normalizedCtx = synthRes && !ctx.synthResult ? { ...ctx, synthResult: synthRes } : ctx;
  const topPorts = normalizeTopPorts(normalizedCtx);
  const expandedBits = expandTopPortBits(topPorts);
  const parsedXdc = resolveParsedXdc(normalizedCtx, topPorts);
  const xdcRules = parseTimingConstraintsFromXdc(normalizedCtx.xdcText || '').rules;
  const srcUtil = (stage === 'impl' && normalizedCtx.implResult?.utilization) || synthRes?.utilization || {};
  const srcTiming = (stage === 'impl' && normalizedCtx.implResult?.timing) || synthRes?.timing || {};
  const srcPower = (stage === 'impl' && normalizedCtx.implResult?.power) || synthRes?.power || {};

  const lut = Number(srcUtil.lut ?? srcUtil.luts ?? 0) || 0;
  const ff = Number(srcUtil.ff ?? srcUtil.ffs ?? 0) || 0;
  const carry4 = Number(srcUtil.carry4 ?? 0) || 0;
  const muxf7 = Number(srcUtil.muxf7 ?? srcUtil.f7Muxes ?? 0) || 0;
  const muxf8 = Number(srcUtil.muxf8 ?? srcUtil.f8Muxes ?? 0) || 0;
  const bram = Number(srcUtil.bram ?? srcUtil.bramTile ?? 0) || 0;
  const dsp = Number(srcUtil.dsp ?? 0) || 0;
  const iob = Number(srcUtil.io ?? srcUtil.iob ?? srcUtil.bondedIob ?? expandedBits.length) || 0;
  const bufg = Number(srcUtil.bufg ?? srcUtil.bufgctrl ?? (ff > 0 ? 1 : 0)) || 0;
  const slices = Number(srcUtil.slices ?? (lut === 0 && ff === 0 ? 0 : Math.max(1, Math.ceil(Math.max(lut / 4, ff / 8))))) || 0;
  const latch = Number(srcUtil.latch ?? srcUtil.latches ?? 0) || 0;

  const inputPortBits = expandedBits.filter((b) => String(b.dir || b.direction || 'input').toLowerCase() !== 'output');
  const outputPortBits = expandedBits.filter((b) => String(b.dir || b.direction || 'input').toLowerCase() === 'output');

  const xdcClocks = Array.isArray(parsedXdc?.clocks) ? parsedXdc.clocks : [];
  const hasClockConstraints =
    typeof srcTiming.hasClockConstraints === 'boolean'
      ? srcTiming.hasClockConstraints
      : xdcClocks.length > 0 || (xdcRules.create_clock?.length || 0) > 0;

  const periodNs = Number(srcTiming.periodNs ?? srcTiming.clockPeriodNs ?? xdcClocks[0]?.periodNs ?? 10.0);
  const targetClockMhz = Number(srcTiming.targetClockMhz ?? srcTiming.targetMhz ?? Number((1000 / Math.max(0.1, periodNs)).toFixed(3)));
  const logicLevels = Number(srcTiming.logicLevels ?? srcTiming.logicDepth ?? (lut > 0 ? Math.max(1, Math.ceil(Math.log2(lut + 1))) : 0));
  const dataPathNs = Number(
    srcTiming.totalPathNs ??
    srcTiming.dataPathDelayNs ??
    srcTiming.criticalPathNs ??
    (stage === 'impl' ? 0.52 + logicLevels * 0.44 : 0.46 + logicLevels * 0.39)
  );
  const logicDelayNs = Number(srcTiming.logicDelayNs ?? Number((dataPathNs * 0.48).toFixed(3)));
  const routeDelayNs = Number(srcTiming.routeDelayNs ?? Number((dataPathNs * 0.52).toFixed(3)));

  // Setup / Hold / Pulse Width metrics (clocked vs unconstrained combinational)
  const minPulseWidthNs = 0.5;
  let wns;
  let tns;
  let setupFailingEndpoints;
  let setupTotalEndpoints;
  let whs;
  let ths;
  let holdFailingEndpoints;
  let holdTotalEndpoints;
  let wpws;
  let tpws;
  let pulseWidthFailingEndpoints;
  let pulseWidthTotalEndpoints;
  let met;
  let timingStatusText;

  if (hasClockConstraints) {
    wns = srcTiming.wns !== undefined && Number.isFinite(Number(srcTiming.wns))
      ? Number(srcTiming.wns)
      : Number((periodNs - dataPathNs).toFixed(3));
    tns = srcTiming.tns !== undefined && Number.isFinite(Number(srcTiming.tns))
      ? Number(srcTiming.tns)
      : (wns < 0 ? Number((wns * Math.max(1, Math.min(ff || 1, 16))).toFixed(3)) : 0.0);
    const hasExplicitSetupEp =
      srcTiming.setupTotalEndpoints !== undefined &&
      srcTiming.setupTotalEndpoints !== null &&
      Number.isFinite(Number(srcTiming.setupTotalEndpoints));
    const hasExplicitTotalEp =
      srcTiming.totalEndpoints !== undefined &&
      srcTiming.totalEndpoints !== null &&
      Number.isFinite(Number(srcTiming.totalEndpoints));
    const synthEstimatedEp =
      stage === 'synth' && !hasExplicitSetupEp && !hasExplicitTotalEp
        ? estimateSynthIntraClockEndpoints(synthRes?.xc7Json, topModule)
        : null;
    setupTotalEndpoints = hasExplicitSetupEp
      ? Number(srcTiming.setupTotalEndpoints)
      : hasExplicitTotalEp
        ? Number(srcTiming.totalEndpoints)
        : (synthEstimatedEp !== null && synthEstimatedEp > 0
            ? synthEstimatedEp
            : Math.max(1, ff || outputPortBits.length || iob));
    setupFailingEndpoints = Number(srcTiming.setupFailingEndpoints ?? srcTiming.failingEndpoints ?? (wns < 0 ? Math.max(1, Math.min(setupTotalEndpoints, 8)) : 0));

    whs = srcTiming.whs !== undefined && Number.isFinite(Number(srcTiming.whs))
      ? Number(srcTiming.whs)
      : (stage === 'impl' ? 0.197 : 0.184);
    ths = srcTiming.ths !== undefined && Number.isFinite(Number(srcTiming.ths))
      ? Number(srcTiming.ths)
      : (whs < 0 ? Number(whs.toFixed(3)) : 0.0);
    holdFailingEndpoints = Number(srcTiming.holdFailingEndpoints ?? (whs < 0 ? 1 : 0));
    holdTotalEndpoints = Number(srcTiming.holdTotalEndpoints ?? setupTotalEndpoints);

    wpws = srcTiming.wpws !== undefined && srcTiming.wpws !== null && Number.isFinite(Number(srcTiming.wpws))
      ? Number(srcTiming.wpws)
      : Number((periodNs / 2 - minPulseWidthNs).toFixed(3));
    tpws = srcTiming.tpws !== undefined && srcTiming.tpws !== null && Number.isFinite(Number(srcTiming.tpws))
      ? Number(srcTiming.tpws)
      : (wpws < 0 ? Number(wpws.toFixed(3)) : 0.0);
    pulseWidthFailingEndpoints = srcTiming.pulseWidthFailingEndpoints !== undefined && srcTiming.pulseWidthFailingEndpoints !== null
      ? Number(srcTiming.pulseWidthFailingEndpoints)
      : (wpws < 0 ? 1 : 0);
    pulseWidthTotalEndpoints = srcTiming.pulseWidthTotalEndpoints !== undefined && srcTiming.pulseWidthTotalEndpoints !== null
      ? Number(srcTiming.pulseWidthTotalEndpoints)
      : Math.max(1, ff + bram + dsp + (bufg > 0 ? bufg : Math.max(1, xdcClocks.length)));

    met = wns >= 0 && whs >= 0 && wpws >= 0;
    timingStatusText = srcTiming.timingStatusText || (
      met ? 'All user specified timing constraints are met.' : 'Timing constraints are NOT met.'
    );
  } else {
    wns = Infinity;
    tns = 0.0;
    setupFailingEndpoints = 0;
    setupTotalEndpoints = Number(srcTiming.setupTotalEndpoints ?? Math.max(1, outputPortBits.length));

    whs = Infinity;
    ths = 0.0;
    holdFailingEndpoints = 0;
    holdTotalEndpoints = Number(srcTiming.holdTotalEndpoints ?? Math.max(1, outputPortBits.length));

    wpws = null;
    tpws = null;
    pulseWidthFailingEndpoints = null;
    pulseWidthTotalEndpoints = null;

    met = true;
    timingStatusText = srcTiming.timingStatusText || 'There are no user specified timing constraints.';
  }

  const fmaxMhz = Number(
    srcTiming.fmaxMhz ??
    (Number.isFinite(wns)
      ? Number((1000 / Math.max(1.25, periodNs - wns)).toFixed(2))
      : Number((1000 / Math.max(0.8, dataPathNs)).toFixed(2)))
  );
  const totalEndpoints = setupTotalEndpoints;
  const failingEndpoints = setupFailingEndpoints;

  // Normalize Critical Path Steps
  const rawSteps = srcTiming.criticalPath || srcTiming.criticalPathSteps || [];
  let criticalPath = [];
  if (Array.isArray(rawSteps) && rawSteps.length > 0) {
    let accNs = 0;
    criticalPath = rawSteps.map((h, i) => {
      const incrNs = Number.isFinite(Number(h.incrTotalNs))
        ? Number(h.incrTotalNs)
        : Number.isFinite(Number(h.incrNs))
          ? Number(h.incrNs)
          : Number.isFinite(Number(h.delayNs))
            ? Number(h.delayNs)
            : Number.isFinite(Number(h.delayPs))
              ? Number(h.delayPs) / 1000
              : 0.25;
      accNs = Number.isFinite(Number(h.cumulativeNs))
        ? Number(h.cumulativeNs)
        : Number.isFinite(Number(h.pathNs))
          ? Number(h.pathNs)
          : Number.isFinite(Number(h.accNs))
            ? Number(h.accNs)
            : Number.isFinite(Number(h.accPs))
              ? Number(h.accPs) / 1000
              : accNs + incrNs;
      const cellType = h.type || h.cellType || 'LUT6';
      const defaultLoc =
        stage === 'impl'
          ? /^(IBUF|OBUF|INPUT|OUTPUT)/i.test(cellType)
            ? `IOB_X0Y${12 + (i * 3) % 40}`
            : `SLICE_X${10 + ((i * 3) % 36)}Y${20 + ((i * 5) % 60)}`
          : '';
      return {
        step: h.step ?? i + 1,
        name: h.cellName || h.netOrCell || h.instance || h.name || h.cell || `${topModule}/node_${i}`,
        netName: h.netName || '',
        type: cellType,
        loc: h.loc || h.site || h.tile || defaultLoc,
        incrLogicNs: Number.isFinite(Number(h.incrLogicNs)) ? Number(h.incrLogicNs) : Number((incrNs * 0.5).toFixed(3)),
        routeDelayNs: Number.isFinite(Number(h.routeDelayNs)) ? Number(h.routeDelayNs) : Number((incrNs * 0.5).toFixed(3)),
        incrNs: Number(incrNs.toFixed(3)),
        pathNs: Number(accNs.toFixed(3)),
      };
    });
  } else {
    let acc = 0;
    const hops = Math.max(1, logicLevels);
    const tckq = ff > 0 ? 0.456 : 0.945;
    const tsu = ff > 0 ? 0.095 : 2.58;
    const rem = Math.max(0.2, dataPathNs - tckq - tsu);
    const perHop = rem / hops;

    acc += tckq;
    criticalPath.push({
      step: 1,
      name: ff > 0 ? `${topModule}/u_launch_reg/Q` : (inputPortBits[0]?.bitName || `${topModule}/in_0`),
      netName: '(startpoint)',
      type: ff > 0 ? 'FDRE' : 'IBUF',
      loc: stage === 'impl' ? (ff > 0 ? 'SLICE_X14Y32' : 'IOB_X0Y18') : '',
      incrLogicNs: Number(tckq.toFixed(3)),
      routeDelayNs: 0,
      incrNs: Number(tckq.toFixed(3)),
      pathNs: Number(acc.toFixed(3)),
    });
    for (let i = 0; i < hops; i++) {
      acc += perHop;
      const isCarry = carry4 > 0 && i === Math.floor(hops / 2);
      criticalPath.push({
        step: i + 2,
        name: `${topModule}/comb_stage_${i}_i_${i + 1}`,
        netName: `net_stage_${i}`,
        type: isCarry ? 'CARRY4' : 'LUT6',
        loc: stage === 'impl' ? `SLICE_X${15 + i * 2}Y${32 + i * 3}` : '',
        incrLogicNs: Number((perHop * 0.45).toFixed(3)),
        routeDelayNs: Number((perHop * 0.55).toFixed(3)),
        incrNs: Number(perHop.toFixed(3)),
        pathNs: Number(acc.toFixed(3)),
      });
    }
    acc += tsu;
    criticalPath.push({
      step: hops + 2,
      name: ff > 0 ? `${topModule}/u_capture_reg/D` : (outputPortBits[0]?.bitName || `${topModule}/out_0`),
      netName: 'net_end',
      type: ff > 0 ? 'FDRE' : 'OBUF',
      loc: stage === 'impl' ? (ff > 0 ? `SLICE_X${18 + hops * 2}Y${34 + hops * 2}` : 'IOB_X0Y24') : '',
      incrLogicNs: Number(tsu.toFixed(3)),
      routeDelayNs: 0,
      incrNs: Number(tsu.toFixed(3)),
      pathNs: Number(acc.toFixed(3)),
    });
  }

  // Check Timing categories (use implResult.timing.checkTiming if present, else derive)
  const clockPortSet = new Set(xdcClocks.map((c) => c.port).filter(Boolean));
  const checkTiming = Array.isArray(srcTiming.checkTiming) && srcTiming.checkTiming.length > 0
    ? srcTiming.checkTiming
    : [
        {
          id: 'no_clock',
          label: 'no_clock',
          count: !hasClockConstraints ? ff : 0,
          severity: !hasClockConstraints && ff > 0 ? 'HIGH' : 'LOW',
          description: 'Register/latch pins with no clock driven by root clock pin',
          items: !hasClockConstraints && ff > 0 ? [`${topModule} (${ff} sequential register(s))`] : [],
        },
        { id: 'constant_clock', label: 'constant_clock', count: 0, severity: 'LOW', description: 'Register/latch pins with constant_clock', items: [] },
        { id: 'pulse_width_clock', label: 'pulse_width_clock', count: 0, severity: 'LOW', description: 'Register/latch pins with no pulse_width_clock', items: [] },
        {
          id: 'unconstrained_internal_endpoints',
          label: 'unconstrained_internal_endpoints',
          count: !hasClockConstraints ? ff : 0,
          severity: !hasClockConstraints && ff > 0 ? 'HIGH' : 'LOW',
          description: 'Maximum number of unconstrained internal endpoints',
          items: !hasClockConstraints && ff > 0 ? [`${topModule} (${ff} register pin(s))`] : [],
        },
        {
          id: 'no_input_delay',
          label: 'no_input_delay',
          count: hasClockConstraints && xdcRules.set_input_delay.length === 0
            ? inputPortBits.filter((b) => !clockPortSet.has(b.bitName) && !isClockLikeName(b.bitName)).length
            : 0,
          severity: hasClockConstraints && xdcRules.set_input_delay.length === 0 && inputPortBits.length > 0 ? 'MEDIUM' : 'LOW',
          description: 'Input ports without set_input_delay constraint',
          items: hasClockConstraints && xdcRules.set_input_delay.length === 0
            ? inputPortBits.filter((b) => !clockPortSet.has(b.bitName) && !isClockLikeName(b.bitName)).map((b) => b.bitName)
            : [],
        },
        {
          id: 'no_output_delay',
          label: 'no_output_delay',
          count: hasClockConstraints && xdcRules.set_output_delay.length === 0 ? outputPortBits.length : 0,
          severity: hasClockConstraints && xdcRules.set_output_delay.length === 0 && outputPortBits.length > 0 ? 'MEDIUM' : 'LOW',
          description: 'Output ports without set_output_delay constraint',
          items: hasClockConstraints && xdcRules.set_output_delay.length === 0 ? outputPortBits.map((b) => b.bitName) : [],
        },
        { id: 'multiple_clock', label: 'multiple_clock', count: 0, severity: 'LOW', description: 'Register/latch pins with multiple clocks', items: [] },
        { id: 'generated_clocks', label: 'generated_clocks', count: 0, severity: 'LOW', description: 'Generated clocks without explicit create_generated_clock', items: [] },
        { id: 'loops', label: 'loops', count: 0, severity: 'LOW', description: 'Combinational timing loops detected', items: [] },
        { id: 'partial_input_delay', label: 'partial_input_delay', count: 0, severity: 'LOW', description: 'Input ports with only min or max delay specified', items: [] },
        { id: 'partial_output_delay', label: 'partial_output_delay', count: 0, severity: 'LOW', description: 'Output ports with only min or max delay specified', items: [] },
        {
          id: 'latch_loops',
          label: 'latch_loops',
          count: latch,
          severity: latch > 0 ? 'HIGH' : 'LOW',
          description: 'Transparent latches or latch loops in combinational paths',
          items: latch > 0 ? [`${topModule} (${latch} latch cell(s))`] : [],
        },
      ];

  // Unconstrained paths (NONE to NONE)
  const unconstrainedPaths = Array.isArray(srcTiming.unconstrainedPaths) && srcTiming.unconstrainedPaths.length > 0
    ? srcTiming.unconstrainedPaths
    : (!hasClockConstraints && (inputPortBits.length > 0 || outputPortBits.length > 0))
      ? [
          {
            name: 'Path 1',
            group: 'NONE to NONE',
            source: criticalPath[0]?.name || inputPortBits[0]?.bitName || `${topModule}/in`,
            destination: criticalPath[criticalPath.length - 1]?.name || outputPortBits[0]?.bitName || `${topModule}/out`,
            sourceClock: 'NONE',
            destClock: 'NONE',
            delayNs: Number(dataPathNs.toFixed(3)),
            logicDelayNs,
            routeDelayNs,
            levels: logicLevels,
            steps: criticalPath,
          },
        ]
      : [];

  // User Ignored Paths (from XDC set_false_path)
  const userIgnoredPaths = (xdcRules.set_false_path || []).map((fp, idx) => ({
    name: `False Path ${idx + 1}`,
    from: fp.from || '*',
    through: fp.through || '--',
    to: fp.to || '*',
    exception: 'set_false_path',
  }));

  // Other Path Groups (from set_multicycle_path or default async)
  const otherPathGroups = (xdcRules.set_multicycle_path || []).map((mc, idx) => ({
    name: `Multicycle ${idx + 1}`,
    group: `multicycle (${mc.cycles}x ${mc.type})`,
    from: mc.from || '*',
    to: mc.to || '*',
    cycles: mc.cycles,
  }));

  const intraClockPaths = Array.isArray(srcTiming.intraClockPaths) ? srcTiming.intraClockPaths : [];

  // Power breakdown (split BRAM and DSP cleanly)
  const freqScale = Math.max(0.1, targetClockMhz / 100);
  const staticW = Number(srcPower.staticW ?? srcPower.deviceStaticW ?? 0.072);
  const clocksW = Number(srcPower.clocksW ?? (((ff > 0 ? 0.004 : 0.0005) + ff * 0.00003) * freqScale));
  const logicW = Number(srcPower.logicW ?? ((lut * 0.000045 + carry4 * 0.00003) * freqScale));
  const signalsW = Number(srcPower.signalsW ?? ((lut + ff) * 0.000025 * freqScale));
  const ioW = Number(srcPower.ioW ?? (iob * 0.0012));
  const bramW = Number(srcPower.bramW ?? (bram * 0.008 * freqScale));
  const dspW = Number(srcPower.dspW ?? (dsp * 0.004 * freqScale));
  const dynamicW = Number(srcPower.dynamicW ?? (clocksW + logicW + signalsW + ioW + bramW + dspW));
  const totalW = Number(srcPower.totalW ?? srcPower.totalPowerW ?? (staticW + dynamicW));
  const junctionTempC = Number(srcPower.junctionTempC ?? (25.0 + totalW * 4.8));
  const thermalMarginC = Number((85.0 - junctionTempC).toFixed(1));
  const confidence = srcPower.confidence || (stage === 'impl' ? 'Medium (Post-Route)' : 'Low (Vectorless Post-Synth)');

  // DRC list
  let drc =
    (Array.isArray(normalizedCtx.drcList) && normalizedCtx.drcList.length > 0 ? normalizedCtx.drcList : null) ||
    (stage === 'impl' && Array.isArray(normalizedCtx.implResult?.drc) ? normalizedCtx.implResult.drc : null) ||
    (Array.isArray(synthRes?.drc) ? synthRes.drc : null);
  if (!drc) {
    try {
      drc = runVivadoDrc(topPorts, parsedXdc, { lut, ff, latch, bram, dsp });
    } catch {
      drc = [];
    }
  }

  return {
    stage,
    topModule,
    topPorts,
    parsedXdc,
    utilization: {
      lut,
      ff,
      slices,
      carry4,
      muxf7,
      muxf8,
      bram,
      dsp,
      iob,
      bufg,
      latch,
    },
    timing: {
      hasClockConstraints,
      timingStatusText,
      periodNs,
      targetClockMhz,
      logicLevels,
      dataPathNs,
      logicDelayNs,
      routeDelayNs,
      wns,
      tns,
      setupFailingEndpoints,
      setupTotalEndpoints,
      whs,
      ths,
      holdFailingEndpoints,
      holdTotalEndpoints,
      wpws,
      tpws,
      pulseWidthFailingEndpoints,
      pulseWidthTotalEndpoints,
      fmaxMhz,
      totalEndpoints,
      failingEndpoints,
      met,
      intraClockPaths,
      checkTiming,
      unconstrainedPaths,
      userIgnoredPaths,
      otherPathGroups,
      criticalPath,
    },
    power: {
      totalW,
      dynamicW,
      staticW,
      clocksW,
      logicW,
      signalsW,
      ioW,
      bramW,
      dspW,
      junctionTempC,
      thermalMarginC,
      confidence,
    },
    drc,
  };
}

function buildModuleUtilizationRows(ctx = {}, totalUtil = {}) {
  if (Array.isArray(ctx.implResult?.moduleUtilization) && ctx.implResult.moduleUtilization.length > 0) {
    return ctx.implResult.moduleUtilization;
  }
  const json = ctx.synthResult?.xc7Json || ctx.synthResult?.rtlJson;
  if (!json?.modules) {
    return [
      {
        module: ctx.topModule || 'top',
        luts: totalUtil.lut || 0,
        ffs: totalUtil.ff || 0,
        carry4: totalUtil.carry4 || 0,
        bram: totalUtil.bram || 0,
        dsp: totalUtil.dsp || 0,
        totalCells: (totalUtil.lut || 0) + (totalUtil.ff || 0) + (totalUtil.carry4 || 0),
      },
    ];
  }

  const rows = [];
  for (const [mName, mDef] of Object.entries(json.modules)) {
    let luts = 0;
    let ffs = 0;
    let carry4 = 0;
    let bram = 0;
    let dsp = 0;
    const cells = Object.values(mDef?.cells || {});
    for (const c of cells) {
      const t = String(c?.type || '').replace(/^\\/, '');
      if (/^(LUT[1-6]|INV|\$lut)/i.test(t)) luts++;
      else if (/^(FD[RSCP]E|\$dff|\$sdff|\$adff)/i.test(t)) ffs++;
      else if (/^CARRY4/i.test(t)) carry4++;
      else if (/^RAMB(18|36)/i.test(t)) bram++;
      else if (/^DSP48/i.test(t)) dsp++;
    }
    rows.push({
      module: mName,
      luts,
      ffs,
      carry4,
      bram,
      dsp,
      totalCells: cells.length,
    });
  }
  rows.sort((a, b) => b.totalCells - a.totalCells);
  return rows;
}

function buildMethodologyChecks(ctx = {}, metrics, clocks) {
  if (Array.isArray(ctx.implResult?.methodology) && ctx.implResult.methodology.length > 0) {
    return ctx.implResult.methodology;
  }
  const checks = [];
  const { timingRules } = clocks;

  if (metrics.utilization.ff > 0 && clocks.primary.length === 0) {
    checks.push({
      id: 'TIMING-17',
      severity: 'CRITICAL WARNING',
      description: `Non-clocked sequential cell(s): ${metrics.utilization.ff} flip-flop(s) are not reached by a timing clock.`,
      objects: `${metrics.topModule} (${metrics.utilization.ff} FFs)`,
      fixAction: 'wizard',
      fixLabel: 'Constraints Wizard',
    });
  }
  if (clocks.primary.length > 0 && timingRules.set_input_delay.length === 0 && timingRules.set_output_delay.length === 0) {
    checks.push({
      id: 'TIMING-18',
      severity: 'WARNING',
      description: 'Missing input or output delay constraints relative to primary clock domain.',
      objects: `${metrics.topPorts.length} top-level I/O port group(s)`,
      fixAction: 'timing',
      fixLabel: 'Timing Editor',
    });
  }
  if (metrics.utilization.latch > 0) {
    checks.push({
      id: 'TIMING-20',
      severity: 'CRITICAL WARNING',
      description: `Non-clocked latch(es) inferred (${metrics.utilization.latch}). Review combinational always blocks for incomplete assignments.`,
      objects: `${metrics.topModule} (${metrics.utilization.latch} latch cells)`,
      fixAction: 'jump',
      fixLabel: 'Inspect RTL',
    });
  }
  for (const gen of clocks.generated) {
    if (!gen.constrained) {
      checks.push({
        id: 'TIMING-14',
        severity: 'WARNING',
        description: `LUT/Register clock divider '${gen.name}' lacks an explicit create_generated_clock constraint or CDC exception.`,
        objects: gen.port || gen.name,
        fixAction: 'wizard',
        fixLabel: 'Constraints Wizard',
      });
    }
  }
  for (const d of metrics.drc) {
    if (/CDC-1|Synth 8-327/i.test(d.id || '')) {
      checks.push({
        id: d.id,
        severity: d.severity || 'INFO',
        description: d.message,
        objects: metrics.topModule,
        fixAction: /CDC/i.test(d.id) ? 'timing' : 'jump',
        fixLabel: /CDC/i.test(d.id) ? 'Timing Editor' : 'Inspect RTL',
      });
    }
  }
  if (checks.length === 0) {
    checks.push({
      id: 'METH-PASS',
      severity: 'INFO',
      description: 'No critical Vivado timing or synthesis methodology violations detected for the current design stage.',
      objects: metrics.topModule,
      fixAction: 'wizard',
      fixLabel: 'Constraints Wizard',
    });
  }
  return checks;
}

function buildClockInteractionModel(ctx = {}, metrics, clocks) {
  const allClocks = [
    ...clocks.primary.map((c) => ({ ...c, domainType: 'Primary' })),
    ...clocks.generated.map((c) => ({ ...c, domainType: 'Generated' })),
    ...clocks.unconstrained.map((c) => ({ ...c, domainType: 'Unconstrained' })),
  ];
  if (allClocks.length === 0) {
    allClocks.push({
      name: 'sys_clk_pin',
      port: 'clk',
      pin: 'W5',
      periodNs: 10.0,
      frequencyMhz: 100.0,
      fanout: metrics.utilization.ff,
      domainType: 'Primary',
      constrained: true,
    });
  }

  const falsePaths = clocks.timingRules?.set_false_path || [];
  const hasFalsePathBetween = (srcName, dstName) =>
    falsePaths.some((fp) => {
      const f = String(fp.from || '').toLowerCase();
      const t = String(fp.to || '').toLowerCase();
      return (
        (f.includes(srcName.toLowerCase()) && (!t || t.includes(dstName.toLowerCase()))) ||
        (t.includes(dstName.toLowerCase()) && !f)
      );
    });

  const matrix = {};
  for (const src of allClocks) {
    matrix[src.name] = {};
    for (const dst of allClocks) {
      if (src.name === dst.name) {
        matrix[src.name][dst.name] = {
          src: src.name,
          dst: dst.name,
          status: src.constrained === false ? 'no-common' : 'safe',
          label: src.constrained === false ? 'Unconstrained' : 'Timed (Safe)',
          slackNs: src.constrained === false ? null : metrics.timing.wns,
          requirementNs: src.periodNs,
          endpoints: Math.max(1, src.fanout || metrics.utilization.ff || 1),
          commonPrimary: src.constrained === false ? 'None' : (src.masterClock || src.name),
          constraint: src.constrained === false ? 'Missing create_clock' : 'create_clock (Intra-Clock)',
        };
      } else if (hasFalsePathBetween(src.name, dst.name)) {
        matrix[src.name][dst.name] = {
          src: src.name,
          dst: dst.name,
          status: 'false-path',
          label: 'User Ignored',
          slackNs: null,
          requirementNs: null,
          endpoints: Math.max(1, Math.min(src.fanout || 4, dst.fanout || 4)),
          commonPrimary: src.masterClock === dst.name || dst.masterClock === src.name ? (clocks.primary[0]?.name || 'sys_clk_pin') : 'None',
          constraint: `set_false_path -from [get_clocks ${src.name}] -to [get_clocks ${dst.name}]`,
        };
      } else if (src.constrained === false || dst.constrained === false) {
        const isDerivedRelated =
          src.masterClock === dst.name || dst.masterClock === src.name;
        matrix[src.name][dst.name] = {
          src: src.name,
          dst: dst.name,
          status: isDerivedRelated ? 'unsafe' : 'no-common',
          label: isDerivedRelated ? 'Timed (Unsafe)' : 'No Common Clock',
          slackNs: isDerivedRelated ? Number((-0.42).toFixed(3)) : null,
          requirementNs: isDerivedRelated ? Math.min(src.periodNs, dst.periodNs) : null,
          endpoints: Math.max(2, Math.min(16, Math.round((metrics.utilization.ff || 8) * 0.15))),
          commonPrimary: isDerivedRelated ? (clocks.primary[0]?.name || 'sys_clk_pin') : 'None',
          constraint: isDerivedRelated
            ? 'Unconstrained divider crossing — add create_generated_clock or set_false_path'
            : 'Asynchronous domains — no common primary clock',
        };
      } else {
        // Both constrained: safe if integer multiple sharing primary clock, else unsafe CDC
        const ratio = Math.max(src.periodNs, dst.periodNs) / Math.max(0.01, Math.min(src.periodNs, dst.periodNs));
        const isCleanInteger = Math.abs(ratio - Math.round(ratio)) < 0.02;
        const sharedPrimary =
          src.masterClock === dst.name ||
          dst.masterClock === src.name ||
          (src.masterClock && src.masterClock === dst.masterClock);
        const safe = isCleanInteger && sharedPrimary;
        matrix[src.name][dst.name] = {
          src: src.name,
          dst: dst.name,
          status: safe ? 'safe' : 'unsafe',
          label: safe ? 'Timed (Safe)' : 'Timed (Unsafe)',
          slackNs: safe ? Number(Math.max(0.25, metrics.timing.wns).toFixed(3)) : Number((-0.38).toFixed(3)),
          requirementNs: Number(Math.min(src.periodNs, dst.periodNs).toFixed(3)),
          endpoints: Math.max(2, Math.round((metrics.utilization.ff || 12) * 0.12)),
          commonPrimary: sharedPrimary ? (clocks.primary[0]?.name || 'sys_clk_pin') : 'None',
          constraint: safe ? 'Synchronous integer-ratio derived clock' : 'Unsafe inter-clock transfer (CDC synchronizer + set_false_path recommended)',
        };
      }
    }
  }

  return { clocks: allClocks, matrix };
}

function extractProblemPortsFromDrc(drcItem) {
  if (Array.isArray(drcItem.ports) && drcItem.ports.length > 0) return drcItem.ports;
  const msg = String(drcItem.message || '');
  const m = msg.match(/Problem ports:\s*([^.]+)/i);
  if (m) {
    return m[1]
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('...'));
  }
  const single = msg.match(/port\s+'([^']+)'/i);
  if (single) return [single[1]];
  const multi = msg.match(/ports\s+\(([^)]+)\)/i);
  if (multi) return multi[1].split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

function classifyDrcStageImpact(drcItem) {
  const sev = String(drcItem.severity || 'WARNING').toUpperCase();
  const id = String(drcItem.id || '').toUpperCase();
  if (sev === 'ERROR' || /UCIO-1|NSTD-1|B3IO-1/.test(id)) {
    return { label: 'Bitstream Blocking', badgeClass: 'vana-badge-err', isPinError: /UCIO-1|NSTD-1|B3IO-1/.test(id) };
  }
  if (sev === 'CRITICAL WARNING' || sev === 'WARNING') {
    return { label: 'Implementation Warning', badgeClass: 'vana-badge-warn', isPinError: false };
  }
  return { label: 'Advisory', badgeClass: 'vana-badge-info', isPinError: false };
}

export function renderAnalysisReportView(mountEl, reportKind, ctx = {}) {
  if (!mountEl || typeof document === 'undefined') return;

  const normalizedKind =
    reportKind === 'timing-summary'
      ? 'timing'
      : reportKind === 'clocks'
        ? 'clock-networks'
        : reportKind === 'clock-interactions'
          ? 'clock-interaction'
          : String(reportKind || 'timing').toLowerCase();

  const metrics = normalizeAnalysisMetrics(ctx);
  const clocks = discoverClockDomains(ctx);
  const isImpl = metrics.stage === 'impl';
  const stageBadgeText = isImpl ? 'Implemented Design (impl_1)' : 'Synthesized Design (synth_1)';

  const renderHeader = (title, extraActionsHtml = '') => `
    <div class="vana-header">
      <div class="vana-header-left">
        <h2 class="vana-title">${escapeHtml(title)}</h2>
        <span class="vana-stage-pill ${isImpl ? 'is-impl' : ''}">${escapeHtml(stageBadgeText)}</span>
        <span class="vana-part-pill">${BASYS3_PART.part} &middot; Top: ${escapeHtml(metrics.topModule)}</span>
      </div>
      <div class="vana-header-actions">${extraActionsHtml}</div>
    </div>
  `;

  /* ---- 1. REPORT TIMING SUMMARY ---- */
  if (normalizedKind === 'timing') {
    ensureVivadoTimingDockStyles();
    const t = metrics.timing;
    const fmtSlackNs = (v) => {
      if (v === null || v === undefined) return 'NA';
      if (v === Infinity || v === -Infinity) return 'inf';
      return `${Number(v).toFixed(3)} ns`;
    };
    const fmtEp = (v) => (v === null || v === undefined ? 'NA' : String(v));
    const slackCls = (v) => {
      if (v === null || v === undefined || !Number.isFinite(v)) return 'is-muted';
      return Number(v) < 0 ? 'is-fail' : 'is-link';
    };

    const primaryList = clocks.primary.length > 0
      ? clocks.primary
      : t.hasClockConstraints
        ? [{ name: 'sys_clk_pin', port: 'clk', periodNs: t.periodNs, frequencyMhz: t.targetClockMhz, fanout: metrics.utilization.ff }]
        : [];

    const intraRows = primaryList.length > 0
      ? primaryList
          .map((c) => {
            const ic = t.intraClockPaths.find((p) => p.clock === c.name) || null;
            const half = Number((c.periodNs / 2).toFixed(3));
            const rowWns = ic && ic.wns !== undefined && ic.wns !== null ? ic.wns : t.wns;
            const rowTns = ic && ic.tns !== undefined && ic.tns !== null ? ic.tns : t.tns;
            const rowFail = ic && ic.failingEndpoints !== undefined && ic.failingEndpoints !== null ? ic.failingEndpoints : t.setupFailingEndpoints;
            const rowTot = ic && ic.endpoints !== undefined && ic.endpoints !== null ? ic.endpoints : t.setupTotalEndpoints;
            const rowWhs = ic && ic.whs !== undefined && ic.whs !== null ? ic.whs : t.whs;
            const rowThs = ic && ic.ths !== undefined && ic.ths !== null ? ic.ths : t.ths;
            const rowWpws = ic && ic.wpws !== undefined && ic.wpws !== null ? ic.wpws : t.wpws;
            const rowMet = (!Number.isFinite(rowWns) || rowWns >= 0) && (!Number.isFinite(rowWhs) || rowWhs >= 0) && (rowWpws === null || !Number.isFinite(rowWpws) || rowWpws >= 0);
            const wpwsStr = fmtSlackNs(rowWpws);
            return `
              <tr>
                <td class="vana-mono"><strong>${escapeHtml(c.name)}</strong></td>
                <td class="vana-mono">{0.000 ${half.toFixed(3)}}</td>
                <td class="vana-num">${fmtNum(c.periodNs, 3)}</td>
                <td class="vana-num" style="color:${Number.isFinite(rowWns) && rowWns < 0 ? 'var(--vda-err)' : 'var(--vda-ok)'};font-weight:700;">${fmtSlackNs(rowWns)}</td>
                <td class="vana-num">${fmtSlackNs(rowTns)}</td>
                <td class="vana-num">${rowFail} / ${rowTot}</td>
                <td class="vana-num" style="color:var(--vda-ok);">${fmtSlackNs(rowWhs)}</td>
                <td class="vana-num">${fmtSlackNs(rowThs)}</td>
                <td class="vana-num">${wpwsStr}</td>
                <td><span class="vana-badge ${rowMet ? 'vana-badge-ok' : 'vana-badge-err'}">${rowMet ? 'MET' : 'VIOLATED'}</span></td>
              </tr>
            `;
          })
          .join('')
      : `<tr><td colspan="10" style="padding:14px;text-align:center;color:var(--vda-text-muted);">No user-specified clock constraints (pure combinational / unconstrained design).</td></tr>`;

    const showLoc = isImpl || t.criticalPath.some((h) => Boolean(h.loc));
    const maxPath = Math.max(0.01, t.criticalPath[t.criticalPath.length - 1]?.pathNs || t.dataPathNs || 1);

    const pathRows = t.criticalPath
      .map((h, idx) => {
        const sharePct = Math.min(100, (h.incrNs / maxPath) * 100);
        return `
          <tr data-crit-row="${idx}" style="cursor:pointer;">
            <td class="vana-num">${h.step}</td>
            <td class="vana-mono">${escapeHtml(h.name)}</td>
            <td><span class="vana-badge vana-badge-neutral vana-mono">${escapeHtml(h.type)}</span></td>
            ${showLoc ? `<td class="vana-mono">${escapeHtml(h.loc || '--')}</td>` : ''}
            <td class="vana-num">
              <div class="vana-bar-cell">
                <span class="vana-bar-track"><span class="vana-bar-fill" style="width:${sharePct.toFixed(1)}%;"></span></span>
                <span>${fmtNum(h.incrNs, 3)}</span>
              </div>
            </td>
            <td class="vana-num"><strong>${fmtNum(h.pathNs, 3)}</strong></td>
          </tr>
        `;
      })
      .join('');

    mountEl.innerHTML = `
      <div class="vana-root">
        ${renderHeader(
          'Report Timing Summary',
          `
            <button type="button" class="vana-btn vana-btn-primary" data-act="highlight-device">Highlight Path in Device</button>
            <button type="button" class="vana-btn" data-act="edit-timing">Edit Timing Constraints</button>
          `
        )}
        <div class="vana-scroll">
          <section class="vana-section">
            <div class="vana-section-hdr">
              <h3 class="vana-section-title">Design Timing Summary</h3>
              <span class="vana-section-sub">Target: ${BASYS3_PART.part} &middot; ${t.hasClockConstraints ? `Target Clock: ${fmtNum(t.targetClockMhz, 2)} MHz (${fmtNum(t.periodNs, 3)} ns) &middot; Est. Fmax: ${fmtNum(t.fmaxMhz, 2)} MHz` : 'Unconstrained Combinational'}</span>
            </div>
            <div class="vtd-dts-card">
              <div class="vtd-dts-grid">
                <div class="vtd-dts-col">
                  <div class="vtd-dts-col-hdr">Setup</div>
                  <div class="vtd-dts-row"><span>Worst Negative Slack (WNS):</span><span class="vtd-dts-val ${slackCls(t.wns)}">${fmtSlackNs(t.wns)}</span></div>
                  <div class="vtd-dts-row"><span>Total Negative Slack (TNS):</span><span class="vtd-dts-val ${slackCls(t.tns)}">${fmtSlackNs(t.tns)}</span></div>
                  <div class="vtd-dts-row"><span>Number of Failing Endpoints:</span><span class="vtd-dts-val ${t.setupFailingEndpoints > 0 ? 'is-fail' : ''}">${fmtEp(t.setupFailingEndpoints)}</span></div>
                  <div class="vtd-dts-row"><span>Total Number of Endpoints:</span><span class="vtd-dts-val">${fmtEp(t.setupTotalEndpoints)}</span></div>
                </div>
                <div class="vtd-dts-col">
                  <div class="vtd-dts-col-hdr">Hold</div>
                  <div class="vtd-dts-row"><span>Worst Hold Slack (WHS):</span><span class="vtd-dts-val ${slackCls(t.whs)}">${fmtSlackNs(t.whs)}</span></div>
                  <div class="vtd-dts-row"><span>Total Hold Slack (THS):</span><span class="vtd-dts-val ${slackCls(t.ths)}">${fmtSlackNs(t.ths)}</span></div>
                  <div class="vtd-dts-row"><span>Number of Failing Endpoints:</span><span class="vtd-dts-val ${t.holdFailingEndpoints > 0 ? 'is-fail' : ''}">${fmtEp(t.holdFailingEndpoints)}</span></div>
                  <div class="vtd-dts-row"><span>Total Number of Endpoints:</span><span class="vtd-dts-val">${fmtEp(t.holdTotalEndpoints)}</span></div>
                </div>
                <div class="vtd-dts-col">
                  <div class="vtd-dts-col-hdr">Pulse Width</div>
                  <div class="vtd-dts-row"><span>Worst Pulse Width Slack (WPWS):</span><span class="vtd-dts-val ${slackCls(t.wpws)}">${fmtSlackNs(t.wpws)}</span></div>
                  <div class="vtd-dts-row"><span>Total Pulse Width Negative Slack (TPWS):</span><span class="vtd-dts-val ${slackCls(t.tpws)}">${fmtSlackNs(t.tpws)}</span></div>
                  <div class="vtd-dts-row"><span>Number of Failing Endpoints:</span><span class="vtd-dts-val ${t.pulseWidthFailingEndpoints > 0 ? 'is-fail' : ''}">${fmtEp(t.pulseWidthFailingEndpoints)}</span></div>
                  <div class="vtd-dts-row"><span>Total Number of Endpoints:</span><span class="vtd-dts-val">${fmtEp(t.pulseWidthTotalEndpoints)}</span></div>
                </div>
              </div>
              <div class="vtd-dts-status ${!t.hasClockConstraints ? 'is-neutral' : t.met ? 'is-met' : 'is-fail'}">${escapeHtml(t.timingStatusText)}</div>
            </div>
          </section>

          <section class="vana-section">
            <div class="vana-section-hdr">
              <h3 class="vana-section-title">Intra-Clock Timing Summary</h3>
              <span class="vana-section-sub">Corner: Slow Process / Max Delay (Artix-7 Speed -1)</span>
            </div>
            <div class="vana-table-wrap">
              <table class="vana-table">
                <thead>
                  <tr>
                    <th>Clock</th>
                    <th>Waveform (ns)</th>
                    <th style="text-align:right;">Period (ns)</th>
                    <th style="text-align:right;">WNS</th>
                    <th style="text-align:right;">TNS</th>
                    <th style="text-align:right;">Failing / Total</th>
                    <th style="text-align:right;">WHS</th>
                    <th style="text-align:right;">THS</th>
                    <th style="text-align:right;">WPWS</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>${intraRows}</tbody>
              </table>
            </div>
          </section>

          <section class="vana-section">
            <div class="vana-section-hdr">
              <h3 class="vana-section-title">${t.hasClockConstraints ? 'Worst-Case Setup Critical Path' : 'Worst-Case Combinational Path'} (${t.criticalPath.length} Stages)</h3>
              <span class="vana-section-sub">Total Data Path Delay: ${fmtNum(t.dataPathNs, 3)} ns</span>
            </div>
            <div class="vana-table-wrap">
              <table class="vana-table">
                <thead>
                  <tr>
                    <th style="width:58px;text-align:right;">Step</th>
                    <th>Cell / Net</th>
                    <th>Type</th>
                    ${showLoc ? '<th>LOC</th>' : ''}
                    <th style="text-align:right;">Incr Delay (ns)</th>
                    <th style="text-align:right;">Path Delay (ns)</th>
                  </tr>
                </thead>
                <tbody>${pathRows}</tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    `;

    mountEl.querySelector('[data-act="highlight-device"]')?.addEventListener('click', () => {
      ctx.onShowCriticalPathInDevice?.(t.criticalPath, t);
    });
    mountEl.querySelector('[data-act="edit-timing"]')?.addEventListener('click', () => {
      ctx.onOpenTimingEditor?.();
    });
    mountEl.querySelectorAll('[data-crit-row]').forEach((tr) => {
      tr.addEventListener('click', () => {
        mountEl.querySelectorAll('[data-crit-row]').forEach((r) => r.classList.remove('is-selected'));
        tr.classList.add('is-selected');
        const idx = Number(tr.getAttribute('data-crit-row'));
        if (ctx.onShowCriticalPathInDevice) {
          ctx.onShowCriticalPathInDevice(t.criticalPath, t, t.criticalPath[idx]);
        }
      });
    });
    return;
  }

  /* ---- 2. REPORT CLOCK NETWORKS ---- */
  if (normalizedKind === 'clock-networks') {
    const totalFanout = Math.max(
      1,
      [...clocks.primary, ...clocks.generated, ...clocks.unconstrained].reduce((s, c) => s + (c.fanout || 0), 0)
    );

    const renderGroup = (title, badgeCls, items, emptyText) => {
      const nodesHtml = items.length
        ? items
            .map((c) => {
              const share = Math.min(100, ((c.fanout || 0) / totalFanout) * 100);
              return `
                <div class="vana-clk-node">
                  <div>
                    <div class="vana-mono"><strong>${escapeHtml(c.name)}</strong></div>
                    <div style="font-size:11px;color:var(--vda-text-muted);">Port/Net: <code>${escapeHtml(c.port)}</code></div>
                  </div>
                  <div class="vana-mono">Pin: <strong>${escapeHtml(c.pin || 'Internal')}</strong></div>
                  <div class="vana-mono">${fmtNum(c.frequencyMhz, 3)} MHz (${fmtNum(c.periodNs, 2)} ns)</div>
                  <div>
                    <div style="font-size:11px;color:var(--vda-text-sec);margin-bottom:3px;">${escapeHtml(c.buffer || 'BUFG')} &middot; <strong>${c.fanout || 0} FF loads</strong></div>
                    <div class="vana-bar-track"><div class="vana-bar-fill is-clocks" style="width:${share.toFixed(1)}%;"></div></div>
                  </div>
                  <div>
                    <span class="vana-badge ${c.constrained ? 'vana-badge-ok' : 'vana-badge-warn'}">${c.constrained ? 'Constrained' : 'Unconstrained'}</span>
                  </div>
                </div>
              `;
            })
            .join('')
        : `<div style="padding:12px 18px;color:var(--vda-text-muted);font-size:11.5px;">${escapeHtml(emptyText)}</div>`;

      return `
        <div class="vana-clk-group" data-clk-group>
          <button type="button" class="vana-clk-group-hdr" data-clk-toggle>
            <span>${escapeHtml(title)} (${items.length})</span>
            <span class="vana-badge ${badgeCls}">${items.length} domain(s)</span>
          </button>
          <div class="vana-clk-nodes">${nodesHtml}</div>
        </div>
      `;
    };

    mountEl.innerHTML = `
      <div class="vana-root">
        ${renderHeader(
          'Report Clock Networks',
          `
            <button type="button" class="vana-btn vana-btn-primary" data-act="open-wizard">Constraints Wizard</button>
            <button type="button" class="vana-btn" data-act="edit-timing">Timing Constraints Editor</button>
          `
        )}
        <div class="vana-scroll">
          <div class="vana-kpi-grid">
            <div class="vana-kpi is-ok">
              <span class="vana-kpi-label">Primary Clocks</span>
              <span class="vana-kpi-val">${clocks.primary.length}</span>
              <span class="vana-kpi-sub">Constrained roots</span>
            </div>
            <div class="vana-kpi is-info">
              <span class="vana-kpi-label">Generated / Derived</span>
              <span class="vana-kpi-val">${clocks.generated.length}</span>
              <span class="vana-kpi-sub">Dividers &amp; PLLs</span>
            </div>
            <div class="vana-kpi ${clocks.unconstrained.length > 0 ? 'is-warn' : 'is-ok'}">
              <span class="vana-kpi-label">Unconstrained Clocks</span>
              <span class="vana-kpi-val">${clocks.unconstrained.length}</span>
              <span class="vana-kpi-sub">${clocks.unconstrained.length > 0 ? 'Add create_clock' : 'All roots timed'}</span>
            </div>
            <div class="vana-kpi">
              <span class="vana-kpi-label">BUFG Used</span>
              <span class="vana-kpi-val">${metrics.utilization.bufg} / 32</span>
              <span class="vana-kpi-sub">Total FFs: ${metrics.utilization.ff.toLocaleString()}</span>
            </div>
          </div>

          <div class="vana-clk-tree">
            ${renderGroup('Primary Clocks', 'vana-badge-ok', clocks.primary, 'No constrained primary clocks found. Open Constraints Wizard to add create_clock.')}
            ${renderGroup('Generated / Derived Clocks', 'vana-badge-info', clocks.generated, 'No derived or divided clock domains detected in this design.')}
            ${renderGroup('Unconstrained Clocks', clocks.unconstrained.length > 0 ? 'vana-badge-warn' : 'vana-badge-neutral', clocks.unconstrained, 'No unconstrained top-level clock ports detected.')}
          </div>
        </div>
      </div>
    `;

    mountEl.querySelectorAll('[data-clk-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.closest('[data-clk-group]')?.classList.toggle('is-collapsed');
      });
    });
    mountEl.querySelector('[data-act="open-wizard"]')?.addEventListener('click', () => ctx.onOpenConstraintsWizard?.());
    mountEl.querySelector('[data-act="edit-timing"]')?.addEventListener('click', () => ctx.onOpenTimingEditor?.());
    return;
  }

  /* ---- 3. REPORT CLOCK INTERACTION MATRIX ---- */
  if (normalizedKind === 'clock-interaction') {
    const model = buildClockInteractionModel(ctx, metrics, clocks);
    let selSrc = model.clocks[0]?.name || '';
    let selDst = model.clocks[0]?.name || '';

    const paintMatrix = () => {
      const colHeaders = model.clocks.map((c) => `<th>${escapeHtml(c.name)}</th>`).join('');
      const bodyRows = model.clocks
        .map((src) => {
          const cells = model.clocks
            .map((dst) => {
              const info = model.matrix[src.name][dst.name];
              const cls =
                info.status === 'safe'
                  ? 'is-safe'
                  : info.status === 'unsafe'
                    ? 'is-unsafe'
                    : info.status === 'false-path'
                      ? 'is-false-path'
                      : 'is-no-common';
              const activeCls = src.name === selSrc && dst.name === selDst ? 'is-selected' : '';
              const topText =
                info.slackNs !== null && info.slackNs !== undefined
                  ? `${info.slackNs >= 0 ? '+' : ''}${fmtNum(info.slackNs, 2)} ns`
                  : info.status === 'false-path'
                    ? 'Ignored'
                    : 'Async';
              return `
                <td>
                  <button type="button" class="vci-cell-btn ${cls} ${activeCls}" data-vci-src="${escapeHtml(src.name)}" data-vci-dst="${escapeHtml(dst.name)}">
                    <span>${escapeHtml(topText)}</span>
                    <span class="vci-cell-sub">${escapeHtml(info.label)}</span>
                  </button>
                </td>
              `;
            })
            .join('');
          return `<tr><th class="vci-row-hdr">${escapeHtml(src.name)}</th>${cells}</tr>`;
        })
        .join('');

      const activeInfo = model.matrix[selSrc]?.[selDst] || null;
      const badgeCls =
        activeInfo?.status === 'safe'
          ? 'vana-badge-ok'
          : activeInfo?.status === 'unsafe'
            ? 'vana-badge-err'
            : activeInfo?.status === 'false-path'
              ? 'vana-badge-crit'
              : 'vana-badge-info';

      mountEl.innerHTML = `
        <div class="vana-root">
          ${renderHeader(
            'Report Clock Interaction',
            `
              <button type="button" class="vana-btn" data-act="open-wizard">Constraints Wizard</button>
              <button type="button" class="vana-btn vana-btn-primary" data-act="edit-timing">Edit Timing Constraints</button>
            `
          )}
          <div class="vana-scroll">
            <div class="vci-legend">
              <span style="font-weight:700;color:var(--vda-text-sec);">Vivado Legend:</span>
              <span class="vci-legend-item"><span class="vci-swatch is-safe"></span>Timed (Safe)</span>
              <span class="vci-legend-item"><span class="vci-swatch is-unsafe"></span>Timed (Unsafe / CDC)</span>
              <span class="vci-legend-item"><span class="vci-swatch is-false-path"></span>User Ignored (False Path)</span>
              <span class="vci-legend-item"><span class="vci-swatch is-no-common"></span>No Common Clock</span>
            </div>

            <div class="vci-matrix-wrap">
              <table class="vci-matrix">
                <thead>
                  <tr>
                    <th class="vci-corner">Source Clock \\ Destination Clock</th>
                    ${colHeaders}
                  </tr>
                </thead>
                <tbody>${bodyRows}</tbody>
              </table>
            </div>

            ${
              activeInfo
                ? `
                  <div class="vci-detail-card">
                    <div class="vana-section-hdr">
                      <h3 class="vana-section-title">Inter-Clock Path Inspector: <code>${escapeHtml(activeInfo.src)}</code> &rarr; <code>${escapeHtml(activeInfo.dst)}</code></h3>
                      <span class="vana-badge ${badgeCls}">${escapeHtml(activeInfo.label)}</span>
                    </div>
                    <div class="vci-detail-grid">
                      <div class="vci-detail-kv">
                        <span class="vci-detail-k">Path Slack (WNS)</span>
                        <span class="vci-detail-v">${activeInfo.slackNs !== null ? `${activeInfo.slackNs >= 0 ? '+' : ''}${fmtNum(activeInfo.slackNs, 3)} ns` : 'N/A (Untimed)'}</span>
                      </div>
                      <div class="vci-detail-kv">
                        <span class="vci-detail-k">Path Requirement</span>
                        <span class="vci-detail-v">${activeInfo.requirementNs !== null ? `${fmtNum(activeInfo.requirementNs, 3)} ns` : 'None'}</span>
                      </div>
                      <div class="vci-detail-kv">
                        <span class="vci-detail-k">Inter-Clock Endpoints</span>
                        <span class="vci-detail-v">${activeInfo.endpoints}</span>
                      </div>
                      <div class="vci-detail-kv">
                        <span class="vci-detail-k">Common Primary Clock</span>
                        <span class="vci-detail-v">${escapeHtml(activeInfo.commonPrimary)}</span>
                      </div>
                    </div>
                    <div style="font-size:11.5px;color:var(--vda-text-sec);">
                      <strong>Constraint / Analysis Note:</strong> <code>${escapeHtml(activeInfo.constraint)}</code>
                    </div>
                  </div>
                `
                : ''
            }
          </div>
        </div>
      `;

      mountEl.querySelectorAll('[data-vci-src]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selSrc = btn.getAttribute('data-vci-src') || selSrc;
          selDst = btn.getAttribute('data-vci-dst') || selDst;
          paintMatrix();
        });
      });
      mountEl.querySelector('[data-act="open-wizard"]')?.addEventListener('click', () => ctx.onOpenConstraintsWizard?.());
      mountEl.querySelector('[data-act="edit-timing"]')?.addEventListener('click', () => ctx.onOpenTimingEditor?.());
    };

    paintMatrix();
    return;
  }

  /* ---- 4. REPORT METHODOLOGY ---- */
  if (normalizedKind === 'methodology') {
    const allChecks = buildMethodologyChecks(ctx, metrics, clocks);
    let sevFilter = 'ALL';

    const paintMeth = () => {
      const filtered =
        sevFilter === 'ALL'
          ? allChecks
          : allChecks.filter((c) => String(c.severity || 'INFO').toUpperCase() === sevFilter);

      const critCnt = allChecks.filter((c) => String(c.severity).toUpperCase() === 'CRITICAL WARNING').length;
      const warnCnt = allChecks.filter((c) => String(c.severity).toUpperCase() === 'WARNING').length;
      const infoCnt = allChecks.filter((c) => String(c.severity).toUpperCase() === 'INFO').length;

      const rows = filtered
        .map((item, idx) => {
          const sev = String(item.severity || 'INFO').toUpperCase();
          const bCls =
            sev === 'CRITICAL WARNING' || sev === 'ERROR'
              ? 'vana-badge-crit'
              : sev === 'WARNING'
                ? 'vana-badge-warn'
                : 'vana-badge-info';
          return `
            <tr>
              <td class="vana-mono"><strong>${escapeHtml(item.id || 'METH-1')}</strong></td>
              <td><span class="vana-badge ${bCls}">${escapeHtml(sev)}</span></td>
              <td>${escapeHtml(item.description || item.message || '')}</td>
              <td class="vana-mono">${escapeHtml(item.objects || metrics.topModule)}</td>
              <td>
                <button type="button" class="vana-btn vana-btn-sm" data-meth-fix="${idx}">${escapeHtml(item.fixLabel || 'Constraints Wizard')}</button>
              </td>
            </tr>
          `;
        })
        .join('');

      mountEl.innerHTML = `
        <div class="vana-root">
          ${renderHeader(
            'Report Methodology',
            `
              <button type="button" class="vana-btn vana-btn-primary" data-act="open-wizard">Constraints Wizard</button>
              <button type="button" class="vana-btn" data-act="edit-timing">Timing Constraints Editor</button>
            `
          )}
          <div class="vana-scroll">
            <div class="vana-kpi-grid">
              <div class="vana-kpi">
                <span class="vana-kpi-label">Total Findings</span>
                <span class="vana-kpi-val">${allChecks.length}</span>
              </div>
              <div class="vana-kpi ${critCnt > 0 ? 'is-err' : 'is-ok'}">
                <span class="vana-kpi-label">Critical Warnings</span>
                <span class="vana-kpi-val">${critCnt}</span>
              </div>
              <div class="vana-kpi ${warnCnt > 0 ? 'is-warn' : 'is-ok'}">
                <span class="vana-kpi-label">Warnings</span>
                <span class="vana-kpi-val">${warnCnt}</span>
              </div>
              <div class="vana-kpi is-info">
                <span class="vana-kpi-label">Advisories / Info</span>
                <span class="vana-kpi-val">${infoCnt}</span>
              </div>
            </div>

            <div class="vana-filter-bar">
              ${['ALL', 'CRITICAL WARNING', 'WARNING', 'INFO']
                .map((f) => `<button type="button" class="vana-chip ${sevFilter === f ? 'is-active' : ''}" data-meth-sev="${f}">${f === 'ALL' ? 'All' : f}</button>`)
                .join('')}
            </div>

            <div class="vana-table-wrap">
              <table class="vana-table">
                <thead>
                  <tr>
                    <th style="width:120px;">Rule ID</th>
                    <th style="width:140px;">Severity</th>
                    <th>Description</th>
                    <th>Affected Objects</th>
                    <th style="width:145px;">Quick Fix</th>
                  </tr>
                </thead>
                <tbody>${rows || '<tr><td colspan="5" style="padding:18px;text-align:center;color:var(--vda-text-muted);">No methodology items match this filter.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      mountEl.querySelectorAll('[data-meth-sev]').forEach((b) => {
        b.addEventListener('click', () => {
          sevFilter = b.getAttribute('data-meth-sev') || 'ALL';
          paintMeth();
        });
      });
      mountEl.querySelector('[data-act="open-wizard"]')?.addEventListener('click', () => ctx.onOpenConstraintsWizard?.());
      mountEl.querySelector('[data-act="edit-timing"]')?.addEventListener('click', () => ctx.onOpenTimingEditor?.());
      mountEl.querySelectorAll('[data-meth-fix]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = filtered[Number(b.getAttribute('data-meth-fix'))];
          if (!item) return;
          if (item.fixAction === 'timing') ctx.onOpenTimingEditor?.();
          else if (item.fixAction === 'jump' && item.file) ctx.onJumpToFile?.(item.file, item.line || 1);
          else ctx.onOpenConstraintsWizard?.();
        });
      });
    };

    paintMeth();
    return;
  }

  /* ---- 5. REPORT DRC ---- */
  if (normalizedKind === 'drc') {
    const drcItems = metrics.drc || [];
    let sevFilter = 'ALL';

    const paintDrc = () => {
      const blockingCount = drcItems.filter((d) => classifyDrcStageImpact(d).label === 'Bitstream Blocking').length;
      const warnCount = drcItems.filter((d) => classifyDrcStageImpact(d).label === 'Implementation Warning').length;
      const infoCount = drcItems.filter((d) => classifyDrcStageImpact(d).label === 'Advisory').length;
      const hasPinErrors = drcItems.some((d) => classifyDrcStageImpact(d).isPinError);

      const filtered =
        sevFilter === 'ALL'
          ? drcItems
          : drcItems.filter((d) => String(d.severity || 'WARNING').toUpperCase() === sevFilter);

      const rows = filtered
        .map((item, idx) => {
          const sev = String(item.severity || 'WARNING').toUpperCase();
          const impact = classifyDrcStageImpact(item);
          const ports = extractProblemPortsFromDrc(item);
          const sevCls =
            sev === 'ERROR'
              ? 'vana-badge-err'
              : sev === 'CRITICAL WARNING'
                ? 'vana-badge-crit'
                : sev === 'WARNING'
                  ? 'vana-badge-warn'
                  : 'vana-badge-info';

          const portsHtml = ports.length
            ? `<div class="vana-port-chips">${ports.slice(0, 8).map((p) => `<span class="vana-port-chip">${escapeHtml(p)}</span>`).join('')}${ports.length > 8 ? `<span class="vana-port-chip">+${ports.length - 8}</span>` : ''}</div>`
            : item.file
              ? `<button type="button" class="vana-link-btn" data-drc-jump="${idx}">${escapeHtml(item.file)}:${item.line || 1}</button>`
              : '<span style="color:var(--vda-text-muted);">--</span>';

          return `
            <tr>
              <td class="vana-mono"><strong>${escapeHtml(item.id || item.code || 'DRC-1')}</strong></td>
              <td><span class="vana-badge ${sevCls}">${escapeHtml(sev)}</span></td>
              <td><span class="vana-badge ${impact.badgeClass}">${escapeHtml(impact.label)}</span></td>
              <td>${escapeHtml(item.message || '')}</td>
              <td>${portsHtml}</td>
            </tr>
          `;
        })
        .join('');

      mountEl.innerHTML = `
        <div class="vana-root">
          ${renderHeader(
            'Report DRC (Design Rule Check)',
            `
              ${hasPinErrors ? '<button type="button" class="vana-btn vana-btn-primary" data-act="auto-pins">Auto-Assign Basys 3 Pins</button>' : ''}
              <button type="button" class="vana-btn" data-act="open-wizard">Constraints Wizard</button>
            `
          )}
          <div class="vana-scroll">
            <div class="vana-kpi-grid">
              <div class="vana-kpi ${blockingCount > 0 ? 'is-err' : 'is-ok'}">
                <span class="vana-kpi-label">Bitstream-Blocking Errors</span>
                <span class="vana-kpi-val">${blockingCount}</span>
                <span class="vana-kpi-sub">${blockingCount > 0 ? 'Blocks write_bitstream' : 'Ready for Bitstream'}</span>
              </div>
              <div class="vana-kpi ${warnCount > 0 ? 'is-warn' : 'is-ok'}">
                <span class="vana-kpi-label">Implementation Warnings</span>
                <span class="vana-kpi-val">${warnCount}</span>
                <span class="vana-kpi-sub">Allows route_design</span>
              </div>
              <div class="vana-kpi is-info">
                <span class="vana-kpi-label">Advisories / Info</span>
                <span class="vana-kpi-val">${infoCount}</span>
                <span class="vana-kpi-sub">Methodology hints</span>
              </div>
              <div class="vana-kpi">
                <span class="vana-kpi-label">Total Rules Triggered</span>
                <span class="vana-kpi-val">${drcItems.length}</span>
                <span class="vana-kpi-sub">Target: ${BASYS3_PART.part}</span>
              </div>
            </div>

            ${
              drcItems.length === 0
                ? `<div class="vana-notice is-ok">0 DRC violations detected. All I/O ports have valid Digilent Basys 3 PACKAGE_PIN and LVCMOS33 assignments.</div>`
                : `
                  <div class="vana-filter-bar">
                    ${['ALL', 'ERROR', 'CRITICAL WARNING', 'WARNING', 'INFO']
                      .map((f) => `<button type="button" class="vana-chip ${sevFilter === f ? 'is-active' : ''}" data-drc-sev="${f}">${f === 'ALL' ? 'All' : f}</button>`)
                      .join('')}
                  </div>
                  <div class="vana-table-wrap">
                    <table class="vana-table">
                      <thead>
                        <tr>
                          <th style="width:125px;">ID</th>
                          <th style="width:130px;">Severity</th>
                          <th style="width:155px;">Stage Impact</th>
                          <th>Message</th>
                          <th style="width:210px;">Problem Ports</th>
                        </tr>
                      </thead>
                      <tbody>${rows || '<tr><td colspan="5" style="padding:18px;text-align:center;color:var(--vda-text-muted);">No DRC entries match this severity filter.</td></tr>'}</tbody>
                    </table>
                  </div>
                `
            }
          </div>
        </div>
      `;

      mountEl.querySelector('[data-act="auto-pins"]')?.addEventListener('click', () => ctx.onAutoAssignPins?.());
      mountEl.querySelector('[data-act="open-wizard"]')?.addEventListener('click', () => ctx.onOpenConstraintsWizard?.());
      mountEl.querySelectorAll('[data-drc-sev]').forEach((b) => {
        b.addEventListener('click', () => {
          sevFilter = b.getAttribute('data-drc-sev') || 'ALL';
          paintDrc();
        });
      });
      mountEl.querySelectorAll('[data-drc-jump]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = filtered[Number(b.getAttribute('data-drc-jump'))];
          if (item?.file) ctx.onJumpToFile?.(item.file, item.line || 1);
        });
      });
    };

    paintDrc();
    return;
  }

  /* ---- 6. REPORT UTILIZATION ---- */
  if (normalizedKind === 'utilization') {
    const u = metrics.utilization;
    const siteRows = [
      ['Slice LUTs (LUT1..LUT6)', u.lut, BASYS3_PART.maxLut],
      ['Slice Registers (Flip-Flops)', u.ff, BASYS3_PART.maxFf],
      ['Occupied Slices', u.slices, BASYS3_PART.maxSlices],
      ['CARRY4 Fast Carry Chains', u.carry4, 8150],
      ['F7 / F8 Muxes (MUXF7 + MUXF8)', u.muxf7 + u.muxf8, 32600],
      ['Block RAM Tile (RAMB36/18 eq.)', u.bram, BASYS3_PART.maxBram],
      ['DSP48E1 Slices', u.dsp, BASYS3_PART.maxDsp],
      ['Bonded IOB (LVCMOS33)', u.iob, BASYS3_PART.maxIo],
      ['BUFGCTRL Global Clock Buffers', u.bufg, 32],
    ];

    const siteHtml = siteRows
      .map(([name, used, avail]) => {
        const pct = avail > 0 ? (used / avail) * 100 : 0;
        const barCls = pct > 85 ? 'is-err' : pct > 65 ? 'is-warn' : 'is-ok';
        return `
          <tr>
            <td><strong>${escapeHtml(name)}</strong></td>
            <td class="vana-num">${used.toLocaleString()}</td>
            <td class="vana-num" style="color:var(--vda-text-sec);">${avail.toLocaleString()}</td>
            <td>
              <div class="vana-bar-cell">
                <span class="vana-bar-track"><span class="vana-bar-fill ${barCls}" style="width:${Math.min(100, pct).toFixed(1)}%;"></span></span>
                <span class="vana-mono" style="min-width:52px;text-align:right;">${pct.toFixed(2)}%</span>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    const modRows = buildModuleUtilizationRows(ctx, u);
    const totalModCells = Math.max(1, modRows.reduce((s, r) => s + (r.totalCells || 0), 0));
    const modHtml = modRows
      .map((r) => {
        const share = ((r.totalCells || 0) / totalModCells) * 100;
        return `
          <tr>
            <td class="vana-mono"><strong>${escapeHtml(r.module)}</strong></td>
            <td class="vana-num">${(r.luts || 0).toLocaleString()}</td>
            <td class="vana-num">${(r.ffs || 0).toLocaleString()}</td>
            <td class="vana-num">${(r.carry4 || 0).toLocaleString()}</td>
            <td class="vana-num">${(r.bram || 0).toLocaleString()}</td>
            <td class="vana-num">${(r.dsp || 0).toLocaleString()}</td>
            <td class="vana-num">${(r.totalCells || 0).toLocaleString()}</td>
            <td class="vana-num">${share.toFixed(1)}%</td>
          </tr>
        `;
      })
      .join('');

    mountEl.innerHTML = `
      <div class="vana-root">
        ${renderHeader('Report Utilization')}
        <div class="vana-scroll">
          <div class="vana-kpi-grid">
            <div class="vana-kpi is-info">
              <span class="vana-kpi-label">Slice LUTs</span>
              <span class="vana-kpi-val">${u.lut.toLocaleString()}</span>
              <span class="vana-kpi-sub">${((u.lut / BASYS3_PART.maxLut) * 100).toFixed(2)}% of 20,800</span>
            </div>
            <div class="vana-kpi is-info">
              <span class="vana-kpi-label">Slice Registers</span>
              <span class="vana-kpi-val">${u.ff.toLocaleString()}</span>
              <span class="vana-kpi-sub">${((u.ff / BASYS3_PART.maxFf) * 100).toFixed(2)}% of 41,600</span>
            </div>
            <div class="vana-kpi">
              <span class="vana-kpi-label">Block RAM</span>
              <span class="vana-kpi-val">${u.bram} / ${BASYS3_PART.maxBram}</span>
              <span class="vana-kpi-sub">${((u.bram / BASYS3_PART.maxBram) * 100).toFixed(1)}% utilized</span>
            </div>
            <div class="vana-kpi">
              <span class="vana-kpi-label">DSP48E1</span>
              <span class="vana-kpi-val">${u.dsp} / ${BASYS3_PART.maxDsp}</span>
              <span class="vana-kpi-sub">${((u.dsp / BASYS3_PART.maxDsp) * 100).toFixed(1)}% utilized</span>
            </div>
            <div class="vana-kpi">
              <span class="vana-kpi-label">Bonded IOB</span>
              <span class="vana-kpi-val">${u.iob} / ${BASYS3_PART.maxIo}</span>
              <span class="vana-kpi-sub">${((u.iob / BASYS3_PART.maxIo) * 100).toFixed(1)}% utilized</span>
            </div>
          </div>

          <section class="vana-section">
            <div class="vana-section-hdr">
              <h3 class="vana-section-title">Artix-7 Device Resource Summary (${BASYS3_PART.part})</h3>
            </div>
            <div class="vana-table-wrap">
              <table class="vana-table">
                <thead>
                  <tr>
                    <th>Site Type</th>
                    <th style="text-align:right;">Used</th>
                    <th style="text-align:right;">Available</th>
                    <th style="width:260px;">Util %</th>
                  </tr>
                </thead>
                <tbody>${siteHtml}</tbody>
              </table>
            </div>
          </section>

          <section class="vana-section">
            <div class="vana-section-hdr">
              <h3 class="vana-section-title">Hierarchical Per-Module Breakdown</h3>
            </div>
            <div class="vana-table-wrap">
              <table class="vana-table">
                <thead>
                  <tr>
                    <th>Module / Instance</th>
                    <th style="text-align:right;">LUTs</th>
                    <th style="text-align:right;">FFs</th>
                    <th style="text-align:right;">CARRY4</th>
                    <th style="text-align:right;">BRAM</th>
                    <th style="text-align:right;">DSP48E1</th>
                    <th style="text-align:right;">Total Cells</th>
                    <th style="text-align:right;">Share</th>
                  </tr>
                </thead>
                <tbody>${modHtml}</tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    `;
    return;
  }

  /* ---- 7. REPORT POWER ---- */
  const p = metrics.power;
  const dynPct = p.totalW > 0 ? (p.dynamicW / p.totalW) * 100 : 0;
  const statPct = Math.max(0, 100 - dynPct);
  const breakdown = [
    { label: 'Clocks', watts: p.clocksW, cls: 'is-clocks' },
    { label: 'Slice Logic', watts: p.logicW, cls: 'is-logic' },
    { label: 'Signals', watts: p.signalsW, cls: 'is-signals' },
    { label: 'I/O', watts: p.ioW, cls: 'is-io' },
    { label: 'BRAM', watts: p.bramW, cls: 'is-bram' },
    { label: 'DSP', watts: p.dspW, cls: 'is-dsp' },
  ];
  const maxSubW = Math.max(0.001, ...breakdown.map((b) => b.watts));

  const powerBarsHtml = breakdown
    .map((b) => {
      const shareOfDyn = p.dynamicW > 0 ? (b.watts / p.dynamicW) * 100 : 0;
      const barW = Math.min(100, (b.watts / maxSubW) * 100);
      return `
        <div class="vana-power-row">
          <strong>${escapeHtml(b.label)}</strong>
          <div class="vana-bar-track"><div class="vana-bar-fill ${b.cls}" style="width:${barW.toFixed(1)}%;"></div></div>
          <span class="vana-num">${b.watts.toFixed(4)} W</span>
          <span class="vana-num vana-power-pct" style="color:var(--vda-text-sec);">${shareOfDyn.toFixed(1)}%</span>
        </div>
      `;
    })
    .join('');

  mountEl.innerHTML = `
    <div class="vana-root">
      ${renderHeader('Report Power')}
      <div class="vana-scroll">
        <div class="vana-kpi-grid">
          <div class="vana-kpi is-ok">
            <span class="vana-kpi-label">Total On-Chip Power</span>
            <span class="vana-kpi-val">${p.totalW.toFixed(3)} W</span>
            <span class="vana-kpi-sub">Artix-7 xc7a35t</span>
          </div>
          <div class="vana-kpi is-info">
            <span class="vana-kpi-label">Dynamic Power</span>
            <span class="vana-kpi-val">${p.dynamicW.toFixed(3)} W</span>
            <span class="vana-kpi-sub">${dynPct.toFixed(1)}% of total</span>
          </div>
          <div class="vana-kpi">
            <span class="vana-kpi-label">Device Static</span>
            <span class="vana-kpi-val">${p.staticW.toFixed(3)} W</span>
            <span class="vana-kpi-sub">${statPct.toFixed(1)}% of total</span>
          </div>
          <div class="vana-kpi ${p.junctionTempC < 75 ? 'is-ok' : 'is-warn'}">
            <span class="vana-kpi-label">Junction Temperature</span>
            <span class="vana-kpi-val">${p.junctionTempC.toFixed(1)} &deg;C</span>
            <span class="vana-kpi-sub">Ambient: 25.0 &deg;C</span>
          </div>
          <div class="vana-kpi is-ok">
            <span class="vana-kpi-label">Thermal Margin</span>
            <span class="vana-kpi-val">${p.thermalMarginC.toFixed(1)} &deg;C</span>
            <span class="vana-kpi-sub">Max Tj: 85.0 &deg;C</span>
          </div>
          <div class="vana-kpi">
            <span class="vana-kpi-label">Confidence Level</span>
            <span class="vana-kpi-val" style="font-size:13px;">${escapeHtml(p.confidence)}</span>
            <span class="vana-kpi-sub">Effective &theta;JA: 4.8 &deg;C/W</span>
          </div>
        </div>

        <section class="vana-section">
          <div class="vana-section-hdr">
            <h3 class="vana-section-title">Dynamic vs Device Static Share</h3>
            <span class="vana-section-sub">Dynamic ${p.dynamicW.toFixed(3)} W (${dynPct.toFixed(1)}%) &middot; Static ${p.staticW.toFixed(3)} W (${statPct.toFixed(1)}%)</span>
          </div>
          <div class="vana-stacked-bar">
            <div style="width:${dynPct.toFixed(1)}%;background:#2563eb;" title="Dynamic Power: ${p.dynamicW.toFixed(3)} W"></div>
            <div style="width:${statPct.toFixed(1)}%;background:#64748b;" title="Device Static Power: ${p.staticW.toFixed(3)} W"></div>
          </div>
        </section>

        <section class="vana-section">
          <div class="vana-section-hdr">
            <h3 class="vana-section-title">Dynamic Power Breakdown by Resource</h3>
            <span class="vana-section-sub">Share shown as % of Dynamic Power</span>
          </div>
          <div class="vana-power-rows">
            ${powerBarsHtml}
          </div>
        </section>
      </div>
    </div>
  `;
}

/* ============================================================================
 * 5. VIVADO 2025.2 BOTTOM DOCK TIMING WINDOW (report_timing_summary)
 * ============================================================================ */

function ensureVivadoTimingDockStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('vtd-vivado-timing-dock-styles')) return;
  const style = document.createElement('style');
  style.id = 'vtd-vivado-timing-dock-styles';
  style.textContent = `
    .vtd-root {
      --vtd-bg: var(--vda-bg, #ffffff);
      --vtd-surface: var(--vda-surface, #f8fafc);
      --vtd-surface-alt: var(--vda-surface-alt, #f1f5f9);
      --vtd-border: var(--vda-border, #d4dae3);
      --vtd-border-soft: #e5e9f0;
      --vtd-text: var(--vda-text, #1e293b);
      --vtd-text-sec: var(--vda-text-sec, #475569);
      --vtd-text-muted: var(--vda-text-muted, #64748b);
      --vtd-link: #1d4ed8;
      --vtd-link-hover: #1e40af;
      --vtd-ok: #15803d;
      --vtd-fail: #dc2626;
      --vtd-warn: #b45309;
      --vtd-active-bg: #dbeafe;
      --vtd-active-text: #1e3a8a;
      --vtd-hover-bg: #eef2f7;
      --vtd-tab-bg: #e9eef5;
      --vtd-tab-active-bg: #ffffff;
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      min-height: 220px;
      background: var(--vtd-bg);
      color: var(--vtd-text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      overflow: hidden;
    }
    [data-theme="dark"] .vtd-root,
    [data-theme="dark"] .vtd-dts-card {
      --vtd-bg: #151922;
      --vtd-surface: #1b2130;
      --vtd-surface-alt: #22293a;
      --vtd-border: #334155;
      --vtd-border-soft: #293445;
      --vtd-text: #e2e8f0;
      --vtd-text-sec: #cbd5e1;
      --vtd-text-muted: #94a3b8;
      --vtd-link: #60a5fa;
      --vtd-link-hover: #93c5fd;
      --vtd-ok: #4ade80;
      --vtd-fail: #f87171;
      --vtd-warn: #fbbf24;
      --vtd-active-bg: #1e3a5f;
      --vtd-active-text: #eff6ff;
      --vtd-hover-bg: #243044;
      --vtd-tab-bg: #11151d;
      --vtd-tab-active-bg: #1e2636;
    }

    /* Shared 3-column Vivado Design Timing Summary card */
    .vtd-dts-card {
      background: var(--vtd-bg, #ffffff);
      border: 1px solid var(--vtd-border, #d4dae3);
      border-radius: 4px;
      overflow: hidden;
    }
    .vtd-dts-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(190px, 1fr));
      border-bottom: 1px solid var(--vtd-border-soft, #e5e9f0);
    }
    @media (max-width: 780px) {
      .vtd-dts-grid { grid-template-columns: 1fr; }
    }
    .vtd-dts-col {
      padding: 10px 14px 12px;
      border-right: 1px solid var(--vtd-border-soft, #e5e9f0);
    }
    .vtd-dts-col:last-child { border-right: none; }
    .vtd-dts-col-hdr {
      font-size: 12px;
      font-weight: 700;
      color: var(--vtd-text, #1e293b);
      padding-bottom: 6px;
      margin-bottom: 6px;
      border-bottom: 1px solid var(--vtd-border-soft, #e5e9f0);
    }
    .vtd-dts-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      padding: 2.5px 0;
      font-size: 11.5px;
      color: var(--vtd-text-sec, #475569);
    }
    .vtd-dts-val {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-weight: 600;
      color: var(--vtd-text, #1e293b);
      white-space: nowrap;
    }
    .vtd-dts-val.is-link {
      color: var(--vtd-link, #1d4ed8);
    }
    .vtd-dts-val.is-clickable {
      background: none;
      border: none;
      padding: 0;
      cursor: pointer;
      text-decoration: underline;
      font: inherit;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-weight: 700;
    }
    .vtd-dts-val.is-clickable:hover {
      color: var(--vtd-link-hover, #1e40af);
    }
    .vtd-dts-val.is-fail {
      color: var(--vtd-fail, #dc2626);
      font-weight: 700;
    }
    .vtd-dts-val.is-muted {
      color: var(--vtd-text-muted, #64748b);
    }
    .vtd-dts-status {
      padding: 9px 14px;
      font-size: 12px;
      font-weight: 700;
      background: var(--vtd-surface, #f8fafc);
    }
    .vtd-dts-status.is-met { color: var(--vtd-text, #1e293b); }
    .vtd-dts-status.is-fail { color: var(--vtd-fail, #dc2626); }
    .vtd-dts-status.is-neutral { color: var(--vtd-text-sec, #475569); }

    /* Top Mini-Toolbar */
    .vtd-toolbar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      background: var(--vtd-surface);
      border-bottom: 1px solid var(--vtd-border);
      flex-shrink: 0;
      flex-wrap: wrap;
    }
    .vtd-search {
      height: 22px;
      width: 175px;
      padding: 0 7px;
      font-size: 11.5px;
      border: 1px solid var(--vtd-border);
      border-radius: 3px;
      background: var(--vtd-bg);
      color: var(--vtd-text);
      outline: none;
    }
    .vtd-search:focus { border-color: var(--vtd-link); }
    .vtd-tbtn {
      height: 22px;
      padding: 0 8px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--vtd-border);
      border-radius: 3px;
      background: var(--vtd-bg);
      color: var(--vtd-text);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }
    .vtd-tbtn:hover { background: var(--vtd-hover-bg); }
    .vtd-tbtn.is-primary {
      background: var(--vtd-link);
      color: #ffffff;
      border-color: var(--vtd-link);
    }
    .vtd-tbtn.is-primary:hover { filter: brightness(1.08); }
    .vtd-toolbar-spacer { flex: 1; }
    .vtd-info-badge {
      font-size: 11px;
      color: var(--vtd-text-muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      padding: 2px 7px;
      border-radius: 3px;
      background: var(--vtd-surface-alt);
      border: 1px solid var(--vtd-border-soft);
    }

    /* Split Body */
    .vtd-body {
      display: flex;
      flex: 1;
      min-height: 0;
      overflow: hidden;
    }
    .vtd-tree-pane {
      width: 236px;
      min-width: 185px;
      max-width: 320px;
      border-right: 1px solid var(--vtd-border);
      background: var(--vtd-surface);
      overflow-y: auto;
      padding: 4px 0;
      flex-shrink: 0;
    }
    .vtd-tree-row {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      cursor: pointer;
      user-select: none;
      color: var(--vtd-text);
      font-size: 11.5px;
      line-height: 1.4;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .vtd-tree-row:hover { background: var(--vtd-hover-bg); }
    .vtd-tree-row.is-active {
      background: var(--vtd-active-bg);
      color: var(--vtd-active-text);
      font-weight: 700;
    }
    .vtd-tree-arrow {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      font-size: 9px;
      color: var(--vtd-text-muted);
      flex-shrink: 0;
      border-radius: 2px;
    }
    .vtd-tree-arrow:hover { background: rgba(100,116,139,0.2); }
    .vtd-tree-label { overflow: hidden; text-overflow: ellipsis; }
    .vtd-tree-cnt {
      margin-left: auto;
      font-size: 10.5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color: var(--vtd-text-muted);
      padding-left: 6px;
    }
    .vtd-tree-cnt.is-warn { color: var(--vtd-warn); font-weight: 700; }
    .vtd-tree-cnt.is-fail { color: var(--vtd-fail); font-weight: 700; }

    /* Right Detail Pane */
    .vtd-detail-pane {
      flex: 1;
      min-width: 0;
      overflow: auto;
      padding: 12px 16px;
      background: var(--vtd-bg);
    }
    .vtd-detail-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--vtd-border-soft);
    }
    .vtd-detail-title {
      margin: 0;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--vtd-text);
    }
    .vtd-detail-sub {
      font-size: 11px;
      color: var(--vtd-text-muted);
    }
    .vtd-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
      border: 1px solid var(--vtd-border);
    }
    .vtd-table th {
      text-align: left;
      padding: 5px 8px;
      background: var(--vtd-surface-alt);
      color: var(--vtd-text-sec);
      font-weight: 700;
      border-bottom: 1px solid var(--vtd-border);
      white-space: nowrap;
    }
    .vtd-table td {
      padding: 4.5px 8px;
      border-bottom: 1px solid var(--vtd-border-soft);
      color: var(--vtd-text);
      vertical-align: middle;
    }
    .vtd-table tbody tr:hover { background: var(--vtd-hover-bg); }
    .vtd-table tbody tr.is-selected { background: var(--vtd-active-bg); }
    .vtd-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .vtd-num { text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .vtd-pill {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 3px;
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .vtd-pill.is-ok { background: rgba(21,128,61,0.14); color: var(--vtd-ok); }
    .vtd-pill.is-warn { background: rgba(180,83,9,0.14); color: var(--vtd-warn); }
    .vtd-pill.is-fail { background: rgba(220,38,38,0.15); color: var(--vtd-fail); }
    .vtd-pill.is-info { background: rgba(29,78,216,0.12); color: var(--vtd-link); }
    .vtd-empty {
      padding: 18px;
      text-align: center;
      color: var(--vtd-text-muted);
      border: 1px dashed var(--vtd-border);
      border-radius: 4px;
      background: var(--vtd-surface);
    }
    .vtd-hop-box {
      margin-top: 12px;
      border: 1px solid var(--vtd-border);
      border-radius: 4px;
      overflow: hidden;
    }
    .vtd-hop-hdr {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 5px 10px;
      background: var(--vtd-surface-alt);
      border-bottom: 1px solid var(--vtd-border);
      font-weight: 700;
      font-size: 11.5px;
    }

    /* Bottom Sub-Tabs Bar */
    .vtd-subtabs {
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 3px 6px 0;
      background: var(--vtd-tab-bg);
      border-top: 1px solid var(--vtd-border);
      flex-shrink: 0;
      overflow-x: auto;
    }
    .vtd-subtab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 600;
      color: var(--vtd-text-sec);
      background: transparent;
      border: 1px solid transparent;
      border-bottom: none;
      border-radius: 3px 3px 0 0;
      cursor: pointer;
      white-space: nowrap;
    }
    .vtd-subtab:hover { background: var(--vtd-hover-bg); }
    .vtd-subtab.is-active {
      background: var(--vtd-tab-active-bg);
      color: var(--vtd-text);
      border-color: var(--vtd-border);
    }
    .vtd-subtab-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      border-radius: 2px;
      font-size: 11px;
      line-height: 1;
      color: var(--vtd-text-muted);
      border: none;
      background: transparent;
      cursor: pointer;
      padding: 0;
    }
    .vtd-subtab-close:hover {
      background: rgba(220,38,38,0.16);
      color: var(--vtd-fail);
    }
  `;
  document.head.appendChild(style);
}

function buildVivadoTimingRptText(snapshot, metrics, clocks, methodologyChecks) {
  const t = metrics.timing;
  const fmtVal = (v, unit = 'ns') => {
    if (v === null || v === undefined) return 'NA';
    if (v === Infinity || v === -Infinity) return 'inf';
    return `${Number(v).toFixed(3)}${unit ? ' ' + unit : ''}`;
  };
  const lines = [
    'Copyright 1986-2025 AMD, Inc. All Rights Reserved.',
    '------------------------------------------------------------------------------------',
    `| Tool Version : Vivado v.2025.2 (WEBverilog.FPGA Artix-7 STA Engine)`,
    `| Date         : ${snapshot.createdAt || new Date().toLocaleString()}`,
    `| Command      : report_timing_summary -delay_type min_max -report_unconstrained -check_timing_verbose -max_paths 10 -name ${snapshot.id || 'timing_1'}`,
    `| Design       : ${metrics.topModule}`,
    `| Device       : ${BASYS3_PART.part}`,
    `| Design State : ${metrics.stage === 'impl' ? 'Routed' : 'Synthesized'}`,
    '------------------------------------------------------------------------------------',
    '',
    'Timing Summary Report',
    '',
    '------------------------------------------------------------------------------------------------',
    '| Design Timing Summary',
    '------------------------------------------------------------------------------------------------',
    `  Setup       : WNS=${fmtVal(t.wns)} | TNS=${fmtVal(t.tns)} | Failing=${t.setupFailingEndpoints ?? 'NA'} | Total=${t.setupTotalEndpoints ?? 'NA'}`,
    `  Hold        : WHS=${fmtVal(t.whs)} | THS=${fmtVal(t.ths)} | Failing=${t.holdFailingEndpoints ?? 'NA'} | Total=${t.holdTotalEndpoints ?? 'NA'}`,
    `  Pulse Width : WPWS=${fmtVal(t.wpws)} | TPWS=${fmtVal(t.tpws)} | Failing=${t.pulseWidthFailingEndpoints ?? 'NA'} | Total=${t.pulseWidthTotalEndpoints ?? 'NA'}`,
    '',
    `  ${t.timingStatusText}`,
    '',
    '------------------------------------------------------------------------------------------------',
    '| Clock Summary',
    '------------------------------------------------------------------------------------------------',
  ];
  const allClks = [...clocks.primary, ...clocks.generated];
  if (allClks.length === 0) {
    lines.push('  (No user-specified clocks)');
  } else {
    for (const c of allClks) {
      lines.push(`  ${c.name.padEnd(20)} Period=${fmtNum(c.periodNs, 3)} ns  Freq=${fmtNum(c.frequencyMhz, 3)} MHz  Source=${c.port || c.name}`);
    }
  }
  lines.push('');
  lines.push('------------------------------------------------------------------------------------------------');
  lines.push('| Check Timing');
  lines.push('------------------------------------------------------------------------------------------------');
  for (const ct of t.checkTiming || []) {
    lines.push(`  ${ct.label.padEnd(34)} ${String(ct.count).padStart(5)}   (${ct.severity})`);
  }
  lines.push('');
  lines.push('------------------------------------------------------------------------------------------------');
  lines.push(`| Methodology Summary (${methodologyChecks.length} findings)`);
  lines.push('------------------------------------------------------------------------------------------------');
  for (const m of methodologyChecks) {
    lines.push(`  [${m.id || 'METH'}] (${m.severity || 'INFO'}) ${m.description || m.message || ''}`);
  }
  lines.push('');
  return lines.join('\n');
}

export function renderVivadoTimingDockPanel(mountEl, options = {}) {
  if (!mountEl || typeof document === 'undefined') return null;
  ensureVivadoTimingDockStyles();

  const snapshots = Array.isArray(options.snapshots) ? options.snapshots : [];
  if (snapshots.length === 0) {
    mountEl.innerHTML = `
      <div class="vtd-root">
        <div class="vtd-toolbar">
          <button type="button" class="vtd-tbtn is-primary" data-vtd-act="rerun">Run Report Timing Summary</button>
          <span class="vtd-toolbar-spacer"></span>
          <span class="vtd-info-badge">${BASYS3_PART.part}</span>
        </div>
        <div class="vtd-detail-pane">
          <div class="vtd-empty">
            No timing summary results yet. Run <strong>Synthesis</strong>, <strong>Implementation</strong>, or click <strong>Run Report Timing Summary</strong>.
          </div>
        </div>
      </div>
    `;
    mountEl.querySelector('[data-vtd-act="rerun"]')?.addEventListener('click', () => options.onRerunTiming?.());
    return { destroy() {} };
  }

  let activeSnapId = options.activeSnapshotId || snapshots[snapshots.length - 1].id;
  if (!snapshots.some((s) => s.id === activeSnapId)) {
    activeSnapId = snapshots[snapshots.length - 1].id;
  }

  let selectedNodeId = 'design-timing-summary';
  let searchQuery = '';
  let selectedPathIdx = 0;
  const expandedNodes = new Set(['check-timing', 'intra-clock', 'unconstrained-paths']);

  const getActiveSnapshot = () => snapshots.find((s) => s.id === activeSnapId) || snapshots[0];

  const fmtSlack = (v) => {
    if (v === null || v === undefined) return 'NA';
    if (v === Infinity || v === -Infinity) return 'inf';
    return `${Number(v).toFixed(3)} ns`;
  };
  const fmtEp = (v) => (v === null || v === undefined ? 'NA' : String(v));
  const slackStyleClass = (v) => {
    if (v === null || v === undefined || !Number.isFinite(v)) return 'is-muted';
    return Number(v) < 0 ? 'is-fail' : 'is-link';
  };

  const render = () => {
    const snap = getActiveSnapshot();
    const ctx = {
      stage: snap.stage || (snap.implResult ? 'impl' : 'synth'),
      topModule: snap.topModule || snap.project?.topModule || snap.implResult?.topModule || snap.synthesisResult?.topModule || 'top',
      synthResult: snap.synthesisResult || snap.synthResult || null,
      implResult: snap.implResult || null,
      xdcText: snap.xdcText ?? '',
      parsedXdc: snap.parsedXdc || null,
    };
    const metrics = normalizeAnalysisMetrics(ctx);
    const clocks = discoverClockDomains(ctx);
    const methodologyChecks = buildMethodologyChecks(ctx, metrics, clocks);
    const clockInterModel = buildClockInteractionModel(ctx, metrics, clocks);
    const t = metrics.timing;

    const allDefinedClocks = [...clocks.primary, ...clocks.generated];
    const primaryClkName = clocks.primary[0]?.name || t.intraClockPaths[0]?.clock || '';
    if (primaryClkName) expandedNodes.add(`intra-clk:${primaryClkName}`);

    const checkTimingTotal = (t.checkTiming || []).reduce((sum, item) => sum + (item.count > 0 ? 1 : 0), 0);
    const checkTimingPinsTotal = (t.checkTiming || []).reduce((sum, item) => sum + (item.count || 0), 0);

    // Build Left Navigation Tree model
    const treeNodes = [
      { id: 'general-info', label: 'General Information', depth: 0 },
      { id: 'timer-settings', label: 'Timer Settings', depth: 0 },
      { id: 'design-timing-summary', label: 'Design Timing Summary', depth: 0 },
    ];
    if (allDefinedClocks.length > 0) {
      treeNodes.push({ id: 'clock-summary', label: `Clock Summary (${allDefinedClocks.length})`, depth: 0 });
    }
    treeNodes.push({
      id: 'methodology-summary',
      label: `Methodology Summary (${methodologyChecks.length})`,
      depth: 0,
      badge: methodologyChecks.some((m) => /CRITICAL|ERROR/i.test(m.severity || '')) ? 'fail' : '',
    });

    // Check Timing parent + children
    treeNodes.push({
      id: 'check-timing',
      label: `Check Timing (${checkTimingPinsTotal})`,
      depth: 0,
      hasChildren: true,
      badge: checkTimingTotal > 0 ? 'warn' : '',
    });
    if (expandedNodes.has('check-timing') || searchQuery) {
      for (const ct of t.checkTiming || []) {
        treeNodes.push({
          id: `check-timing:${ct.id}`,
          parentId: 'check-timing',
          label: `${ct.label} (${ct.count})`,
          depth: 1,
          badge: ct.count > 0 ? (ct.severity === 'HIGH' ? 'fail' : 'warn') : '',
        });
      }
    }

    // Intra-Clock Paths
    const intraClocks = t.hasClockConstraints
      ? (t.intraClockPaths.length > 0
          ? t.intraClockPaths
          : allDefinedClocks.map((c) => ({
              clock: c.name,
              periodNs: c.periodNs,
              frequencyMhz: c.frequencyMhz,
              wns: t.wns,
              tns: t.tns,
              whs: t.whs,
              ths: t.ths,
              wpws: t.wpws,
              tpws: t.tpws,
              endpoints: t.setupTotalEndpoints,
              failingEndpoints: t.setupFailingEndpoints,
              setupPaths: [],
            })))
      : [];

    treeNodes.push({
      id: 'intra-clock',
      label: 'Intra-Clock Paths',
      depth: 0,
      hasChildren: intraClocks.length > 0,
    });
    if ((expandedNodes.has('intra-clock') || searchQuery) && intraClocks.length > 0) {
      for (const ic of intraClocks) {
        const clkNodeId = `intra-clk:${ic.clock}`;
        treeNodes.push({
          id: clkNodeId,
          parentId: 'intra-clock',
          label: ic.clock,
          depth: 1,
          hasChildren: true,
        });
        if (expandedNodes.has(clkNodeId) || searchQuery) {
          treeNodes.push({ id: `intra-setup:${ic.clock}`, parentId: clkNodeId, label: `Setup (${fmtSlack(ic.wns ?? t.wns)})`, depth: 2 });
          treeNodes.push({ id: `intra-hold:${ic.clock}`, parentId: clkNodeId, label: `Hold (${fmtSlack(ic.whs ?? t.whs)})`, depth: 2 });
          treeNodes.push({ id: `intra-pw:${ic.clock}`, parentId: clkNodeId, label: `Pulse Width (${fmtSlack(ic.wpws ?? t.wpws)})`, depth: 2 });
        }
      }
    }

    treeNodes.push({ id: 'inter-clock', label: 'Inter-Clock Paths', depth: 0 });
    treeNodes.push({ id: 'other-path-groups', label: `Other Path Groups (${t.otherPathGroups.length})`, depth: 0 });
    treeNodes.push({ id: 'user-ignored-paths', label: `User Ignored Paths (${t.userIgnoredPaths.length})`, depth: 0 });

    treeNodes.push({
      id: 'unconstrained-paths',
      label: `Unconstrained Paths (${t.unconstrainedPaths.length})`,
      depth: 0,
      hasChildren: t.unconstrainedPaths.length > 0,
    });
    if ((expandedNodes.has('unconstrained-paths') || searchQuery) && t.unconstrainedPaths.length > 0) {
      treeNodes.push({
        id: 'unconstrained-none-to-none',
        parentId: 'unconstrained-paths',
        label: `NONE to NONE (${t.unconstrainedPaths.length})`,
        depth: 1,
      });
    }

    const q = searchQuery.trim().toLowerCase();
    const visibleTreeNodes = q
      ? treeNodes.filter((n) => n.label.toLowerCase().includes(q) || n.id === selectedNodeId)
      : treeNodes;

    // Helper: build paths list for a clock Setup / Hold / Pulse Width
    const buildClockPaths = (clkName, mode) => {
      const intra = intraClocks.find((ic) => ic.clock === clkName);
      if (mode === 'pw') {
        const period = intra?.periodNs || t.periodNs;
        const req = 0.5;
        const actual = Number((period / 2).toFixed(3));
        const slack = Number((actual - req).toFixed(3));
        return [
          {
            name: 'PW Path 1 (High Pulse Width)',
            slackNs: slack,
            levels: 0,
            source: `${clkName} (BUFGCTRL_X0Y0/O)`,
            destination: `${metrics.topModule} FDRE/C (High Pulse)`,
            sourceClock: clkName,
            destClock: clkName,
            delayNs: actual,
            logicDelayNs: req,
            routeDelayNs: 0,
            requirementNs: req,
            steps: [],
          },
          {
            name: 'PW Path 2 (Low Pulse Width)',
            slackNs: slack,
            levels: 0,
            source: `${clkName} (BUFGCTRL_X0Y0/O)`,
            destination: `${metrics.topModule} FDRE/C (Low Pulse)`,
            sourceClock: clkName,
            destClock: clkName,
            delayNs: actual,
            logicDelayNs: req,
            routeDelayNs: 0,
            requirementNs: req,
            steps: [],
          },
        ];
      }
      if (mode === 'hold') {
        const baseWhs = Number.isFinite(intra?.whs) ? intra.whs : (Number.isFinite(t.whs) ? t.whs : 0.197);
        const srcPaths = (intra?.setupPaths && intra.setupPaths.length > 0)
          ? intra.setupPaths
          : [{
              name: 'Path 1',
              source: t.criticalPath[0]?.name || `${metrics.topModule}/reg_a_reg/C`,
              destination: t.criticalPath[t.criticalPath.length - 1]?.name || `${metrics.topModule}/reg_b_reg/D`,
              sourceClock: clkName,
              destClock: clkName,
              levels: Math.max(0, t.logicLevels),
              delayNs: Number((baseWhs + 0.12).toFixed(3)),
              logicDelayNs: 0.141,
              routeDelayNs: Number(Math.max(0.08, baseWhs - 0.02).toFixed(3)),
              steps: t.criticalPath,
            }];
        return srcPaths.slice(0, 10).map((p, idx) => ({
          ...p,
          name: `Hold Path ${idx + 1}`,
          slackNs: Number((baseWhs + idx * 0.018).toFixed(3)),
          delayNs: Number((0.28 + idx * 0.02).toFixed(3)),
        }));
      }
      // Setup mode
      if (intra?.setupPaths && intra.setupPaths.length > 0) {
        return intra.setupPaths;
      }
      return [
        {
          name: 'Path 1',
          slackNs: Number.isFinite(intra?.wns) ? intra.wns : (Number.isFinite(t.wns) ? t.wns : 0),
          levels: t.logicLevels,
          source: t.criticalPath[0]?.name || `${metrics.topModule}/u_launch_reg/C`,
          destination: t.criticalPath[t.criticalPath.length - 1]?.name || `${metrics.topModule}/u_capture_reg/D`,
          sourceClock: clkName,
          destClock: clkName,
          delayNs: Number(t.dataPathNs.toFixed(3)),
          logicDelayNs: Number(t.logicDelayNs.toFixed(3)),
          routeDelayNs: Number(t.routeDelayNs.toFixed(3)),
          requirementNs: intra?.periodNs || t.periodNs,
          steps: t.criticalPath,
        },
      ];
    };

    // Build Right Detail Pane HTML + active path list for click delegation
    let detailHtml = '';
    let activePathsList = [];

    if (selectedNodeId === 'design-timing-summary') {
      const canJumpSetup = t.hasClockConstraints && Boolean(primaryClkName);
      const canJumpHold = t.hasClockConstraints && Boolean(primaryClkName);
      const canJumpPw = t.hasClockConstraints && Boolean(primaryClkName);
      const renderSlackVal = (val, jumpNode, enabled) => {
        const txt = fmtSlack(val);
        const cls = slackStyleClass(val);
        if (enabled && Number.isFinite(val)) {
          return `<button type="button" class="vtd-dts-val is-clickable ${cls}" data-vtd-jump="${escapeHtml(jumpNode)}">${escapeHtml(txt)}</button>`;
        }
        return `<span class="vtd-dts-val ${cls}">${escapeHtml(txt)}</span>`;
      };
      detailHtml = `
        <div class="vtd-detail-hdr">
          <h3 class="vtd-detail-title">Design Timing Summary</h3>
          <span class="vtd-detail-sub">${metrics.stage === 'impl' ? 'Post-Route (impl_1)' : 'Post-Synthesis (synth_1)'} &middot; ${BASYS3_PART.part}</span>
        </div>
        <div class="vtd-dts-card">
          <div class="vtd-dts-grid">
            <div class="vtd-dts-col">
              <div class="vtd-dts-col-hdr">Setup</div>
              <div class="vtd-dts-row"><span>Worst Negative Slack (WNS):</span>${renderSlackVal(t.wns, `intra-setup:${primaryClkName}`, canJumpSetup)}</div>
              <div class="vtd-dts-row"><span>Total Negative Slack (TNS):</span><span class="vtd-dts-val ${slackStyleClass(t.tns)}">${escapeHtml(fmtSlack(t.tns))}</span></div>
              <div class="vtd-dts-row"><span>Number of Failing Endpoints:</span><span class="vtd-dts-val ${t.setupFailingEndpoints > 0 ? 'is-fail' : ''}">${escapeHtml(fmtEp(t.setupFailingEndpoints))}</span></div>
              <div class="vtd-dts-row"><span>Total Number of Endpoints:</span><span class="vtd-dts-val">${escapeHtml(fmtEp(t.setupTotalEndpoints))}</span></div>
            </div>
            <div class="vtd-dts-col">
              <div class="vtd-dts-col-hdr">Hold</div>
              <div class="vtd-dts-row"><span>Worst Hold Slack (WHS):</span>${renderSlackVal(t.whs, `intra-hold:${primaryClkName}`, canJumpHold)}</div>
              <div class="vtd-dts-row"><span>Total Hold Slack (THS):</span><span class="vtd-dts-val ${slackStyleClass(t.ths)}">${escapeHtml(fmtSlack(t.ths))}</span></div>
              <div class="vtd-dts-row"><span>Number of Failing Endpoints:</span><span class="vtd-dts-val ${t.holdFailingEndpoints > 0 ? 'is-fail' : ''}">${escapeHtml(fmtEp(t.holdFailingEndpoints))}</span></div>
              <div class="vtd-dts-row"><span>Total Number of Endpoints:</span><span class="vtd-dts-val">${escapeHtml(fmtEp(t.holdTotalEndpoints))}</span></div>
            </div>
            <div class="vtd-dts-col">
              <div class="vtd-dts-col-hdr">Pulse Width</div>
              <div class="vtd-dts-row"><span>Worst Pulse Width Slack (WPWS):</span>${renderSlackVal(t.wpws, `intra-pw:${primaryClkName}`, canJumpPw)}</div>
              <div class="vtd-dts-row"><span>Total Pulse Width Negative Slack (TPWS):</span><span class="vtd-dts-val ${slackStyleClass(t.tpws)}">${escapeHtml(fmtSlack(t.tpws))}</span></div>
              <div class="vtd-dts-row"><span>Number of Failing Endpoints:</span><span class="vtd-dts-val ${t.pulseWidthFailingEndpoints > 0 ? 'is-fail' : ''}">${escapeHtml(fmtEp(t.pulseWidthFailingEndpoints))}</span></div>
              <div class="vtd-dts-row"><span>Total Number of Endpoints:</span><span class="vtd-dts-val">${escapeHtml(fmtEp(t.pulseWidthTotalEndpoints))}</span></div>
            </div>
          </div>
          <div class="vtd-dts-status ${!t.hasClockConstraints ? 'is-neutral' : t.met ? 'is-met' : 'is-fail'}">${escapeHtml(t.timingStatusText)}</div>
        </div>
      `;
    } else if (selectedNodeId === 'general-info') {
      const infoRows = [
        ['Design', metrics.topModule],
        ['Device', `${BASYS3_PART.part} (Artix-7 xc7a35t, Speed Grade -1)`],
        ['Design State', metrics.stage === 'impl' ? 'Routed (Implemented Design)' : 'Synthesized (Post-Synthesis Netlist)'],
        ['Report Name', snap.title || snap.id || 'Timing Summary'],
        ['Command', `report_timing_summary -delay_type min_max -report_unconstrained -check_timing_verbose -max_paths 10 -name ${snap.id || 'timing_1'}`],
        ['Timestamp', snap.createdAt || new Date().toLocaleString()],
        ['Clocks Defined', `${allDefinedClocks.length} (${clocks.primary.length} primary, ${clocks.generated.length} generated)`],
        ['Constraint Status', t.timingStatusText],
        ['Resources', `${metrics.utilization.lut} LUTs, ${metrics.utilization.ff} FFs, ${metrics.utilization.iob} IOBs, ${metrics.utilization.bufg} BUFGs`],
      ];
      detailHtml = `
        <div class="vtd-detail-hdr"><h3 class="vtd-detail-title">General Information</h3></div>
        <table class="vtd-table">
          <thead><tr><th style="width:200px;">Property</th><th>Value</th></tr></thead>
          <tbody>
            ${infoRows.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td class="vtd-mono">${escapeHtml(v)}</td></tr>`).join('')}
          </tbody>
        </table>
      `;
    } else if (selectedNodeId === 'timer-settings') {
      const settingRows = [
        ['Speed Grade', '-1 (Artix-7 Commercial, 0.95V - 1.05V)'],
        ['Analysis Type', 'single (Slow / Fast Process Corners)'],
        ['Delay Type', 'min_max (Setup & Hold)'],
        ['Interconnect Mode', metrics.stage === 'impl' ? 'actual (Post-Route Manhattan RC Delay)' : 'estimated (Post-Synthesis Wireload Model)'],
        ['Clock Pessimism Removal (CRPR)', 'Enabled'],
        ['Max Paths per Group', '10'],
        ['Report Unconstrained Paths', 'Yes'],
        ['Min Pulse Width Reference', '0.500 ns (Artix-7 -1 FDRE/FDCE DS181)'],
      ];
      detailHtml = `
        <div class="vtd-detail-hdr"><h3 class="vtd-detail-title">Timer Settings</h3></div>
        <table class="vtd-table">
          <thead><tr><th style="width:230px;">Setting</th><th>Value</th></tr></thead>
          <tbody>
            ${settingRows.map(([k, v]) => `<tr><td><strong>${escapeHtml(k)}</strong></td><td class="vtd-mono">${escapeHtml(v)}</td></tr>`).join('')}
          </tbody>
        </table>
      `;
    } else if (selectedNodeId === 'clock-summary') {
      detailHtml = `
        <div class="vtd-detail-hdr">
          <h3 class="vtd-detail-title">Clock Summary (${allDefinedClocks.length})</h3>
          <span class="vtd-detail-sub">Primary &amp; Generated Clocks</span>
        </div>
        ${
          allDefinedClocks.length === 0
            ? '<div class="vtd-empty">No user-specified clocks defined in XDC.</div>'
            : `
              <table class="vtd-table">
                <thead>
                  <tr>
                    <th>Clock</th>
                    <th>Waveform (ns)</th>
                    <th class="vtd-num">Period (ns)</th>
                    <th class="vtd-num">Frequency (MHz)</th>
                    <th>Sources / Pin</th>
                    <th>Attributes</th>
                  </tr>
                </thead>
                <tbody>
                  ${allDefinedClocks
                    .map((c) => {
                      const half = Number((c.periodNs / 2).toFixed(3));
                      return `
                        <tr>
                          <td class="vtd-mono"><strong>${escapeHtml(c.name)}</strong></td>
                          <td class="vtd-mono">{0.000 ${half.toFixed(3)}}</td>
                          <td class="vtd-num">${fmtNum(c.periodNs, 3)}</td>
                          <td class="vtd-num">${fmtNum(c.frequencyMhz, 3)}</td>
                          <td class="vtd-mono">${escapeHtml(c.port || c.name)} (${escapeHtml(c.pin || 'Internal')})</td>
                          <td><span class="vtd-pill ${c.constrained ? 'is-ok' : 'is-warn'}">${c.constrained ? 'Propagated' : 'Unconstrained'}</span></td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            `
        }
      `;
    } else if (selectedNodeId === 'methodology-summary') {
      detailHtml = `
        <div class="vtd-detail-hdr">
          <h3 class="vtd-detail-title">Methodology Summary (${methodologyChecks.length})</h3>
          <span class="vtd-detail-sub">Vivado Timing &amp; Clock Methodology Checks</span>
        </div>
        <table class="vtd-table">
          <thead>
            <tr>
              <th style="width:110px;">Rule</th>
              <th style="width:130px;">Severity</th>
              <th>Description</th>
              <th style="width:170px;">Objects</th>
            </tr>
          </thead>
          <tbody>
            ${methodologyChecks
              .map((m) => {
                const sev = String(m.severity || 'INFO').toUpperCase();
                const pCls = /CRITICAL|ERROR/.test(sev) ? 'is-fail' : /WARN/.test(sev) ? 'is-warn' : 'is-info';
                const objStr = Array.isArray(m.objects) ? m.objects.join(', ') : String(m.objects || metrics.topModule);
                return `
                  <tr>
                    <td class="vtd-mono"><strong>${escapeHtml(m.id || m.rule || 'METH')}</strong></td>
                    <td><span class="vtd-pill ${pCls}">${escapeHtml(sev)}</span></td>
                    <td>${escapeHtml(m.description || m.message || '')}</td>
                    <td class="vtd-mono">${escapeHtml(objStr)}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
    } else if (selectedNodeId === 'check-timing') {
      detailHtml = `
        <div class="vtd-detail-hdr">
          <h3 class="vtd-detail-title">Check Timing</h3>
          <span class="vtd-detail-sub">${checkTimingPinsTotal} total endpoint/pin alert(s) across ${checkTimingTotal} category(ies)</span>
        </div>
        <table class="vtd-table">
          <thead>
            <tr>
              <th>Check</th>
              <th class="vtd-num" style="width:80px;">Count</th>
              <th style="width:95px;">Severity</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${(t.checkTiming || [])
              .map((ct) => {
                const pCls = ct.count === 0 ? 'is-ok' : ct.severity === 'HIGH' ? 'is-fail' : 'is-warn';
                return `
                  <tr data-vtd-jump="check-timing:${escapeHtml(ct.id)}" style="cursor:pointer;">
                    <td class="vtd-mono"><strong>${escapeHtml(ct.label)}</strong></td>
                    <td class="vtd-num"><strong>${ct.count}</strong></td>
                    <td><span class="vtd-pill ${pCls}">${escapeHtml(ct.severity)}</span></td>
                    <td>${escapeHtml(ct.description || '')}</td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
    } else if (selectedNodeId.startsWith('check-timing:')) {
      const catId = selectedNodeId.slice('check-timing:'.length);
      const cat = (t.checkTiming || []).find((c) => c.id === catId);
      const items = cat?.items || [];
      detailHtml = `
        <div class="vtd-detail-hdr">
          <h3 class="vtd-detail-title">Check Timing &mdash; ${escapeHtml(cat?.label || catId)} (${cat?.count ?? 0})</h3>
          <span class="vtd-detail-sub">${escapeHtml(cat?.description || '')}</span>
        </div>
        ${
          items.length === 0
            ? `<div class="vtd-empty">0 items reported for <strong>${escapeHtml(cat?.label || catId)}</strong>.</div>`
            : `
              <table class="vtd-table">
                <thead><tr><th style="width:60px;" class="vtd-num">#</th><th>Pin / Port / Object</th></tr></thead>
                <tbody>
                  ${items.map((item, i) => `<tr><td class="vtd-num">${i + 1}</td><td class="vtd-mono">${escapeHtml(item)}</td></tr>`).join('')}
                </tbody>
              </table>
            `
        }
      `;
    } else if (
      selectedNodeId === 'intra-clock' ||
      selectedNodeId.startsWith('intra-clk:') ||
      selectedNodeId.startsWith('intra-setup:') ||
      selectedNodeId.startsWith('intra-hold:') ||
      selectedNodeId.startsWith('intra-pw:')
    ) {
      let mode = 'setup';
      let clkName = primaryClkName;
      if (selectedNodeId.startsWith('intra-setup:')) {
        mode = 'setup';
        clkName = selectedNodeId.slice('intra-setup:'.length);
      } else if (selectedNodeId.startsWith('intra-hold:')) {
        mode = 'hold';
        clkName = selectedNodeId.slice('intra-hold:'.length);
      } else if (selectedNodeId.startsWith('intra-pw:')) {
        mode = 'pw';
        clkName = selectedNodeId.slice('intra-pw:'.length);
      } else if (selectedNodeId.startsWith('intra-clk:')) {
        mode = 'setup';
        clkName = selectedNodeId.slice('intra-clk:'.length);
      }

      if (!t.hasClockConstraints || !clkName) {
        detailHtml = `
          <div class="vtd-detail-hdr"><h3 class="vtd-detail-title">Intra-Clock Paths</h3></div>
          <div class="vtd-empty">There are no intra-clock timing paths (no user-specified clock constraints). Inspect <strong>Unconstrained Paths &rarr; NONE to NONE</strong> for combinational delays.</div>
        `;
      } else {
        activePathsList = buildClockPaths(clkName, mode);
        if (selectedPathIdx >= activePathsList.length) selectedPathIdx = 0;
        const activePath = activePathsList[selectedPathIdx] || null;
        const modeLabel = mode === 'pw' ? 'Pulse Width' : mode === 'hold' ? 'Hold' : 'Setup';
        const intraEntry = intraClocks.find((ic) => ic.clock === clkName) || null;
        const modeEndpoints =
          mode === 'pw'
            ? t.pulseWidthTotalEndpoints
            : (intraEntry?.endpoints ?? (mode === 'hold' ? t.holdTotalEndpoints : t.setupTotalEndpoints));

        detailHtml = `
          <div class="vtd-detail-hdr">
            <h3 class="vtd-detail-title">Intra-Clock Paths &mdash; ${escapeHtml(clkName)} (${modeLabel})</h3>
            <span class="vtd-detail-sub">${fmtEp(modeEndpoints)} endpoint(s) &middot; Click a path row to highlight on Device / Schematic</span>
          </div>
          <table class="vtd-table">
            <thead>
              <tr>
                <th>Name</th>
                <th class="vtd-num">Slack (ns)</th>
                <th class="vtd-num">Levels</th>
                <th>From (Source)</th>
                <th>To (Destination)</th>
                <th class="vtd-num">Total Delay</th>
                <th class="vtd-num">Logic</th>
                <th class="vtd-num">Net</th>
              </tr>
            </thead>
            <tbody>
              ${activePathsList
                .map((p, idx) => {
                  const sCls = p.slackNs < 0 ? 'is-fail' : 'is-link';
                  return `
                    <tr data-vtd-path="${idx}" class="${idx === selectedPathIdx ? 'is-selected' : ''}" style="cursor:pointer;">
                      <td class="vtd-mono"><strong>${escapeHtml(p.name)}</strong></td>
                      <td class="vtd-num"><span class="vtd-dts-val ${sCls}">${fmtNum(p.slackNs, 3)}</span></td>
                      <td class="vtd-num">${p.levels ?? 0}</td>
                      <td class="vtd-mono">${escapeHtml(p.source)}</td>
                      <td class="vtd-mono">${escapeHtml(p.destination)}</td>
                      <td class="vtd-num">${fmtNum(p.delayNs, 3)} ns</td>
                      <td class="vtd-num">${fmtNum(p.logicDelayNs, 3)} ns</td>
                      <td class="vtd-num">${fmtNum(p.routeDelayNs, 3)} ns</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
          ${
            activePath && Array.isArray(activePath.steps) && activePath.steps.length > 0
              ? `
                <div class="vtd-hop-box">
                  <div class="vtd-hop-hdr">
                    <span>Path Detail: ${escapeHtml(activePath.name)} (${escapeHtml(activePath.source)} &rarr; ${escapeHtml(activePath.destination)})</span>
                    <span class="vtd-mono">Slack: ${fmtNum(activePath.slackNs, 3)} ns</span>
                  </div>
                  <table class="vtd-table" style="border:none;">
                    <thead>
                      <tr>
                        <th class="vtd-num" style="width:48px;">Step</th>
                        <th>Cell / Pin</th>
                        <th>Type</th>
                        <th>Site (LOC)</th>
                        <th class="vtd-num">Incr (ns)</th>
                        <th class="vtd-num">Cumulative (ns)</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${activePath.steps
                        .map((st, si) => `
                          <tr>
                            <td class="vtd-num">${st.step ?? si + 1}</td>
                            <td class="vtd-mono">${escapeHtml(st.cellName || st.name || '')}</td>
                            <td class="vtd-mono">${escapeHtml(st.cellType || st.type || '')}</td>
                            <td class="vtd-mono">${escapeHtml(st.loc || '--')}</td>
                            <td class="vtd-num">${fmtNum(st.incrTotalNs ?? st.incrNs ?? 0, 3)}</td>
                            <td class="vtd-num"><strong>${fmtNum(st.cumulativeNs ?? st.pathNs ?? 0, 3)}</strong></td>
                          </tr>
                        `)
                        .join('')}
                    </tbody>
                  </table>
                </div>
              `
              : ''
          }
        `;
      }
    } else if (selectedNodeId === 'inter-clock') {
      const pairs = [];
      for (const src of clockInterModel.clocks) {
        for (const dst of clockInterModel.clocks) {
          if (src.name === dst.name) continue;
          const info = clockInterModel.matrix[src.name]?.[dst.name];
          if (info) pairs.push(info);
        }
      }
      detailHtml = `
        <div class="vtd-detail-hdr">
          <h3 class="vtd-detail-title">Inter-Clock Paths (${pairs.length})</h3>
          <span class="vtd-detail-sub">Cross-Domain Clock Transfers</span>
        </div>
        ${
          pairs.length === 0
            ? '<div class="vtd-empty">No inter-clock domain paths detected (single clock domain or combinational design).</div>'
            : `
              <table class="vtd-table">
                <thead>
                  <tr>
                    <th>From Clock</th>
                    <th>To Clock</th>
                    <th>Interaction</th>
                    <th class="vtd-num">WNS (ns)</th>
                    <th class="vtd-num">Endpoints</th>
                    <th>Constraint / Note</th>
                  </tr>
                </thead>
                <tbody>
                  ${pairs
                    .map((p) => {
                      const pCls = p.status === 'safe' ? 'is-ok' : p.status === 'unsafe' ? 'is-fail' : 'is-info';
                      return `
                        <tr>
                          <td class="vtd-mono"><strong>${escapeHtml(p.src)}</strong></td>
                          <td class="vtd-mono"><strong>${escapeHtml(p.dst)}</strong></td>
                          <td><span class="vtd-pill ${pCls}">${escapeHtml(p.label)}</span></td>
                          <td class="vtd-num">${p.slackNs !== null && p.slackNs !== undefined ? fmtNum(p.slackNs, 3) : 'N/A'}</td>
                          <td class="vtd-num">${p.endpoints ?? 0}</td>
                          <td>${escapeHtml(p.constraint || '')}</td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            `
        }
      `;
    } else if (selectedNodeId === 'other-path-groups') {
      detailHtml = `
        <div class="vtd-detail-hdr"><h3 class="vtd-detail-title">Other Path Groups (${t.otherPathGroups.length})</h3></div>
        ${
          t.otherPathGroups.length === 0
            ? '<div class="vtd-empty">No custom or multicycle path groups defined.</div>'
            : `
              <table class="vtd-table">
                <thead><tr><th>Name</th><th>Group</th><th>From</th><th>To</th><th class="vtd-num">Cycles</th></tr></thead>
                <tbody>
                  ${t.otherPathGroups
                    .map((g) => `<tr><td class="vtd-mono">${escapeHtml(g.name)}</td><td>${escapeHtml(g.group)}</td><td class="vtd-mono">${escapeHtml(g.from)}</td><td class="vtd-mono">${escapeHtml(g.to)}</td><td class="vtd-num">${g.cycles}</td></tr>`)
                    .join('')}
                </tbody>
              </table>
            `
        }
      `;
    } else if (selectedNodeId === 'user-ignored-paths') {
      detailHtml = `
        <div class="vtd-detail-hdr"><h3 class="vtd-detail-title">User Ignored Paths (${t.userIgnoredPaths.length})</h3></div>
        ${
          t.userIgnoredPaths.length === 0
            ? '<div class="vtd-empty">No user-ignored paths (set_false_path / async clock groups) defined in XDC.</div>'
            : `
              <table class="vtd-table">
                <thead><tr><th>Name</th><th>From</th><th>Through</th><th>To</th><th>Exception</th></tr></thead>
                <tbody>
                  ${t.userIgnoredPaths
                    .map((u) => `<tr><td class="vtd-mono">${escapeHtml(u.name)}</td><td class="vtd-mono">${escapeHtml(u.from)}</td><td class="vtd-mono">${escapeHtml(u.through)}</td><td class="vtd-mono">${escapeHtml(u.to)}</td><td><span class="vtd-pill is-info">${escapeHtml(u.exception)}</span></td></tr>`)
                    .join('')}
                </tbody>
              </table>
            `
        }
      `;
    } else {
      // Unconstrained Paths / NONE to NONE
      activePathsList = t.unconstrainedPaths || [];
      if (selectedPathIdx >= activePathsList.length) selectedPathIdx = 0;
      detailHtml = `
        <div class="vtd-detail-hdr">
          <h3 class="vtd-detail-title">Unconstrained Paths &mdash; NONE to NONE (${activePathsList.length})</h3>
          <span class="vtd-detail-sub">Combinational / Unclocked Paths (click a row to highlight)</span>
        </div>
        ${
          activePathsList.length === 0
            ? '<div class="vtd-empty">No unconstrained combinational paths reported.</div>'
            : `
              <table class="vtd-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th class="vtd-num">Delay (ns)</th>
                    <th class="vtd-num">Levels</th>
                    <th>From (Source)</th>
                    <th>To (Destination)</th>
                    <th class="vtd-num">Logic</th>
                    <th class="vtd-num">Net</th>
                  </tr>
                </thead>
                <tbody>
                  ${activePathsList
                    .map((p, idx) => `
                      <tr data-vtd-path="${idx}" class="${idx === selectedPathIdx ? 'is-selected' : ''}" style="cursor:pointer;">
                        <td class="vtd-mono"><strong>${escapeHtml(p.name || `Path ${idx + 1}`)}</strong></td>
                        <td class="vtd-num"><strong>${fmtNum(p.delayNs, 3)}</strong></td>
                        <td class="vtd-num">${p.levels ?? 0}</td>
                        <td class="vtd-mono">${escapeHtml(p.source)}</td>
                        <td class="vtd-mono">${escapeHtml(p.destination)}</td>
                        <td class="vtd-num">${fmtNum(p.logicDelayNs, 3)}</td>
                        <td class="vtd-num">${fmtNum(p.routeDelayNs, 3)}</td>
                      </tr>
                    `)
                    .join('')}
                </tbody>
              </table>
            `
        }
      `;
    }

    const treeHtml = visibleTreeNodes
      .map((n) => {
        const isExpanded = expandedNodes.has(n.id);
        const padLeft = 8 + n.depth * 14;
        const arrow = n.hasChildren
          ? `<span class="vtd-tree-arrow" data-vtd-toggle="${escapeHtml(n.id)}">${isExpanded ? '&#9662;' : '&#9656;'}</span>`
          : `<span class="vtd-tree-arrow"></span>`;
        return `
          <div class="vtd-tree-row ${selectedNodeId === n.id ? 'is-active' : ''}" data-vtd-node="${escapeHtml(n.id)}" style="padding-left:${padLeft}px;" title="${escapeHtml(n.label)}">
            ${arrow}
            <span class="vtd-tree-label">${escapeHtml(n.label)}</span>
            ${n.badge ? `<span class="vtd-tree-cnt is-${n.badge}">&bull;</span>` : ''}
          </div>
        `;
      })
      .join('');

    const subTabsHtml = snapshots
      .map((s) => {
        const isActive = s.id === activeSnapId;
        const label = s.title || `Timing Summary - ${s.id}${s.saved ? ' (saved)' : ''}`;
        return `
          <div class="vtd-subtab ${isActive ? 'is-active' : ''}" data-vtd-snap="${escapeHtml(s.id)}">
            <span>${escapeHtml(label)}</span>
            <button type="button" class="vtd-subtab-close" data-vtd-close-snap="${escapeHtml(s.id)}" title="Close Timing Report">&times;</button>
          </div>
        `;
      })
      .join('');

    mountEl.innerHTML = `
      <div class="vtd-root">
        <div class="vtd-toolbar">
          <input type="text" class="vtd-search" data-vtd-search placeholder="Filter timing sections..." value="${escapeHtml(searchQuery)}" />
          <button type="button" class="vtd-tbtn" data-vtd-act="collapse-all" title="Collapse All Tree Nodes">Collapse All</button>
          <button type="button" class="vtd-tbtn" data-vtd-act="expand-all" title="Expand All Tree Nodes">Expand All</button>
          <button type="button" class="vtd-tbtn is-primary" data-vtd-act="rerun" title="Run report_timing_summary">Rerun</button>
          <button type="button" class="vtd-tbtn" data-vtd-act="save-rpt" title="Save Vivado Timing Report (.rpt)">Save .rpt</button>
          <span class="vtd-toolbar-spacer"></span>
          <span class="vtd-info-badge">${BASYS3_PART.part} &middot; ${metrics.stage === 'impl' ? 'impl_1' : 'synth_1'} &middot; ${allDefinedClocks.length} clk</span>
        </div>
        <div class="vtd-body">
          <div class="vtd-tree-pane">${treeHtml}</div>
          <div class="vtd-detail-pane">${detailHtml}</div>
        </div>
        <div class="vtd-subtabs">${subTabsHtml}</div>
      </div>
    `;

    // Bind Search
    const searchInput = mountEl.querySelector('[data-vtd-search]');
    if (searchInput) {
      searchInput.addEventListener('input', (ev) => {
        searchQuery = ev.target.value || '';
        render();
        const nextInput = mountEl.querySelector('[data-vtd-search]');
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(searchQuery.length, searchQuery.length);
        }
      });
    }

    // Bind Toolbar Actions
    mountEl.querySelector('[data-vtd-act="collapse-all"]')?.addEventListener('click', () => {
      expandedNodes.clear();
      render();
    });
    mountEl.querySelector('[data-vtd-act="expand-all"]')?.addEventListener('click', () => {
      expandedNodes.add('check-timing');
      expandedNodes.add('intra-clock');
      expandedNodes.add('unconstrained-paths');
      for (const ic of intraClocks) expandedNodes.add(`intra-clk:${ic.clock}`);
      render();
    });
    mountEl.querySelector('[data-vtd-act="rerun"]')?.addEventListener('click', () => {
      options.onRerunTiming?.();
    });
    mountEl.querySelector('[data-vtd-act="save-rpt"]')?.addEventListener('click', () => {
      const rptText = buildVivadoTimingRptText(snap, metrics, clocks, methodologyChecks);
      const safeName = `${metrics.topModule}_${snap.stage || 'impl'}_timing_summary.rpt`;
      if (typeof options.onSaveReport === 'function') {
        options.onSaveReport(rptText, safeName);
      } else if (typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
        const blob = new Blob([rptText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = safeName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });

    // Bind Tree Expand/Collapse & Selection
    mountEl.querySelectorAll('[data-vtd-toggle]').forEach((arrowEl) => {
      arrowEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = arrowEl.getAttribute('data-vtd-toggle');
        if (!id) return;
        if (expandedNodes.has(id)) expandedNodes.delete(id);
        else expandedNodes.add(id);
        render();
      });
    });
    mountEl.querySelectorAll('[data-vtd-node]').forEach((rowEl) => {
      rowEl.addEventListener('click', () => {
        const id = rowEl.getAttribute('data-vtd-node');
        if (!id) return;
        selectedNodeId = id;
        selectedPathIdx = 0;
        if (id === 'check-timing' || id === 'intra-clock' || id === 'unconstrained-paths' || id.startsWith('intra-clk:')) {
          expandedNodes.add(id);
        }
        render();
      });
    });

    // Bind Jump Links (clickable blue/red slack values & check-timing rows)
    mountEl.querySelectorAll('[data-vtd-jump]').forEach((el) => {
      el.addEventListener('click', () => {
        const target = el.getAttribute('data-vtd-jump');
        if (!target) return;
        selectedNodeId = target;
        selectedPathIdx = 0;
        if (target.startsWith('intra-')) {
          expandedNodes.add('intra-clock');
          const cName = target.split(':').slice(1).join(':');
          if (cName) expandedNodes.add(`intra-clk:${cName}`);
        } else if (target.startsWith('check-timing:')) {
          expandedNodes.add('check-timing');
        }
        render();
      });
    });

    // Bind Path Rows -> Highlight callback
    mountEl.querySelectorAll('[data-vtd-path]').forEach((tr) => {
      tr.addEventListener('click', () => {
        const idx = Number(tr.getAttribute('data-vtd-path'));
        if (!Number.isFinite(idx) || !activePathsList[idx]) return;
        selectedPathIdx = idx;
        options.onHighlightPath?.(activePathsList[idx]);
        render();
      });
    });

    // Bind Bottom Sub-Tabs
    mountEl.querySelectorAll('[data-vtd-snap]').forEach((tabEl) => {
      tabEl.addEventListener('click', () => {
        const id = tabEl.getAttribute('data-vtd-snap');
        if (!id || id === activeSnapId) return;
        activeSnapId = id;
        selectedPathIdx = 0;
        options.onSelectSnapshot?.(id);
        render();
      });
    });
    mountEl.querySelectorAll('[data-vtd-close-snap]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-vtd-close-snap');
        if (!id) return;
        options.onCloseSnapshot?.(id);
      });
    });
  };

  render();
  return {
    selectNode(nodeId) {
      selectedNodeId = nodeId;
      render();
    },
    destroy() {},
  };
}
