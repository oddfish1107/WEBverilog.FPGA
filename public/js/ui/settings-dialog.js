/* ============================================================================
 * WEBverilog.FPGA — AMD Vivado 2025.2 Authentic Settings Dialog & Strategy Tables
 * File: public/js/ui/settings-dialog.js
 *
 * Includes complete real AMD Vivado 2025.2 strategy tables:
 *  - VDS2025.psg: VIVADO_SYNTH_STRATEGIES (8)
 *  - VDI2025.psg: VIVADO_IMPL_STRATEGIES (33)
 *  - VRS2025.psg: VIVADO_SYNTH_REPORT_STRATEGIES (2)
 *  - VRI2025.psg: VIVADO_IMPL_REPORT_STRATEGIES (5)
 * ============================================================================ */

export const VIVADO_SYNTH_STRATEGIES = [
  {
    name: 'Vivado Synthesis Defaults',
    flow: 'Vivado Synthesis 2025',
    description: 'Vivado Synthesis Defaults — balanced timing, area, and compile runtime for AMD 7-Series (Artix-7) fabric.',
    flags: 'synth_design',
  },
  {
    name: 'Flow_AreaOptimized_high',
    flow: 'Vivado Synthesis 2025',
    description: 'Performs general area optimizations including changing the threshold for control set optimizations, forcing ternary adder implementation, applying lower thresholds for use of carry chain in comparators and opting area optimized mux.',
    flags: 'synth_design -directive AreaOptimized_high -control_set_opt_threshold 1',
  },
  {
    name: 'Flow_AreaOptimized_medium',
    flow: 'Vivado Synthesis 2025',
    description: 'Performs general area optimizations including changing the threshold for control set optimizations and forcing ternary adder implementation.',
    flags: 'synth_design -directive AreaOptimized_medium -control_set_opt_threshold 1',
  },
  {
    name: 'Flow_AreaMultThresholdDSP',
    flow: 'Vivado Synthesis 2025',
    description: 'Lower threshold for utilization of DSP48E1 blocks to minimize LUT consumption on arithmetic-heavy datapaths.',
    flags: 'synth_design -directive AreaMultThresholdDSP',
  },
  {
    name: 'Flow_AlternateRoutability',
    flow: 'Vivado Synthesis 2025',
    description: 'Algorithms for improving routability and reducing congestion: disables MUXF7/MUXF8 mapping and reduces fanout pressure.',
    flags: 'synth_design -directive AlternateRoutability -no_lc -shreg_min_size 10',
  },
  {
    name: 'Flow_PerfOptimized_high',
    flow: 'Vivado Synthesis 2025',
    description: 'Higher performance designs: resource sharing is turned off, global fanout guide is reduced, FSM extraction uses one-hot encoding, and keep-equivalent-registers is enabled.',
    flags: 'synth_design -directive PerformanceOptimized -fsm_extraction one_hot -keep_equivalent_registers -resource_sharing off -no_lc -shreg_min_size 5',
  },
  {
    name: 'Flow_PerfThresholdCarry',
    flow: 'Vivado Synthesis 2025',
    description: 'Higher performance designs with a lower threshold for carry-chain (CARRY4) inference on comparators and wide adders.',
    flags: 'synth_design -directive PerformanceThresholdCarry -fsm_extraction one_hot -keep_equivalent_registers -resource_sharing off -no_lc -shreg_min_size 5',
  },
  {
    name: 'Flow_RuntimeOptimized',
    flow: 'Vivado Synthesis 2025',
    description: 'Fewer synthesis optimizations for fastest compile turnaround time; disables hierarchy flattening and LUT combining.',
    flags: 'synth_design -directive RuntimeOptimized -flatten_hierarchy none -fsm_extraction off -keep_equivalent_registers',
  },
];

export const VIVADO_IMPL_STRATEGIES = [
  // Default
  {
    name: 'Vivado Implementation Defaults',
    flow: 'Vivado Implementation 2025',
    group: 'Default',
    description: 'Default settings for Implementation (opt_design -> place_design -> route_design).',
    flags: 'opt_design; place_design; route_design',
  },
  // Performance
  {
    name: 'Performance_Auto_1',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Uses automated intelligent directive selection (Auto_1) across placement, physical optimization, and routing for timing closure.',
    flags: 'opt_design -directive Explore; place_design -directive Auto_1; phys_opt_design -directive AggressiveExplore; route_design -directive Auto_1',
  },
  {
    name: 'Performance_Auto_2',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Uses automated directive exploration (Auto_2) balancing wirelength and critical path timing optimization.',
    flags: 'opt_design -directive Explore; place_design -directive Auto_2; phys_opt_design -directive Explore; route_design -directive Auto_2',
  },
  {
    name: 'Performance_Auto_3',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Uses automated directive exploration (Auto_3) targeting high-congestion, timing-critical designs.',
    flags: 'opt_design -directive Explore; place_design -directive Auto_3; phys_opt_design -directive AggressiveExplore; route_design -directive Auto_3',
  },
  {
    name: 'Performance_Explore',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Uses multiple algorithms for optimization, placement, and routing to get potentially better timing results.',
    flags: 'opt_design -directive Explore; place_design -directive Explore; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Performance_ExplorePostRoutePhysOpt',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Similar to Performance_Explore, and adds post-route physical optimization (AggressiveExplore) to close remaining setup/hold violations.',
    flags: 'opt_design -directive Explore; place_design -directive Explore; phys_opt_design -directive Explore; route_design -directive Explore -tns_cleanup; post_route_phys_opt -directive AggressiveExplore',
  },
  {
    name: 'Performance_ExploreWithRemap',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Similar to Performance_Explore, adding LUT remapping during opt_design to shorten logic depth.',
    flags: 'opt_design -directive ExploreWithRemap; place_design -directive Explore; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Performance_WLBlockPlacement',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Wirelength-driven block placement for designs dominated by BRAM and DSP48E1 blocks.',
    flags: 'opt_design; place_design -directive WLDrivenBlockPlacement; phys_opt_design -directive AlternateReplication; route_design -directive Explore',
  },
  {
    name: 'Performance_WLBlockPlacementFanoutOpt',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Wirelength-driven block placement combined with aggressive high-fanout net optimization.',
    flags: 'opt_design; place_design -directive WLDrivenBlockPlacement; phys_opt_design -directive AggressiveFanoutOpt; route_design -directive Explore',
  },
  {
    name: 'Performance_EarlyBlockPlacement',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Places RAM and DSP blocks earlier in the placement flow to anchor critical datapaths.',
    flags: 'opt_design; place_design -directive EarlyBlockPlacement; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Performance_NetDelay_high',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Compensates for optimistic delay estimation by adding extra pessimistic net delay margin during placement.',
    flags: 'opt_design; place_design -directive ExtraNetDelay_high; phys_opt_design -directive AggressiveExplore; route_design -directive NoTimingRelaxation',
  },
  {
    name: 'Performance_NetDelay_low',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Adds moderate extra net delay margin during placement to prevent post-route setup degradation.',
    flags: 'opt_design; place_design -directive ExtraNetDelay_low; phys_opt_design -directive AggressiveExplore; route_design -directive NoTimingRelaxation',
  },
  {
    name: 'Performance_Retiming',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Combines retiming in physical optimization with extra placement effort to balance pipeline register stages.',
    flags: 'opt_design; place_design -directive ExtraPostPlacementOpt; phys_opt_design -directive AlternateFlowWithRetiming; route_design -directive Explore',
  },
  {
    name: 'Performance_ExtraTimingOpt',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Runs additional timing-driven placement and routing iterations for tight clock periods.',
    flags: 'opt_design; place_design -directive ExtraTimingOpt; phys_opt_design -directive Explore; route_design -directive NoTimingRelaxation',
  },
  {
    name: 'Performance_RefinePlacement',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Increases placer detail effort during post-placement optimization to refine critical paths.',
    flags: 'opt_design; place_design -directive ExtraPostPlacementOpt; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Performance_SpreadSLLs',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Spreads super long lines (SLLs) across SLR boundaries to avoid local routing congestion on SSI devices.',
    flags: 'opt_design; place_design -directive SSI_SpreadSLLs; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Performance_BalanceSLLs',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Balances SLL crossings across SLRs during placement for multi-die SSI architectures.',
    flags: 'opt_design; place_design -directive SSI_BalanceSLLs; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Performance_BalanceSLRs',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Balances logic utilization across SLRs to minimize inter-SLR delay penalties.',
    flags: 'opt_design; place_design -directive SSI_BalanceSLRs; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Performance_HighUtilSLRs',
    flow: 'Vivado Implementation 2025',
    group: 'Performance',
    description: 'Targets high-utilization SSI designs by prioritizing balanced packing across SLRs.',
    flags: 'opt_design; place_design -directive SSI_HighUtilSLRs; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  // Congestion
  {
    name: 'Congestion_SpreadLogic_high',
    flow: 'Vivado Implementation 2025',
    group: 'Congestion',
    description: 'Aggressively spreads logic throughout the device to resolve severe routing congestion.',
    flags: 'opt_design; place_design -directive AltSpreadLogic_high; phys_opt_design -directive AggressiveExplore; route_design -directive AlternateCLBRouting',
  },
  {
    name: 'Congestion_SpreadLogic_medium',
    flow: 'Vivado Implementation 2025',
    group: 'Congestion',
    description: 'Moderately spreads logic across CLB slices to alleviate localized routing congestion.',
    flags: 'opt_design; place_design -directive AltSpreadLogic_medium; phys_opt_design -directive Explore; route_design -directive AlternateCLBRouting',
  },
  {
    name: 'Congestion_SpreadLogic_low',
    flow: 'Vivado Implementation 2025',
    group: 'Congestion',
    description: 'Lightly spreads logic in congested regions while preserving timing locality.',
    flags: 'opt_design; place_design -directive AltSpreadLogic_low; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  {
    name: 'Congestion_SSI_SpreadLogic_high',
    flow: 'Vivado Implementation 2025',
    group: 'Congestion',
    description: 'High-effort logic spreading across SLRs for congested SSI devices.',
    flags: 'opt_design; place_design -directive SSI_SpreadLogic_high; phys_opt_design -directive Explore; route_design -directive AlternateCLBRouting',
  },
  {
    name: 'Congestion_SSI_SpreadLogic_low',
    flow: 'Vivado Implementation 2025',
    group: 'Congestion',
    description: 'Low-effort logic spreading across SLRs for mildly congested SSI devices.',
    flags: 'opt_design; place_design -directive SSI_SpreadLogic_low; phys_opt_design -directive Explore; route_design -directive Explore',
  },
  // Area
  {
    name: 'Area_Explore',
    flow: 'Vivado Implementation 2025',
    group: 'Area',
    description: 'Uses multiple optimization algorithms in opt_design to get potentially fewer LUTs and slices.',
    flags: 'opt_design -directive ExploreArea; place_design; route_design',
  },
  {
    name: 'Area_ExploreSequential',
    flow: 'Vivado Implementation 2025',
    group: 'Area',
    description: 'Extends Area_Explore with sequential optimization to merge/remove redundant flip-flops and shift registers.',
    flags: 'opt_design -directive ExploreSequentialArea; place_design; route_design',
  },
  {
    name: 'Area_ExploreWithRemap',
    flow: 'Vivado Implementation 2025',
    group: 'Area',
    description: 'Adds LUT remapping to opt_design to minimize slice LUT count on dense combinational cones.',
    flags: 'opt_design -directive ExploreWithRemap; place_design; route_design',
  },
  // Power
  {
    name: 'Power_DefaultOpt',
    flow: 'Vivado Implementation 2025',
    group: 'Power',
    description: 'Adds power_opt_design before placement to insert fine-grained clock enables on BRAM and registers.',
    flags: 'opt_design; power_opt_design; place_design; route_design',
  },
  {
    name: 'Power_ExploreArea',
    flow: 'Vivado Implementation 2025',
    group: 'Power',
    description: 'Combines sequential area reduction with power_opt_design to minimize both dynamic and static power.',
    flags: 'opt_design -directive ExploreSequentialArea; power_opt_design; place_design; route_design',
  },
  // Flow
  {
    name: 'Flow_RunPhysOpt',
    flow: 'Vivado Implementation 2025',
    group: 'Flow',
    description: 'Default implementation flow with post-place phys_opt_design enabled.',
    flags: 'opt_design; place_design; phys_opt_design; route_design',
  },
  {
    name: 'Flow_RunPostRoutePhysOpt',
    flow: 'Vivado Implementation 2025',
    group: 'Flow',
    description: 'Default implementation flow with both post-place and post-route phys_opt_design enabled.',
    flags: 'opt_design; place_design; phys_opt_design; route_design; post_route_phys_opt',
  },
  {
    name: 'Flow_RuntimeOptimized',
    flow: 'Vivado Implementation 2025',
    group: 'Flow',
    description: 'Each implementation step trades design performance for faster compile runtime.',
    flags: 'opt_design -directive RuntimeOptimized; place_design -directive RuntimeOptimized; route_design -directive RuntimeOptimized',
  },
  {
    name: 'Flow_Quick',
    flow: 'Vivado Implementation 2025',
    group: 'Flow',
    description: 'Fastest possible placement and routing directives for quick prototyping and pinout/DRC sanity checks.',
    flags: 'opt_design -directive RuntimeOptimized; place_design -directive Quick; route_design -directive Quick',
  },
];

export const VIVADO_SYNTH_REPORT_STRATEGIES = [
  {
    name: 'Vivado Synthesis Default Reports',
    flow: 'Vivado Synthesis 2025',
    description: 'Generates standard post-synthesis utilization report (synth_1_synth_report_utilization_0).',
  },
  {
    name: 'No Reports',
    flow: 'Vivado Synthesis 2025',
    description: 'Disables automatic synthesis report generation for minimum overhead.',
  },
];

export const VIVADO_IMPL_REPORT_STRATEGIES = [
  {
    name: 'Vivado Implementation Default Reports',
    flow: 'Vivado Implementation 2025',
    description: 'Standard Vivado 2025.2 implementation reports: DRC, IO, Utilization, Control Sets, Methodology, Power, Route Status, Timing Summary, Clock Utilization, Bus Skew.',
  },
  {
    name: 'UltraFast Design Methodology Reports',
    flow: 'Vivado Implementation 2025',
    description: 'Comprehensive UltraFast Design Methodology suite including QoR assessment, clock interaction, and CDC/methodology checks across all stages.',
  },
  {
    name: 'Performance Explore Reports',
    flow: 'Vivado Implementation 2025',
    description: 'Generates intermediate timing summary and design analysis reports after opt_design, place_design, phys_opt_design, and route_design.',
  },
  {
    name: 'Timing Closure Reports',
    flow: 'Vivado Implementation 2025',
    description: 'Focused on timing closure: detailed setup/hold path reports, high-fanout nets, and clock skew analysis.',
  },
  {
    name: 'No Reports',
    flow: 'Vivado Implementation 2025',
    description: 'Disables automatic implementation report generation for fastest run completion.',
  },
];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getDefaultProjectSettings(project = null) {
  const existing = project?.settings && typeof project.settings === 'object' ? project.settings : {};
  const exGen = existing.general || {};
  const exSim = existing.simulation || {};
  const exElab = existing.elaboration || {};
  const exSynth = existing.synthesis || {};
  const exImpl = existing.implementation || {};
  const exBit = existing.bitstream || {};

  const validSynthNames = new Set(VIVADO_SYNTH_STRATEGIES.map((s) => s.name));
  const validImplNames = new Set(VIVADO_IMPL_STRATEGIES.map((s) => s.name));
  const validSynthRpt = new Set(VIVADO_SYNTH_REPORT_STRATEGIES.map((s) => s.name));
  const validImplRpt = new Set(VIVADO_IMPL_REPORT_STRATEGIES.map((s) => s.name));

  return {
    general: {
      projectName: exGen.projectName || project?.name || 'project_1',
      part: exGen.part || 'xc7a35tcpg236-1',
      topModule: project?.topModule ?? exGen.topModule ?? '',
      simTop: project?.simTop ?? exGen.simTop ?? '',
      targetLanguage: exGen.targetLanguage === 'SystemVerilog' ? 'SystemVerilog' : 'Verilog',
    },
    simulation: {
      simTop: project?.simTop ?? exSim.simTop ?? '',
      engine: ['auto', 'iverilog-wasm', 'builtin-js'].includes(exSim.engine) ? exSim.engine : 'auto',
      runtimeNs: Number.isFinite(Number(exSim.runtimeNs)) && Number(exSim.runtimeNs) > 0
        ? Math.round(Number(exSim.runtimeNs))
        : 200000,
      autoVcdDump: exSim.autoVcdDump !== undefined ? Boolean(exSim.autoVcdDump) : true,
    },
    elaboration: {
      flattenHierarchy: ['rebuilt', 'none', 'full'].includes(exElab.flattenHierarchy)
        ? exElab.flattenHierarchy
        : 'rebuilt',
    },
    synthesis: {
      strategy: validSynthNames.has(exSynth.strategy) ? exSynth.strategy : 'Vivado Synthesis Defaults',
      reportStrategy: validSynthRpt.has(exSynth.reportStrategy)
        ? exSynth.reportStrategy
        : 'Vivado Synthesis Default Reports',
      flattenHierarchy: ['rebuilt', 'none', 'full'].includes(exSynth.flattenHierarchy)
        ? exSynth.flattenHierarchy
        : 'rebuilt',
      retiming: Boolean(exSynth.retiming),
      fsmExtraction: ['auto', 'one_hot', 'sequential', 'gray', 'johnson', 'off'].includes(exSynth.fsmExtraction)
        ? exSynth.fsmExtraction
        : 'auto',
      resourceSharing: ['auto', 'on', 'off'].includes(exSynth.resourceSharing)
        ? exSynth.resourceSharing
        : 'auto',
      generics: Array.isArray(exSynth.generics)
        ? exSynth.generics.map((g) => ({
            name: String(g?.name || '').trim(),
            value: String(g?.value ?? '').trim(),
          }))
        : [],
    },
    implementation: {
      strategy: validImplNames.has(exImpl.strategy) ? exImpl.strategy : 'Vivado Implementation Defaults',
      reportStrategy: validImplRpt.has(exImpl.reportStrategy)
        ? exImpl.reportStrategy
        : 'Vivado Implementation Default Reports',
      enablePhysOpt: Boolean(exImpl.enablePhysOpt),
      enablePostRoutePhysOpt: Boolean(exImpl.enablePostRoutePhysOpt),
    },
    bitstream: {
      compress: exBit.compress !== undefined ? Boolean(exBit.compress) : true,
      binFile: Boolean(exBit.binFile),
      configVoltage: ['3.3', '2.5', '1.8'].includes(String(exBit.configVoltage || ''))
        ? String(exBit.configVoltage)
        : '3.3',
      cfgbvs: exBit.cfgbvs === 'GND' ? 'GND' : 'VCCO',
      spiBuswidth: ['None', '1', '2', '4'].includes(String(exBit.spiBuswidth || ''))
        ? String(exBit.spiBuswidth)
        : '4',
    },
  };
}

const SETTINGS_STYLE_ID = 'vivado-settings-dialog-styles-v2025';

function ensureSettingsStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(SETTINGS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SETTINGS_STYLE_ID;
  style.textContent = `
    .vsd-dialog {
      width: min(900px, 95vw);
      height: min(640px, 88vh);
      display: flex;
      flex-direction: column;
      background: var(--viv-bg-panel);
      color: var(--viv-text-primary);
      border: 1px solid var(--viv-border-strong);
      border-radius: 3px;
      box-shadow: var(--viv-shadow-modal);
      overflow: hidden;
      font-family: var(--viv-font-sans);
      font-size: 12px;
    }
    .vsd-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 34px;
      padding: 0 12px;
      background: var(--viv-bg-banner);
      border-bottom: 1px solid var(--viv-border-banner);
      color: var(--viv-text-banner);
      font-weight: 700;
      flex-shrink: 0;
    }
    .vsd-header-title {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12.5px;
    }
    .vsd-header-sub {
      font-weight: 400;
      font-size: 11.5px;
      opacity: 0.85;
    }
    .vsd-split {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      overflow: hidden;
    }
    .vsd-sidebar {
      width: 215px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      background: var(--viv-bg-panel-alt);
      border-right: 1px solid var(--viv-border);
      overflow-y: auto;
      padding: 8px 0;
    }
    .vsd-nav-filter {
      margin: 0 8px 8px 8px;
      height: 24px;
      padding: 0 7px;
      border: 1px solid var(--viv-border);
      border-radius: 2px;
      background: var(--viv-bg-input);
      color: var(--viv-text-primary);
      font-size: 11.5px;
    }
    .vsd-nav-filter:focus {
      outline: none;
      border-color: var(--viv-accent);
    }
    .vsd-nav-group-label {
      padding: 6px 10px 3px 10px;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--viv-text-muted);
    }
    .vsd-nav-item {
      display: flex;
      align-items: center;
      gap: 7px;
      width: 100%;
      padding: 6px 12px 6px 18px;
      border: 0;
      border-left: 3px solid transparent;
      background: transparent;
      color: var(--viv-text-primary);
      font-size: 12px;
      text-align: left;
      cursor: pointer;
    }
    .vsd-nav-item:hover {
      background: var(--viv-bg-flow-hover);
    }
    .vsd-nav-item.active {
      background: var(--viv-bg-row-selected);
      border-left-color: var(--viv-accent);
      color: var(--viv-link);
      font-weight: 600;
    }
    .vsd-content {
      flex: 1 1 auto;
      min-width: 0;
      overflow-y: auto;
      padding: 14px 18px 18px 18px;
      background: var(--viv-bg-panel);
      user-select: text;
    }
    .vsd-section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      border-bottom: 1px solid var(--viv-border);
      padding-bottom: 6px;
      margin-bottom: 12px;
    }
    .vsd-section-title {
      font-size: 14px;
      font-weight: 700;
      color: var(--viv-text-primary);
    }
    .vsd-section-badge {
      font-family: var(--viv-font-mono);
      font-size: 11px;
      color: var(--viv-text-muted);
      background: var(--viv-bg-badge);
      border: 1px solid var(--viv-border-subtle);
      padding: 1px 6px;
      border-radius: 2px;
    }
    .vsd-form-grid {
      display: grid;
      grid-template-columns: 185px 1fr;
      gap: 9px 12px;
      align-items: center;
    }
    .vsd-label {
      font-weight: 500;
      color: var(--viv-text-secondary);
      font-size: 12px;
    }
    .vsd-input,
    .vsd-select {
      width: 100%;
      height: 26px;
      padding: 2px 8px;
      border: 1px solid var(--viv-border-strong);
      border-radius: 2px;
      background: var(--viv-bg-input);
      color: var(--viv-text-primary);
      font-size: 12px;
    }
    .vsd-input:focus,
    .vsd-select:focus {
      outline: none;
      border-color: var(--viv-accent);
    }
    .vsd-input.mono {
      font-family: var(--viv-font-mono);
      font-size: 11.5px;
    }
    .vsd-check-row {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      cursor: pointer;
      user-select: none;
      font-size: 12px;
      color: var(--viv-text-primary);
    }
    .vsd-desc-box {
      grid-column: 1 / -1;
      padding: 8px 10px;
      background: var(--viv-bg-panel-alt);
      border: 1px solid var(--viv-border);
      border-left: 3px solid var(--viv-accent);
      border-radius: 2px;
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--viv-text-secondary);
    }
    .vsd-desc-box strong {
      color: var(--viv-text-primary);
    }
    .vsd-desc-flags {
      margin-top: 5px;
      padding: 4px 6px;
      background: var(--viv-bg-code);
      border: 1px solid var(--viv-border-subtle);
      border-radius: 2px;
      font-family: var(--viv-font-mono);
      font-size: 11px;
      color: var(--viv-link);
      word-break: break-word;
    }
    .vsd-subhead {
      margin: 16px 0 8px 0;
      padding-bottom: 4px;
      border-bottom: 1px solid var(--viv-border-subtle);
      font-size: 12px;
      font-weight: 700;
      color: var(--viv-text-primary);
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .vsd-generics-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid var(--viv-border);
      font-size: 11.5px;
    }
    .vsd-generics-table th {
      background: var(--viv-bg-table-head);
      color: var(--viv-text-secondary);
      font-weight: 600;
      text-align: left;
      padding: 4px 8px;
      border-bottom: 1px solid var(--viv-border);
    }
    .vsd-generics-table td {
      padding: 4px 6px;
      border-bottom: 1px solid var(--viv-border-subtle);
    }
    .vsd-generics-table input {
      width: 100%;
      height: 23px;
      padding: 1px 6px;
      border: 1px solid var(--viv-border);
      border-radius: 2px;
      background: var(--viv-bg-input);
      color: var(--viv-text-primary);
      font-family: var(--viv-font-mono);
      font-size: 11.5px;
    }
    .vsd-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      background: var(--viv-bg-panel-subbar);
      border-top: 1px solid var(--viv-border);
      flex-shrink: 0;
    }
    .vsd-footer-left,
    .vsd-footer-right {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .vsd-status-toast {
      font-size: 11.5px;
      color: var(--viv-green-ok);
      font-weight: 600;
    }
    .vsd-danger-box {
      margin-top: 14px;
      padding: 10px 12px;
      border: 1px solid var(--viv-border);
      border-radius: 3px;
      background: var(--viv-bg-panel-alt);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
  `;
  document.head.appendChild(style);
}

const CATEGORIES = [
  { id: 'general', group: 'Project Settings', label: 'General', icon: '⚙' },
  { id: 'simulation', group: 'Project Settings', label: 'Simulation', icon: '▶' },
  { id: 'elaboration', group: 'Project Settings', label: 'Elaboration', icon: '⊞' },
  { id: 'synthesis', group: 'Project Settings', label: 'Synthesis', icon: '⚡' },
  { id: 'implementation', group: 'Project Settings', label: 'Implementation', icon: '▦' },
  { id: 'bitstream', group: 'Project Settings', label: 'Bitstream', icon: '⬇' },
  { id: 'text-editor', group: 'Tool Settings', label: 'Text Editor', icon: '✎' },
  { id: 'display', group: 'Tool Settings', label: 'Display & Theme', icon: '◐' },
];

export function openVivadoSettingsDialog({
  project,
  editorSettings = {},
  currentTheme = 'light',
  currentLayout = 'default',
  initialCategory = 'general',
  onApply,
  onResetDemo,
} = {}) {
  ensureSettingsStyles();
  const root = document.getElementById('vivado-modal-root');
  if (!root) return null;

  // Deep draft copies so Cancel never mutates live state
  let draft = getDefaultProjectSettings(project);
  let draftEditor = {
    fontSize: Number(editorSettings.fontSize) || 13,
    tabSize: Number(editorSettings.tabSize) === 4 ? 4 : 2,
    wordWrap: Boolean(editorSettings.wordWrap),
    autocompleteEnabled: editorSettings.autocompleteEnabled !== undefined ? Boolean(editorSettings.autocompleteEnabled) : true,
  };
  let draftTheme = currentTheme === 'dark' ? 'dark' : 'light';
  let draftLayout = currentLayout || 'default';

  const validCatIds = new Set(CATEGORIES.map((c) => c.id));
  let activeCategory = validCatIds.has(initialCategory) ? initialCategory : 'general';
  let navFilter = '';

  root.innerHTML = `
    <div class="vsd-dialog" role="dialog" aria-modal="true" aria-label="Vivado Settings">
      <div class="vsd-header">
        <span class="vsd-header-title">
          <span>⚙ Settings</span>
          <span class="vsd-header-sub">— ${escapeHtml(project?.name || 'project_1')} (xc7a35tcpg236-1)</span>
        </span>
        <button type="button" class="vivado-btn" id="vsd-close-x" style="height:22px;padding:0 7px;" title="Close (Esc)">×</button>
      </div>
      <div class="vsd-split">
        <aside class="vsd-sidebar" aria-label="Settings Categories">
          <input type="search" id="vsd-nav-filter" class="vsd-nav-filter" placeholder="Search settings..." aria-label="Search settings categories">
          <div id="vsd-nav-tree"></div>
        </aside>
        <section class="vsd-content" id="vsd-form-panel"></section>
      </div>
      <div class="vsd-footer">
        <div class="vsd-footer-left">
          <button type="button" class="vivado-btn" id="vsd-btn-reset-defaults">Reset Defaults</button>
          <span id="vsd-toast" class="vsd-status-toast"></span>
        </div>
        <div class="vsd-footer-right">
          <button type="button" class="vivado-btn" id="vsd-btn-cancel">Cancel</button>
          <button type="button" class="vivado-btn" id="vsd-btn-apply">Apply</button>
          <button type="button" class="vivado-btn vivado-btn-primary" id="vsd-btn-ok">OK</button>
        </div>
      </div>
    </div>
  `;

  // IMPORTANT: Never close Settings dialog on backdrop click or accidental mouse-out!
  root.onclick = null;

  let closed = false;
  const onEsc = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  const close = () => {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onEsc, true);
    root.innerHTML = '';
  };
  window.addEventListener('keydown', onEsc, true);

  const navTreeEl = document.getElementById('vsd-nav-tree');
  const formPanelEl = document.getElementById('vsd-form-panel');
  const toastEl = document.getElementById('vsd-toast');
  let toastTimer = null;

  const showToast = (msg) => {
    if (!toastEl) return;
    toastEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.textContent = '';
    }, 2400);
  };

  const renderSidebar = () => {
    if (!navTreeEl) return;
    const q = navFilter.trim().toLowerCase();
    const groups = ['Project Settings', 'Tool Settings'];
    let html = '';
    for (const grp of groups) {
      const items = CATEGORIES.filter(
        (c) => c.group === grp && (!q || c.label.toLowerCase().includes(q) || grp.toLowerCase().includes(q))
      );
      if (!items.length) continue;
      html += `<div class="vsd-nav-group-label">${escapeHtml(grp)}</div>`;
      for (const item of items) {
        html += `
          <button type="button" class="vsd-nav-item${item.id === activeCategory ? ' active' : ''}" data-vsd-cat="${item.id}">
            <span>${item.icon}</span>
            <span>${escapeHtml(item.label)}</span>
          </button>
        `;
      }
    }
    navTreeEl.innerHTML = html || '<div style="padding:10px;color:var(--viv-text-muted);">No matching categories</div>';
    navTreeEl.querySelectorAll('[data-vsd-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCategory = btn.getAttribute('data-vsd-cat') || 'general';
        renderSidebar();
        renderForm();
      });
    });
  };

  const renderForm = () => {
    if (!formPanelEl) return;

    if (activeCategory === 'general') {
      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Project Settings — General</span>
          <span class="vsd-section-badge">Vivado 2025.2</span>
        </div>
        <div class="vsd-form-grid">
          <label class="vsd-label" for="vsd-proj-name">Project name:</label>
          <input id="vsd-proj-name" class="vsd-input" type="text" value="${escapeHtml(draft.general.projectName)}" />

          <label class="vsd-label">Target part:</label>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="vsd-section-badge" style="font-size:12px;color:var(--viv-link);font-weight:700;">xc7a35tcpg236-1</span>
            <span style="color:var(--viv-text-secondary);font-size:11.5px;">Digilent Basys 3 (Artix-7, cpg236, Speed -1, 100 MHz W5)</span>
          </div>

          <label class="vsd-label" for="vsd-top-mod">Top synthesis module:</label>
          <input id="vsd-top-mod" class="vsd-input mono" type="text" value="${escapeHtml(draft.general.topModule)}" placeholder="(auto-detect top)" />

          <label class="vsd-label" for="vsd-sim-top">Top simulation module:</label>
          <input id="vsd-sim-top" class="vsd-input mono" type="text" value="${escapeHtml(draft.general.simTop)}" placeholder="(auto-detect testbench)" />

          <label class="vsd-label" for="vsd-target-lang">Target language:</label>
          <select id="vsd-target-lang" class="vsd-select">
            <option value="Verilog"${draft.general.targetLanguage === 'Verilog' ? ' selected' : ''}>Verilog (IEEE 1364-2005)</option>
            <option value="SystemVerilog"${draft.general.targetLanguage === 'SystemVerilog' ? ' selected' : ''}>SystemVerilog (IEEE 1800-2017)</option>
          </select>
        </div>

        <div class="vsd-danger-box">
          <div>
            <div style="font-weight:600;color:var(--viv-text-primary);">Reset Current Demo Project</div>
            <div style="font-size:11px;color:var(--viv-text-muted);">Restore original Verilog, Testbench, and Basys 3 XDC files for this demo project.</div>
          </div>
          <button type="button" class="vivado-btn" id="vsd-btn-reset-demo">Reset Demo to Defaults</button>
        </div>
      `;

      document.getElementById('vsd-proj-name')?.addEventListener('input', (e) => {
        draft.general.projectName = e.target.value;
      });
      document.getElementById('vsd-top-mod')?.addEventListener('input', (e) => {
        draft.general.topModule = e.target.value;
      });
      document.getElementById('vsd-sim-top')?.addEventListener('input', (e) => {
        draft.general.simTop = e.target.value;
        draft.simulation.simTop = e.target.value;
      });
      document.getElementById('vsd-target-lang')?.addEventListener('change', (e) => {
        draft.general.targetLanguage = e.target.value;
      });
      document.getElementById('vsd-btn-reset-demo')?.addEventListener('click', () => {
        if (typeof onResetDemo === 'function') {
          close();
          onResetDemo();
        }
      });
      return;
    }

    if (activeCategory === 'simulation') {
      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Project Settings — Simulation (sim_1)</span>
          <span class="vsd-section-badge">xsim / Icarus Verilog</span>
        </div>
        <div class="vsd-form-grid">
          <label class="vsd-label" for="vsd-sim-top2">Simulation top module:</label>
          <input id="vsd-sim-top2" class="vsd-input mono" type="text" value="${escapeHtml(draft.simulation.simTop)}" placeholder="(auto-detect testbench)" />

          <label class="vsd-label" for="vsd-sim-engine">Default simulator engine:</label>
          <select id="vsd-sim-engine" class="vsd-select">
            <option value="auto"${draft.simulation.engine === 'auto' ? ' selected' : ''}>auto — Auto (Native Icarus / WASM Icarus)</option>
            <option value="iverilog-wasm"${draft.simulation.engine === 'iverilog-wasm' ? ' selected' : ''}>iverilog-wasm — Icarus Verilog (100% Browser WASM)</option>
            <option value="builtin-js"${draft.simulation.engine === 'builtin-js' ? ' selected' : ''}>builtin-js — Built-in IEEE-1364 Fast Event Engine</option>
          </select>

          <label class="vsd-label" for="vsd-sim-runtime">Default runtime (ns):</label>
          <input id="vsd-sim-runtime" class="vsd-input mono" type="number" min="100" max="10000000" step="100" value="${escapeHtml(draft.simulation.runtimeNs)}" />

          <span class="vsd-label">Waveform dump:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-sim-autovcd"${draft.simulation.autoVcdDump ? ' checked' : ''} />
            <span>Auto-VCD Dump (automatically capture all top &amp; submodule signals if testbench omits <code>$dumpvars</code>)</span>
          </label>
        </div>
      `;

      document.getElementById('vsd-sim-top2')?.addEventListener('input', (e) => {
        draft.simulation.simTop = e.target.value;
        draft.general.simTop = e.target.value;
      });
      document.getElementById('vsd-sim-engine')?.addEventListener('change', (e) => {
        draft.simulation.engine = e.target.value;
      });
      document.getElementById('vsd-sim-runtime')?.addEventListener('input', (e) => {
        const val = Math.max(100, Number(e.target.value) || 200000);
        draft.simulation.runtimeNs = val;
      });
      document.getElementById('vsd-sim-autovcd')?.addEventListener('change', (e) => {
        draft.simulation.autoVcdDump = Boolean(e.target.checked);
      });
      return;
    }

    if (activeCategory === 'elaboration') {
      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Project Settings — RTL Elaboration</span>
          <span class="vsd-section-badge">synth_design -rtl</span>
        </div>
        <div class="vsd-form-grid">
          <label class="vsd-label" for="vsd-elab-flatten">-flatten_hierarchy:</label>
          <select id="vsd-elab-flatten" class="vsd-select">
            <option value="rebuilt"${draft.elaboration.flattenHierarchy === 'rebuilt' ? ' selected' : ''}>rebuilt (Default — flatten for optimization, rebuild hierarchy)</option>
            <option value="none"${draft.elaboration.flattenHierarchy === 'none' ? ' selected' : ''}>none (Preserve exact RTL module hierarchy)</option>
            <option value="full"${draft.elaboration.flattenHierarchy === 'full' ? ' selected' : ''}>full (Flatten entire design into top-level netlist)</option>
          </select>

          <div class="vsd-desc-box">
            <strong>RTL Analysis &amp; Elaborated Schematic:</strong> Controls how <code>synth_design -rtl</code> preserves or flattens submodule boundaries when opening the Elaborated Design schematic and Netlist hierarchy tree.
          </div>
        </div>
      `;

      document.getElementById('vsd-elab-flatten')?.addEventListener('change', (e) => {
        draft.elaboration.flattenHierarchy = e.target.value;
      });
      return;
    }

    if (activeCategory === 'synthesis') {
      const selectedStrat = VIVADO_SYNTH_STRATEGIES.find((s) => s.name === draft.synthesis.strategy) || VIVADO_SYNTH_STRATEGIES[0];
      const selectedRpt = VIVADO_SYNTH_REPORT_STRATEGIES.find((r) => r.name === draft.synthesis.reportStrategy) || VIVADO_SYNTH_REPORT_STRATEGIES[0];

      const renderGenericsRows = () => {
        if (!draft.synthesis.generics.length) {
          return `<tr><td colspan="3" style="color:var(--viv-text-muted);font-style:italic;padding:7px 8px;">No top-level generics/parameters defined. Click "+ Add Generic" to override Verilog parameters (e.g. CLK_FREQ = 100000000).</td></tr>`;
        }
        return draft.synthesis.generics.map((g, idx) => `
          <tr>
            <td><input type="text" data-gen-name="${idx}" value="${escapeHtml(g.name)}" placeholder="PARAM_NAME" /></td>
            <td><input type="text" data-gen-val="${idx}" value="${escapeHtml(g.value)}" placeholder="100" /></td>
            <td style="width:32px;text-align:center;">
              <button type="button" class="mini-icon-btn" data-gen-del="${idx}" title="Remove Generic">×</button>
            </td>
          </tr>
        `).join('');
      };

      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Project Settings — Synthesis (synth_1)</span>
          <span class="vsd-section-badge">VDS2025.psg • 8 Strategies</span>
        </div>
        <div class="vsd-form-grid">
          <label class="vsd-label" for="vsd-synth-strat">Strategy:</label>
          <select id="vsd-synth-strat" class="vsd-select">
            ${VIVADO_SYNTH_STRATEGIES.map((s) => `<option value="${escapeHtml(s.name)}"${s.name === draft.synthesis.strategy ? ' selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.flow)})</option>`).join('')}
          </select>

          <div class="vsd-desc-box" id="vsd-synth-strat-desc">
            <strong>${escapeHtml(selectedStrat.name)}:</strong> ${escapeHtml(selectedStrat.description)}
            <div class="vsd-desc-flags">${escapeHtml(selectedStrat.flags)}</div>
          </div>

          <label class="vsd-label" for="vsd-synth-rpt">Report Strategy:</label>
          <select id="vsd-synth-rpt" class="vsd-select">
            ${VIVADO_SYNTH_REPORT_STRATEGIES.map((r) => `<option value="${escapeHtml(r.name)}"${r.name === draft.synthesis.reportStrategy ? ' selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}
          </select>

          <span class="vsd-label"></span>
          <div id="vsd-synth-rpt-desc" style="font-size:11px;color:var(--viv-text-muted);margin-top:-4px;">${escapeHtml(selectedRpt.description)}</div>

          <label class="vsd-label" for="vsd-synth-flatten">-flatten_hierarchy:</label>
          <select id="vsd-synth-flatten" class="vsd-select">
            <option value="rebuilt"${draft.synthesis.flattenHierarchy === 'rebuilt' ? ' selected' : ''}>rebuilt (Default)</option>
            <option value="none"${draft.synthesis.flattenHierarchy === 'none' ? ' selected' : ''}>none</option>
            <option value="full"${draft.synthesis.flattenHierarchy === 'full' ? ' selected' : ''}>full</option>
          </select>

          <label class="vsd-label" for="vsd-synth-fsm">-fsm_extraction:</label>
          <select id="vsd-synth-fsm" class="vsd-select">
            ${['auto', 'one_hot', 'sequential', 'gray', 'johnson', 'off'].map((m) => `<option value="${m}"${draft.synthesis.fsmExtraction === m ? ' selected' : ''}>${m}</option>`).join('')}
          </select>

          <label class="vsd-label" for="vsd-synth-res">-resource_sharing:</label>
          <select id="vsd-synth-res" class="vsd-select">
            ${['auto', 'on', 'off'].map((m) => `<option value="${m}"${draft.synthesis.resourceSharing === m ? ' selected' : ''}>${m}</option>`).join('')}
          </select>

          <span class="vsd-label">-retiming:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-synth-retiming"${draft.synthesis.retiming ? ' checked' : ''} />
            <span>Enable register retiming across combinational logic cones</span>
          </label>
        </div>

        <div class="vsd-subhead">
          <span>Top Generics / Parameters (-generic)</span>
          <button type="button" class="vivado-btn" id="vsd-btn-add-generic" style="height:22px;padding:0 8px;font-size:11px;">+ Add Generic</button>
        </div>
        <table class="vsd-generics-table">
          <thead>
            <tr>
              <th>Generic / Parameter Name</th>
              <th>Value</th>
              <th style="width:32px;"></th>
            </tr>
          </thead>
          <tbody id="vsd-generics-tbody">${renderGenericsRows()}</tbody>
        </table>
      `;

      const bindGenericsEvents = () => {
        const tbody = document.getElementById('vsd-generics-tbody');
        if (!tbody) return;
        tbody.querySelectorAll('[data-gen-name]').forEach((inp) => {
          inp.addEventListener('input', () => {
            const idx = Number(inp.getAttribute('data-gen-name'));
            if (draft.synthesis.generics[idx]) draft.synthesis.generics[idx].name = inp.value;
          });
        });
        tbody.querySelectorAll('[data-gen-val]').forEach((inp) => {
          inp.addEventListener('input', () => {
            const idx = Number(inp.getAttribute('data-gen-val'));
            if (draft.synthesis.generics[idx]) draft.synthesis.generics[idx].value = inp.value;
          });
        });
        tbody.querySelectorAll('[data-gen-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const idx = Number(btn.getAttribute('data-gen-del'));
            draft.synthesis.generics.splice(idx, 1);
            tbody.innerHTML = renderGenericsRows();
            bindGenericsEvents();
          });
        });
      };
      bindGenericsEvents();

      document.getElementById('vsd-btn-add-generic')?.addEventListener('click', () => {
        draft.synthesis.generics.push({ name: '', value: '' });
        const tbody = document.getElementById('vsd-generics-tbody');
        if (tbody) {
          tbody.innerHTML = renderGenericsRows();
          bindGenericsEvents();
          tbody.querySelector(`input[data-gen-name="${draft.synthesis.generics.length - 1}"]`)?.focus();
        }
      });

      document.getElementById('vsd-synth-strat')?.addEventListener('change', (e) => {
        draft.synthesis.strategy = e.target.value;
        const found = VIVADO_SYNTH_STRATEGIES.find((s) => s.name === e.target.value) || VIVADO_SYNTH_STRATEGIES[0];
        const descEl = document.getElementById('vsd-synth-strat-desc');
        if (descEl) {
          descEl.innerHTML = `<strong>${escapeHtml(found.name)}:</strong> ${escapeHtml(found.description)}<div class="vsd-desc-flags">${escapeHtml(found.flags)}</div>`;
        }
      });
      document.getElementById('vsd-synth-rpt')?.addEventListener('change', (e) => {
        draft.synthesis.reportStrategy = e.target.value;
        const found = VIVADO_SYNTH_REPORT_STRATEGIES.find((r) => r.name === e.target.value);
        const descEl = document.getElementById('vsd-synth-rpt-desc');
        if (descEl && found) descEl.textContent = found.description;
      });
      document.getElementById('vsd-synth-flatten')?.addEventListener('change', (e) => {
        draft.synthesis.flattenHierarchy = e.target.value;
      });
      document.getElementById('vsd-synth-fsm')?.addEventListener('change', (e) => {
        draft.synthesis.fsmExtraction = e.target.value;
      });
      document.getElementById('vsd-synth-res')?.addEventListener('change', (e) => {
        draft.synthesis.resourceSharing = e.target.value;
      });
      document.getElementById('vsd-synth-retiming')?.addEventListener('change', (e) => {
        draft.synthesis.retiming = Boolean(e.target.checked);
      });
      return;
    }

    if (activeCategory === 'implementation') {
      const selectedStrat = VIVADO_IMPL_STRATEGIES.find((s) => s.name === draft.implementation.strategy) || VIVADO_IMPL_STRATEGIES[0];
      const selectedRpt = VIVADO_IMPL_REPORT_STRATEGIES.find((r) => r.name === draft.implementation.reportStrategy) || VIVADO_IMPL_REPORT_STRATEGIES[0];

      const groupNames = ['Default', 'Performance', 'Congestion', 'Area', 'Power', 'Flow'];
      const optGroupsHtml = groupNames.map((grp) => {
        const items = VIVADO_IMPL_STRATEGIES.filter((s) => s.group === grp);
        if (!items.length) return '';
        return `<optgroup label="${escapeHtml(grp)} (${items.length})">${items.map((s) => `<option value="${escapeHtml(s.name)}"${s.name === draft.implementation.strategy ? ' selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</optgroup>`;
      }).join('');

      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Project Settings — Implementation (impl_1)</span>
          <span class="vsd-section-badge">VDI2025.psg • 33 Strategies</span>
        </div>
        <div class="vsd-form-grid">
          <label class="vsd-label" for="vsd-impl-strat">Strategy:</label>
          <select id="vsd-impl-strat" class="vsd-select">${optGroupsHtml}</select>

          <div class="vsd-desc-box" id="vsd-impl-strat-desc">
            <strong>${escapeHtml(selectedStrat.name)}</strong> <span style="color:var(--viv-text-muted);">(${escapeHtml(selectedStrat.flow)})</span>:
            ${escapeHtml(selectedStrat.description)}
            <div class="vsd-desc-flags">${escapeHtml(selectedStrat.flags)}</div>
          </div>

          <label class="vsd-label" for="vsd-impl-rpt">Report Strategy:</label>
          <select id="vsd-impl-rpt" class="vsd-select">
            ${VIVADO_IMPL_REPORT_STRATEGIES.map((r) => `<option value="${escapeHtml(r.name)}"${r.name === draft.implementation.reportStrategy ? ' selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}
          </select>

          <span class="vsd-label"></span>
          <div id="vsd-impl-rpt-desc" style="font-size:11px;color:var(--viv-text-muted);margin-top:-4px;">${escapeHtml(selectedRpt.description)}</div>

          <span class="vsd-label">Post-Place Optimization:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-impl-physopt"${draft.implementation.enablePhysOpt ? ' checked' : ''} />
            <span>Enable <code>phys_opt_design</code> (post-place timing &amp; fanout optimization)</span>
          </label>

          <span class="vsd-label">Post-Route Optimization:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-impl-postroute"${draft.implementation.enablePostRoutePhysOpt ? ' checked' : ''} />
            <span>Enable post-route <code>phys_opt_design</code> (setup/hold closure after routing)</span>
          </label>
        </div>
      `;

      document.getElementById('vsd-impl-strat')?.addEventListener('change', (e) => {
        draft.implementation.strategy = e.target.value;
        const found = VIVADO_IMPL_STRATEGIES.find((s) => s.name === e.target.value) || VIVADO_IMPL_STRATEGIES[0];
        const descEl = document.getElementById('vsd-impl-strat-desc');
        if (descEl) {
          descEl.innerHTML = `<strong>${escapeHtml(found.name)}</strong> <span style="color:var(--viv-text-muted);">(${escapeHtml(found.flow)})</span>: ${escapeHtml(found.description)}<div class="vsd-desc-flags">${escapeHtml(found.flags)}</div>`;
        }
        // Auto-sync phys_opt toggles when choosing explicit Flow_Run* or PostRoute strategies
        if (/PostRoutePhysOpt/i.test(found.name)) {
          draft.implementation.enablePhysOpt = true;
          draft.implementation.enablePostRoutePhysOpt = true;
          const p1 = document.getElementById('vsd-impl-physopt');
          const p2 = document.getElementById('vsd-impl-postroute');
          if (p1) p1.checked = true;
          if (p2) p2.checked = true;
        } else if (/Flow_RunPhysOpt|Performance_/i.test(found.name)) {
          draft.implementation.enablePhysOpt = true;
          const p1 = document.getElementById('vsd-impl-physopt');
          if (p1) p1.checked = true;
        }
      });
      document.getElementById('vsd-impl-rpt')?.addEventListener('change', (e) => {
        draft.implementation.reportStrategy = e.target.value;
        const found = VIVADO_IMPL_REPORT_STRATEGIES.find((r) => r.name === e.target.value);
        const descEl = document.getElementById('vsd-impl-rpt-desc');
        if (descEl && found) descEl.textContent = found.description;
      });
      document.getElementById('vsd-impl-physopt')?.addEventListener('change', (e) => {
        draft.implementation.enablePhysOpt = Boolean(e.target.checked);
      });
      document.getElementById('vsd-impl-postroute')?.addEventListener('change', (e) => {
        draft.implementation.enablePostRoutePhysOpt = Boolean(e.target.checked);
      });
      return;
    }

    if (activeCategory === 'bitstream') {
      const buildBitPreview = () => {
        const lines = [
          `set_property BITSTREAM.GENERAL.COMPRESS ${draft.bitstream.compress ? 'TRUE' : 'FALSE'} [current_design]`,
          `set_property CONFIG_VOLTAGE ${draft.bitstream.configVoltage} [current_design]`,
          `set_property CFGBVS ${draft.bitstream.cfgbvs} [current_design]`,
        ];
        if (draft.bitstream.spiBuswidth !== 'None') {
          lines.push(`set_property BITSTREAM.CONFIG.SPI_BUSWIDTH ${draft.bitstream.spiBuswidth} [current_design]`);
        }
        lines.push(`write_bitstream -force${draft.bitstream.binFile ? ' -bin_file' : ''} ${draft.general.topModule || 'top'}.bit`);
        return lines.join('\n');
      };

      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Project Settings — Bitstream (write_bitstream)</span>
          <span class="vsd-section-badge">Basys 3 QSPI Flash</span>
        </div>
        <div class="vsd-form-grid">
          <span class="vsd-label">BITSTREAM.GENERAL.COMPRESS:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-bit-compress"${draft.bitstream.compress ? ' checked' : ''} />
            <span>Compress bitstream (recommended for Basys 3 QSPI flash &amp; faster USB programming)</span>
          </label>

          <span class="vsd-label">-bin_file:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-bit-bin"${draft.bitstream.binFile ? ' checked' : ''} />
            <span>Generate raw binary configuration file (<code>.bin</code>) alongside <code>.bit</code></span>
          </label>

          <label class="vsd-label" for="vsd-bit-v">CONFIG_VOLTAGE:</label>
          <select id="vsd-bit-v" class="vsd-select">
            <option value="3.3"${draft.bitstream.configVoltage === '3.3' ? ' selected' : ''}>3.3 V (Digilent Basys 3 Default)</option>
            <option value="2.5"${draft.bitstream.configVoltage === '2.5' ? ' selected' : ''}>2.5 V</option>
            <option value="1.8"${draft.bitstream.configVoltage === '1.8' ? ' selected' : ''}>1.8 V</option>
          </select>

          <label class="vsd-label" for="vsd-bit-cfgbvs">CFGBVS:</label>
          <select id="vsd-bit-cfgbvs" class="vsd-select">
            <option value="VCCO"${draft.bitstream.cfgbvs === 'VCCO' ? ' selected' : ''}>VCCO (Bank 0 powered at 2.5V / 3.3V — Basys 3)</option>
            <option value="GND"${draft.bitstream.cfgbvs === 'GND' ? ' selected' : ''}>GND (Bank 0 powered at 1.8V or less)</option>
          </select>

          <label class="vsd-label" for="vsd-bit-spi">SPI_BUSWIDTH:</label>
          <select id="vsd-bit-spi" class="vsd-select">
            <option value="4"${draft.bitstream.spiBuswidth === '4' ? ' selected' : ''}>4 (Quad-SPI — Basys 3 Spansion Flash)</option>
            <option value="2"${draft.bitstream.spiBuswidth === '2' ? ' selected' : ''}>2 (Dual-SPI)</option>
            <option value="1"${draft.bitstream.spiBuswidth === '1' ? ' selected' : ''}>1 (Single-SPI)</option>
            <option value="None"${draft.bitstream.spiBuswidth === 'None' ? ' selected' : ''}>None</option>
          </select>

          <div class="vsd-desc-box">
            <strong>Generated Bitstream Tcl / XDC Directives:</strong>
            <pre id="vsd-bit-preview" class="vsd-desc-flags" style="margin-bottom:0;white-space:pre-wrap;">${escapeHtml(buildBitPreview())}</pre>
          </div>
        </div>
      `;

      const updateBitPreview = () => {
        const pre = document.getElementById('vsd-bit-preview');
        if (pre) pre.textContent = buildBitPreview();
      };
      document.getElementById('vsd-bit-compress')?.addEventListener('change', (e) => {
        draft.bitstream.compress = Boolean(e.target.checked);
        updateBitPreview();
      });
      document.getElementById('vsd-bit-bin')?.addEventListener('change', (e) => {
        draft.bitstream.binFile = Boolean(e.target.checked);
        updateBitPreview();
      });
      document.getElementById('vsd-bit-v')?.addEventListener('change', (e) => {
        draft.bitstream.configVoltage = e.target.value;
        updateBitPreview();
      });
      document.getElementById('vsd-bit-cfgbvs')?.addEventListener('change', (e) => {
        draft.bitstream.cfgbvs = e.target.value;
        updateBitPreview();
      });
      document.getElementById('vsd-bit-spi')?.addEventListener('change', (e) => {
        draft.bitstream.spiBuswidth = e.target.value;
        updateBitPreview();
      });
      return;
    }

    if (activeCategory === 'text-editor') {
      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Tool Settings — Text Editor</span>
          <span class="vsd-section-badge">Verilog / SystemVerilog / XDC</span>
        </div>
        <div class="vsd-form-grid">
          <label class="vsd-label" for="vsd-ed-fontsize">Font size:</label>
          <select id="vsd-ed-fontsize" class="vsd-select">
            ${[12, 13, 14, 15, 16, 17, 18].map((px) => `<option value="${px}"${draftEditor.fontSize === px ? ' selected' : ''}>${px} px</option>`).join('')}
          </select>

          <label class="vsd-label" for="vsd-ed-tabsize">Tab width:</label>
          <select id="vsd-ed-tabsize" class="vsd-select">
            <option value="2"${draftEditor.tabSize === 2 ? ' selected' : ''}>2 spaces</option>
            <option value="4"${draftEditor.tabSize === 4 ? ' selected' : ''}>4 spaces</option>
          </select>

          <span class="vsd-label">Word wrap:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-ed-wrap"${draftEditor.wordWrap ? ' checked' : ''} />
            <span>Wrap long HDL / XDC lines inside the editor viewport</span>
          </label>

          <span class="vsd-label">Code completion:</span>
          <label class="vsd-check-row">
            <input type="checkbox" id="vsd-ed-ac"${draftEditor.autocompleteEnabled ? ' checked' : ''} />
            <span>Enable Verilog / SystemVerilog / XDC &amp; project symbol autocomplete</span>
          </label>
        </div>
      `;

      document.getElementById('vsd-ed-fontsize')?.addEventListener('change', (e) => {
        draftEditor.fontSize = Number(e.target.value) || 13;
      });
      document.getElementById('vsd-ed-tabsize')?.addEventListener('change', (e) => {
        draftEditor.tabSize = Number(e.target.value) === 4 ? 4 : 2;
      });
      document.getElementById('vsd-ed-wrap')?.addEventListener('change', (e) => {
        draftEditor.wordWrap = Boolean(e.target.checked);
      });
      document.getElementById('vsd-ed-ac')?.addEventListener('change', (e) => {
        draftEditor.autocompleteEnabled = Boolean(e.target.checked);
      });
      return;
    }

    if (activeCategory === 'display') {
      formPanelEl.innerHTML = `
        <div class="vsd-section-head">
          <span class="vsd-section-title">Tool Settings — Display &amp; Theme</span>
          <span class="vsd-section-badge">Workbench Appearance</span>
        </div>
        <div class="vsd-form-grid">
          <label class="vsd-label" for="vsd-disp-theme">Color theme:</label>
          <select id="vsd-disp-theme" class="vsd-select">
            <option value="light"${draftTheme === 'light' ? ' selected' : ''}>Vivado 2025.2 Light (Default Desktop)</option>
            <option value="dark"${draftTheme === 'dark' ? ' selected' : ''}>Vivado 2025.2 Dark Mode</option>
          </select>

          <label class="vsd-label" for="vsd-disp-layout">Workspace layout preset:</label>
          <select id="vsd-disp-layout" class="vsd-select">
            <option value="default"${draftLayout === 'default' ? ' selected' : ''}>Default Layout</option>
            <option value="io-planning"${draftLayout === 'io-planning' ? ' selected' : ''}>I/O Planning</option>
            <option value="simulation"${draftLayout === 'simulation' ? ' selected' : ''}>Simulation</option>
            <option value="schematic"${draftLayout === 'schematic' ? ' selected' : ''}>Schematic Analysis</option>
            <option value="hardware"${draftLayout === 'hardware' ? ' selected' : ''}>Hardware Manager</option>
          </select>
        </div>
      `;

      document.getElementById('vsd-disp-theme')?.addEventListener('change', (e) => {
        draftTheme = e.target.value === 'dark' ? 'dark' : 'light';
      });
      document.getElementById('vsd-disp-layout')?.addEventListener('change', (e) => {
        draftLayout = e.target.value || 'default';
      });
    }
  };

  const commitApply = () => {
    // Clean up empty generics rows before emitting
    const cleanedGenerics = (draft.synthesis.generics || [])
      .map((g) => ({ name: String(g.name || '').trim(), value: String(g.value ?? '').trim() }))
      .filter((g) => g.name.length > 0);
    const cleanProjectSettings = {
      ...draft,
      general: {
        ...draft.general,
        projectName: String(draft.general.projectName || '').trim() || project?.name || 'project_1',
        topModule: String(draft.general.topModule || '').trim(),
        simTop: String(draft.general.simTop || '').trim(),
      },
      simulation: {
        ...draft.simulation,
        simTop: String(draft.simulation.simTop || draft.general.simTop || '').trim(),
      },
      synthesis: {
        ...draft.synthesis,
        generics: cleanedGenerics,
      },
    };
    if (typeof onApply === 'function') {
      onApply({
        projectSettings: cleanProjectSettings,
        general: cleanProjectSettings.general,
        editorSettings: { ...draftEditor },
        theme: draftTheme,
        layout: draftLayout,
      });
    }
  };

  document.getElementById('vsd-nav-filter')?.addEventListener('input', (e) => {
    navFilter = e.target.value || '';
    renderSidebar();
  });
  document.getElementById('vsd-close-x')?.addEventListener('click', close);
  document.getElementById('vsd-btn-cancel')?.addEventListener('click', close);
  document.getElementById('vsd-btn-apply')?.addEventListener('click', () => {
    commitApply();
    showToast('✓ Settings applied');
  });
  document.getElementById('vsd-btn-ok')?.addEventListener('click', () => {
    commitApply();
    close();
  });
  document.getElementById('vsd-btn-reset-defaults')?.addEventListener('click', () => {
    draft = getDefaultProjectSettings({
      name: project?.name,
      topModule: project?.topModule,
      simTop: project?.simTop,
      settings: {},
    });
    draftEditor = { fontSize: 13, tabSize: 2, wordWrap: false, autocompleteEnabled: true };
    draftTheme = 'light';
    draftLayout = 'default';
    renderForm();
    showToast('Restored factory defaults (click Apply or OK to save)');
  });

  renderSidebar();
  renderForm();
  return { close };
}
