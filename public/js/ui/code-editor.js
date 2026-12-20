/* ============================================================================
 * WEBverilog.FPGA — AMD Vivado 2025.2 Professional HDL / XDC / Tcl Code Editor
 * File: public/js/ui/code-editor.js
 * Zero-CDN, 60fps, Light & Dark Mode ([data-theme="dark"]), 100% Native Textarea
 * ============================================================================ */

/* ----------------------------------------------------------------------------
 * Language Detection & Lexical Definitions
 * -------------------------------------------------------------------------- */
const VERILOG_CONTROL_KEYWORDS = new Set([
  'module', 'endmodule', 'macromodule', 'always', 'always_ff', 'always_comb',
  'always_latch', 'initial', 'final', 'assign', 'deassign', 'force', 'release',
  'begin', 'end', 'if', 'else', 'case', 'casex', 'casez', 'endcase', 'default',
  'for', 'while', 'do', 'repeat', 'forever', 'break', 'continue', 'return',
  'posedge', 'negedge', 'edge', 'generate', 'endgenerate', 'task', 'endtask',
  'function', 'endfunction', 'automatic', 'static', 'fork', 'join', 'join_any',
  'join_none', 'disable', 'wait', 'unique', 'priority', 'inside', 'interface',
  'endinterface', 'modport', 'package', 'endpackage', 'import', 'export',
  'class', 'endclass', 'assert', 'assume', 'cover', 'property', 'endproperty',
  'or', 'and', 'not', 'nand', 'nor', 'xor', 'xnor', 'buf', 'notif0', 'notif1',
  'bufif0', 'bufif1', 'specify', 'endspecify', 'primitive', 'endprimitive',
  'table', 'endtable', 'defparam', 'specparam', 'null', 'this', 'super', 'new',
  'virtual', 'extern', 'extends', 'implements', 'pure', 'local', 'protected',
  'constraint', 'with', 'iff', 'clocking', 'endclocking',
]);

const VERILOG_TYPE_KEYWORDS = new Set([
  'input', 'output', 'inout', 'ref', 'wire', 'reg', 'logic', 'bit', 'byte',
  'shortint', 'int', 'longint', 'integer', 'real', 'shortreal', 'realtime',
  'time', 'parameter', 'localparam', 'genvar', 'typedef', 'enum', 'struct',
  'union', 'packed', 'signed', 'unsigned', 'const', 'var', 'void', 'string',
  'event', 'tri', 'tri0', 'tri1', 'triand', 'trior', 'trireg', 'wand', 'wor',
  'supply0', 'supply1', 'uwire', 'chandle',
]);

const XILINX_PRIMITIVES = new Set([
  'FDCE', 'FDRE', 'FDPE', 'FDSE', 'FD', 'FDC', 'FDE', 'FDP', 'FDR', 'FDS',
  'LDCE', 'LDPE', 'LUT1', 'LUT2', 'LUT3', 'LUT4', 'LUT5', 'LUT6', 'LUT6_2',
  'CARRY4', 'MUXF7', 'MUXF8', 'BUFG', 'BUFGCE', 'BUFGCTRL', 'BUFH', 'BUFHCE',
  'BUFIO', 'BUFR', 'BUFMR', 'IBUF', 'IBUFDS', 'IBUFG', 'IBUFGDS', 'OBUF',
  'OBUFDS', 'OBUFT', 'IOBUF', 'IOBUFDS', 'IDDR', 'ODDR', 'ISERDESE2',
  'OSERDESE2', 'IDELAYE2', 'IDELAYCTRL', 'RAMB18E1', 'RAMB36E1', 'FIFO18E1',
  'FIFO36E1', 'DSP48E1', 'MMCME2_BASE', 'MMCME2_ADV', 'PLLE2_BASE',
  'PLLE2_ADV', 'STARTUPE2', 'XADC', 'SRL16E', 'SRLC32E', 'RAM32M', 'RAM64M',
  'RAM32X1S', 'RAM64X1S', 'RAM128X1S', 'RAM256X1S', 'RAM32X1D', 'RAM64X1D',
  'GND', 'VCC', 'KEEPER', 'PULLDOWN', 'PULLUP',
]);

const XDC_TCL_COMMANDS = new Set([
  'set_property', 'get_property', 'reset_property', 'list_property',
  'create_clock', 'create_generated_clock', 'get_ports', 'get_pins',
  'get_cells', 'get_nets', 'get_clocks', 'get_bels', 'get_sites',
  'all_inputs', 'all_outputs', 'all_registers', 'all_clocks',
  'set_input_delay', 'set_output_delay', 'set_false_path',
  'set_multicycle_path', 'set_max_delay', 'set_min_delay', 'set_clock_groups',
  'set_clock_uncertainty', 'set_clock_latency', 'set_load', 'set_driving_cell',
  'set_case_analysis', 'set_disable_timing', 'group_path', 'current_design',
  'current_instance', 'set', 'unset', 'puts', 'if', 'else', 'elseif', 'for',
  'foreach', 'while', 'switch', 'proc', 'return', 'expr', 'list', 'lindex',
  'llength', 'lappend', 'string', 'regexp', 'regsub', 'format', 'source',
  'read_verilog', 'read_vhdl', 'read_xdc', 'synth_design', 'opt_design',
  'place_design', 'phys_opt_design', 'route_design', 'write_bitstream',
  'write_checkpoint', 'open_checkpoint', 'report_timing_summary',
  'report_timing', 'report_utilization', 'report_drc', 'report_methodology',
  'report_power', 'report_clocks', 'open_project', 'close_project',
  'launch_runs', 'wait_on_run', 'open_run', 'reset_run', 'add_files',
]);

const XDC_PROPERTIES = new Set([
  'PACKAGE_PIN', 'IOSTANDARD', 'CFGBVS', 'CONFIG_VOLTAGE', 'LOC', 'BEL',
  'CLOCK_DEDICATED_ROUTE', 'PULLUP', 'PULLDOWN', 'KEEPER', 'SLEW', 'DRIVE',
  'DIFF_TERM', 'IN_TERM', 'MARK_DEBUG', 'DONT_TOUCH', 'KEEP', 'KEEP_HIERARCHY',
  'ASYNC_REG', 'IOB', 'PROHIBIT', 'LVCMOS33', 'LVCMOS25', 'LVCMOS18',
  'LVCMOS15', 'LVCMOS12', 'LVDS_25', 'TMDS_33', 'SSTL135', 'SSTL15', 'VCCO',
  'GND', 'TRUE', 'FALSE', 'FAST', 'SLOW', 'NONE', 'YES', 'NO',
  'BITSTREAM.GENERAL.COMPRESS', 'BITSTREAM.CONFIG.CONFIGRATE',
  'BITSTREAM.CONFIG.SPI_BUSWIDTH', 'BITSTREAM.CONFIG.UNUSEDPIN',
]);

const VERILOG_DIRECTIVES_LIST = [
  '`timescale 1ns / 1ps', '`define', '`include', '`ifdef', '`ifndef',
  '`elsif', '`else', '`endif', '`undef', '`default_nettype none',
  '`default_nettype wire', '`resetall',
];

const VERILOG_SYSTASKS_LIST = [
  '$display', '$write', '$strobe', '$monitor', '$finish', '$stop',
  '$dumpfile', '$dumpvars', '$dumpoff', '$dumpon', '$readmemh', '$readmemb',
  '$signed', '$unsigned', '$clog2', '$time', '$realtime', '$stime',
  '$random', '$urandom', '$urandom_range', '$bits', '$fopen', '$fclose',
];

const BASYS3_XDC_SUGGESTIONS = [
  { name: 'W5', kind: 'pin', detail: 'Basys 3 100MHz Clock (clk)' },
  { name: 'U16', kind: 'pin', detail: 'Basys 3 LED[0]' },
  { name: 'E19', kind: 'pin', detail: 'Basys 3 LED[1]' },
  { name: 'U19', kind: 'pin', detail: 'Basys 3 LED[2]' },
  { name: 'V19', kind: 'pin', detail: 'Basys 3 LED[3]' },
  { name: 'W18', kind: 'pin', detail: 'Basys 3 LED[4]' },
  { name: 'U15', kind: 'pin', detail: 'Basys 3 LED[5]' },
  { name: 'U14', kind: 'pin', detail: 'Basys 3 LED[6]' },
  { name: 'V14', kind: 'pin', detail: 'Basys 3 LED[7]' },
  { name: 'V17', kind: 'pin', detail: 'Basys 3 SW[0]' },
  { name: 'V16', kind: 'pin', detail: 'Basys 3 SW[1]' },
  { name: 'W16', kind: 'pin', detail: 'Basys 3 SW[2]' },
  { name: 'W17', kind: 'pin', detail: 'Basys 3 SW[3]' },
  { name: 'W15', kind: 'pin', detail: 'Basys 3 SW[4]' },
  { name: 'V15', kind: 'pin', detail: 'Basys 3 SW[5]' },
  { name: 'W14', kind: 'pin', detail: 'Basys 3 SW[6]' },
  { name: 'W13', kind: 'pin', detail: 'Basys 3 SW[7]' },
  { name: 'U18', kind: 'pin', detail: 'Basys 3 btnC (Center)' },
  { name: 'T18', kind: 'pin', detail: 'Basys 3 btnU (Up)' },
  { name: 'W19', kind: 'pin', detail: 'Basys 3 btnL (Left)' },
  { name: 'T17', kind: 'pin', detail: 'Basys 3 btnR (Right)' },
  { name: 'U17', kind: 'pin', detail: 'Basys 3 btnD (Down)' },
  { name: 'W7', kind: 'pin', detail: 'Basys 3 7-Seg CA (seg[0])' },
  { name: 'W6', kind: 'pin', detail: 'Basys 3 7-Seg CB (seg[1])' },
  { name: 'U8', kind: 'pin', detail: 'Basys 3 7-Seg CC (seg[2])' },
  { name: 'V8', kind: 'pin', detail: 'Basys 3 7-Seg CD (seg[3])' },
  { name: 'U5', kind: 'pin', detail: 'Basys 3 7-Seg CE (seg[4])' },
  { name: 'V5', kind: 'pin', detail: 'Basys 3 7-Seg CF (seg[5])' },
  { name: 'U7', kind: 'pin', detail: 'Basys 3 7-Seg CG (seg[6])' },
  { name: 'V7', kind: 'pin', detail: 'Basys 3 7-Seg DP' },
  { name: 'U2', kind: 'pin', detail: 'Basys 3 Anode an[0]' },
  { name: 'U4', kind: 'pin', detail: 'Basys 3 Anode an[1]' },
  { name: 'V4', kind: 'pin', detail: 'Basys 3 Anode an[2]' },
  { name: 'W4', kind: 'pin', detail: 'Basys 3 Anode an[3]' },
  { name: 'B18', kind: 'pin', detail: 'Basys 3 UART Rx (RsRx)' },
  { name: 'A18', kind: 'pin', detail: 'Basys 3 UART Tx (RsTx)' },
  { name: 'P19', kind: 'pin', detail: 'Basys 3 VGA Hsync' },
  { name: 'R19', kind: 'pin', detail: 'Basys 3 VGA Vsync' },
  { name: 'LVCMOS33', kind: 'prop', detail: '3.3V CMOS I/O Standard' },
  { name: 'PACKAGE_PIN', kind: 'prop', detail: 'Pin location constraint' },
  { name: 'IOSTANDARD', kind: 'prop', detail: 'I/O signaling standard' },
  { name: 'CFGBVS', kind: 'prop', detail: 'Configuration bank voltage select' },
  { name: 'CONFIG_VOLTAGE', kind: 'prop', detail: 'Configuration voltage (3.3)' },
  { name: '-dict', kind: 'flag', detail: 'Property dictionary flag' },
  { name: '-period', kind: 'flag', detail: 'Clock period in ns' },
  { name: '-waveform', kind: 'flag', detail: 'Clock rise/fall edge list' },
  { name: '-name', kind: 'flag', detail: 'Constraint object name' },
  { name: '-add', kind: 'flag', detail: 'Add constraint without overwrite' },
];

const VERILOG_FOLD_OPENERS = new Map([
  ['module', 'endmodule'],
  ['macromodule', 'endmodule'],
  ['begin', 'end'],
  ['case', 'endcase'],
  ['casex', 'endcase'],
  ['casez', 'endcase'],
  ['function', 'endfunction'],
  ['task', 'endtask'],
  ['generate', 'endgenerate'],
]);

const VERILOG_FOLD_CLOSERS = new Set([
  'endmodule', 'end', 'endcase', 'endfunction', 'endtask', 'endgenerate',
]);

const VERILOG_NON_JUMP_WORDS = new Set([
  ...VERILOG_CONTROL_KEYWORDS,
  ...VERILOG_TYPE_KEYWORDS,
]);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}

export function detectLanguageFromPath(filePath = '', explicit = 'auto') {
  const lang = String(explicit || 'auto').toLowerCase().trim();
  if (lang && lang !== 'auto') {
    if (lang === 'v' || lang === 'sv' || lang === 'vh' || lang === 'svh' || lang === 'systemverilog') {
      return 'verilog';
    }
    if (lang === 'xdc' || lang === 'tcl' || lang === 'json' || lang === 'verilog') {
      return lang;
    }
    return 'plain';
  }
  const lower = String(filePath || '').toLowerCase();
  if (/\.(v|sv|vh|svh|veo)$/.test(lower)) return 'verilog';
  if (/\.xdc$/.test(lower)) return 'xdc';
  if (/\.tcl$/.test(lower)) return 'tcl';
  if (/\.(json|xci)$/.test(lower)) return 'json';
  return 'verilog';
}

/* ----------------------------------------------------------------------------
 * Fast Single-Pass Tokenizers (Zero-Gap Offset-Preserving)
 * Each token: { type: string, text: string, start: number, end: number }
 * -------------------------------------------------------------------------- */
function tokenizeVerilog(code) {
  const tokens = [];
  const len = code.length;
  let i = 0;

  const push = (type, start, end) => {
    if (end > start) {
      tokens.push({ type, text: code.slice(start, end), start, end });
    }
  };

  while (i < len) {
    const ch = code[i];
    const next = i + 1 < len ? code[i + 1] : '';

    // Whitespace / Newlines
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      const start = i;
      i++;
      while (i < len) {
        const c = code[i];
        if (c === ' ' || c === '\t' || c === '\r' || c === '\n') i++;
        else break;
      }
      push('ws', start, i);
      continue;
    }

    // Line comment //
    if (ch === '/' && next === '/') {
      const start = i;
      i += 2;
      while (i < len && code[i] !== '\n') i++;
      push('comment', start, i);
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < len) {
        if (code[i] === '*' && i + 1 < len && code[i + 1] === '/') {
          i += 2;
          break;
        }
        i++;
      }
      push('comment', start, i);
      continue;
    }

    // String literal "..."
    if (ch === '"') {
      const start = i;
      i++;
      while (i < len && code[i] !== '\n') {
        if (code[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (code[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      push('str', start, i);
      continue;
    }

    // Compiler directive `timescale, `define, ...
    if (ch === '`') {
      const start = i;
      i++;
      while (i < len && /[A-Za-z0-9_$]/.test(code[i])) i++;
      push('dir', start, i);
      continue;
    }

    // System task / function $display, $clog2, ...
    if (ch === '$' && i + 1 < len && /[A-Za-z_]/.test(code[i + 1])) {
      const start = i;
      i += 2;
      while (i < len && /[A-Za-z0-9_$]/.test(code[i])) i++;
      push('sys', start, i);
      continue;
    }

    // Unsized SystemVerilog fill literal ('0, '1, 'x, 'z) or unsized based literal ('hFF, 'b1010, 'd12)
    if (ch === '\'') {
      const sub = code.slice(i);
      const m = sub.match(/^'(?:[sS]?[bB][01xXzZ?_]+|[sS]?[oO][0-7xXzZ?_]+|[sS]?[dD][0-9xXzZ?_]+|[sS]?[hH][0-9a-fA-FxXzZ?_]+|[01xXzZ])/);
      if (m) {
        const start = i;
        i += m[0].length;
        push('num', start, i);
        continue;
      }
    }

    // Sized or decimal/float number (e.g., 26'd50_000_000, 8'hFF, 4'b1010, 3.14e-2, 100)
    if (ch >= '0' && ch <= '9') {
      const sub = code.slice(i);
      const m = sub.match(/^[0-9][0-9_]*(?:\s*'[sS]?(?:[bB][01xXzZ?_]+|[oO][0-7xXzZ?_]+|[dD][0-9xXzZ?_]+|[hH][0-9a-fA-FxXzZ?_]+)|(?:\.[0-9_]+)?(?:[eE][+-]?[0-9_]+)?)/);
      if (m) {
        const start = i;
        i += m[0].length;
        push('num', start, i);
        continue;
      }
    }

    // Identifier / Keyword / Primitive
    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_') {
      const start = i;
      i++;
      while (i < len && /[A-Za-z0-9_$]/.test(code[i])) i++;
      const word = code.slice(start, i);
      if (VERILOG_CONTROL_KEYWORDS.has(word)) {
        push('kw', start, i);
      } else if (VERILOG_TYPE_KEYWORDS.has(word)) {
        push('type', start, i);
      } else if (XILINX_PRIMITIVES.has(word)) {
        push('prim', start, i);
      } else {
        push('ident', start, i);
      }
      continue;
    }

    // Brackets / Punctuation
    if (ch === '(' || ch === ')' || ch === '[' || ch === ']' || ch === '{' || ch === '}') {
      push('punct', i, i + 1);
      i++;
      continue;
    }

    // Multi-char operators
    if ('<>=!&|^+-*/%?:~@#'.includes(ch)) {
      const start = i;
      const three = code.slice(i, i + 3);
      const two = code.slice(i, i + 2);
      if (three === '===' || three === '!==' || three === '<<<' || three === '>>>') {
        i += 3;
      } else if (
        two === '<=' || two === '>=' || two === '==' || two === '!=' ||
        two === '&&' || two === '||' || two === '<<' || two === '>>' ||
        two === '+:' || two === '-:' || two === '**' || two === '->'
      ) {
        i += 2;
      } else {
        i += 1;
      }
      push('op', start, i);
      continue;
    }

    // Everything else (semicolon, comma, dot, etc.)
    push('plain', i, i + 1);
    i++;
  }

  return tokens;
}

function tokenizeXdcTcl(code) {
  const tokens = [];
  const len = code.length;
  let i = 0;

  const push = (type, start, end) => {
    if (end > start) {
      tokens.push({ type, text: code.slice(start, end), start, end });
    }
  };

  while (i < len) {
    const ch = code[i];

    // Whitespace / Newlines
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      const start = i;
      i++;
      while (i < len) {
        const c = code[i];
        if (c === ' ' || c === '\t' || c === '\r' || c === '\n') i++;
        else break;
      }
      push('ws', start, i);
      continue;
    }

    // Comment #...
    if (ch === '#') {
      const start = i;
      i++;
      while (i < len && code[i] !== '\n') i++;
      push('comment', start, i);
      continue;
    }

    // String "..."
    if (ch === '"') {
      const start = i;
      i++;
      while (i < len && code[i] !== '\n') {
        if (code[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (code[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      push('str', start, i);
      continue;
    }

    // Tcl variable $var or ${var}
    if (ch === '$') {
      const start = i;
      i++;
      if (i < len && code[i] === '{') {
        while (i < len && code[i] !== '}' && code[i] !== '\n') i++;
        if (i < len && code[i] === '}') i++;
      } else {
        while (i < len && /[A-Za-z0-9_:]/.test(code[i])) i++;
      }
      push('sys', start, i);
      continue;
    }

    // Option flag -dict, -period, -waveform, -name, -add
    if (ch === '-' && i + 1 < len && /[A-Za-z_]/.test(code[i + 1])) {
      const prev = i > 0 ? code[i - 1] : ' ';
      if (/\s|\[|\{/.test(prev)) {
        const start = i;
        i += 2;
        while (i < len && /[A-Za-z0-9_-]/.test(code[i])) i++;
        push('dir', start, i);
        continue;
      }
    }

    // Numbers (including negative numbers or floats like 10.000, 3.3)
    if ((ch >= '0' && ch <= '9') || (ch === '-' && i + 1 < len && code[i + 1] >= '0' && code[i + 1] <= '9')) {
      const prev = i > 0 ? code[i - 1] : ' ';
      if (ch !== '-' || /[\s\[{,(]/.test(prev)) {
        const sub = code.slice(i);
        const m = sub.match(/^-?[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/);
        if (m) {
          const start = i;
          i += m[0].length;
          push('num', start, i);
          continue;
        }
      }
    }

    // Words (commands, properties, dotted properties like BITSTREAM.GENERAL.COMPRESS)
    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_') {
      const start = i;
      i++;
      while (i < len && /[A-Za-z0-9_.]/.test(code[i])) i++;
      const word = code.slice(start, i);
      if (XDC_TCL_COMMANDS.has(word)) {
        push('kw', start, i);
      } else if (XDC_PROPERTIES.has(word)) {
        push('type', start, i);
      } else {
        push('ident', start, i);
      }
      continue;
    }

    // Brackets
    if (ch === '(' || ch === ')' || ch === '[' || ch === ']' || ch === '{' || ch === '}') {
      push('punct', i, i + 1);
      i++;
      continue;
    }

    push('plain', i, i + 1);
    i++;
  }

  return tokens;
}

function tokenizeJson(code) {
  const tokens = [];
  const len = code.length;
  let i = 0;

  const push = (type, start, end) => {
    if (end > start) {
      tokens.push({ type, text: code.slice(start, end), start, end });
    }
  };

  while (i < len) {
    const ch = code[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      const start = i;
      i++;
      while (i < len && (code[i] === ' ' || code[i] === '\t' || code[i] === '\r' || code[i] === '\n')) i++;
      push('ws', start, i);
      continue;
    }
    if (ch === '"') {
      const start = i;
      i++;
      while (i < len && code[i] !== '\n') {
        if (code[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (code[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      // Peek ahead for ':' to distinguish object key from value string
      let k = i;
      while (k < len && (code[k] === ' ' || code[k] === '\t')) k++;
      push(code[k] === ':' ? 'type' : 'str', start, i);
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '-' && i + 1 < len && code[i + 1] >= '0' && code[i + 1] <= '9')) {
      const m = code.slice(i).match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (m) {
        const start = i;
        i += m[0].length;
        push('num', start, i);
        continue;
      }
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      const start = i;
      i++;
      while (i < len && /[A-Za-z0-9_]/.test(code[i])) i++;
      const word = code.slice(start, i);
      push(word === 'true' || word === 'false' || word === 'null' ? 'kw' : 'plain', start, i);
      continue;
    }
    if (ch === '[' || ch === ']' || ch === '{' || ch === '}') {
      push('punct', i, i + 1);
      i++;
      continue;
    }
    push('plain', i, i + 1);
    i++;
  }
  return tokens;
}

function tokenizeCode(code, language = 'verilog') {
  const text = String(code ?? '');
  const lang = detectLanguageFromPath('', language);
  if (lang === 'xdc' || lang === 'tcl') return tokenizeXdcTcl(text);
  if (lang === 'json') return tokenizeJson(text);
  if (lang === 'plain') {
    return text.length ? [{ type: 'plain', text, start: 0, end: text.length }] : [];
  }
  return tokenizeVerilog(text);
}

const TOKEN_CLASS_MAP = {
  kw: 'vce-tok-kw',
  type: 'vce-tok-type',
  dir: 'vce-tok-dir',
  sys: 'vce-tok-sys',
  prim: 'vce-tok-prim',
  num: 'vce-tok-num',
  str: 'vce-tok-str',
  comment: 'vce-tok-comment',
  op: 'vce-tok-op',
};

/**
 * Highlights HDL / XDC / Tcl / JSON source code into HTML spans.
 * Safe in both browser and headless Node ESM environments.
 */
export function highlightHdlCode(code, language = 'verilog') {
  const tokens = tokenizeCode(code, language);
  let html = '';
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const cls = TOKEN_CLASS_MAP[tok.type];
    const escaped = escapeHtml(tok.text);
    html += cls ? `<span class="${cls}">${escaped}</span>` : escaped;
  }
  return html;
}

/* ----------------------------------------------------------------------------
 * Structural Helpers (Fold Detection, Pair Matching, Local Symbols, Definitions)
 * -------------------------------------------------------------------------- */
function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function offsetToLineIndex(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return Math.max(0, hi);
}

function detectFoldableRegions(text, language) {
  const tokens = tokenizeCode(text, language);
  const lineStarts = buildLineStarts(text);
  const regions = [];
  const stack = [];
  const isVerilog = language === 'verilog';

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'comment' && tok.text.startsWith('/*')) {
      const sLine = offsetToLineIndex(lineStarts, tok.start) + 1;
      const eLine = offsetToLineIndex(lineStarts, Math.max(tok.start, tok.end - 1)) + 1;
      if (eLine > sLine) {
        regions.push({ startLine: sLine, endLine: eLine, kind: 'comment' });
      }
      continue;
    }

    if (isVerilog && tok.type === 'kw') {
      const expectedClose = VERILOG_FOLD_OPENERS.get(tok.text);
      if (expectedClose) {
        const sLine = offsetToLineIndex(lineStarts, tok.start) + 1;
        stack.push({ opener: tok.text, expectedClose, startLine: sLine });
      } else if (VERILOG_FOLD_CLOSERS.has(tok.text)) {
        const eLine = offsetToLineIndex(lineStarts, tok.start) + 1;
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].expectedClose === tok.text) {
            const top = stack[k];
            stack.splice(k);
            if (eLine > top.startLine) {
              regions.push({ startLine: top.startLine, endLine: eLine, kind: top.opener });
            }
            break;
          }
        }
      }
    } else if (!isVerilog && tok.type === 'punct') {
      if (tok.text === '{' || (language === 'json' && tok.text === '[')) {
        const sLine = offsetToLineIndex(lineStarts, tok.start) + 1;
        stack.push({ opener: tok.text, expectedClose: tok.text === '{' ? '}' : ']', startLine: sLine });
      } else if (tok.text === '}' || (language === 'json' && tok.text === ']')) {
        const eLine = offsetToLineIndex(lineStarts, tok.start) + 1;
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].expectedClose === tok.text) {
            const top = stack[k];
            stack.splice(k);
            if (eLine > top.startLine) {
              regions.push({ startLine: top.startLine, endLine: eLine, kind: top.opener });
            }
            break;
          }
        }
      }
    }
  }

  // Deduplicate by startLine (keep widest range on a given startLine)
  const byStart = new Map();
  for (const r of regions) {
    const existing = byStart.get(r.startLine);
    if (!existing || r.endLine > existing.endLine) {
      byStart.set(r.startLine, r);
    }
  }
  return Array.from(byStart.values()).sort((a, b) => a.startLine - b.startLine);
}

const OPEN_TO_CLOSE = { '(': ')', '[': ']', '{': '}' };
const CLOSE_TO_OPEN = { ')': '(', ']': '[', '}': '{' };

function findMatchingPair(tokens, cursorOffset, language) {
  if (!tokens.length) return null;

  // 1. Check bracket adjacent to cursor (at cursorOffset or cursorOffset - 1)
  let bracketIdx = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.start > cursorOffset) break;
    if (t.type === 'punct' && (t.start === cursorOffset || t.end === cursorOffset)) {
      bracketIdx = i;
      if (t.start === cursorOffset) break;
    }
  }

  if (bracketIdx !== -1) {
    const tok = tokens[bracketIdx];
    const ch = tok.text;
    if (OPEN_TO_CLOSE[ch]) {
      const target = OPEN_TO_CLOSE[ch];
      let depth = 1;
      for (let j = bracketIdx + 1; j < tokens.length; j++) {
        const tj = tokens[j];
        if (tj.type !== 'punct') continue;
        if (tj.text === ch) depth++;
        else if (tj.text === target) {
          depth--;
          if (depth === 0) {
            return [
              { start: tok.start, end: tok.end },
              { start: tj.start, end: tj.end },
            ];
          }
        }
      }
      return null;
    }
    if (CLOSE_TO_OPEN[ch]) {
      const target = CLOSE_TO_OPEN[ch];
      let depth = 1;
      for (let j = bracketIdx - 1; j >= 0; j--) {
        const tj = tokens[j];
        if (tj.type !== 'punct') continue;
        if (tj.text === ch) depth++;
        else if (tj.text === target) {
          depth--;
          if (depth === 0) {
            return [
              { start: tj.start, end: tj.end },
              { start: tok.start, end: tok.end },
            ];
          }
        }
      }
      return null;
    }
  }

  // 2. Check Verilog begin/end (and module/case/function/task/generate) pair
  if (language === 'verilog') {
    let kwIdx = -1;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.start > cursorOffset) break;
      if (t.type === 'kw' && cursorOffset >= t.start && cursorOffset <= t.end) {
        if (VERILOG_FOLD_OPENERS.has(t.text) || VERILOG_FOLD_CLOSERS.has(t.text)) {
          kwIdx = i;
        }
        break;
      }
    }
    if (kwIdx !== -1) {
      const tok = tokens[kwIdx];
      const expectedClose = VERILOG_FOLD_OPENERS.get(tok.text);
      if (expectedClose) {
        let depth = 1;
        for (let j = kwIdx + 1; j < tokens.length; j++) {
          const tj = tokens[j];
          if (tj.type !== 'kw') continue;
          if (VERILOG_FOLD_OPENERS.get(tj.text) === expectedClose) depth++;
          else if (tj.text === expectedClose) {
            depth--;
            if (depth === 0) {
              return [
                { start: tok.start, end: tok.end },
                { start: tj.start, end: tj.end },
              ];
            }
          }
        }
      } else if (VERILOG_FOLD_CLOSERS.has(tok.text)) {
        const closeWord = tok.text;
        let depth = 1;
        for (let j = kwIdx - 1; j >= 0; j--) {
          const tj = tokens[j];
          if (tj.type !== 'kw') continue;
          if (tj.text === closeWord) depth++;
          else if (VERILOG_FOLD_OPENERS.get(tj.text) === closeWord) {
            depth--;
            if (depth === 0) {
              return [
                { start: tj.start, end: tj.end },
                { start: tok.start, end: tok.end },
              ];
            }
          }
        }
      }
    }
  }

  return null;
}

function findLocalDeclarationLine(fullText, symbolName, language) {
  if (!symbolName || language !== 'verilog') return null;
  const escaped = symbolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const lines = fullText.split('\n');

  const moduleRe = new RegExp(`^\\s*(?:module|macromodule)\\s+${escaped}\\b`);
  const funcTaskRe = new RegExp(`^\\s*(?:function|task)\\b[^;]*\\b${escaped}\\b`);
  const paramRe = new RegExp(`^\\s*(?:parameter|localparam|genvar)\\b[^;]*\\b${escaped}\\b`);
  const declRe = new RegExp(`^\\s*(?:input|output|inout|wire|reg|logic|bit|int|integer|real|typedef)\\b[^;=]*\\b${escaped}\\b`);
  const defineRe = new RegExp(`^\\s*\`define\\s+${escaped}\\b`);

  let bestLine = null;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].replace(/\/\/.*$/, '');
    if (moduleRe.test(raw) || funcTaskRe.test(raw) || defineRe.test(raw)) {
      return i + 1;
    }
    if (bestLine === null && (paramRe.test(raw) || declRe.test(raw))) {
      bestLine = i + 1;
    }
  }
  return bestLine;
}

function extractLocalIdentifiers(fullText, language) {
  const seen = new Set();
  const out = [];
  const tokens = tokenizeCode(fullText, language);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'ident' && t.text.length >= 2 && !seen.has(t.text)) {
      seen.add(t.text);
      out.push({ name: t.text, kind: 'local', detail: 'Local identifier' });
      if (out.length >= 250) break;
    }
  }
  return out;
}

function normalizeFilePath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

function filePathsMatch(msgFile, activeFilePath) {
  const a = normalizeFilePath(activeFilePath);
  const m = normalizeFilePath(msgFile);
  if (!a || !m) return false;
  if (a === m) return true;
  if (a.endsWith('/' + m) || m.endsWith('/' + a)) return true;
  const baseA = a.split('/').pop();
  const baseM = m.split('/').pop();
  return Boolean(baseA && baseA === baseM);
}

const SEVERITY_RANK = {
  ERROR: 4,
  'CRITICAL WARNING': 3,
  WARNING: 2,
  INFO: 1,
};

/* ----------------------------------------------------------------------------
 * Scoped CSS Injection (Light & Dark Mode, Vivado 2025.2 Palette)
 * -------------------------------------------------------------------------- */
const VCE_STYLE_ID = 'vce-editor-styles';

function injectEditorStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(VCE_STYLE_ID)) return;

  const style = document.createElement('style');
  style.id = VCE_STYLE_ID;
  style.textContent = `
/* ===== Vivado 2025.2 Professional HDL Code Editor (Light & Dark Mode) ===== */
.vce-root {
  --vce-font-size: 13px;
  --vce-line-height: 20px;
  --vce-tab-size: 2;
  --vce-pad-top: 10px;
  --vce-pad-right: 18px;
  --vce-pad-bottom: 28px;
  --vce-pad-left: 12px;

  --vce-bg: var(--viv-bg-code, #ffffff);
  --vce-gutter-bg: var(--viv-bg-code-gutter, #f3f4f6);
  --vce-gutter-border: var(--viv-border-subtle, #e4e7ec);
  --vce-gutter-text: var(--viv-text-muted, #667085);
  --vce-gutter-active: var(--viv-text-primary, #181c23);
  --vce-text: var(--viv-text-primary, #181c23);
  --vce-caret: var(--viv-text-primary, #181c23);
  --vce-selection: rgba(29, 111, 216, 0.22);
  --vce-active-line: rgba(29, 111, 216, 0.065);

  /* Light Mode Syntax Palette */
  --vce-tok-kw: #0033b3;
  --vce-tok-type: #00627a;
  --vce-tok-dir: #871094;
  --vce-tok-sys: #9a3412;
  --vce-tok-prim: #0b6e4f;
  --vce-tok-num: #1750eb;
  --vce-tok-str: #067d17;
  --vce-tok-comment: #6e7781;
  --vce-tok-op: #475467;

  /* Overlays & Diagnostics */
  --vce-pair-bg: rgba(29, 111, 216, 0.16);
  --vce-pair-border: rgba(29, 111, 216, 0.55);
  --vce-find-bg: rgba(250, 204, 21, 0.42);
  --vce-find-border: rgba(202, 138, 4, 0.55);
  --vce-find-cur-bg: rgba(249, 115, 22, 0.45);
  --vce-find-cur-border: #ea580c;
  --vce-err-line: rgba(220, 38, 38, 0.08);
  --vce-crit-line: rgba(234, 88, 12, 0.08);
  --vce-warn-line: rgba(217, 119, 6, 0.08);
  --vce-info-line: rgba(37, 99, 235, 0.06);
  --vce-fold-bg: #e2e8f0;
  --vce-fold-text: #334155;
  --vce-fold-border: #cbd5e1;

  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--vce-bg);
  color: var(--vce-text);
  font-family: var(--viv-font-sans, "Segoe UI", system-ui, sans-serif);
}

:root[data-theme="dark"] .vce-root,
body[data-theme="dark"] .vce-root,
#vivado-app[data-theme="dark"] .vce-root,
body.dark-theme .vce-root,
[data-theme="dark"] .vce-root {
  --vce-bg: var(--viv-bg-code, #151920);
  --vce-gutter-bg: var(--viv-bg-code-gutter, #1b2028);
  --vce-gutter-border: var(--viv-border-subtle, #28303c);
  --vce-gutter-text: #748399;
  --vce-gutter-active: #e6edf5;
  --vce-text: #e6edf5;
  --vce-caret: #60a5fa;
  --vce-selection: rgba(59, 130, 246, 0.34);
  --vce-active-line: rgba(96, 165, 250, 0.09);

  /* Dark Mode Syntax Palette */
  --vce-tok-kw: #6cb6ff;
  --vce-tok-type: #56d4dd;
  --vce-tok-dir: #d2a8ff;
  --vce-tok-sys: #ffa657;
  --vce-tok-prim: #f778ba;
  --vce-tok-num: #e3b341;
  --vce-tok-str: #7ee787;
  --vce-tok-comment: #8b949e;
  --vce-tok-op: #9fb1c8;

  --vce-pair-bg: rgba(96, 165, 250, 0.24);
  --vce-pair-border: rgba(96, 165, 250, 0.72);
  --vce-find-bg: rgba(234, 179, 8, 0.30);
  --vce-find-border: rgba(250, 204, 21, 0.55);
  --vce-find-cur-bg: rgba(249, 115, 22, 0.52);
  --vce-find-cur-border: #fb923c;
  --vce-err-line: rgba(248, 113, 113, 0.13);
  --vce-crit-line: rgba(251, 146, 60, 0.13);
  --vce-warn-line: rgba(245, 158, 11, 0.12);
  --vce-info-line: rgba(96, 165, 250, 0.10);
  --vce-fold-bg: #263143;
  --vce-fold-text: #93c5fd;
  --vce-fold-border: #3b4a62;
}

/* Gutter */
.vce-gutter {
  flex: 0 0 auto;
  min-width: 62px;
  background: var(--vce-gutter-bg);
  border-right: 1px solid var(--vce-gutter-border);
  color: var(--vce-gutter-text);
  overflow: hidden;
  user-select: none;
  font-family: var(--viv-font-mono, "JetBrains Mono", Consolas, monospace);
  font-size: var(--vce-font-size);
  line-height: var(--vce-line-height);
  padding: var(--vce-pad-top) 0 var(--vce-pad-bottom) 0;
  box-sizing: border-box;
}

.vce-gutter-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  height: var(--vce-line-height);
  padding: 0 6px 0 4px;
  gap: 2px;
  box-sizing: border-box;
  position: relative;
}

.vce-gutter-row.is-active {
  color: var(--vce-gutter-active);
  font-weight: 600;
  background: var(--vce-active-line);
}

.vce-gutter-diag {
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  line-height: 1;
  border-radius: 3px;
  cursor: pointer;
  flex-shrink: 0;
}

.vce-gutter-diag.is-error {
  color: var(--viv-red-err, #dc2626);
  font-weight: 800;
}

.vce-gutter-diag.is-crit {
  color: var(--viv-orange-crit, #ea580c);
  font-weight: 800;
}

.vce-gutter-diag.is-warn {
  color: var(--viv-amber-warn, #d97706);
  font-weight: 800;
}

.vce-gutter-diag.is-info {
  color: var(--viv-info-blue, #2563eb);
  font-weight: 700;
}

.vce-gutter-num {
  min-width: 24px;
  text-align: right;
  cursor: pointer;
}

.vce-gutter-fold {
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  line-height: 1;
  color: var(--vce-gutter-text);
  opacity: 0.45;
  cursor: pointer;
  border: 0;
  background: transparent;
  padding: 0;
  flex-shrink: 0;
  transition: opacity 0.12s ease, color 0.12s ease;
}

.vce-gutter:hover .vce-gutter-fold,
.vce-gutter-fold.is-folded {
  opacity: 1;
}

.vce-gutter-fold:hover {
  color: var(--viv-accent, #1d6fd8);
}

.vce-gutter-fold.is-folded {
  color: var(--viv-accent, #1d6fd8);
}

.vce-gutter-fold-spacer {
  width: 14px;
  flex-shrink: 0;
}

/* Editor Viewport (Synchronized Highlight Pre + Native Textarea) */
.vce-viewport {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: var(--vce-bg);
}

.vce-highlight-layer,
#code-editor-mount .vce-root textarea.vce-textarea,
:root[data-theme="dark"] #code-editor-mount .vce-root textarea.vce-textarea,
#vivado-app[data-theme="dark"] #code-editor-mount .vce-root textarea.vce-textarea,
body[data-theme="dark"] #code-editor-mount .vce-root textarea.vce-textarea,
.vce-root textarea.vce-textarea {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0 !important;
  border: 0 !important;
  outline: none !important;
  box-sizing: border-box !important;
  font-family: var(--viv-font-mono, "JetBrains Mono", Consolas, monospace) !important;
  font-size: var(--vce-font-size) !important;
  line-height: var(--vce-line-height) !important;
  tab-size: var(--vce-tab-size) !important;
  -moz-tab-size: var(--vce-tab-size) !important;
  letter-spacing: 0 !important;
  word-spacing: normal !important;
  font-kerning: none !important;
  font-variant-ligatures: none !important;
  font-feature-settings: "liga" 0, "calt" 0 !important;
  white-space: pre !important;
  overflow-wrap: normal !important;
  word-break: normal !important;
}

.vce-root.is-wrap .vce-highlight-layer,
.vce-root.is-wrap textarea.vce-textarea,
#code-editor-mount .vce-root.is-wrap textarea.vce-textarea,
:root[data-theme="dark"] #code-editor-mount .vce-root.is-wrap textarea.vce-textarea,
#vivado-app[data-theme="dark"] #code-editor-mount .vce-root.is-wrap textarea.vce-textarea {
  white-space: pre-wrap !important;
  overflow-wrap: anywhere !important;
  word-break: break-word !important;
}

.vce-highlight-layer {
  z-index: 1;
  padding: 0 !important;
  overflow: hidden !important;
  pointer-events: none;
  background: var(--vce-bg);
  color: var(--vce-text);
  user-select: none;
}

.vce-code-content {
  display: inline-block;
  min-width: 100%;
  min-height: 100%;
  padding: var(--vce-pad-top) var(--vce-pad-right) var(--vce-pad-bottom) var(--vce-pad-left);
  box-sizing: border-box;
}

.vce-root.is-wrap .vce-code-content {
  display: block;
  width: 100%;
}

.vce-line {
  min-height: var(--vce-line-height);
  display: block;
  position: relative;
}

.vce-line.is-active {
  background: var(--vce-active-line);
}

.vce-line.is-err {
  background: var(--vce-err-line);
}

.vce-line.is-crit {
  background: var(--vce-crit-line);
}

.vce-line.is-warn {
  background: var(--vce-warn-line);
}

.vce-line.is-info {
  background: var(--vce-info-line);
}

#code-editor-mount .vce-root textarea.vce-textarea,
:root[data-theme="dark"] #code-editor-mount .vce-root textarea.vce-textarea,
#vivado-app[data-theme="dark"] #code-editor-mount .vce-root textarea.vce-textarea,
body[data-theme="dark"] #code-editor-mount .vce-root textarea.vce-textarea,
.vce-root textarea.vce-textarea {
  z-index: 2;
  padding: var(--vce-pad-top) var(--vce-pad-right) var(--vce-pad-bottom) var(--vce-pad-left) !important;
  resize: none !important;
  overflow: auto !important;
  background: transparent !important;
  background-color: transparent !important;
  color: transparent !important;
  -webkit-text-fill-color: transparent !important;
  caret-color: var(--vce-caret) !important;
}

.vce-root textarea.vce-textarea::selection {
  background: var(--vce-selection) !important;
  color: transparent !important;
  -webkit-text-fill-color: transparent !important;
}

/* Syntax Token Colors */
.vce-tok-kw { color: var(--vce-tok-kw); font-weight: 600; }
.vce-tok-type { color: var(--vce-tok-type); font-weight: 600; }
.vce-tok-dir { color: var(--vce-tok-dir); }
.vce-tok-sys { color: var(--vce-tok-sys); }
.vce-tok-prim { color: var(--vce-tok-prim); font-weight: 600; }
.vce-tok-num { color: var(--vce-tok-num); }
.vce-tok-str { color: var(--vce-tok-str); }
.vce-tok-comment { color: var(--vce-tok-comment); font-style: italic; }
.vce-tok-op { color: var(--vce-tok-op); }

/* Diagnostic Squiggly Underlines */
.vce-squiggle-err {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: var(--viv-red-err, #dc2626);
  text-underline-offset: 2px;
}

.vce-squiggle-crit {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: var(--viv-orange-crit, #ea580c);
  text-underline-offset: 2px;
}

.vce-squiggle-warn {
  text-decoration-line: underline;
  text-decoration-style: wavy;
  text-decoration-color: var(--viv-amber-warn, #d97706);
  text-underline-offset: 2px;
}

.vce-squiggle-info {
  text-decoration-line: underline;
  text-decoration-style: dotted;
  text-decoration-color: var(--viv-info-blue, #2563eb);
  text-underline-offset: 2px;
}

/* Bracket / begin-end Match & Find Marks */
.vce-match-pair {
  background: var(--vce-pair-bg);
  box-shadow: inset 0 0 0 1px var(--vce-pair-border);
  border-radius: 2px;
}

mark.vce-find-match {
  background: var(--vce-find-bg);
  color: inherit;
  border-radius: 2px;
  box-shadow: inset 0 0 0 1px var(--vce-find-border);
}

mark.vce-find-match.is-current {
  background: var(--vce-find-cur-bg);
  box-shadow: inset 0 0 0 1px var(--vce-find-cur-border);
}

.vce-fold-badge {
  background: var(--vce-fold-bg);
  color: var(--vce-fold-text);
  border-radius: 3px;
  box-shadow: inset 0 0 0 1px var(--vce-fold-border);
  font-style: normal;
}

/* Char Width Measurer */
.vce-measure {
  position: absolute;
  visibility: hidden;
  pointer-events: none;
  white-space: pre;
  font-family: var(--viv-font-mono, "JetBrains Mono", Consolas, monospace);
  font-size: var(--vce-font-size);
  line-height: var(--vce-line-height);
  letter-spacing: 0;
  font-kerning: none;
  font-variant-ligatures: none;
}

/* Floating Find & Replace Bar */
.vce-find-bar {
  position: absolute;
  top: 6px;
  right: 18px;
  z-index: 25;
  display: none;
  flex-direction: column;
  gap: 5px;
  padding: 6px 8px;
  background: var(--viv-bg-dropdown, #ffffff);
  color: var(--viv-text-primary, #181c23);
  border: 1px solid var(--viv-border-strong, #b6beca);
  border-radius: 5px;
  box-shadow: var(--viv-shadow-dropdown, 0 8px 24px rgba(16, 24, 40, 0.18));
  font-size: 12px;
  min-width: 340px;
  max-width: calc(100% - 36px);
}

.vce-find-bar.is-open {
  display: flex;
}

.vce-find-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.vce-find-row.vce-replace-row {
  display: none;
  padding-left: 24px;
}

.vce-find-bar.is-replace .vce-find-row.vce-replace-row {
  display: flex;
}

.vce-find-input {
  flex: 1 1 140px;
  min-width: 100px;
  height: 24px;
  padding: 2px 6px;
  border: 1px solid var(--viv-border, #cfd4dc);
  border-radius: 3px;
  background: var(--viv-bg-input, #ffffff);
  color: var(--viv-text-primary, #181c23);
  font-family: var(--viv-font-mono, Consolas, monospace);
  font-size: 12px;
  outline: none;
}

.vce-find-input:focus {
  border-color: var(--viv-accent, #1d6fd8);
  box-shadow: 0 0 0 2px var(--viv-accent-soft, rgba(29, 111, 216, 0.2));
}

.vce-find-input.is-invalid {
  border-color: var(--viv-red-err, #dc2626);
}

.vce-find-btn {
  height: 24px;
  min-width: 24px;
  padding: 0 6px;
  border: 1px solid var(--viv-border, #cfd4dc);
  border-radius: 3px;
  background: var(--viv-bg-toolbar, #eceef1);
  color: var(--viv-text-primary, #181c23);
  font-size: 11px;
  font-family: var(--viv-font-sans, "Segoe UI", sans-serif);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
}

.vce-find-btn:hover {
  background: var(--viv-bg-tab-hover, #e2e6eb);
}

.vce-find-btn.is-active {
  background: var(--viv-accent, #1d6fd8);
  color: #ffffff;
  border-color: var(--viv-accent, #1d6fd8);
}

.vce-find-btn.vce-toggle-replace {
  min-width: 20px;
  padding: 0 4px;
  border-color: transparent;
  background: transparent;
}

.vce-find-count {
  min-width: 54px;
  text-align: center;
  font-size: 11px;
  color: var(--viv-text-muted, #667085);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.vce-find-count.is-empty {
  color: var(--viv-red-err, #dc2626);
}

/* Autocomplete Popup */
.vce-ac-popup {
  position: absolute;
  z-index: 30;
  display: none;
  flex-direction: column;
  min-width: 240px;
  max-width: 380px;
  max-height: 220px;
  overflow-y: auto;
  background: var(--viv-bg-dropdown, #ffffff);
  color: var(--viv-text-primary, #181c23);
  border: 1px solid var(--viv-border-strong, #b6beca);
  border-radius: 5px;
  box-shadow: var(--viv-shadow-dropdown, 0 8px 24px rgba(16, 24, 40, 0.2));
  padding: 3px 0;
  font-size: 12px;
}

.vce-ac-popup.is-open {
  display: flex;
}

.vce-ac-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  cursor: pointer;
  white-space: nowrap;
}

.vce-ac-item:hover {
  background: var(--viv-bg-row-hover, #eef5ff);
}

.vce-ac-item.is-selected {
  background: var(--viv-accent, #1d6fd8);
  color: #ffffff;
}

.vce-ac-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  padding: 1px 4px;
  border-radius: 3px;
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  background: var(--viv-bg-badge, #eef2f6);
  color: var(--viv-text-secondary, #475467);
  flex-shrink: 0;
}

.vce-ac-item.is-selected .vce-ac-badge {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

.vce-ac-label {
  font-family: var(--viv-font-mono, Consolas, monospace);
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vce-ac-detail {
  margin-left: auto;
  font-size: 11px;
  color: var(--viv-text-muted, #667085);
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 150px;
}

.vce-ac-item.is-selected .vce-ac-detail {
  color: rgba(255, 255, 255, 0.85);
}

/* Diagnostic Hover Tooltip */
.vce-diag-tooltip {
  position: absolute;
  z-index: 35;
  display: none;
  max-width: 420px;
  padding: 6px 10px;
  border-radius: 4px;
  background: var(--viv-bg-dropdown, #ffffff);
  color: var(--viv-text-primary, #181c23);
  border: 1px solid var(--viv-border-strong, #b6beca);
  box-shadow: var(--viv-shadow-dropdown, 0 8px 24px rgba(16, 24, 40, 0.22));
  font-size: 11.5px;
  line-height: 1.45;
  pointer-events: none;
  white-space: pre-wrap;
}

.vce-diag-tooltip.is-open {
  display: block;
}

.vce-diag-tip-row {
  display: flex;
  gap: 6px;
  align-items: baseline;
}

.vce-diag-tip-row + .vce-diag-tip-row {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid var(--viv-border-subtle, #e4e7ec);
}

.vce-diag-tip-code {
  font-family: var(--viv-font-mono, Consolas, monospace);
  font-weight: 700;
  white-space: nowrap;
}
`;
  document.head.appendChild(style);
}

/* ----------------------------------------------------------------------------
 * VivadoCodeEditor Class
 * -------------------------------------------------------------------------- */
export class VivadoCodeEditor {
  constructor(mountEl, {
    onChange = null,
    onCursorChange = null,
    onGoToDefinition = null,
    onSave = null,
    getProjectSymbols = null,
    fontSize = 13,
    tabSize = 2,
    wordWrap = false,
    autocompleteEnabled = true,
  } = {}) {
    this._mountEl = mountEl;
    this._onChange = typeof onChange === 'function' ? onChange : null;
    this._onCursorChange = typeof onCursorChange === 'function' ? onCursorChange : null;
    this._onGoToDefinition = typeof onGoToDefinition === 'function' ? onGoToDefinition : null;
    this._onSave = typeof onSave === 'function' ? onSave : null;
    this._getProjectSymbols = typeof getProjectSymbols === 'function' ? getProjectSymbols : null;

    this._fontSize = Math.max(10, Math.min(28, Number(fontSize) || 13));
    this._lineHeight = Math.round(this._fontSize * 1.54);
    this._tabSize = Math.max(1, Math.min(8, Number(tabSize) || 2));
    this._wordWrap = Boolean(wordWrap);
    this._autocompleteEnabled = Boolean(autocompleteEnabled);

    this.filePath = '';
    this.language = 'verilog';

    // Canonical full (always unfolded) source buffer
    this._fullText = '';
    this._foldedStarts = new Set(); // Set<1-based source startLine>
    this._foldRegions = [];         // All detected foldable regions on _fullText
    this._foldMap = [];             // Active collapsed display-line entries
    this._displayToSourceLine = [1];
    this._cachedTokens = [];
    this._localSymbols = [];
    this._localSymbolsDirty = true;

    // Diagnostics keyed by 1-based source line
    this._allDiagnostics = [];
    this._lineDiagnostics = new Map();

    // Find & Replace state
    this._findOpen = false;
    this._findReplaceMode = false;
    this._findQuery = '';
    this._replaceQuery = '';
    this._findCase = false;
    this._findWholeWord = false;
    this._findRegex = false;
    this._findMatches = [];
    this._findCurrentIdx = -1;

    // Autocomplete state
    this._acOpen = false;
    this._acItems = [];
    this._acSelectedIdx = 0;
    this._acReplaceRange = null;

    // Undo / Redo state
    this._undoStack = [];
    this._redoStack = [];
    this._lastUndoPushTime = 0;
    this._maxHistory = 200;

    // Active line & render scheduling
    this._activeDisplayLine = 0;
    this._rafRenderId = 0;
    this._destroyed = false;
    this._cleanupFns = [];

    if (typeof document !== 'undefined' && mountEl) {
      injectEditorStyles();
      this._buildDom();
      this._bindEvents();
      this._applyTypography();
      this._renderAll();
    }
  }

  /* --------------------------------------------------------------------------
   * DOM Construction & Event Wiring
   * ------------------------------------------------------------------------ */
  _buildDom() {
    this._mountEl.innerHTML = '';

    const root = document.createElement('div');
    root.className = 'vce-root';
    if (this._wordWrap) root.classList.add('is-wrap');

    const gutter = document.createElement('div');
    gutter.className = 'vce-gutter';
    gutter.setAttribute('aria-hidden', 'true');

    const viewport = document.createElement('div');
    viewport.className = 'vce-viewport';

    const pre = document.createElement('pre');
    pre.className = 'vce-highlight-layer';
    pre.setAttribute('aria-hidden', 'true');

    const codeContent = document.createElement('div');
    codeContent.className = 'vce-code-content';
    pre.appendChild(codeContent);

    const ta = document.createElement('textarea');
    ta.className = 'vce-textarea';
    ta.spellcheck = false;
    ta.setAttribute('autocomplete', 'off');
    ta.setAttribute('autocorrect', 'off');
    ta.setAttribute('autocapitalize', 'off');
    ta.setAttribute('wrap', this._wordWrap ? 'soft' : 'off');
    ta.setAttribute('aria-label', 'Verilog and XDC Source Editor');

    const measure = document.createElement('span');
    measure.className = 'vce-measure';
    measure.textContent = 'MMMMMMMMMM';

    viewport.appendChild(pre);
    viewport.appendChild(ta);
    viewport.appendChild(measure);

    // Floating Find & Replace Bar
    const findBar = document.createElement('div');
    findBar.className = 'vce-find-bar';
    findBar.setAttribute('role', 'dialog');
    findBar.setAttribute('aria-label', 'Find and Replace');
    findBar.innerHTML = `
      <div class="vce-find-row">
        <button type="button" class="vce-find-btn vce-toggle-replace" data-vce-act="toggle-replace" title="Toggle Replace (Ctrl+H)">▸</button>
        <input type="text" class="vce-find-input" data-vce-role="find-input" placeholder="Find..." aria-label="Find">
        <button type="button" class="vce-find-btn" data-vce-act="case" title="Match Case (Aa)">Aa</button>
        <button type="button" class="vce-find-btn" data-vce-act="word" title="Match Whole Word">\\b</button>
        <button type="button" class="vce-find-btn" data-vce-act="regex" title="Use Regular Expression">.*</button>
        <span class="vce-find-count" data-vce-role="find-count">0 of 0</span>
        <button type="button" class="vce-find-btn" data-vce-act="prev" title="Previous Match (Shift+Enter)">↑</button>
        <button type="button" class="vce-find-btn" data-vce-act="next" title="Next Match (Enter)">↓</button>
        <button type="button" class="vce-find-btn" data-vce-act="close" title="Close (Escape)">×</button>
      </div>
      <div class="vce-find-row vce-replace-row">
        <input type="text" class="vce-find-input" data-vce-role="replace-input" placeholder="Replace..." aria-label="Replace">
        <button type="button" class="vce-find-btn" data-vce-act="replace-one" title="Replace Current Match">Replace</button>
        <button type="button" class="vce-find-btn" data-vce-act="replace-all" title="Replace All Matches">Replace All</button>
      </div>
    `;

    // Autocomplete Popup
    const acPopup = document.createElement('div');
    acPopup.className = 'vce-ac-popup';
    acPopup.setAttribute('role', 'listbox');
    acPopup.setAttribute('aria-label', 'Code Completion');

    // Diagnostic Hover Tooltip
    const diagTooltip = document.createElement('div');
    diagTooltip.className = 'vce-diag-tooltip';

    root.appendChild(gutter);
    root.appendChild(viewport);
    root.appendChild(findBar);
    root.appendChild(acPopup);
    root.appendChild(diagTooltip);

    this._mountEl.appendChild(root);

    this._root = root;
    this._gutter = gutter;
    this._viewport = viewport;
    this._pre = pre;
    this._codeContent = codeContent;
    this._ta = ta;
    this._measure = measure;
    this._findBar = findBar;
    this._findInput = findBar.querySelector('[data-vce-role="find-input"]');
    this._replaceInput = findBar.querySelector('[data-vce-role="replace-input"]');
    this._findCountEl = findBar.querySelector('[data-vce-role="find-count"]');
    this._acPopup = acPopup;
    this._diagTooltip = diagTooltip;
  }

  _listen(target, event, handler, options) {
    if (!target) return;
    target.addEventListener(event, handler, options);
    this._cleanupFns.push(() => target.removeEventListener(event, handler, options));
  }

  _bindEvents() {
    const ta = this._ta;

    // 60fps scroll sync
    this._listen(ta, 'scroll', () => {
      this._syncScroll();
      if (this._acOpen) this._positionAutocomplete();
    });

    // Native input -> sync canonical full buffer, undo history, overlays, autocomplete
    this._listen(ta, 'input', (e) => {
      this._handleUserInput(e);
    });

    // Keydown shortcuts & smart editing
    this._listen(ta, 'keydown', (e) => {
      this._handleKeydown(e);
    });

    // Cursor tracking
    const onCursorEvent = () => {
      this._updateCursorState();
    };
    this._listen(ta, 'keyup', (e) => {
      if (
        e.key === 'ArrowLeft' || e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' || e.key === 'ArrowDown' ||
        e.key === 'Home' || e.key === 'End' ||
        e.key === 'PageUp' || e.key === 'PageDown'
      ) {
        if (!this._acOpen || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
          this._closeAutocomplete();
        }
      }
      onCursorEvent();
    });

    this._listen(ta, 'click', (e) => {
      this._closeAutocomplete();
      onCursorEvent();
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        this._triggerGoToDefinition();
      }
    });

    this._listen(ta, 'select', onCursorEvent);
    this._listen(ta, 'focus', onCursorEvent);

    this._listen(ta, 'blur', () => {
      setTimeout(() => {
        if (this._destroyed) return;
        const active = document.activeElement;
        if (active && this._acPopup && this._acPopup.contains(active)) return;
        this._closeAutocomplete();
      }, 120);
    });

    // Gutter interactions (fold toggle, line click, diagnostic hover tooltip)
    this._listen(this._gutter, 'click', (e) => {
      const foldBtn = e.target.closest('.vce-gutter-fold');
      if (foldBtn) {
        const srcLine = Number(foldBtn.getAttribute('data-fold-line'));
        if (srcLine > 0) this._toggleFoldAtLine(srcLine);
        return;
      }
      const diagEl = e.target.closest('.vce-gutter-diag');
      if (diagEl) {
        const srcLine = Number(diagEl.getAttribute('data-src-line'));
        if (srcLine > 0) this.goToLine(srcLine, 1);
        return;
      }
      const numEl = e.target.closest('.vce-gutter-num');
      if (numEl) {
        const srcLine = Number(numEl.getAttribute('data-src-line'));
        if (srcLine > 0) this.goToLine(srcLine, 1);
      }
    });

    this._listen(this._gutter, 'mouseover', (e) => {
      const diagEl = e.target.closest('.vce-gutter-diag');
      if (!diagEl) return;
      const srcLine = Number(diagEl.getAttribute('data-src-line'));
      this._showDiagTooltip(srcLine, diagEl);
    });

    this._listen(this._gutter, 'mouseout', (e) => {
      const diagEl = e.target.closest('.vce-gutter-diag');
      if (diagEl) this._hideDiagTooltip();
    });

    // Find & Replace Bar events
    this._listen(this._findBar, 'click', (e) => {
      const btn = e.target.closest('[data-vce-act]');
      if (!btn) return;
      const act = btn.getAttribute('data-vce-act');
      if (act === 'toggle-replace') {
        this._setReplaceMode(!this._findReplaceMode);
      } else if (act === 'case') {
        this._findCase = !this._findCase;
        btn.classList.toggle('is-active', this._findCase);
        this._recomputeFindMatches({ jumpToNearest: true });
      } else if (act === 'word') {
        this._findWholeWord = !this._findWholeWord;
        btn.classList.toggle('is-active', this._findWholeWord);
        this._recomputeFindMatches({ jumpToNearest: true });
      } else if (act === 'regex') {
        this._findRegex = !this._findRegex;
        btn.classList.toggle('is-active', this._findRegex);
        this._recomputeFindMatches({ jumpToNearest: true });
      } else if (act === 'prev') {
        this._stepFindMatch(-1);
      } else if (act === 'next') {
        this._stepFindMatch(1);
      } else if (act === 'close') {
        this.closeFind();
      } else if (act === 'replace-one') {
        this._replaceCurrentMatch();
      } else if (act === 'replace-all') {
        this._replaceAllMatches();
      }
    });

    this._listen(this._findInput, 'input', () => {
      this._findQuery = this._findInput.value;
      if (this._findQuery && this._foldedStarts.size > 0) {
        this.unfoldAll();
      }
      this._recomputeFindMatches({ jumpToNearest: true });
    });

    this._listen(this._findInput, 'keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._stepFindMatch(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeFind();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        this._findInput.select();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        this._setReplaceMode(true);
        this._replaceInput?.focus();
      }
    });

    this._listen(this._replaceInput, 'input', () => {
      this._replaceQuery = this._replaceInput.value;
    });

    this._listen(this._replaceInput, 'keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._replaceCurrentMatch();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.closeFind();
      }
    });

    // Autocomplete item click
    this._listen(this._acPopup, 'mousedown', (e) => {
      const item = e.target.closest('.vce-ac-item');
      if (!item) return;
      e.preventDefault(); // Keep textarea focused
      const idx = Number(item.getAttribute('data-ac-idx'));
      if (!Number.isNaN(idx) && this._acItems[idx]) {
        this._acSelectedIdx = idx;
        this._acceptAutocomplete();
      }
    });

    // ResizeObserver for word-wrap width parity
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this._syncWrapWidth();
        this._syncScroll();
      });
      this._resizeObserver.observe(this._ta);
    }
  }

  /* --------------------------------------------------------------------------
   * Public API Methods
   * ------------------------------------------------------------------------ */
  getTextarea() {
    return this._ta || null;
  }

  setValue(text, { filePath = '', language = 'auto', preserveScroll = false } = {}) {
    const nextText = String(text ?? '');
    const prevScrollTop = this._ta ? this._ta.scrollTop : 0;
    const prevScrollLeft = this._ta ? this._ta.scrollLeft : 0;

    if (filePath !== undefined && filePath !== '') {
      this.filePath = String(filePath);
    } else if (filePath === '' && language !== 'auto') {
      this.filePath = '';
    }
    this.language = detectLanguageFromPath(this.filePath, language);

    this._fullText = nextText;
    this._foldedStarts.clear();
    this._foldMap = [];
    this._localSymbolsDirty = true;
    this._closeAutocomplete();

    // Reset undo stack to loaded document baseline
    this._undoStack = [{ text: nextText, start: 0, end: 0 }];
    this._redoStack = [];
    this._lastUndoPushTime = 0;

    if (this._ta) {
      this._ta.value = nextText;
      if (preserveScroll) {
        this._ta.scrollTop = prevScrollTop;
        this._ta.scrollLeft = prevScrollLeft;
      } else {
        this._ta.scrollTop = 0;
        this._ta.scrollLeft = 0;
        this._ta.setSelectionRange(0, 0);
      }
    }

    // Re-filter diagnostics if filePath changed
    if (this._allDiagnostics.length) {
      this._rebuildDiagnosticsMap(this.filePath);
    }

    if (this._findOpen && this._findQuery) {
      this._recomputeFindMatches({ jumpToNearest: false });
    } else {
      this._findMatches = [];
      this._findCurrentIdx = -1;
    }

    this._renderAll();
    this._updateCursorState(false);
  }

  getValue() {
    return this._fullText;
  }

  setDiagnostics(messages = [], activeFilePath = '') {
    this._allDiagnostics = Array.isArray(messages) ? messages : [];
    const targetFile = activeFilePath || this.filePath;
    this._rebuildDiagnosticsMap(targetFile);
    this._scheduleRender();
  }

  openFind({ replace = false } = {}) {
    if (!this._findBar || !this._findInput) return;
    this._findOpen = true;
    this._findBar.classList.add('is-open');
    this._setReplaceMode(Boolean(replace));

    // Pre-fill find input from current single-line selection if available
    if (this._ta) {
      const selStart = this._ta.selectionStart;
      const selEnd = this._ta.selectionEnd;
      if (selEnd > selStart) {
        const selected = this._ta.value.slice(selStart, selEnd);
        if (selected && !selected.includes('\n') && selected.length <= 120) {
          this._findQuery = selected;
          this._findInput.value = selected;
        }
      }
    }

    if (this._findQuery && this._foldedStarts.size > 0) {
      this.unfoldAll();
    }
    this._recomputeFindMatches({ jumpToNearest: false });

    const focusTarget = replace && this._findQuery ? this._replaceInput : this._findInput;
    if (focusTarget) {
      focusTarget.focus();
      focusTarget.select();
    }
  }

  closeFind() {
    if (!this._findBar) return;
    this._findOpen = false;
    this._findBar.classList.remove('is-open');
    this._findMatches = [];
    this._findCurrentIdx = -1;
    this._renderAll();
    this.focus();
  }

  goToLine(line, col = 1) {
    if (!this._ta) return;
    const targetLine = Math.max(1, Math.floor(Number(line) || 1));
    const targetCol = Math.max(1, Math.floor(Number(col) || 1));

    // If target line is inside a folded region, unfold that region first
    if (this._foldedStarts.size > 0) {
      let unfoldedAny = false;
      for (const entry of this._foldMap) {
        if (targetLine > entry.startLine && targetLine <= entry.endLine) {
          this._foldedStarts.delete(entry.startLine);
          unfoldedAny = true;
        }
      }
      if (unfoldedAny) {
        this._rebuildDisplayFromFolds();
      }
    }

    // Locate display line matching target source line
    let displayIdx = this._displayToSourceLine.findIndex((sLine) => sLine === targetLine);
    if (displayIdx === -1) {
      displayIdx = Math.min(this._displayToSourceLine.length - 1, targetLine - 1);
    }

    const displayLines = this._ta.value.split('\n');
    displayIdx = Math.max(0, Math.min(displayLines.length - 1, displayIdx));

    let offset = 0;
    for (let i = 0; i < displayIdx; i++) {
      offset += displayLines[i].length + 1;
    }
    const lineLen = displayLines[displayIdx]?.length || 0;
    const clampedCol = Math.max(0, Math.min(lineLen, targetCol - 1));
    const caretPos = offset + clampedCol;

    this._ta.focus();
    this._ta.setSelectionRange(caretPos, caretPos);

    // Smoothly center target line in viewport
    const viewHeight = this._ta.clientHeight || 300;
    const targetTop = Math.max(0, displayIdx * this._lineHeight - Math.floor(viewHeight * 0.35));
    this._ta.scrollTop = targetTop;
    this._syncScroll();
    this._updateCursorState();
  }

  setFontSize(px) {
    const val = Math.max(10, Math.min(28, Number(px) || 13));
    this._fontSize = val;
    this._lineHeight = Math.round(val * 1.54);
    this._applyTypography();
    this._renderAll();
  }

  setTabSize(n) {
    this._tabSize = Math.max(1, Math.min(8, Number(n) || 2));
    this._applyTypography();
  }

  setWordWrap(enabled) {
    this._wordWrap = Boolean(enabled);
    if (this._root) {
      this._root.classList.toggle('is-wrap', this._wordWrap);
    }
    if (this._ta) {
      this._ta.setAttribute('wrap', this._wordWrap ? 'soft' : 'off');
    }
    this._syncWrapWidth();
    this._renderAll();
  }

  setAutocompleteEnabled(enabled) {
    this._autocompleteEnabled = Boolean(enabled);
    if (!this._autocompleteEnabled) this._closeAutocomplete();
  }

  toggleComment() {
    if (!this._ta) return;
    if (this._foldedStarts.size > 0) this._unfoldOverlappingSelection();

    const text = this._ta.value;
    const selStart = this._ta.selectionStart;
    const selEnd = this._ta.selectionEnd;
    const prefix = this.language === 'xdc' || this.language === 'tcl' ? '#' : '//';
    const prefixRe = prefix === '#' ? /^(\s*)# ?/ : /^(\s*)\/\/ ?/;

    const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
    let lineEnd = text.indexOf('\n', selEnd);
    if (lineEnd === -1) lineEnd = text.length;
    // If selection ends at column 0 of a subsequent line, don't include that trailing line
    if (selEnd > selStart && selEnd > lineStart && text[selEnd - 1] === '\n') {
      lineEnd = selEnd - 1;
    }

    const block = text.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const allCommented = nonEmpty.length > 0 && nonEmpty.every((l) => prefixRe.test(l));

    let minIndent = Infinity;
    if (!allCommented) {
      for (const l of nonEmpty) {
        const m = l.match(/^(\s*)/);
        if (m) minIndent = Math.min(minIndent, m[1].length);
      }
      if (!Number.isFinite(minIndent)) minIndent = 0;
    }

    const newLines = lines.map((l) => {
      if (l.trim().length === 0) return l;
      if (allCommented) {
        return l.replace(prefixRe, '$1');
      }
      return l.slice(0, minIndent) + prefix + ' ' + l.slice(minIndent);
    });

    const replacement = newLines.join('\n');
    const nextText = text.slice(0, lineStart) + replacement + text.slice(lineEnd);
    const delta = replacement.length - block.length;

    const nextStart = selStart === selEnd
      ? Math.max(lineStart, selStart + delta)
      : lineStart;
    const nextEnd = selStart === selEnd
      ? nextStart
      : lineStart + replacement.length;

    this._applyProgrammaticEdit(nextText, nextStart, nextEnd, { pushUndo: true });
  }

  indentSelection(unindent = false) {
    if (!this._ta) return;
    if (this._foldedStarts.size > 0) this._unfoldOverlappingSelection();

    const text = this._ta.value;
    const selStart = this._ta.selectionStart;
    const selEnd = this._ta.selectionEnd;
    const indentStr = ' '.repeat(this._tabSize);

    // Simple cursor Tab insert when no selection and not unindenting
    if (!unindent && selStart === selEnd) {
      const nextText = text.slice(0, selStart) + indentStr + text.slice(selEnd);
      const nextPos = selStart + indentStr.length;
      this._applyProgrammaticEdit(nextText, nextPos, nextPos, { pushUndo: true });
      return;
    }

    const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
    let lineEnd = text.indexOf('\n', selEnd);
    if (lineEnd === -1) lineEnd = text.length;
    if (selEnd > selStart && selEnd > lineStart && text[selEnd - 1] === '\n') {
      lineEnd = selEnd - 1;
    }

    const block = text.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    let firstDelta = 0;

    const newLines = lines.map((l, idx) => {
      if (!unindent) {
        if (idx === 0) firstDelta = indentStr.length;
        return indentStr + l;
      }
      // Unindent up to tabSize leading spaces or 1 tab
      let removeCount = 0;
      if (l.startsWith('\t')) {
        removeCount = 1;
      } else {
        while (removeCount < this._tabSize && l[removeCount] === ' ') {
          removeCount++;
        }
      }
      if (idx === 0) firstDelta = -removeCount;
      return l.slice(removeCount);
    });

    const replacement = newLines.join('\n');
    const nextText = text.slice(0, lineStart) + replacement + text.slice(lineEnd);
    const nextStart = selStart === selEnd
      ? Math.max(lineStart, selStart + firstDelta)
      : lineStart;
    const nextEnd = selStart === selEnd
      ? nextStart
      : lineStart + replacement.length;

    this._applyProgrammaticEdit(nextText, nextStart, nextEnd, { pushUndo: true });
  }

  undo() {
    if (!this._ta || this._undoStack.length <= 1) return;
    if (this._foldedStarts.size > 0) this.unfoldAll();

    const current = this._undoStack.pop();
    this._redoStack.push(current);
    const prev = this._undoStack[this._undoStack.length - 1];
    this._restoreHistorySnapshot(prev);
  }

  redo() {
    if (!this._ta || this._redoStack.length === 0) return;
    if (this._foldedStarts.size > 0) this.unfoldAll();

    const next = this._redoStack.pop();
    this._undoStack.push(next);
    this._restoreHistorySnapshot(next);
  }

  foldAll() {
    this._foldRegions = detectFoldableRegions(this._fullText, this.language);
    this._foldedStarts.clear();
    // Fold top-level non-overlapping foldable regions (if a file only has 1 outer module block,
    // fold its direct child regions so the user still sees module structure; otherwise fold all regions)
    const regions = this._foldRegions;
    if (!regions.length) return;

    const topLevel = [];
    let coverEnd = -1;
    for (const r of regions) {
      if (r.startLine > coverEnd) {
        topLevel.push(r);
        coverEnd = r.endLine;
      }
    }

    if (
      topLevel.length === 1 &&
      topLevel[0].kind === 'module' &&
      regions.length > 1
    ) {
      let innerCover = -1;
      for (const r of regions) {
        if (r === topLevel[0]) continue;
        if (r.startLine > innerCover) {
          this._foldedStarts.add(r.startLine);
          innerCover = r.endLine;
        }
      }
    } else {
      for (const r of topLevel) {
        this._foldedStarts.add(r.startLine);
      }
    }

    this._rebuildDisplayFromFolds();
    this._renderAll();
  }

  unfoldAll() {
    if (this._foldedStarts.size === 0) return;
    this._foldedStarts.clear();
    this._rebuildDisplayFromFolds();
    this._renderAll();
  }

  focus() {
    if (this._ta) this._ta.focus();
  }

  destroy() {
    this._destroyed = true;
    if (this._rafRenderId && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafRenderId);
      this._rafRenderId = 0;
    }
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    for (const fn of this._cleanupFns) {
      try {
        fn();
      } catch (_) {
        // ignore
      }
    }
    this._cleanupFns = [];
    if (this._mountEl) {
      this._mountEl.innerHTML = '';
    }
  }

  /* --------------------------------------------------------------------------
   * Internal Editing, History & Lossless Folding
   * ------------------------------------------------------------------------ */
  _applyTypography() {
    if (!this._root) return;
    this._root.style.setProperty('--vce-font-size', `${this._fontSize}px`);
    this._root.style.setProperty('--vce-line-height', `${this._lineHeight}px`);
    this._root.style.setProperty('--vce-tab-size', String(this._tabSize));
    this._syncWrapWidth();
  }

  _syncWrapWidth() {
    if (!this._pre || !this._ta) return;
    if (this._wordWrap && this._ta.clientWidth > 0) {
      this._pre.style.width = `${this._ta.clientWidth}px`;
    } else {
      this._pre.style.width = '100%';
    }
  }

  _syncScroll() {
    if (!this._ta) return;
    if (this._pre) {
      this._pre.scrollTop = this._ta.scrollTop;
      this._pre.scrollLeft = this._ta.scrollLeft;
    }
    if (this._gutter) {
      this._gutter.scrollTop = this._ta.scrollTop;
    }
  }

  _makeFoldSuffix(startLine, endLine) {
    const hiddenCount = endLine - startLine;
    const commentOp = this.language === 'xdc' || this.language === 'tcl' ? '#' : '//';
    return ` ${commentOp} ⋯ L${startLine + 1}–L${endLine} (+${hiddenCount})`;
  }

  _rebuildDisplayFromFolds() {
    const fullLines = this._fullText.split('\n');
    this._foldRegions = detectFoldableRegions(this._fullText, this.language);

    if (this._foldedStarts.size === 0) {
      this._foldMap = [];
      this._displayToSourceLine = fullLines.map((_, idx) => idx + 1);
      if (this._ta && this._ta.value !== this._fullText) {
        const prevScroll = this._ta.scrollTop;
        this._ta.value = this._fullText;
        this._ta.scrollTop = prevScroll;
      }
      return;
    }

    const regionByStart = new Map();
    for (const r of this._foldRegions) {
      regionByStart.set(r.startLine, r);
    }

    const displayLines = [];
    const displayToSource = [];
    const foldMap = [];

    let lineNum = 1; // 1-based
    while (lineNum <= fullLines.length) {
      const reg = this._foldedStarts.has(lineNum) ? regionByStart.get(lineNum) : null;
      if (reg && reg.endLine > reg.startLine && reg.endLine <= fullLines.length) {
        const origStartLine = fullLines[lineNum - 1];
        const hiddenText = fullLines.slice(lineNum, reg.endLine).join('\n');
        const suffix = this._makeFoldSuffix(reg.startLine, reg.endLine);
        const displayIdx = displayLines.length;

        displayLines.push(origStartLine + suffix);
        displayToSource.push(lineNum);
        foldMap.push({
          displayIdx,
          startLine: reg.startLine,
          endLine: reg.endLine,
          origStartLine,
          hiddenText,
          suffix,
        });
        lineNum = reg.endLine + 1;
      } else {
        displayLines.push(fullLines[lineNum - 1]);
        displayToSource.push(lineNum);
        lineNum++;
      }
    }

    this._foldMap = foldMap;
    this._displayToSourceLine = displayToSource;

    const displayText = displayLines.join('\n');
    if (this._ta && this._ta.value !== displayText) {
      const prevScroll = this._ta.scrollTop;
      this._ta.value = displayText;
      this._ta.scrollTop = prevScroll;
    }
  }

  _reconstructFullTextFromDisplay(displayText) {
    if (this._foldMap.length === 0) {
      return { fullText: displayText, intactFolds: new Set() };
    }

    const displayLines = displayText.split('\n');
    const intactFolds = new Set();
    const outLines = [];
    const remainingEntries = this._foldMap.slice();

    for (let i = 0; i < displayLines.length; i++) {
      const line = displayLines[i];
      let matchedIdx = -1;
      for (let k = 0; k < remainingEntries.length; k++) {
        const entry = remainingEntries[k];
        if (line.endsWith(entry.suffix)) {
          matchedIdx = k;
          break;
        }
      }
      if (matchedIdx !== -1) {
        const entry = remainingEntries.splice(matchedIdx, 1)[0];
        const stripped = line.slice(0, line.length - entry.suffix.length);
        const newStartLine = outLines.length + 1;
        outLines.push(stripped);
        const hiddenLines = entry.hiddenText.split('\n');
        for (let h = 0; h < hiddenLines.length; h++) {
          outLines.push(hiddenLines[h]);
        }
        intactFolds.add(newStartLine);
      } else {
        outLines.push(line);
      }
    }

    // Safety guarantee: if any fold marker was edited/deleted by the user,
    // recover its hidden lines right at the fold's original position so zero lines are ever lost!
    if (remainingEntries.length > 0) {
      // Unfold all broken folds cleanly by inserting hidden lines near their displayIdx
      for (let k = remainingEntries.length - 1; k >= 0; k--) {
        const entry = remainingEntries[k];
        const insertAt = Math.min(outLines.length, Math.max(0, entry.displayIdx + 1));
        outLines.splice(insertAt, 0, ...entry.hiddenText.split('\n'));
      }
    }

    return { fullText: outLines.join('\n'), intactFolds };
  }

  _toggleFoldAtLine(srcLine) {
    if (this._foldedStarts.has(srcLine)) {
      this._foldedStarts.delete(srcLine);
    } else {
      this._foldedStarts.add(srcLine);
    }
    this._rebuildDisplayFromFolds();
    this._renderAll();
    this._updateCursorState(false);
  }

  _unfoldOverlappingSelection() {
    if (!this._ta || this._foldedStarts.size === 0) return;
    const text = this._ta.value;
    const lineStarts = buildLineStarts(text);
    const startDisp = offsetToLineIndex(lineStarts, this._ta.selectionStart);
    const endDisp = offsetToLineIndex(lineStarts, this._ta.selectionEnd);

    let changed = false;
    for (const entry of this._foldMap) {
      if (entry.displayIdx >= startDisp && entry.displayIdx <= endDisp) {
        this._foldedStarts.delete(entry.startLine);
        changed = true;
      }
    }
    if (changed) {
      this._rebuildDisplayFromFolds();
    }
  }

  _pushUndoSnapshot(text, start, end, { coalesce = false } = {}) {
    const now = Date.now();
    const top = this._undoStack[this._undoStack.length - 1];
    if (top && top.text === text) {
      top.start = start;
      top.end = end;
      return;
    }
    if (coalesce && top && now - this._lastUndoPushTime < 450) {
      top.text = text;
      top.start = start;
      top.end = end;
      this._lastUndoPushTime = now;
      return;
    }
    this._undoStack.push({ text, start, end });
    if (this._undoStack.length > this._maxHistory) {
      this._undoStack.shift();
    }
    this._redoStack = [];
    this._lastUndoPushTime = now;
  }

  _restoreHistorySnapshot(snap) {
    if (!snap || !this._ta) return;
    this._fullText = snap.text;
    this._foldedStarts.clear();
    this._foldMap = [];
    this._localSymbolsDirty = true;
    this._ta.value = snap.text;
    const posStart = Math.min(snap.text.length, snap.start ?? 0);
    const posEnd = Math.min(snap.text.length, snap.end ?? posStart);
    this._ta.focus();
    this._ta.setSelectionRange(posStart, posEnd);
    this._renderAll();
    this._updateCursorState();
    this._notifyChange();
  }

  _applyProgrammaticEdit(nextDisplayText, nextSelStart, nextSelEnd, { pushUndo = true } = {}) {
    if (!this._ta) return;
    if (pushUndo && this._undoStack.length === 0) {
      this._undoStack.push({
        text: this._fullText,
        start: this._ta.selectionStart,
        end: this._ta.selectionEnd,
      });
    }

    const prevScrollTop = this._ta.scrollTop;
    const prevScrollLeft = this._ta.scrollLeft;

    if (this._foldMap.length > 0) {
      const { fullText, intactFolds } = this._reconstructFullTextFromDisplay(nextDisplayText);
      this._fullText = fullText;
      this._foldedStarts = intactFolds;
      this._rebuildDisplayFromFolds();
    } else {
      this._fullText = nextDisplayText;
      this._ta.value = nextDisplayText;
    }

    this._localSymbolsDirty = true;
    const clampedStart = Math.max(0, Math.min(this._ta.value.length, nextSelStart));
    const clampedEnd = Math.max(0, Math.min(this._ta.value.length, nextSelEnd));
    this._ta.setSelectionRange(clampedStart, clampedEnd);
    this._ta.scrollTop = prevScrollTop;
    this._ta.scrollLeft = prevScrollLeft;

    if (pushUndo) {
      this._pushUndoSnapshot(this._fullText, clampedStart, clampedEnd, { coalesce: false });
    }

    if (this._findOpen && this._findQuery) {
      this._recomputeFindMatches({ jumpToNearest: false });
    }

    this._renderAll();
    this._updateCursorState();
    this._notifyChange();
  }

  _handleUserInput() {
    if (!this._ta) return;
    const displayVal = this._ta.value;
    const selStart = this._ta.selectionStart;
    const selEnd = this._ta.selectionEnd;

    if (this._foldMap.length > 0) {
      const { fullText, intactFolds } = this._reconstructFullTextFromDisplay(displayVal);
      const brokeAnyFold = intactFolds.size < this._foldMap.length;
      this._fullText = fullText;
      this._foldedStarts = intactFolds;
      if (brokeAnyFold) {
        this._rebuildDisplayFromFolds();
        const clamped = Math.min(this._ta.value.length, selStart);
        this._ta.setSelectionRange(clamped, clamped);
      } else {
        // Keep foldMap displayIdx / startLine synced
        this._rebuildDisplayFromFolds();
      }
    } else {
      this._fullText = displayVal;
    }

    this._localSymbolsDirty = true;
    this._pushUndoSnapshot(this._fullText, selStart, selEnd, { coalesce: true });

    if (this._findOpen && this._findQuery) {
      this._recomputeFindMatches({ jumpToNearest: false });
    }

    this._renderAll();
    this._updateCursorState();
    this._notifyChange();

    if (this._autocompleteEnabled) {
      this._maybeTriggerAutocomplete(false);
    }
  }

  _notifyChange() {
    if (this._onChange) {
      this._onChange(this._fullText, this.filePath);
    }
  }

  /* --------------------------------------------------------------------------
   * Keyboard Handling (Shortcuts, Autocomplete, Smart Indent)
   * ------------------------------------------------------------------------ */
  _handleKeydown(e) {
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;
    const lower = key.toLowerCase();

    // Autocomplete popup navigation takes precedence when open
    if (this._acOpen) {
      if (key === 'ArrowDown') {
        e.preventDefault();
        this._acSelectedIdx = (this._acSelectedIdx + 1) % this._acItems.length;
        this._renderAutocompleteItems();
        return;
      }
      if (key === 'ArrowUp') {
        e.preventDefault();
        this._acSelectedIdx = (this._acSelectedIdx - 1 + this._acItems.length) % this._acItems.length;
        this._renderAutocompleteItems();
        return;
      }
      if (key === 'Enter' || key === 'Tab') {
        e.preventDefault();
        this._acceptAutocomplete();
        return;
      }
      if (key === 'Escape') {
        e.preventDefault();
        this._closeAutocomplete();
        return;
      }
    }

    // Ctrl+Space -> Manual Autocomplete
    if (mod && (e.code === 'Space' || key === ' ')) {
      if (this._autocompleteEnabled) {
        e.preventDefault();
        this._maybeTriggerAutocomplete(true);
      }
      return;
    }

    // Ctrl+S -> Save
    if (mod && lower === 's') {
      e.preventDefault();
      if (this._onSave) this._onSave();
      return;
    }

    // Ctrl+F -> Find
    if (mod && lower === 'f') {
      e.preventDefault();
      this.openFind({ replace: false });
      return;
    }

    // Ctrl+H -> Find & Replace
    if (mod && lower === 'h') {
      e.preventDefault();
      this.openFind({ replace: true });
      return;
    }

    // Ctrl+/ -> Toggle Comment
    if (mod && key === '/') {
      e.preventDefault();
      this.toggleComment();
      return;
    }

    // Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z -> Undo / Redo
    if (mod && lower === 'z' && !e.shiftKey) {
      e.preventDefault();
      this.undo();
      return;
    }
    if ((mod && lower === 'y') || (mod && e.shiftKey && lower === 'z')) {
      e.preventDefault();
      this.redo();
      return;
    }

    // F12 -> Go to Definition
    if (key === 'F12') {
      e.preventDefault();
      this._triggerGoToDefinition();
      return;
    }

    // Escape -> Close Find if open
    if (key === 'Escape' && this._findOpen) {
      e.preventDefault();
      this.closeFind();
      return;
    }

    // If user starts editing text on a folded line, unfold that line cleanly first so zero badge artifacts remain
    if (
      this._foldMap.length > 0 &&
      !mod && !e.altKey &&
      (key.length === 1 || key === 'Backspace' || key === 'Delete')
    ) {
      this._unfoldOverlappingSelection();
    }

    // Tab / Shift+Tab -> Smart Indent / Unindent
    if (key === 'Tab') {
      e.preventDefault();
      this.indentSelection(e.shiftKey);
      return;
    }

    // Smart Auto-Indent on Enter
    if (key === 'Enter' && !mod && !e.altKey) {
      e.preventDefault();
      this._handleSmartEnter();
    }
  }

  _handleSmartEnter() {
    if (!this._ta) return;
    if (this._foldedStarts.size > 0) this._unfoldOverlappingSelection();

    const text = this._ta.value;
    const selStart = this._ta.selectionStart;
    const selEnd = this._ta.selectionEnd;

    const lineStart = text.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
    const beforeCursor = text.slice(lineStart, selStart);
    const indentMatch = beforeCursor.match(/^([ \t]*)/);
    let indent = indentMatch ? indentMatch[1] : '';

    const trimmed = beforeCursor.replace(/\/\/.*$/, '').trim();
    let shouldIncrease = false;

    if (this.language === 'verilog') {
      if (
        /\b(?:begin|generate|fork|else|task|function)\s*$/.test(trimmed) ||
        /^(?:module|macromodule|case|casex|casez)\b.*[^;]\s*$/.test(trimmed) ||
        /[({]\s*$/.test(trimmed)
      ) {
        shouldIncrease = true;
      }
    } else if (this.language === 'xdc' || this.language === 'tcl' || this.language === 'json') {
      if (/[{[]\s*$/.test(trimmed)) {
        shouldIncrease = true;
      }
    }

    if (shouldIncrease) {
      indent += ' '.repeat(this._tabSize);
    }

    const insert = '\n' + indent;
    const nextText = text.slice(0, selStart) + insert + text.slice(selEnd);
    const nextPos = selStart + insert.length;
    this._applyProgrammaticEdit(nextText, nextPos, nextPos, { pushUndo: true });
  }

  /* --------------------------------------------------------------------------
   * Go to Definition (F12 / Ctrl+Click)
   * ------------------------------------------------------------------------ */
  _getSymbolAtCaret() {
    if (!this._ta) return null;
    const text = this._ta.value;
    const pos = this._ta.selectionStart;
    if (pos < 0 || pos > text.length) return null;

    let left = pos;
    let right = pos;
    while (left > 0 && /[A-Za-z0-9_$]/.test(text[left - 1])) left--;
    while (right < text.length && /[A-Za-z0-9_$]/.test(text[right])) right++;
    if (right <= left) return null;

    const sym = text.slice(left, right);
    if (/^[0-9]/.test(sym)) return null;
    return sym;
  }

  _triggerGoToDefinition() {
    const sym = this._getSymbolAtCaret();
    if (!sym) return;
    if (this.language === 'verilog' && VERILOG_NON_JUMP_WORDS.has(sym)) return;

    const curLine = this._getCurrentSourceLine();
    const localLine = findLocalDeclarationLine(this._fullText, sym, this.language);
    if (localLine && localLine !== curLine) {
      this.goToLine(localLine, 1);
      return;
    }

    if (this._onGoToDefinition) {
      this._onGoToDefinition(sym, this.filePath);
    } else if (localLine) {
      this.goToLine(localLine, 1);
    }
  }

  /* --------------------------------------------------------------------------
   * Cursor Tracking
   * ------------------------------------------------------------------------ */
  _getCurrentSourceLine() {
    if (!this._ta) return 1;
    const before = this._ta.value.slice(0, this._ta.selectionStart || 0);
    const dispIdx = before.split('\n').length - 1;
    return this._displayToSourceLine[dispIdx] || (dispIdx + 1);
  }

  _updateCursorState(emitCallback = true) {
    if (!this._ta) return;
    const text = this._ta.value;
    const selStart = this._ta.selectionStart || 0;
    const selEnd = this._ta.selectionEnd || 0;
    const before = text.slice(0, selStart);
    const lines = before.split('\n');
    const dispIdx = lines.length - 1;
    const srcLine = this._displayToSourceLine[dispIdx] || (dispIdx + 1);
    const col = lines[lines.length - 1].length + 1;
    const selectionLength = Math.abs(selEnd - selStart);

    const activeLineChanged = dispIdx !== this._activeDisplayLine;
    this._activeDisplayLine = dispIdx;

    // Re-render overlay & gutter for active line highlight and bracket matching
    this._scheduleRender(activeLineChanged);

    if (emitCallback && this._onCursorChange) {
      this._onCursorChange({ line: srcLine, col, selectionLength });
    }
  }

  /* --------------------------------------------------------------------------
   * Diagnostics Processing & Hover Tooltip
   * ------------------------------------------------------------------------ */
  _rebuildDiagnosticsMap(activeFilePath) {
    const map = new Map();
    for (const msg of this._allDiagnostics) {
      if (!msg) continue;
      const lineNum = Number(msg.line);
      if (!Number.isInteger(lineNum) || lineNum < 1) continue;
      if (activeFilePath && msg.file && !filePathsMatch(msg.file, activeFilePath)) continue;
      if (!msg.file && activeFilePath) continue;

      const sev = String(msg.severity || 'INFO').toUpperCase();
      const entry = map.get(lineNum) || { severity: sev, rank: 0, messages: [] };
      const rank = SEVERITY_RANK[sev] || 1;
      if (rank > entry.rank) {
        entry.rank = rank;
        entry.severity = sev;
      }
      entry.messages.push({
        severity: sev,
        code: msg.code || msg.id || 'Vivado',
        message: msg.message || '',
      });
      map.set(lineNum, entry);
    }
    this._lineDiagnostics = map;
  }

  _showDiagTooltip(srcLine, anchorEl) {
    if (!this._diagTooltip || !this._root) return;
    const diag = this._lineDiagnostics.get(srcLine);
    if (!diag || !diag.messages.length) return;

    this._diagTooltip.innerHTML = diag.messages.map((m) => {
      const color = m.severity === 'ERROR'
        ? 'var(--viv-red-err, #dc2626)'
        : m.severity === 'CRITICAL WARNING'
          ? 'var(--viv-orange-crit, #ea580c)'
          : m.severity === 'WARNING'
            ? 'var(--viv-amber-warn, #d97706)'
            : 'var(--viv-info-blue, #2563eb)';
      return `
        <div class="vce-diag-tip-row">
          <span class="vce-diag-tip-code" style="color:${color};">[${escapeHtml(m.code)}]</span>
          <span>${escapeHtml(m.message)}</span>
        </div>
      `;
    }).join('');

    const rootRect = this._root.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const top = Math.max(4, Math.min(rootRect.height - 60, anchorRect.top - rootRect.top - 4));
    const left = Math.min(rootRect.width - 220, (anchorRect.right - rootRect.left) + 12);

    this._diagTooltip.style.top = `${top}px`;
    this._diagTooltip.style.left = `${left}px`;
    this._diagTooltip.classList.add('is-open');
  }

  _hideDiagTooltip() {
    if (this._diagTooltip) {
      this._diagTooltip.classList.remove('is-open');
    }
  }

  /* --------------------------------------------------------------------------
   * Find & Replace Engine
   * ------------------------------------------------------------------------ */
  _setReplaceMode(enabled) {
    this._findReplaceMode = Boolean(enabled);
    if (!this._findBar) return;
    this._findBar.classList.toggle('is-replace', this._findReplaceMode);
    const chevron = this._findBar.querySelector('.vce-toggle-replace');
    if (chevron) chevron.textContent = this._findReplaceMode ? '▾' : '▸';
  }

  _buildFindRegex() {
    if (!this._findQuery) return null;
    let source = this._findRegex
      ? this._findQuery
      : this._findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (this._findWholeWord) {
      source = `\\b(?:${source})\\b`;
    }
    const flags = this._findCase ? 'g' : 'gi';
    return new RegExp(source, flags);
  }

  _recomputeFindMatches({ jumpToNearest = false } = {}) {
    if (!this._ta) return;
    this._findInput?.classList.remove('is-invalid');
    this._findMatches = [];

    if (!this._findQuery) {
      this._findCurrentIdx = -1;
      this._updateFindCounter();
      this._renderAll();
      return;
    }

    let re;
    try {
      re = this._buildFindRegex();
    } catch (_) {
      this._findInput?.classList.add('is-invalid');
      this._findCurrentIdx = -1;
      this._updateFindCounter();
      this._renderAll();
      return;
    }

    const text = this._ta.value;
    let m;
    let safety = 0;
    while ((m = re.exec(text)) !== null && safety < 20000) {
      safety++;
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      this._findMatches.push({ start: m.index, end: m.index + m[0].length });
    }

    if (this._findMatches.length === 0) {
      this._findCurrentIdx = -1;
    } else {
      const caret = this._ta.selectionStart || 0;
      let idx = this._findMatches.findIndex((item) => item.start >= caret);
      if (idx === -1) idx = 0;
      this._findCurrentIdx = idx;
      if (jumpToNearest) {
        this._scrollToFindMatch(this._findCurrentIdx, { focusTextarea: false });
      }
    }

    this._updateFindCounter();
    this._renderAll();
  }

  _updateFindCounter() {
    if (!this._findCountEl) return;
    const total = this._findMatches.length;
    if (!this._findQuery) {
      this._findCountEl.textContent = '0 of 0';
      this._findCountEl.classList.remove('is-empty');
      return;
    }
    if (total === 0) {
      this._findCountEl.textContent = '0 of 0';
      this._findCountEl.classList.add('is-empty');
      return;
    }
    const cur = this._findCurrentIdx >= 0 ? this._findCurrentIdx + 1 : 1;
    this._findCountEl.textContent = `${cur} of ${total}`;
    this._findCountEl.classList.remove('is-empty');
  }

  _stepFindMatch(delta) {
    if (!this._findMatches.length) return;
    const total = this._findMatches.length;
    this._findCurrentIdx = ((this._findCurrentIdx < 0 ? 0 : this._findCurrentIdx) + delta + total) % total;
    this._updateFindCounter();
    this._scrollToFindMatch(this._findCurrentIdx, { focusTextarea: false });
    this._renderAll();
  }

  _scrollToFindMatch(idx, { focusTextarea = false } = {}) {
    if (!this._ta || idx < 0 || idx >= this._findMatches.length) return;
    const match = this._findMatches[idx];
    const lineIdx = this._ta.value.slice(0, match.start).split('\n').length - 1;
    const viewHeight = this._ta.clientHeight || 300;
    const targetTop = Math.max(0, lineIdx * this._lineHeight - Math.floor(viewHeight * 0.35));

    if (focusTextarea) this._ta.focus();
    this._ta.setSelectionRange(match.start, match.end);
    this._ta.scrollTop = targetTop;
    this._syncScroll();
  }

  _replaceCurrentMatch() {
    if (!this._ta || !this._findMatches.length) return;
    if (this._foldedStarts.size > 0) this.unfoldAll();

    const idx = this._findCurrentIdx >= 0 ? this._findCurrentIdx : 0;
    const match = this._findMatches[idx];
    if (!match) return;

    const text = this._ta.value;
    const rep = this._replaceQuery;
    const nextText = text.slice(0, match.start) + rep + text.slice(match.end);
    const nextPos = match.start + rep.length;

    this._applyProgrammaticEdit(nextText, match.start, nextPos, { pushUndo: true });
    this._recomputeFindMatches({ jumpToNearest: true });
  }

  _replaceAllMatches() {
    if (!this._ta || !this._findQuery || !this._findMatches.length) return;
    if (this._foldedStarts.size > 0) this.unfoldAll();

    let re;
    try {
      re = this._buildFindRegex();
    } catch (_) {
      return;
    }
    if (!re) return;

    const text = this._ta.value;
    const rep = this._replaceQuery;
    const nextText = text.replace(re, this._findRegex ? rep : () => rep);
    if (nextText === text) return;

    const pos = Math.min(nextText.length, this._ta.selectionStart);
    this._applyProgrammaticEdit(nextText, pos, pos, { pushUndo: true });
    this._recomputeFindMatches({ jumpToNearest: false });
  }

  /* --------------------------------------------------------------------------
   * Autocomplete / IntelliSense Popup
   * ------------------------------------------------------------------------ */
  _isCaretInsideCommentOrString(offset) {
    for (let i = 0; i < this._cachedTokens.length; i++) {
      const t = this._cachedTokens[i];
      if (offset >= t.start && offset <= t.end) {
        return t.type === 'comment' || t.type === 'str';
      }
      if (t.start > offset) break;
    }
    return false;
  }

  _buildCompletionCandidates() {
    const map = new Map();
    const add = (name, kind, detail, insertText = name) => {
      if (!name || map.has(name)) return;
      map.set(name, { name, kind, detail, insertText });
    };

    // 1. Project symbols (highest priority)
    if (this._getProjectSymbols) {
      try {
        const syms = this._getProjectSymbols() || [];
        for (const s of syms) {
          if (s && s.name) {
            add(s.name, s.kind || 'sym', s.detail || 'Project symbol');
          }
        }
      } catch (_) {
        // ignore callback errors
      }
    }

    // 2. Local identifiers from current buffer
    if (this._localSymbolsDirty) {
      this._localSymbols = extractLocalIdentifiers(this._fullText, this.language);
      this._localSymbolsDirty = false;
    }
    for (const s of this._localSymbols) {
      add(s.name, s.kind, s.detail);
    }

    // 3. Language built-ins
    if (this.language === 'xdc' || this.language === 'tcl') {
      for (const cmd of XDC_TCL_COMMANDS) {
        add(cmd, 'cmd', 'Vivado XDC/Tcl command');
      }
      for (const item of BASYS3_XDC_SUGGESTIONS) {
        add(item.name, item.kind, item.detail);
      }
      for (const prop of XDC_PROPERTIES) {
        add(prop, 'prop', 'Vivado property');
      }
    } else if (this.language === 'verilog') {
      for (const kw of VERILOG_CONTROL_KEYWORDS) {
        add(kw, 'kw', 'Verilog/SV keyword');
      }
      for (const kw of VERILOG_TYPE_KEYWORDS) {
        add(kw, 'type', 'Verilog/SV type');
      }
      for (const sys of VERILOG_SYSTASKS_LIST) {
        add(sys, 'sys', 'System task');
      }
      for (const dir of VERILOG_DIRECTIVES_LIST) {
        const key = dir.split(' ')[0];
        add(key, 'dir', dir, dir);
      }
      for (const prim of XILINX_PRIMITIVES) {
        add(prim, 'prim', 'Xilinx 7-Series primitive');
      }
    }

    return Array.from(map.values());
  }

  _maybeTriggerAutocomplete(forceManual = false) {
    if (!this._ta || !this._autocompleteEnabled) return;
    const pos = this._ta.selectionStart;
    if (pos !== this._ta.selectionEnd) {
      this._closeAutocomplete();
      return;
    }
    if (!forceManual && this._isCaretInsideCommentOrString(pos)) {
      this._closeAutocomplete();
      return;
    }

    const text = this._ta.value;
    const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
    const linePrefix = text.slice(lineStart, pos);

    // Match Verilog directive (`foo), system task ($foo), XDC flag (-foo), or identifier
    const m = linePrefix.match(/(?:[`$-][A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_.]*)$/);
    const prefix = m ? m[0] : '';

    if (!forceManual) {
      const startsSpecial = prefix.startsWith('$') || prefix.startsWith('`');
      if (!startsSpecial && prefix.length < 2) {
        this._closeAutocomplete();
        return;
      }
    }

    const prefixLower = prefix.toLowerCase();
    const candidates = this._buildCompletionCandidates();
    const scored = [];

    for (const item of candidates) {
      if (item.name === prefix && !forceManual) continue;
      const nameLower = item.name.toLowerCase();
      let score = 0;
      if (!prefixLower) {
        score = 1;
      } else if (nameLower.startsWith(prefixLower)) {
        score = 3;
      } else if (nameLower.includes(prefixLower)) {
        score = 1;
      } else {
        continue;
      }
      if (item.kind === 'local' || item.kind === 'sym' || item.kind === 'module' || item.kind === 'signal') {
        score += 1;
      }
      scored.push({ item, score });
    }

    scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
    const topItems = scored.slice(0, 24).map((x) => x.item);

    if (!topItems.length) {
      this._closeAutocomplete();
      return;
    }

    this._acItems = topItems;
    this._acSelectedIdx = 0;
    this._acReplaceRange = { start: pos - prefix.length, end: pos };
    this._acOpen = true;
    this._renderAutocompleteItems();
    this._positionAutocomplete();
  }

  _renderAutocompleteItems() {
    if (!this._acPopup) return;
    this._acPopup.innerHTML = this._acItems.map((item, idx) => `
      <div class="vce-ac-item${idx === this._acSelectedIdx ? ' is-selected' : ''}" role="option" data-ac-idx="${idx}">
        <span class="vce-ac-badge">${escapeHtml(item.kind || 'sym')}</span>
        <span class="vce-ac-label">${escapeHtml(item.name)}</span>
        ${item.detail ? `<span class="vce-ac-detail">${escapeHtml(item.detail)}</span>` : ''}
      </div>
    `).join('');
    this._acPopup.classList.add('is-open');

    const sel = this._acPopup.querySelector('.vce-ac-item.is-selected');
    if (sel && sel.scrollIntoView) {
      sel.scrollIntoView({ block: 'nearest' });
    }
  }

  _positionAutocomplete() {
    if (!this._acPopup || !this._ta || !this._root) return;
    const pos = this._ta.selectionStart || 0;
    const before = this._ta.value.slice(0, pos);
    const lines = before.split('\n');
    const lineIdx = lines.length - 1;
    const colText = lines[lines.length - 1];

    // Measure monospace character width accurately
    const mRect = this._measure ? this._measure.getBoundingClientRect() : null;
    const charWidth = mRect && mRect.width > 0 ? mRect.width / 10 : this._fontSize * 0.6;

    // Account for tabs in visual column width
    let visualCol = 0;
    for (let i = 0; i < colText.length; i++) {
      if (colText[i] === '\t') {
        visualCol += this._tabSize - (visualCol % this._tabSize);
      } else {
        visualCol += 1;
      }
    }

    const gutterW = this._gutter ? this._gutter.offsetWidth : 62;
    const padLeft = 12;
    const padTop = 10;
    const rawLeft = gutterW + padLeft + visualCol * charWidth - this._ta.scrollLeft;
    const rawTop = padTop + (lineIdx + 1) * this._lineHeight - this._ta.scrollTop + 2;

    const rootW = this._root.clientWidth || 600;
    const rootH = this._root.clientHeight || 400;
    const popW = Math.min(340, this._acPopup.offsetWidth || 260);
    const popH = Math.min(220, this._acPopup.offsetHeight || 180);

    const clampedLeft = Math.max(gutterW + 4, Math.min(rootW - popW - 10, rawLeft));
    let clampedTop = rawTop;
    if (rawTop + popH > rootH - 8 && rawTop - this._lineHeight - popH > 4) {
      clampedTop = rawTop - this._lineHeight - popH - 4;
    } else {
      clampedTop = Math.max(4, Math.min(rootH - popH - 6, rawTop));
    }

    this._acPopup.style.left = `${Math.round(clampedLeft)}px`;
    this._acPopup.style.top = `${Math.round(clampedTop)}px`;
  }

  _acceptAutocomplete() {
    if (!this._acOpen || !this._acItems.length || !this._acReplaceRange || !this._ta) return;
    const chosen = this._acItems[this._acSelectedIdx];
    if (!chosen) return;

    const insert = chosen.insertText || chosen.name;
    const text = this._ta.value;
    const { start, end } = this._acReplaceRange;
    const nextText = text.slice(0, start) + insert + text.slice(end);
    const nextPos = start + insert.length;

    this._closeAutocomplete();
    this._applyProgrammaticEdit(nextText, nextPos, nextPos, { pushUndo: true });
  }

  _closeAutocomplete() {
    this._acOpen = false;
    this._acItems = [];
    this._acReplaceRange = null;
    if (this._acPopup) {
      this._acPopup.classList.remove('is-open');
    }
  }

  /* --------------------------------------------------------------------------
   * High-Performance Synchronized Rendering (60fps rAF Batching)
   * ------------------------------------------------------------------------ */
  _scheduleRender() {
    if (this._destroyed) return;
    if (typeof requestAnimationFrame === 'undefined') {
      this._renderAll();
      return;
    }
    if (this._rafRenderId) return;
    this._rafRenderId = requestAnimationFrame(() => {
      this._rafRenderId = 0;
      if (!this._destroyed) this._renderAll();
    });
  }

  _renderAll() {
    if (!this._ta || !this._codeContent || !this._gutter) return;

    const displayText = this._ta.value;
    this._foldRegions = detectFoldableRegions(this._fullText, this.language);
    if (this._foldMap.length === 0) {
      const lineCount = displayText.split('\n').length;
      if (this._displayToSourceLine.length !== lineCount) {
        this._displayToSourceLine = new Array(lineCount);
        for (let i = 0; i < lineCount; i++) this._displayToSourceLine[i] = i + 1;
      }
    }

    const tokens = tokenizeCode(displayText, this.language);
    this._cachedTokens = tokens;

    const cursorPos = this._ta.selectionStart || 0;
    const pairRanges = this._ta.selectionStart === this._ta.selectionEnd
      ? findMatchingPair(tokens, cursorPos, this.language)
      : null;

    this._renderHighlightLayer(displayText, tokens, pairRanges);
    this._renderGutter();
    this._syncWrapWidth();
    this._syncScroll();
  }

  _renderHighlightLayer(displayText, tokens, pairRanges) {
    // Collect overlay marks (find matches + bracket/begin-end pairs) sorted by start offset
    const overlays = [];
    if (this._findMatches.length) {
      for (let i = 0; i < this._findMatches.length; i++) {
        const m = this._findMatches[i];
        overlays.push({
          start: m.start,
          end: m.end,
          kind: i === this._findCurrentIdx ? 'find-cur' : 'find',
        });
      }
    }
    if (pairRanges) {
      for (const pr of pairRanges) {
        overlays.push({ start: pr.start, end: pr.end, kind: 'pair' });
      }
    }

    // Build per-line HTML fragments while preserving multi-line token state (e.g. /* ... */)
    const lineCount = this._displayToSourceLine.length;
    const linesHtml = new Array(lineCount);
    for (let i = 0; i < lineCount; i++) linesHtml[i] = '';

    const foldByDisplayIdx = new Map();
    for (const f of this._foldMap) {
      foldByDisplayIdx.set(f.displayIdx, f);
    }

    // Helper: render a single-line token slice with any overlapping find/pair overlays
    const renderPiece = (segText, segStart, tokClass) => {
      if (!segText) return '';
      const segEnd = segStart + segText.length;

      // Fast path when no overlays exist
      if (overlays.length === 0) {
        const esc = escapeHtml(segText);
        return tokClass ? `<span class="${tokClass}">${esc}</span>` : esc;
      }

      // Collect cut points strictly inside [segStart, segEnd]
      const hits = [];
      for (let k = 0; k < overlays.length; k++) {
        const ov = overlays[k];
        if (ov.end <= segStart || ov.start >= segEnd) continue;
        hits.push(ov);
      }
      if (hits.length === 0) {
        const esc = escapeHtml(segText);
        return tokClass ? `<span class="${tokClass}">${esc}</span>` : esc;
      }

      const cuts = new Set([segStart, segEnd]);
      for (const ov of hits) {
        cuts.add(Math.max(segStart, ov.start));
        cuts.add(Math.min(segEnd, ov.end));
      }
      const pts = Array.from(cuts).sort((a, b) => a - b);

      let out = '';
      for (let p = 0; p < pts.length - 1; p++) {
        const a = pts[p];
        const b = pts[p + 1];
        if (b <= a) continue;
        const sub = segText.slice(a - segStart, b - segStart);
        let html = escapeHtml(sub);
        if (tokClass) html = `<span class="${tokClass}">${html}</span>`;

        let hasFindCur = false;
        let hasFind = false;
        let hasPair = false;
        for (const ov of hits) {
          if (ov.start <= a && ov.end >= b) {
            if (ov.kind === 'find-cur') hasFindCur = true;
            else if (ov.kind === 'find') hasFind = true;
            else if (ov.kind === 'pair') hasPair = true;
          }
        }
        if (hasPair) html = `<span class="vce-match-pair">${html}</span>`;
        if (hasFindCur) html = `<mark class="vce-find-match is-current">${html}</mark>`;
        else if (hasFind) html = `<mark class="vce-find-match">${html}</mark>`;
        out += html;
      }
      return out;
    };

    let curLine = 0;
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const tokClass = TOKEN_CLASS_MAP[tok.type] || '';
      const raw = tok.text;

      if (!raw.includes('\n')) {
        if (curLine < lineCount) {
          linesHtml[curLine] += renderPiece(raw, tok.start, tokClass);
        }
      } else {
        const parts = raw.split('\n');
        let offset = tok.start;
        for (let p = 0; p < parts.length; p++) {
          const part = parts[p];
          if (part.length > 0 && curLine < lineCount) {
            linesHtml[curLine] += renderPiece(part, offset, tokClass);
          }
          offset += part.length;
          if (p < parts.length - 1) {
            curLine++;
            offset += 1; // '\n'
          }
        }
      }
    }

    // Wrap each line with active/diagnostic classes, squiggle underline, and fold badge styling
    const displayLinesRaw = displayText.split('\n');
    let finalHtml = '';

    for (let idx = 0; idx < lineCount; idx++) {
      const srcLine = this._displayToSourceLine[idx] || (idx + 1);
      const diag = this._lineDiagnostics.get(srcLine);
      const cls = ['vce-line'];
      if (idx === this._activeDisplayLine) cls.push('is-active');

      let squiggleCls = '';
      if (diag) {
        if (diag.severity === 'ERROR') {
          cls.push('is-err');
          squiggleCls = 'vce-squiggle-err';
        } else if (diag.severity === 'CRITICAL WARNING') {
          cls.push('is-crit');
          squiggleCls = 'vce-squiggle-crit';
        } else if (diag.severity === 'WARNING') {
          cls.push('is-warn');
          squiggleCls = 'vce-squiggle-warn';
        } else {
          cls.push('is-info');
          squiggleCls = 'vce-squiggle-info';
        }
      }

      let inner = linesHtml[idx];

      // Style fold suffix badge on folded header lines
      const foldEntry = foldByDisplayIdx.get(idx);
      if (foldEntry) {
        const escSuffix = escapeHtml(foldEntry.suffix.trim());
        const badgeRe = new RegExp(`(<span class="vce-tok-comment">)(${escSuffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(</span>)$`);
        if (badgeRe.test(inner)) {
          inner = inner.replace(badgeRe, '<span class="vce-fold-badge">$2</span>');
        }
      }

      // Apply wavy diagnostic underline to non-whitespace content of the line
      if (squiggleCls && displayLinesRaw[idx] && displayLinesRaw[idx].trim().length > 0) {
        const leadMatch = inner.match(/^([ \t]+)/);
        if (leadMatch) {
          inner = `${leadMatch[1]}<span class="${squiggleCls}">${inner.slice(leadMatch[1].length)}</span>`;
        } else {
          inner = `<span class="${squiggleCls}">${inner}</span>`;
        }
      }

      // Ensure empty lines preserve exact 1 line-height without collapsing
      if (!inner) inner = '\u200B';
      finalHtml += `<div class="${cls.join(' ')}">${inner}</div>`;
    }

    this._codeContent.innerHTML = finalHtml;
  }

  _renderGutter() {
    const foldStartSet = new Set();
    for (const r of this._foldRegions) {
      foldStartSet.add(r.startLine);
    }

    const total = this._displayToSourceLine.length;
    let html = '';

    for (let idx = 0; idx < total; idx++) {
      const srcLine = this._displayToSourceLine[idx] || (idx + 1);
      const isActive = idx === this._activeDisplayLine;
      const diag = this._lineDiagnostics.get(srcLine);
      const isFoldable = foldStartSet.has(srcLine);
      const isFolded = this._foldedStarts.has(srcLine);

      let diagHtml = '';
      if (diag) {
        const tip = diag.messages.map((m) => `[${m.code}] ${m.message}`).join('\n');
        let icon = 'ℹ';
        let sevCls = 'is-info';
        if (diag.severity === 'ERROR') {
          icon = '✖';
          sevCls = 'is-error';
        } else if (diag.severity === 'CRITICAL WARNING') {
          icon = '⚠';
          sevCls = 'is-crit';
        } else if (diag.severity === 'WARNING') {
          icon = '▲';
          sevCls = 'is-warn';
        }
        diagHtml = `<span class="vce-gutter-diag ${sevCls}" data-src-line="${srcLine}" title="${escapeAttr(tip)}">${icon}</span>`;
      }

      const foldHtml = isFoldable
        ? `<button type="button" class="vce-gutter-fold${isFolded ? ' is-folded' : ''}" data-fold-line="${srcLine}" title="${isFolded ? 'Unfold region' : 'Fold region'}">${isFolded ? '▸' : '▾'}</button>`
        : '<span class="vce-gutter-fold-spacer"></span>';

      html += `<div class="vce-gutter-row${isActive ? ' is-active' : ''}">${diagHtml}<span class="vce-gutter-num" data-src-line="${srcLine}">${srcLine}</span>${foldHtml}</div>`;
    }

    this._gutter.innerHTML = html;

    // When word-wrap is enabled, sync each gutter row's height to its wrapped code line
    if (this._wordWrap && this._codeContent) {
      const codeLines = this._codeContent.children;
      const gutterRows = this._gutter.children;
      const count = Math.min(codeLines.length, gutterRows.length);
      for (let i = 0; i < count; i++) {
        const h = codeLines[i].offsetHeight;
        if (h > 0) {
          gutterRows[i].style.height = `${h}px`;
        }
      }
    }
  }
}
