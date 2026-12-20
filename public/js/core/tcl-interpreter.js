/**
 * WEBverilog.FPGA — Full Vivado Tcl Scripting Interpreter (Patch v2025.7.0)
 * Module: public/js/core/tcl-interpreter.js
 *
 * Zero-dependency, Browser + Node.js ESM Vivado Tcl 8.6-compatible interpreter.
 * Security: Pure recursive-descent parser with zero dynamic JavaScript execution.
 *
 * Exports:
 *   - evalTclExpr(exprStr, vars = {})
 *   - parseTclList(str)
 *   - formatTclList(items)
 *   - tclGlobToRegExp(pattern, nocase = false)
 *   - VIVADO_EDA_COMMANDS
 *   - VivadoTclInterpreter
 */

/* ============================================================================
 * Constants & Safety Watchdogs
 * ============================================================================ */

const MAX_LOOP_ITERATIONS = 5000;
const MAX_TOTAL_COMMANDS = 50000;
const MAX_CALL_DEPTH = 64;

export const VIVADO_EDA_COMMANDS = Object.freeze([
  'synth_design',
  'opt_design',
  'place_design',
  'phys_opt_design',
  'route_design',
  'launch_runs',
  'wait_on_run',
  'open_run',
  'reset_run',
  'write_bitstream',
  'launch_simulation',
  'run',
  'restart',
  'add_force',
  'read_verilog',
  'read_xdc',
  'create_clock',
  'create_generated_clock',
  'set_input_delay',
  'set_output_delay',
  'set_false_path',
  'set_multicycle_path',
  'set_clock_groups',
  'set_property',
  'get_ports',
  'get_cells',
  'get_nets',
  'get_pins',
  'get_clocks',
  'all_inputs',
  'all_outputs',
  'all_registers',
  'report_utilization',
  'report_timing_summary',
  'report_methodology',
  'report_clock_interaction',
  'report_drc',
  'report_power',
  'open_hw_manager',
  'connect_hw_server',
  'open_hw_target',
  'program_hw_devices',
  'refresh_hw_device',
  'run_hw_ila',
  'current_design',
  'current_project',
  'get_files',
  'help',
  'clear',
  'cls',
]);

const VIVADO_EDA_COMMAND_SET = new Set(VIVADO_EDA_COMMANDS);

const CORE_TCL_COMMANDS = Object.freeze([
  'set',
  'unset',
  'incr',
  'puts',
  'expr',
  'if',
  'foreach',
  'for',
  'while',
  'break',
  'continue',
  'return',
  'proc',
  'global',
  'catch',
  'list',
  'llength',
  'lindex',
  'lappend',
  'lrange',
  'lsearch',
  'lsort',
  'concat',
  'append',
  'join',
  'split',
  'string',
  'format',
  'info',
  'source',
]);

/* ============================================================================
 * Internal Control-Flow Signal
 * ============================================================================ */

class TclSignal {
  constructor(type, value = '') {
    this.type = type; // 'return' | 'break' | 'continue'
    this.value = value;
  }
}

/* ============================================================================
 * Tcl List, Glob & String Helpers
 * ============================================================================ */

export function tclGlobToRegExp(pattern, nocase = false) {
  const src = String(pattern ?? '');
  let out = '^';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\' && i + 1 < src.length) {
      out += src[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i += 2;
    } else if (ch === '*') {
      out += '.*';
      i++;
    } else if (ch === '?') {
      out += '.';
      i++;
    } else if (ch === '[') {
      const end = src.indexOf(']', i + 1);
      if (end !== -1) {
        const cls = src.slice(i + 1, end).replace(/\\/g, '\\\\');
        out += `[${cls}]`;
        i = end + 1;
      } else {
        out += '\\[';
        i++;
      }
    } else {
      out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      i++;
    }
  }
  out += '$';
  return new RegExp(out, nocase ? 'i' : '');
}

function unescapeBackslash(str, pos) {
  // pos points at the '\' character; returns { char, nextPos }
  if (pos + 1 >= str.length) return { char: '\\', nextPos: pos + 1 };
  const next = str[pos + 1];
  switch (next) {
    case 'n': return { char: '\n', nextPos: pos + 2 };
    case 'r': return { char: '\r', nextPos: pos + 2 };
    case 't': return { char: '\t', nextPos: pos + 2 };
    case 'a': return { char: '\x07', nextPos: pos + 2 };
    case 'b': return { char: '\b', nextPos: pos + 2 };
    case 'f': return { char: '\f', nextPos: pos + 2 };
    case 'v': return { char: '\v', nextPos: pos + 2 };
    case '\n': {
      let j = pos + 2;
      while (j < str.length && (str[j] === ' ' || str[j] === '\t')) j++;
      return { char: ' ', nextPos: j };
    }
    case '\r': {
      let j = str[pos + 2] === '\n' ? pos + 3 : pos + 2;
      while (j < str.length && (str[j] === ' ' || str[j] === '\t')) j++;
      return { char: ' ', nextPos: j };
    }
    case 'x': {
      const m = str.slice(pos + 2).match(/^[0-9a-fA-F]{1,2}/);
      if (m) return { char: String.fromCharCode(parseInt(m[0], 16)), nextPos: pos + 2 + m[0].length };
      return { char: 'x', nextPos: pos + 2 };
    }
    case 'u': {
      const m = str.slice(pos + 2).match(/^[0-9a-fA-F]{1,4}/);
      if (m) return { char: String.fromCharCode(parseInt(m[0], 16)), nextPos: pos + 2 + m[0].length };
      return { char: 'u', nextPos: pos + 2 };
    }
    default:
      return { char: next, nextPos: pos + 2 };
  }
}

export function parseTclList(input) {
  if (Array.isArray(input)) return input.map((v) => String(v ?? ''));
  const str = String(input ?? '');
  const items = [];
  const len = str.length;
  let i = 0;

  while (i < len) {
    while (i < len && /\s/.test(str[i])) i++;
    if (i >= len) break;

    if (str[i] === '{') {
      i++;
      let depth = 1;
      let val = '';
      while (i < len && depth > 0) {
        if (str[i] === '\\' && i + 1 < len) {
          if (str[i + 1] === '\n' || str[i + 1] === '\r') {
            const u = unescapeBackslash(str, i);
            val += u.char;
            i = u.nextPos;
          } else {
            val += str[i] + str[i + 1];
            i += 2;
          }
        } else if (str[i] === '{') {
          depth++;
          val += '{';
          i++;
        } else if (str[i] === '}') {
          depth--;
          if (depth > 0) val += '}';
          i++;
        } else {
          val += str[i++];
        }
      }
      if (depth !== 0) {
        throw new Error('unmatched open brace in list');
      }
      items.push(val);
    } else if (str[i] === '"') {
      i++;
      let val = '';
      let closed = false;
      while (i < len) {
        if (str[i] === '\\') {
          const u = unescapeBackslash(str, i);
          val += u.char;
          i = u.nextPos;
        } else if (str[i] === '"') {
          closed = true;
          i++;
          break;
        } else {
          val += str[i++];
        }
      }
      if (!closed) {
        throw new Error('unmatched open quote in list');
      }
      items.push(val);
    } else {
      let val = '';
      while (i < len && !/\s/.test(str[i])) {
        if (str[i] === '\\') {
          const u = unescapeBackslash(str, i);
          val += u.char;
          i = u.nextPos;
        } else {
          val += str[i++];
        }
      }
      items.push(val);
    }
  }
  return items;
}

function hasBalancedBraces(s) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') {
      i++;
      continue;
    }
    if (s[i] === '{') depth++;
    else if (s[i] === '}') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0 && !s.endsWith('\\');
}

export function formatTclListElement(elem) {
  const s = String(elem ?? '');
  if (s === '') return '{}';
  if (!/[\s{};"\\]/.test(s) && s[0] !== '#') {
    return s;
  }
  if (hasBalancedBraces(s)) {
    return `{${s}}`;
  }
  return s.replace(/([\\{}\s";])/g, '\\$1');
}

export function formatTclList(items) {
  if (!Array.isArray(items)) return String(items ?? '');
  return items.map(formatTclListElement).join(' ');
}

function resolveTclIndex(idxStr, length) {
  const s = String(idxStr ?? '').trim();
  if (s === 'end') return length - 1;
  const endMatch = s.match(/^end\s*([+-])\s*(\d+)$/);
  if (endMatch) {
    const delta = parseInt(endMatch[2], 10);
    return endMatch[1] === '-' ? length - 1 - delta : length - 1 + delta;
  }
  const n = Number(s);
  if (!Number.isFinite(n)) {
    throw new Error(`bad index "${s}": must be integer?[+-]integer? or end?[+-]integer?`);
  }
  return Math.trunc(n);
}

/* ============================================================================
 * Safe Recursive-Descent Tcl Expression Evaluator
 * ============================================================================ */

function parseNumericLiteral(str) {
  const s = String(str ?? '').trim();
  if (s === '') return null;
  if (/^[+-]?0[xX][0-9a-fA-F]+$/.test(s)) {
    const sign = s.startsWith('-') ? -1 : 1;
    const hex = s.replace(/^[+-]?0[xX]/, '');
    return { value: sign * parseInt(hex, 16), isFloat: false };
  }
  if (/^[+-]?0[bB][01]+$/.test(s)) {
    const sign = s.startsWith('-') ? -1 : 1;
    const bin = s.replace(/^[+-]?0[bB]/, '');
    return { value: sign * parseInt(bin, 2), isFloat: false };
  }
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s)) {
    const num = Number(s);
    if (Number.isFinite(num)) {
      const isFloat = /[.eE]/.test(s);
      return { value: num, isFloat };
    }
  }
  return null;
}

function toTclBool(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'true' || s === 'yes' || s === 'on') return true;
  if (s === 'false' || s === 'no' || s === 'off') return false;
  const parsed = parseNumericLiteral(s);
  if (parsed) return parsed.value !== 0;
  throw new Error(`expected boolean value but got "${val}"`);
}

function toTclNumber(val) {
  if (typeof val === 'boolean') return { value: val ? 1 : 0, isFloat: false };
  if (typeof val === 'number') {
    return { value: val, isFloat: !Number.isInteger(val) };
  }
  const s = String(val ?? '').trim();
  const parsed = parseNumericLiteral(s);
  if (parsed) return parsed;
  const lower = s.toLowerCase();
  if (lower === 'true' || lower === 'yes' || lower === 'on') return { value: 1, isFloat: false };
  if (lower === 'false' || lower === 'no' || lower === 'off') return { value: 0, isFloat: false };
  throw new Error(`can't use non-numeric string "${val}" as operand`);
}

const EXPR_MATH_FUNCS = {
  abs: (args) => {
    if (args.length !== 1) throw new Error('too few or too many arguments for math function "abs"');
    const a = toTclNumber(args[0].value);
    return { value: Math.abs(a.value), isFloat: a.isFloat || args[0].isFloat };
  },
  int: (args) => {
    if (args.length !== 1) throw new Error('too few or too many arguments for math function "int"');
    const a = toTclNumber(args[0].value);
    return { value: Math.trunc(a.value), isFloat: false };
  },
  double: (args) => {
    if (args.length !== 1) throw new Error('too few or too many arguments for math function "double"');
    const a = toTclNumber(args[0].value);
    return { value: Number(a.value), isFloat: true };
  },
  bool: (args) => {
    if (args.length !== 1) throw new Error('too few or too many arguments for math function "bool"');
    return { value: toTclBool(args[0].value) ? 1 : 0, isFloat: false };
  },
  min: (args) => {
    if (args.length < 1) throw new Error('too few arguments for math function "min"');
    let best = null;
    for (const arg of args) {
      const n = toTclNumber(arg.value);
      const item = { value: n.value, isFloat: n.isFloat || arg.isFloat };
      if (best === null || item.value < best.value) best = item;
    }
    return best;
  },
  max: (args) => {
    if (args.length < 1) throw new Error('too few arguments for math function "max"');
    let best = null;
    for (const arg of args) {
      const n = toTclNumber(arg.value);
      const item = { value: n.value, isFloat: n.isFloat || arg.isFloat };
      if (best === null || item.value > best.value) best = item;
    }
    return best;
  },
  pow: (args) => {
    if (args.length !== 2) throw new Error('math function "pow" requires 2 arguments');
    const a = toTclNumber(args[0].value);
    const b = toTclNumber(args[1].value);
    const isFloat = a.isFloat || b.isFloat || args[0].isFloat || args[1].isFloat || b.value < 0;
    return { value: Math.pow(a.value, b.value), isFloat };
  },
  sqrt: (args) => {
    if (args.length !== 1) throw new Error('math function "sqrt" requires 1 argument');
    const a = toTclNumber(args[0].value);
    if (a.value < 0) throw new Error('domain error: sqrt of negative number');
    return { value: Math.sqrt(a.value), isFloat: true };
  },
  ceil: (args) => {
    if (args.length !== 1) throw new Error('math function "ceil" requires 1 argument');
    const a = toTclNumber(args[0].value);
    return { value: Math.ceil(a.value), isFloat: true };
  },
  floor: (args) => {
    if (args.length !== 1) throw new Error('math function "floor" requires 1 argument');
    const a = toTclNumber(args[0].value);
    return { value: Math.floor(a.value), isFloat: true };
  },
  round: (args) => {
    if (args.length !== 1) throw new Error('math function "round" requires 1 argument');
    const a = toTclNumber(args[0].value);
    return { value: Math.round(a.value), isFloat: false };
  },
  sin: (args) => ({ value: Math.sin(toTclNumber(args[0]?.value).value), isFloat: true }),
  cos: (args) => ({ value: Math.cos(toTclNumber(args[0]?.value).value), isFloat: true }),
  log: (args) => ({ value: Math.log(toTclNumber(args[0]?.value).value), isFloat: true }),
  log10: (args) => ({ value: Math.log10(toTclNumber(args[0]?.value).value), isFloat: true }),
  exp: (args) => ({ value: Math.exp(toTclNumber(args[0]?.value).value), isFloat: true }),
};

function lookupVarInObject(vars, name) {
  if (vars instanceof Map) {
    if (!vars.has(name)) throw new Error(`can't read "${name}": no such variable`);
    return vars.get(name);
  }
  if (vars && Object.prototype.hasOwnProperty.call(vars, name)) {
    return vars[name];
  }
  throw new Error(`can't read "${name}": no such variable`);
}

function interpolateExprString(raw, vars) {
  let out = '';
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '\\') {
      const u = unescapeBackslash(raw, i);
      out += u.char;
      i = u.nextPos;
    } else if (raw[i] === '$') {
      const res = readExprVarRef(raw, i, vars);
      if (res) {
        out += String(res.value);
        i = res.nextPos;
      } else {
        out += '$';
        i++;
      }
    } else {
      out += raw[i++];
    }
  }
  return out;
}

function readExprVarRef(src, startPos, vars) {
  // src[startPos] === '$'
  let i = startPos + 1;
  if (i >= src.length) return null;

  if (src[i] === '{') {
    const close = src.indexOf('}', i + 1);
    if (close === -1) throw new Error('missing close-brace for variable name');
    const varName = src.slice(i + 1, close);
    return { value: lookupVarInObject(vars, varName), nextPos: close + 1 };
  }

  let name = '';
  while (i < src.length) {
    if (/[A-Za-z0-9_]/.test(src[i])) {
      name += src[i++];
    } else if (src[i] === ':' && src[i + 1] === ':') {
      name += '::';
      i += 2;
    } else {
      break;
    }
  }
  if (!name) return null;

  if (src[i] === '(') {
    const close = src.indexOf(')', i + 1);
    if (close !== -1) {
      const key = src.slice(i + 1, close);
      name = `${name}(${key})`;
      i = close + 1;
    }
  }

  return { value: lookupVarInObject(vars, name), nextPos: i };
}

function tokenizeExpr(exprStr, vars) {
  const src = String(exprStr ?? '');
  const tokens = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    if (/\s/.test(src[i])) {
      i++;
      continue;
    }

    // Variable reference $var or ${var}
    if (src[i] === '$') {
      const vref = readExprVarRef(src, i, vars);
      if (!vref) throw new Error(`syntax error in expression near "$" at position ${i}`);
      const rawVal = vref.value;
      const numCheck = typeof rawVal === 'number'
        ? { value: rawVal, isFloat: !Number.isInteger(rawVal) }
        : parseNumericLiteral(String(rawVal ?? ''));
      if (numCheck) {
        tokens.push({ type: 'NUMBER', value: numCheck.value, isFloat: numCheck.isFloat });
      } else {
        tokens.push({ type: 'STRING', value: String(rawVal ?? ''), isFloat: false });
      }
      i = vref.nextPos;
      continue;
    }

    // Quoted string "..."
    if (src[i] === '"') {
      i++;
      let raw = '';
      let closed = false;
      while (i < len) {
        if (src[i] === '\\' && i + 1 < len) {
          raw += src[i] + src[i + 1];
          i += 2;
        } else if (src[i] === '"') {
          closed = true;
          i++;
          break;
        } else {
          raw += src[i++];
        }
      }
      if (!closed) throw new Error('missing closing quote in expression');
      tokens.push({ type: 'STRING', value: interpolateExprString(raw, vars), isFloat: false });
      continue;
    }

    // Braced literal string {...}
    if (src[i] === '{') {
      i++;
      let depth = 1;
      let val = '';
      while (i < len && depth > 0) {
        if (src[i] === '\\' && i + 1 < len) {
          val += src[i] + src[i + 1];
          i += 2;
        } else if (src[i] === '{') {
          depth++;
          val += '{';
          i++;
        } else if (src[i] === '}') {
          depth--;
          if (depth > 0) val += '}';
          i++;
        } else {
          val += src[i++];
        }
      }
      if (depth !== 0) throw new Error('missing close-brace in expression');
      tokens.push({ type: 'STRING', value: val, isFloat: false });
      continue;
    }

    // Numbers: hex 0x..., bin 0b..., float/int
    if (/[0-9]/.test(src[i]) || (src[i] === '.' && i + 1 < len && /[0-9]/.test(src[i + 1]))) {
      const slice = src.slice(i);
      let m = slice.match(/^0[xX][0-9a-fA-F]+/);
      if (m) {
        tokens.push({ type: 'NUMBER', value: parseInt(m[0].slice(2), 16), isFloat: false });
        i += m[0].length;
        continue;
      }
      m = slice.match(/^0[bB][01]+/);
      if (m) {
        tokens.push({ type: 'NUMBER', value: parseInt(m[0].slice(2), 2), isFloat: false });
        i += m[0].length;
        continue;
      }
      m = slice.match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (m) {
        tokens.push({ type: 'NUMBER', value: Number(m[0]), isFloat: /[.eE]/.test(m[0]) });
        i += m[0].length;
        continue;
      }
    }

    // Multi-char operators
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||', '<<', '>>', '**'].includes(two)) {
      tokens.push({ type: 'OP', value: two });
      i += 2;
      continue;
    }

    // Single-char operators & punctuation
    if ('+-*/%&|^!~<>?:(),'.includes(src[i])) {
      const ch = src[i];
      const type = ch === '(' ? 'LPAREN' : ch === ')' ? 'RPAREN' : ch === ',' ? 'COMMA' : 'OP';
      tokens.push({ type, value: ch });
      i++;
      continue;
    }

    // Identifiers: keywords (eq, ne, true, false, yes, no, on, off) & math functions
    if (/[A-Za-z_]/.test(src[i])) {
      let id = '';
      while (i < len && /[A-Za-z0-9_]/.test(src[i])) id += src[i++];
      const lower = id.toLowerCase();
      if (id === 'eq' || id === 'ne') {
        tokens.push({ type: 'OP', value: id });
      } else if (lower === 'true' || lower === 'yes' || lower === 'on') {
        tokens.push({ type: 'NUMBER', value: 1, isFloat: false });
      } else if (lower === 'false' || lower === 'no' || lower === 'off') {
        tokens.push({ type: 'NUMBER', value: 0, isFloat: false });
      } else {
        tokens.push({ type: 'IDENT', value: id });
      }
      continue;
    }

    throw new Error(`unexpected character "${src[i]}" in expression at position ${i}`);
  }

  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

class ExprParser {
  constructor(tokens) {
    this.tokens = tokens;
    this.pos = 0;
  }

  peek() {
    return this.tokens[this.pos];
  }

  next() {
    return this.tokens[this.pos++];
  }

  matchOp(ops) {
    const t = this.peek();
    if (t.type === 'OP' && ops.includes(t.value)) {
      this.pos++;
      return t.value;
    }
    return null;
  }

  // Skip an expression without evaluating it (for short-circuiting &&, ||, ? :)
  skipTernary() {
    this.skipLogicalOr();
    if (this.matchOp(['?'])) {
      this.skipTernary();
      if (!this.matchOp([':'])) throw new Error('missing ":" in ternary expression');
      this.skipTernary();
    }
  }

  skipLogicalOr() {
    this.skipLogicalAnd();
    while (this.matchOp(['||'])) this.skipLogicalAnd();
  }

  skipLogicalAnd() {
    this.skipBitOr();
    while (this.matchOp(['&&'])) this.skipBitOr();
  }

  skipBitOr() {
    this.skipBitXor();
    while (this.matchOp(['|'])) this.skipBitXor();
  }

  skipBitXor() {
    this.skipBitAnd();
    while (this.matchOp(['^'])) this.skipBitAnd();
  }

  skipBitAnd() {
    this.skipEquality();
    while (this.matchOp(['&'])) this.skipEquality();
  }

  skipEquality() {
    this.skipRelational();
    while (this.matchOp(['==', '!=', 'eq', 'ne'])) this.skipRelational();
  }

  skipRelational() {
    this.skipShift();
    while (this.matchOp(['<', '<=', '>', '>='])) this.skipShift();
  }

  skipShift() {
    this.skipAdditive();
    while (this.matchOp(['<<', '>>'])) this.skipAdditive();
  }

  skipAdditive() {
    this.skipMultiplicative();
    while (this.matchOp(['+', '-'])) this.skipMultiplicative();
  }

  skipMultiplicative() {
    this.skipExponent();
    while (this.matchOp(['*', '/', '%'])) this.skipExponent();
  }

  skipExponent() {
    this.skipUnary();
    if (this.matchOp(['**'])) this.skipExponent();
  }

  skipUnary() {
    while (this.matchOp(['+', '-', '!', '~'])) {
      // consume unary operators
    }
    this.skipPrimary();
  }

  skipPrimary() {
    const t = this.peek();
    if (t.type === 'LPAREN') {
      this.next();
      this.skipTernary();
      if (this.peek().type !== 'RPAREN') throw new Error('missing ")" in expression');
      this.next();
      return;
    }
    if (t.type === 'IDENT') {
      this.next();
      if (this.peek().type === 'LPAREN') {
        this.next();
        if (this.peek().type !== 'RPAREN') {
          this.skipTernary();
          while (this.peek().type === 'COMMA') {
            this.next();
            this.skipTernary();
          }
        }
        if (this.peek().type !== 'RPAREN') throw new Error('missing ")" in function call');
        this.next();
      }
      return;
    }
    if (t.type === 'NUMBER' || t.type === 'STRING') {
      this.next();
      return;
    }
    throw new Error(`syntax error in expression near "${t.value || 'end of expression'}"`);
  }

  parseTernary() {
    const cond = this.parseLogicalOr();
    if (this.matchOp(['?'])) {
      const truthy = toTclBool(cond.value);
      if (truthy) {
        const res = this.parseTernary();
        if (!this.matchOp([':'])) throw new Error('missing ":" in ternary expression');
        this.skipTernary();
        return res;
      } else {
        this.skipTernary();
        if (!this.matchOp([':'])) throw new Error('missing ":" in ternary expression');
        return this.parseTernary();
      }
    }
    return cond;
  }

  parseLogicalOr() {
    let left = this.parseLogicalAnd();
    while (this.matchOp(['||'])) {
      if (toTclBool(left.value)) {
        this.skipLogicalAnd();
        left = { value: 1, isFloat: false };
      } else {
        const right = this.parseLogicalAnd();
        left = { value: toTclBool(right.value) ? 1 : 0, isFloat: false };
      }
    }
    return left;
  }

  parseLogicalAnd() {
    let left = this.parseBitOr();
    while (this.matchOp(['&&'])) {
      if (!toTclBool(left.value)) {
        this.skipBitOr();
        left = { value: 0, isFloat: false };
      } else {
        const right = this.parseBitOr();
        left = { value: toTclBool(right.value) ? 1 : 0, isFloat: false };
      }
    }
    return left;
  }

  parseBitOr() {
    let left = this.parseBitXor();
    while (this.matchOp(['|'])) {
      const right = this.parseBitXor();
      const a = toTclNumber(left.value);
      const b = toTclNumber(right.value);
      left = { value: Math.trunc(a.value) | Math.trunc(b.value), isFloat: false };
    }
    return left;
  }

  parseBitXor() {
    let left = this.parseBitAnd();
    while (this.matchOp(['^'])) {
      const right = this.parseBitAnd();
      const a = toTclNumber(left.value);
      const b = toTclNumber(right.value);
      left = { value: Math.trunc(a.value) ^ Math.trunc(b.value), isFloat: false };
    }
    return left;
  }

  parseBitAnd() {
    let left = this.parseEquality();
    while (this.matchOp(['&'])) {
      const right = this.parseEquality();
      const a = toTclNumber(left.value);
      const b = toTclNumber(right.value);
      left = { value: Math.trunc(a.value) & Math.trunc(b.value), isFloat: false };
    }
    return left;
  }

  parseEquality() {
    let left = this.parseRelational();
    let op;
    while ((op = this.matchOp(['==', '!=', 'eq', 'ne']))) {
      const right = this.parseRelational();
      if (op === 'eq' || op === 'ne') {
        const eq = String(left.value) === String(right.value);
        left = { value: (op === 'eq' ? eq : !eq) ? 1 : 0, isFloat: false };
      } else {
        const ln = typeof left.value === 'number' ? { value: left.value } : parseNumericLiteral(String(left.value));
        const rn = typeof right.value === 'number' ? { value: right.value } : parseNumericLiteral(String(right.value));
        const eq = (ln && rn) ? (ln.value === rn.value) : (String(left.value) === String(right.value));
        left = { value: (op === '==' ? eq : !eq) ? 1 : 0, isFloat: false };
      }
    }
    return left;
  }

  parseRelational() {
    let left = this.parseShift();
    let op;
    while ((op = this.matchOp(['<', '<=', '>', '>=']))) {
      const right = this.parseShift();
      const ln = typeof left.value === 'number' ? { value: left.value } : parseNumericLiteral(String(left.value));
      const rn = typeof right.value === 'number' ? { value: right.value } : parseNumericLiteral(String(right.value));
      const a = (ln && rn) ? ln.value : String(left.value);
      const b = (ln && rn) ? rn.value : String(right.value);
      let res = false;
      if (op === '<') res = a < b;
      else if (op === '<=') res = a <= b;
      else if (op === '>') res = a > b;
      else if (op === '>=') res = a >= b;
      left = { value: res ? 1 : 0, isFloat: false };
    }
    return left;
  }

  parseShift() {
    let left = this.parseAdditive();
    let op;
    while ((op = this.matchOp(['<<', '>>']))) {
      const right = this.parseAdditive();
      const a = Math.trunc(toTclNumber(left.value).value);
      const b = Math.trunc(toTclNumber(right.value).value);
      left = { value: op === '<<' ? (a << b) : (a >> b), isFloat: false };
    }
    return left;
  }

  parseAdditive() {
    let left = this.parseMultiplicative();
    let op;
    while ((op = this.matchOp(['+', '-']))) {
      const right = this.parseMultiplicative();
      const a = toTclNumber(left.value);
      const b = toTclNumber(right.value);
      const isFloat = left.isFloat || right.isFloat || a.isFloat || b.isFloat;
      left = { value: op === '+' ? a.value + b.value : a.value - b.value, isFloat };
    }
    return left;
  }

  parseMultiplicative() {
    let left = this.parseExponent();
    let op;
    while ((op = this.matchOp(['*', '/', '%']))) {
      const right = this.parseExponent();
      const a = toTclNumber(left.value);
      const b = toTclNumber(right.value);
      const isFloat = left.isFloat || right.isFloat || a.isFloat || b.isFloat;
      if (op === '*') {
        left = { value: a.value * b.value, isFloat };
      } else if (op === '/') {
        if (b.value === 0) throw new Error('divide by zero');
        if (isFloat) {
          left = { value: a.value / b.value, isFloat: true };
        } else {
          left = { value: Math.trunc(a.value / b.value), isFloat: false };
        }
      } else {
        if (b.value === 0) throw new Error('divide by zero');
        left = { value: Math.trunc(a.value) % Math.trunc(b.value), isFloat: false };
      }
    }
    return left;
  }

  parseExponent() {
    const left = this.parseUnary();
    if (this.matchOp(['**'])) {
      const right = this.parseExponent();
      const a = toTclNumber(left.value);
      const b = toTclNumber(right.value);
      const isFloat = left.isFloat || right.isFloat || a.isFloat || b.isFloat || b.value < 0;
      return { value: Math.pow(a.value, b.value), isFloat };
    }
    return left;
  }

  parseUnary() {
    const op = this.matchOp(['+', '-', '!', '~']);
    if (op) {
      const operand = this.parseUnary();
      if (op === '!') {
        return { value: toTclBool(operand.value) ? 0 : 1, isFloat: false };
      }
      const n = toTclNumber(operand.value);
      if (op === '+') return { value: +n.value, isFloat: operand.isFloat || n.isFloat };
      if (op === '-') return { value: -n.value, isFloat: operand.isFloat || n.isFloat };
      if (op === '~') return { value: ~Math.trunc(n.value), isFloat: false };
    }
    return this.parsePrimary();
  }

  parsePrimary() {
    const t = this.peek();
    if (t.type === 'LPAREN') {
      this.next();
      const val = this.parseTernary();
      if (this.peek().type !== 'RPAREN') {
        throw new Error('missing ")" in expression');
      }
      this.next();
      return val;
    }
    if (t.type === 'NUMBER') {
      this.next();
      return { value: t.value, isFloat: t.isFloat };
    }
    if (t.type === 'STRING') {
      this.next();
      return { value: t.value, isFloat: false };
    }
    if (t.type === 'IDENT') {
      const fnName = this.next().value;
      if (this.peek().type === 'LPAREN') {
        this.next();
        const fn = EXPR_MATH_FUNCS[fnName];
        if (!fn) throw new Error(`unknown math function "${fnName}"`);
        const args = [];
        if (this.peek().type !== 'RPAREN') {
          args.push(this.parseTernary());
          while (this.peek().type === 'COMMA') {
            this.next();
            args.push(this.parseTernary());
          }
        }
        if (this.peek().type !== 'RPAREN') {
          throw new Error(`missing ")" in call to "${fnName}"`);
        }
        this.next();
        return fn(args);
      }
      throw new Error(`invalid bareword "${fnName}" in expression`);
    }
    throw new Error(`syntax error in expression near "${t.value || 'end of expression'}"`);
  }
}

/**
 * Safe recursive-descent Tcl expression evaluator.
 * Supports numbers (int, float, 0x hex, 0b bin, booleans), $var/${var}, quoted strings,
 * unary (-, +, !, ~), arithmetic (*, /, %, +, -, **), shifts (<<, >>),
 * relational (<, <=, >, >=, ==, !=, eq, ne), bitwise (&, ^, |), logical (&&, ||),
 * ternary (?:), parentheses, and math functions (abs, int, double, min, max, pow, sqrt, ceil, floor, round).
 */
export function evalTclExpr(exprStr, vars = {}) {
  const trimmed = String(exprStr ?? '').trim();
  if (!trimmed) throw new Error('empty expression');
  const tokens = tokenizeExpr(trimmed, vars);
  const parser = new ExprParser(tokens);
  const result = parser.parseTernary();
  if (parser.peek().type !== 'EOF') {
    throw new Error(`extra tokens at end of expression near "${parser.peek().value}"`);
  }
  return result.value;
}

/* ============================================================================
 * Tcl `format` (printf-style) Implementation
 * ============================================================================ */

function tclFormat(fmtStr, args) {
  const fmt = String(fmtStr ?? '');
  let argIdx = 0;
  let out = '';
  let i = 0;

  while (i < fmt.length) {
    if (fmt[i] !== '%') {
      out += fmt[i++];
      continue;
    }
    if (fmt[i + 1] === '%') {
      out += '%';
      i += 2;
      continue;
    }
    const m = fmt.slice(i).match(/^%([-+ 0#]*)(\d+)?(?:\.(\d+))?([sdioxXufFeEgGc])/);
    if (!m) {
      out += fmt[i++];
      continue;
    }
    const [full, flags, widthStr, precStr, spec] = m;
    i += full.length;
    if (argIdx >= args.length) {
      throw new Error('not enough arguments for all format specifiers');
    }
    const rawArg = args[argIdx++];
    const width = widthStr ? parseInt(widthStr, 10) : 0;
    const prec = precStr != null ? parseInt(precStr, 10) : null;
    const leftAlign = flags.includes('-');
    const zeroPad = flags.includes('0') && !leftAlign;
    const plusSign = flags.includes('+');
    const spaceSign = flags.includes(' ');
    const altForm = flags.includes('#');

    let body = '';
    let signPrefix = '';

    if (spec === 's') {
      body = String(rawArg ?? '');
      if (prec != null) body = body.slice(0, prec);
    } else if (spec === 'c') {
      const code = Math.trunc(toTclNumber(rawArg).value);
      body = String.fromCharCode(code);
    } else if (spec === 'd' || spec === 'i' || spec === 'u') {
      let n = Math.trunc(toTclNumber(rawArg).value);
      if (spec === 'u') n = n >>> 0;
      if (n < 0) {
        signPrefix = '-';
        body = String(Math.abs(n));
      } else {
        if (plusSign) signPrefix = '+';
        else if (spaceSign) signPrefix = ' ';
        body = String(n);
      }
    } else if (spec === 'x' || spec === 'X' || spec === 'o') {
      const radix = spec === 'o' ? 8 : 16;
      let n = Math.trunc(toTclNumber(rawArg).value);
      if (n < 0) n = n >>> 0;
      body = n.toString(radix);
      if (spec === 'X') body = body.toUpperCase();
      if (altForm && n !== 0) {
        signPrefix = spec === 'o' ? '0' : (spec === 'X' ? '0X' : '0x');
      }
    } else if ('fFeEgG'.includes(spec)) {
      const n = toTclNumber(rawArg).value;
      const absN = Math.abs(n);
      if (n < 0) signPrefix = '-';
      else if (plusSign) signPrefix = '+';
      else if (spaceSign) signPrefix = ' ';

      const p = prec != null ? prec : 6;
      if (spec === 'f' || spec === 'F') {
        body = absN.toFixed(p);
      } else if (spec === 'e' || spec === 'E') {
        body = absN.toExponential(p);
        if (spec === 'E') body = body.toUpperCase();
      } else {
        body = Number(absN.toPrecision(Math.max(1, p))).toString();
        if (spec === 'G') body = body.toUpperCase();
      }
    }

    const totalLen = signPrefix.length + body.length;
    if (width > totalLen) {
      const padCount = width - totalLen;
      if (leftAlign) {
        out += signPrefix + body + ' '.repeat(padCount);
      } else if (zeroPad && spec !== 's' && spec !== 'c') {
        out += signPrefix + '0'.repeat(padCount) + body;
      } else {
        out += ' '.repeat(padCount) + signPrefix + body;
      }
    } else {
      out += signPrefix + body;
    }
  }
  return out;
}

/* ============================================================================
 * VivadoTclInterpreter Class
 * ============================================================================ */

export class VivadoTclInterpreter {
  constructor({ handlers = {}, print = null } = {}) {
    this._globals = new Map();
    this._procs = new Map();
    this._handlers = new Map();
    this._printFn = typeof print === 'function' ? print : null;
    this._execBudget = 0;

    if (handlers && typeof handlers === 'object') {
      for (const [name, fn] of Object.entries(handlers)) {
        if (typeof fn === 'function') {
          this._handlers.set(String(name).toLowerCase(), fn);
        }
      }
    }
  }

  print(text, level = 'info') {
    if (this._printFn) {
      this._printFn(String(text ?? ''), level);
    }
  }

  setVar(name, val) {
    const key = String(name);
    const strVal = Array.isArray(val) ? formatTclList(val) : String(val ?? '');
    this._globals.set(key, strVal);
    return strVal;
  }

  getVar(name) {
    return this._globals.get(String(name));
  }

  getAllVars() {
    const obj = {};
    for (const [k, v] of this._globals.entries()) {
      obj[k] = v;
    }
    return obj;
  }

  registerCommand(name, fn) {
    if (typeof fn !== 'function') {
      throw new TypeError(`registerCommand("${name}") requires a function`);
    }
    this._handlers.set(String(name).toLowerCase(), fn);
  }

  getCommandNames() {
    const all = new Set([
      ...CORE_TCL_COMMANDS,
      ...VIVADO_EDA_COMMANDS,
      ...this._procs.keys(),
      ...this._handlers.keys(),
    ]);
    return Array.from(all).sort();
  }

  reset() {
    this._globals.clear();
    this._procs.clear();
    this._execBudget = 0;
  }

  /* ------------------------------------------------------------------------
   * Scope Helpers
   * ------------------------------------------------------------------------ */

  _getScopeVar(scope, name) {
    const clean = String(name);
    if (clean.startsWith('::')) {
      const gName = clean.slice(2);
      if (!this._globals.has(gName)) throw new Error(`can't read "${name}": no such variable`);
      return this._globals.get(gName);
    }
    if (scope && scope.linkedGlobals?.has(clean)) {
      if (!this._globals.has(clean)) throw new Error(`can't read "${name}": no such variable`);
      return this._globals.get(clean);
    }
    const map = scope ? scope.locals : this._globals;
    if (!map.has(clean)) {
      throw new Error(`can't read "${name}": no such variable`);
    }
    return map.get(clean);
  }

  _hasScopeVar(scope, name) {
    const clean = String(name);
    if (clean.startsWith('::')) return this._globals.has(clean.slice(2));
    if (scope && scope.linkedGlobals?.has(clean)) return this._globals.has(clean);
    const map = scope ? scope.locals : this._globals;
    return map.has(clean);
  }

  _setScopeVar(scope, name, value) {
    const clean = String(name);
    const strVal = Array.isArray(value) ? formatTclList(value) : String(value ?? '');
    if (clean.startsWith('::')) {
      this._globals.set(clean.slice(2), strVal);
      return strVal;
    }
    if (scope && scope.linkedGlobals?.has(clean)) {
      this._globals.set(clean, strVal);
      return strVal;
    }
    const map = scope ? scope.locals : this._globals;
    map.set(clean, strVal);
    return strVal;
  }

  _unsetScopeVar(scope, name) {
    const clean = String(name);
    if (clean.startsWith('::')) {
      return this._globals.delete(clean.slice(2));
    }
    if (scope && scope.linkedGlobals?.has(clean)) {
      return this._globals.delete(clean);
    }
    const map = scope ? scope.locals : this._globals;
    return map.delete(clean);
  }

  _snapshotScopeVars(scope) {
    const snap = new Map();
    if (!scope) {
      for (const [k, v] of this._globals.entries()) {
        snap.set(k, v);
        snap.set(`::${k}`, v);
      }
    } else {
      for (const [k, v] of this._globals.entries()) {
        snap.set(`::${k}`, v);
      }
      for (const [k, v] of scope.locals.entries()) {
        snap.set(k, v);
      }
      if (scope.linkedGlobals) {
        for (const g of scope.linkedGlobals) {
          if (this._globals.has(g)) snap.set(g, this._globals.get(g));
        }
      }
    }
    return snap;
  }

  /* ------------------------------------------------------------------------
   * Script Parser & Evaluator
   * ------------------------------------------------------------------------ */

  async evalScript(scriptText, { depth = 0 } = {}) {
    if (depth === 0) {
      this._execBudget = 0;
    }
    if (depth > MAX_CALL_DEPTH) {
      throw new Error(`Maximum call/source depth (${MAX_CALL_DEPTH}) exceeded — aborted to prevent stack overflow.`);
    }
    try {
      return await this._evalBlock(String(scriptText ?? ''), null, depth, false);
    } catch (err) {
      if (err instanceof TclSignal) {
        if (err.type === 'return') return err.value;
        throw new Error(`invoked "${err.type}" outside of a loop`);
      }
      throw err;
    }
  }

  async _evalBlock(script, scope, depth, isSubcommand) {
    const len = script.length;
    let i = 0;
    let lastResult = '';

    while (i < len) {
      // Skip whitespace & empty command separators
      while (i < len && (script[i] === ' ' || script[i] === '\t' || script[i] === '\r' || script[i] === '\n' || script[i] === ';')) {
        i++;
      }
      if (i >= len) break;

      // Comment line starting with '#' at command boundary
      if (script[i] === '#') {
        while (i < len && script[i] !== '\n') {
          if (script[i] === '\\' && script[i + 1] === '\n') {
            i += 2;
          } else if (script[i] === '\\' && script[i + 1] === '\r' && script[i + 2] === '\n') {
            i += 3;
          } else {
            i++;
          }
        }
        continue;
      }

      // Parse one command (list of words) up to unquoted newline / ';' / EOF
      const parsed = await this._parseCommand(script, i, scope, depth);
      i = parsed.nextPos;
      if (parsed.words.length === 0) continue;

      this._execBudget++;
      if (this._execBudget > MAX_TOTAL_COMMANDS) {
        throw new Error(`Script execution limit (${MAX_TOTAL_COMMANDS} commands) exceeded — aborted to prevent hang.`);
      }

      lastResult = await this._executeCommand(parsed.words, parsed.rawArgs, scope, depth, isSubcommand);
    }

    return lastResult;
  }

  async _parseCommand(script, startPos, scope, depth) {
    const len = script.length;
    const words = [];
    const rawWords = [];
    let i = startPos;

    while (i < len) {
      // Skip horizontal whitespace & line continuations between words
      while (i < len) {
        if (script[i] === ' ' || script[i] === '\t' || script[i] === '\r') {
          i++;
        } else if (script[i] === '\\' && (script[i + 1] === '\n' || (script[i + 1] === '\r' && script[i + 2] === '\n'))) {
          i += script[i + 1] === '\r' ? 3 : 2;
          while (i < len && (script[i] === ' ' || script[i] === '\t')) i++;
        } else {
          break;
        }
      }

      if (i >= len) break;
      if (script[i] === '\n' || script[i] === ';') {
        i++;
        break;
      }

      const wordStart = i;
      if (script[i] === '{') {
        const res = this._readBracedWord(script, i);
        words.push(res.value);
        rawWords.push(script.slice(wordStart, res.nextPos));
        i = res.nextPos;
      } else if (script[i] === '"') {
        const res = await this._readQuotedWord(script, i, scope, depth);
        words.push(res.value);
        rawWords.push(script.slice(wordStart, res.nextPos));
        i = res.nextPos;
      } else {
        const res = await this._readBareWord(script, i, scope, depth, false);
        words.push(res.value);
        rawWords.push(script.slice(wordStart, res.nextPos));
        i = res.nextPos;
      }
    }

    return {
      words,
      rawArgs: rawWords.slice(1).join(' '),
      nextPos: i,
    };
  }

  _readBracedWord(script, startPos) {
    // script[startPos] === '{'
    const len = script.length;
    let i = startPos + 1;
    let depth = 1;
    let val = '';

    while (i < len && depth > 0) {
      if (script[i] === '\\' && i + 1 < len) {
        if (script[i + 1] === '\n' || (script[i + 1] === '\r' && script[i + 2] === '\n')) {
          const u = unescapeBackslash(script, i);
          val += u.char;
          i = u.nextPos;
        } else {
          val += script[i] + script[i + 1];
          i += 2;
        }
      } else if (script[i] === '{') {
        depth++;
        val += '{';
        i++;
      } else if (script[i] === '}') {
        depth--;
        if (depth > 0) val += '}';
        i++;
      } else {
        val += script[i++];
      }
    }

    if (depth !== 0) {
      throw new Error('missing close-brace');
    }

    return { value: val, nextPos: i };
  }

  async _readQuotedWord(script, startPos, scope, depth) {
    // script[startPos] === '"'
    const len = script.length;
    let i = startPos + 1;
    let val = '';
    let closed = false;

    while (i < len) {
      const ch = script[i];
      if (ch === '\\') {
        const u = unescapeBackslash(script, i);
        val += u.char;
        i = u.nextPos;
      } else if (ch === '"') {
        closed = true;
        i++;
        break;
      } else if (ch === '$') {
        const vref = await this._readVarSub(script, i, scope, depth);
        if (vref) {
          val += vref.value;
          i = vref.nextPos;
        } else {
          val += '$';
          i++;
        }
      } else if (ch === '[') {
        const sub = await this._readCommandSub(script, i, scope, depth);
        val += sub.value;
        i = sub.nextPos;
      } else {
        val += ch;
        i++;
      }
    }

    if (!closed) {
      throw new Error('missing "');
    }

    return { value: val, nextPos: i };
  }

  async _readBareWord(script, startPos, scope, depth, stopAtBracket) {
    const len = script.length;
    let i = startPos;
    let val = '';

    while (i < len) {
      const ch = script[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === ';') {
        break;
      }
      if (stopAtBracket && ch === ']') {
        break;
      }
      if (ch === '\\') {
        if (script[i + 1] === '\n' || (script[i + 1] === '\r' && script[i + 2] === '\n')) {
          break; // line continuation ends this word
        }
        const u = unescapeBackslash(script, i);
        val += u.char;
        i = u.nextPos;
      } else if (ch === '$') {
        const vref = await this._readVarSub(script, i, scope, depth);
        if (vref) {
          val += vref.value;
          i = vref.nextPos;
        } else {
          val += '$';
          i++;
        }
      } else if (ch === '[') {
        const sub = await this._readCommandSub(script, i, scope, depth);
        val += sub.value;
        i = sub.nextPos;
      } else {
        val += ch;
        i++;
      }
    }

    return { value: val, nextPos: i };
  }

  async _readVarSub(script, startPos, scope, depth) {
    // script[startPos] === '$'
    const len = script.length;
    let i = startPos + 1;
    if (i >= len) return null;

    if (script[i] === '{') {
      const close = script.indexOf('}', i + 1);
      if (close === -1) throw new Error('missing close-brace for variable name');
      const varName = script.slice(i + 1, close);
      return { value: String(this._getScopeVar(scope, varName)), nextPos: close + 1 };
    }

    let name = '';
    while (i < len) {
      if (/[A-Za-z0-9_]/.test(script[i])) {
        name += script[i++];
      } else if (script[i] === ':' && script[i + 1] === ':') {
        name += '::';
        i += 2;
      } else {
        break;
      }
    }
    if (!name) return null;

    // Optional array index: $arr(key)
    if (i < len && script[i] === '(') {
      let j = i + 1;
      let keyVal = '';
      let closed = false;
      while (j < len) {
        if (script[j] === '\\') {
          const u = unescapeBackslash(script, j);
          keyVal += u.char;
          j = u.nextPos;
        } else if (script[j] === ')') {
          closed = true;
          j++;
          break;
        } else if (script[j] === '$') {
          const inner = await this._readVarSub(script, j, scope, depth);
          if (inner) {
            keyVal += inner.value;
            j = inner.nextPos;
          } else {
            keyVal += '$';
            j++;
          }
        } else if (script[j] === '[') {
          const sub = await this._readCommandSub(script, j, scope, depth);
          keyVal += sub.value;
          j = sub.nextPos;
        } else {
          keyVal += script[j++];
        }
      }
      if (closed) {
        name = `${name}(${keyVal})`;
        i = j;
      }
    }

    return { value: String(this._getScopeVar(scope, name)), nextPos: i };
  }

  _findMatchingBracket(script, startPos) {
    // script[startPos] === '['
    const len = script.length;
    let i = startPos + 1;
    let bracketDepth = 1;

    while (i < len && bracketDepth > 0) {
      const ch = script[i];
      if (ch === '\\' && i + 1 < len) {
        i += 2;
      } else if (ch === '{') {
        const res = this._readBracedWord(script, i);
        i = res.nextPos;
      } else if (ch === '"') {
        i++;
        while (i < len) {
          if (script[i] === '\\' && i + 1 < len) {
            i += 2;
          } else if (script[i] === '[') {
            i = this._findMatchingBracket(script, i);
          } else if (script[i] === '"') {
            i++;
            break;
          } else {
            i++;
          }
        }
      } else if (ch === '[') {
        bracketDepth++;
        i++;
      } else if (ch === ']') {
        bracketDepth--;
        i++;
      } else {
        i++;
      }
    }

    if (bracketDepth !== 0) {
      throw new Error('missing close-bracket');
    }
    return i; // index right after closing ']'
  }

  async _readCommandSub(script, startPos, scope, depth) {
    const afterClose = this._findMatchingBracket(script, startPos);
    const innerScript = script.slice(startPos + 1, afterClose - 1);
    const res = await this._evalBlock(innerScript, scope, depth + 1, true);
    return { value: String(res ?? ''), nextPos: afterClose };
  }

  /* ------------------------------------------------------------------------
   * Expression Evaluation with Async [...] Command Substitution
   * ------------------------------------------------------------------------ */

  async _evalExprInScope(exprStr, scope, depth) {
    const src = String(exprStr ?? '');
    const vars = this._snapshotScopeVars(scope);
    let expanded = '';
    let i = 0;
    let tempIdx = 0;

    while (i < src.length) {
      const ch = src[i];
      if (ch === '\\' && i + 1 < src.length) {
        expanded += src[i] + src[i + 1];
        i += 2;
      } else if (ch === '{') {
        const res = this._readBracedWord(src, i);
        expanded += src.slice(i, res.nextPos);
        i = res.nextPos;
      } else if (ch === '"') {
        // Inside double quotes in expr, allow [...] substitution safely
        expanded += '"';
        i++;
        while (i < src.length) {
          if (src[i] === '\\' && i + 1 < src.length) {
            expanded += src[i] + src[i + 1];
            i += 2;
          } else if (src[i] === '[') {
            const sub = await this._readCommandSub(src, i, scope, depth);
            const tmpName = `__tcl_sub_${tempIdx++}`;
            vars.set(tmpName, sub.value);
            expanded += `\${${tmpName}}`;
            i = sub.nextPos;
          } else if (src[i] === '"') {
            expanded += '"';
            i++;
            break;
          } else {
            expanded += src[i++];
          }
        }
      } else if (ch === '[') {
        const sub = await this._readCommandSub(src, i, scope, depth);
        const tmpName = `__tcl_sub_${tempIdx++}`;
        vars.set(tmpName, sub.value);
        expanded += `\${${tmpName}}`;
        i = sub.nextPos;
      } else {
        expanded += ch;
        i++;
      }
    }

    return evalTclExpr(expanded, vars);
  }

  /* ------------------------------------------------------------------------
   * Command Execution Dispatch
   * ------------------------------------------------------------------------ */

  async _executeCommand(words, rawArgs, scope, depth, isSubcommand) {
    const cmdOriginal = words[0];
    const cmdLower = String(cmdOriginal).toLowerCase();
    const args = words.slice(1);

    // 1. User-defined proc takes priority (case-exact first, then lowercase)
    const userProc = this._procs.get(cmdOriginal) || this._procs.get(cmdLower);
    if (userProc) {
      return await this._callProc(cmdOriginal, userProc, args, depth);
    }

    // 2. Built-in Core Tcl commands
    switch (cmdLower) {
      case 'set': {
        if (args.length === 1) {
          return String(this._getScopeVar(scope, args[0]));
        }
        if (args.length === 2) {
          return this._setScopeVar(scope, args[0], args[1]);
        }
        throw new Error('wrong # args: should be "set varName ?newValue?"');
      }

      case 'unset': {
        let i = 0;
        let nocomplain = false;
        while (i < args.length && args[i].startsWith('-')) {
          if (args[i] === '-nocomplain') nocomplain = true;
          else if (args[i] === '--') { i++; break; }
          else break;
          i++;
        }
        for (; i < args.length; i++) {
          const existed = this._unsetScopeVar(scope, args[i]);
          if (!existed && !nocomplain) {
            throw new Error(`can't unset "${args[i]}": no such variable`);
          }
        }
        return '';
      }

      case 'incr': {
        if (args.length < 1 || args.length > 2) {
          throw new Error('wrong # args: should be "incr varName ?increment?"');
        }
        const delta = args.length === 2 ? Math.trunc(toTclNumber(args[1]).value) : 1;
        const cur = this._hasScopeVar(scope, args[0])
          ? Math.trunc(toTclNumber(this._getScopeVar(scope, args[0])).value)
          : 0;
        return this._setScopeVar(scope, args[0], String(cur + delta));
      }

      case 'puts': {
        let idx = 0;
        let nonewline = false;
        if (args[idx] === '-nonewline') {
          nonewline = true;
          idx++;
        }
        let level = 'info';
        let text = '';
        const rem = args.length - idx;
        if (rem === 1) {
          text = args[idx];
        } else if (rem === 2) {
          const chan = args[idx];
          if (chan === 'stderr') level = 'error';
          text = args[idx + 1];
        } else {
          throw new Error('wrong # args: should be "puts ?-nonewline? ?channelId? string"');
        }
        this.print(nonewline ? text : text, level);
        return '';
      }

      case 'expr': {
        if (args.length === 0) throw new Error('wrong # args: should be "expr arg ?arg ...?"');
        const val = await this._evalExprInScope(args.join(' '), scope, depth);
        return String(val);
      }

      case 'if': {
        if (args.length < 2) throw new Error('wrong # args: no script following "if" expression');
        let idx = 0;
        while (idx < args.length) {
          const condExpr = args[idx++];
          if (idx < args.length && args[idx] === 'then') idx++;
          if (idx >= args.length) throw new Error('wrong # args: missing body in "if"');
          const body = args[idx++];

          const condVal = await this._evalExprInScope(condExpr, scope, depth);
          if (toTclBool(condVal)) {
            return await this._evalBlock(body, scope, depth, isSubcommand);
          }

          if (idx >= args.length) return '';
          if (args[idx] === 'elseif') {
            idx++;
            continue;
          }
          if (args[idx] === 'else') {
            idx++;
            if (idx >= args.length) throw new Error('wrong # args: missing body after "else"');
            return await this._evalBlock(args[idx], scope, depth, isSubcommand);
          }
          // Tcl also allows implicit else body as final argument
          if (idx === args.length - 1) {
            return await this._evalBlock(args[idx], scope, depth, isSubcommand);
          }
          throw new Error(`expected "elseif" or "else" but got "${args[idx]}"`);
        }
        return '';
      }

      case 'foreach': {
        if (args.length < 3 || args.length % 2 === 0) {
          throw new Error('wrong # args: should be "foreach varList list ?varList list ...? command"');
        }
        const body = args[args.length - 1];
        const pairs = [];
        let maxIters = 0;
        for (let p = 0; p < args.length - 1; p += 2) {
          const varNames = parseTclList(args[p]);
          if (varNames.length === 0) throw new Error('foreach varlist is empty');
          const listItems = parseTclList(args[p + 1]);
          const iters = Math.ceil(listItems.length / varNames.length);
          if (iters > maxIters) maxIters = iters;
          pairs.push({ varNames, listItems });
        }

        for (let iter = 0; iter < maxIters; iter++) {
          if (iter >= MAX_LOOP_ITERATIONS) {
            throw new Error(`Loop iteration limit (${MAX_LOOP_ITERATIONS}) exceeded in 'foreach' — aborted to prevent hang.`);
          }
          for (const { varNames, listItems } of pairs) {
            for (let v = 0; v < varNames.length; v++) {
              const listIdx = iter * varNames.length + v;
              this._setScopeVar(scope, varNames[v], listIdx < listItems.length ? listItems[listIdx] : '');
            }
          }
          try {
            await this._evalBlock(body, scope, depth, false);
          } catch (sig) {
            if (sig instanceof TclSignal) {
              if (sig.type === 'break') break;
              if (sig.type === 'continue') continue;
            }
            throw sig;
          }
        }
        return '';
      }

      case 'for': {
        if (args.length !== 4) {
          throw new Error('wrong # args: should be "for start test next command"');
        }
        const [initScript, condExpr, stepScript, body] = args;
        await this._evalBlock(initScript, scope, depth, false);
        let iter = 0;
        while (true) {
          if (iter >= MAX_LOOP_ITERATIONS) {
            throw new Error(`Loop iteration limit (${MAX_LOOP_ITERATIONS}) exceeded in 'for' — aborted to prevent hang.`);
          }
          const condVal = await this._evalExprInScope(condExpr, scope, depth);
          if (!toTclBool(condVal)) break;
          iter++;
          try {
            await this._evalBlock(body, scope, depth, false);
          } catch (sig) {
            if (sig instanceof TclSignal) {
              if (sig.type === 'break') break;
              if (sig.type === 'continue') {
                await this._evalBlock(stepScript, scope, depth, false);
                continue;
              }
            }
            throw sig;
          }
          await this._evalBlock(stepScript, scope, depth, false);
        }
        return '';
      }

      case 'while': {
        if (args.length !== 2) {
          throw new Error('wrong # args: should be "while test command"');
        }
        const [condExpr, body] = args;
        let iter = 0;
        while (true) {
          if (iter >= MAX_LOOP_ITERATIONS) {
            throw new Error(`Loop iteration limit (${MAX_LOOP_ITERATIONS}) exceeded in 'while' — aborted to prevent hang.`);
          }
          const condVal = await this._evalExprInScope(condExpr, scope, depth);
          if (!toTclBool(condVal)) break;
          iter++;
          try {
            await this._evalBlock(body, scope, depth, false);
          } catch (sig) {
            if (sig instanceof TclSignal) {
              if (sig.type === 'break') break;
              if (sig.type === 'continue') continue;
            }
            throw sig;
          }
        }
        return '';
      }

      case 'break':
        throw new TclSignal('break');

      case 'continue':
        throw new TclSignal('continue');

      case 'return':
        throw new TclSignal('return', args.length > 0 ? args[args.length - 1] : '');

      case 'proc': {
        if (args.length !== 3) {
          throw new Error('wrong # args: should be "proc name args body"');
        }
        const [procName, rawArgList, body] = args;
        const paramSpecs = parseTclList(rawArgList).map((spec) => {
          const parts = parseTclList(spec);
          if (parts.length === 1) return { name: parts[0], hasDefault: false, defaultVal: '' };
          if (parts.length === 2) return { name: parts[0], hasDefault: true, defaultVal: parts[1] };
          throw new Error(`too many fields in argument specifier "${spec}"`);
        });
        this._procs.set(procName, { params: paramSpecs, body });
        return '';
      }

      case 'global': {
        if (scope) {
          if (!scope.linkedGlobals) scope.linkedGlobals = new Set();
          for (const g of args) scope.linkedGlobals.add(g);
        }
        return '';
      }

      case 'catch': {
        if (args.length < 1 || args.length > 2) {
          throw new Error('wrong # args: should be "catch script ?resultVarName?"');
        }
        try {
          const res = await this._evalBlock(args[0], scope, depth, true);
          if (args.length === 2) this._setScopeVar(scope, args[1], res);
          return '0';
        } catch (err) {
          if (err instanceof TclSignal) {
            const code = err.type === 'return' ? '2' : err.type === 'break' ? '3' : '4';
            if (args.length === 2) this._setScopeVar(scope, args[1], err.value ?? '');
            return code;
          }
          if (args.length === 2) this._setScopeVar(scope, args[1], err?.message || String(err));
          return '1';
        }
      }

      case 'list':
        return formatTclList(args);

      case 'llength': {
        if (args.length !== 1) throw new Error('wrong # args: should be "llength list"');
        return String(parseTclList(args[0]).length);
      }

      case 'lindex': {
        if (args.length < 1) throw new Error('wrong # args: should be "lindex list ?index ...?"');
        let cur = args[0];
        for (let k = 1; k < args.length; k++) {
          const list = parseTclList(cur);
          const idx = resolveTclIndex(args[k], list.length);
          if (idx < 0 || idx >= list.length) return '';
          cur = list[idx];
        }
        return String(cur);
      }

      case 'lappend': {
        if (args.length < 1) throw new Error('wrong # args: should be "lappend varName ?value ...?"');
        const varName = args[0];
        const existing = this._hasScopeVar(scope, varName)
          ? parseTclList(this._getScopeVar(scope, varName))
          : [];
        for (let k = 1; k < args.length; k++) {
          existing.push(args[k]);
        }
        return this._setScopeVar(scope, varName, formatTclList(existing));
      }

      case 'lrange': {
        if (args.length !== 3) throw new Error('wrong # args: should be "lrange list first last"');
        const list = parseTclList(args[0]);
        let first = resolveTclIndex(args[1], list.length);
        let last = resolveTclIndex(args[2], list.length);
        if (first < 0) first = 0;
        if (last >= list.length) last = list.length - 1;
        if (first > last || list.length === 0) return '';
        return formatTclList(list.slice(first, last + 1));
      }

      case 'lsearch': {
        let mode = 'glob';
        let nocase = false;
        let all = false;
        let inline = false;
        let i = 0;
        while (i < args.length && args[i].startsWith('-')) {
          const opt = args[i++];
          if (opt === '-exact') mode = 'exact';
          else if (opt === '-glob') mode = 'glob';
          else if (opt === '-regexp') mode = 'regexp';
          else if (opt === '-nocase') nocase = true;
          else if (opt === '-all') all = true;
          else if (opt === '-inline') inline = true;
          else if (opt === '--') break;
        }
        if (args.length - i !== 2) throw new Error('wrong # args: should be "lsearch ?options? list pattern"');
        const list = parseTclList(args[i]);
        const pat = args[i + 1];
        const matcher = mode === 'exact'
          ? (el) => (nocase ? el.toLowerCase() === pat.toLowerCase() : el === pat)
          : mode === 'regexp'
            ? (el) => new RegExp(pat, nocase ? 'i' : '').test(el)
            : (el) => tclGlobToRegExp(pat, nocase).test(el);

        if (all) {
          const out = [];
          list.forEach((el, idx) => {
            if (matcher(el)) out.push(inline ? el : String(idx));
          });
          return formatTclList(out);
        }
        const foundIdx = list.findIndex(matcher);
        if (foundIdx === -1) return inline ? '' : '-1';
        return inline ? list[foundIdx] : String(foundIdx);
      }

      case 'lsort': {
        let decreasing = false;
        let nocase = false;
        let unique = false;
        let integer = false;
        let real = false;
        let i = 0;
        while (i < args.length - 1 && args[i].startsWith('-')) {
          const opt = args[i++];
          if (opt === '-decreasing') decreasing = true;
          else if (opt === '-increasing') decreasing = false;
          else if (opt === '-nocase') nocase = true;
          else if (opt === '-unique') unique = true;
          else if (opt === '-integer') integer = true;
          else if (opt === '-real') real = true;
          else if (opt === '--') break;
        }
        if (i >= args.length) throw new Error('wrong # args: should be "lsort ?options? list"');
        let list = parseTclList(args[i]);
        list.sort((a, b) => {
          let cmp = 0;
          if (integer || real) {
            cmp = Number(a) - Number(b);
          } else {
            const sa = nocase ? a.toLowerCase() : a;
            const sb = nocase ? b.toLowerCase() : b;
            cmp = sa < sb ? -1 : sa > sb ? 1 : 0;
          }
          return decreasing ? -cmp : cmp;
        });
        if (unique) {
          const seen = new Set();
          list = list.filter((el) => {
            const key = nocase ? el.toLowerCase() : el;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        }
        return formatTclList(list);
      }

      case 'concat':
        return args.map((a) => String(a).trim()).filter(Boolean).join(' ');

      case 'append': {
        if (args.length < 1) throw new Error('wrong # args: should be "append varName ?value ...?"');
        const cur = this._hasScopeVar(scope, args[0]) ? this._getScopeVar(scope, args[0]) : '';
        return this._setScopeVar(scope, args[0], cur + args.slice(1).join(''));
      }

      case 'join': {
        if (args.length < 1 || args.length > 2) throw new Error('wrong # args: should be "join list ?joinString?"');
        const list = parseTclList(args[0]);
        const sep = args.length === 2 ? args[1] : ' ';
        return list.join(sep);
      }

      case 'split': {
        if (args.length < 1 || args.length > 2) throw new Error('wrong # args: should be "split string ?splitChars?"');
        const s = args[0];
        if (s === '') return '';
        const sepChars = args.length === 2 ? args[1] : ' \t\n\r';
        if (sepChars === '') {
          return formatTclList(Array.from(s));
        }
        const escaped = sepChars.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
        return formatTclList(s.split(new RegExp(`[${escaped}]`)));
      }

      case 'string':
        return this._execStringCmd(args);

      case 'format': {
        if (args.length < 1) throw new Error('wrong # args: should be "format formatString ?arg ...?"');
        return tclFormat(args[0], args.slice(1));
      }

      case 'info':
        return this._execInfoCmd(args, scope);

      case 'source': {
        if (args.length !== 1) throw new Error('wrong # args: should be "source fileName"');
        return await this._execSourceCmd(args[0], depth);
      }

      default:
        break;
    }

    // 3. Registered Vivado / Custom EDA Command Handler
    const handler = this._handlers.get(cmdLower);
    if (handler) {
      const ctx = {
        rawArgs,
        cmdName: cmdOriginal,
        interpreter: this,
        depth,
        isSubcommand,
      };
      const result = await handler(args, ctx);
      if (Array.isArray(result)) {
        return formatTclList(result);
      }
      return result == null ? '' : String(result);
    }

    // 4. Built-in default Vivado EDA command fallback (when no custom handler supplied)
    if (VIVADO_EDA_COMMAND_SET.has(cmdLower)) {
      if (cmdLower === 'clear' || cmdLower === 'cls') return '';
      if (cmdLower === 'help') {
        const msg = `Vivado Tcl Interpreter — Supported commands (${this.getCommandNames().length}): ${this.getCommandNames().join(', ')}`;
        this.print(msg, 'info');
        return msg;
      }
      const ack = `INFO: [Vivado_Tcl 4-100] Executed '${cmdOriginal}${rawArgs ? ` ${rawArgs}` : ''}'.`;
      if (!isSubcommand) this.print(ack, 'info');
      return ack;
    }

    throw new Error(`invalid command name "${cmdOriginal}"`);
  }

  async _callProc(name, procDef, args, depth) {
    if (depth + 1 > MAX_CALL_DEPTH) {
      throw new Error(`Maximum call/source depth (${MAX_CALL_DEPTH}) exceeded in proc "${name}".`);
    }
    const { params, body } = procDef;
    const localScope = { locals: new Map(), linkedGlobals: new Set() };

    const hasVariadic = params.length > 0 && params[params.length - 1].name === 'args';
    const fixedParams = hasVariadic ? params.slice(0, -1) : params;
    const requiredCount = fixedParams.filter((p) => !p.hasDefault).length;

    if (args.length < requiredCount || (!hasVariadic && args.length > fixedParams.length)) {
      const sig = params.map((p) => (p.hasDefault ? `?${p.name}?` : p.name)).join(' ');
      throw new Error(`wrong # args: should be "${name}${sig ? ` ${sig}` : ''}"`);
    }

    for (let idx = 0; idx < fixedParams.length; idx++) {
      const p = fixedParams[idx];
      const val = idx < args.length ? args[idx] : p.defaultVal;
      localScope.locals.set(p.name, String(val ?? ''));
    }
    if (hasVariadic) {
      localScope.locals.set('args', formatTclList(args.slice(fixedParams.length)));
    }

    try {
      return await this._evalBlock(body, localScope, depth + 1, false);
    } catch (sig) {
      if (sig instanceof TclSignal) {
        if (sig.type === 'return') return String(sig.value ?? '');
        throw new Error(`invoked "${sig.type}" outside of a loop`);
      }
      throw sig;
    }
  }

  _execStringCmd(args) {
    if (args.length < 1) throw new Error('wrong # args: should be "string subcommand ?arg ...?"');
    const sub = args[0].toLowerCase();
    const rest = args.slice(1);

    switch (sub) {
      case 'length':
        if (rest.length !== 1) throw new Error('wrong # args: should be "string length string"');
        return String(rest[0].length);

      case 'tolower':
        if (rest.length < 1) throw new Error('wrong # args: should be "string tolower string"');
        return rest[0].toLowerCase();

      case 'toupper':
        if (rest.length < 1) throw new Error('wrong # args: should be "string toupper string"');
        return rest[0].toUpperCase();

      case 'trim':
      case 'trimleft':
      case 'trimright': {
        if (rest.length < 1 || rest.length > 2) throw new Error(`wrong # args: should be "string ${sub} string ?chars?"`);
        const s = rest[0];
        if (rest.length === 1) {
          if (sub === 'trim') return s.trim();
          if (sub === 'trimleft') return s.trimStart();
          return s.trimEnd();
        }
        const chars = rest[1].replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
        if (sub === 'trim') return s.replace(new RegExp(`^[${chars}]+|[${chars}]+$`, 'g'), '');
        if (sub === 'trimleft') return s.replace(new RegExp(`^[${chars}]+`), '');
        return s.replace(new RegExp(`[${chars}]+$`), '');
      }

      case 'match': {
        let nocase = false;
        let idx = 0;
        if (rest[0] === '-nocase') { nocase = true; idx++; }
        if (rest.length - idx !== 2) throw new Error('wrong # args: should be "string match ?-nocase? pattern string"');
        return tclGlobToRegExp(rest[idx], nocase).test(rest[idx + 1]) ? '1' : '0';
      }

      case 'range': {
        if (rest.length !== 3) throw new Error('wrong # args: should be "string range string first last"');
        const s = rest[0];
        let first = resolveTclIndex(rest[1], s.length);
        let last = resolveTclIndex(rest[2], s.length);
        if (first < 0) first = 0;
        if (last >= s.length) last = s.length - 1;
        if (first > last || s.length === 0) return '';
        return s.slice(first, last + 1);
      }

      case 'index': {
        if (rest.length !== 2) throw new Error('wrong # args: should be "string index string charIndex"');
        const s = rest[0];
        const idx = resolveTclIndex(rest[1], s.length);
        return idx >= 0 && idx < s.length ? s[idx] : '';
      }

      case 'first': {
        if (rest.length < 2 || rest.length > 3) throw new Error('wrong # args: should be "string first needleString haystackString ?startIndex?"');
        const start = rest.length === 3 ? Math.max(0, resolveTclIndex(rest[2], rest[1].length)) : 0;
        return String(rest[1].indexOf(rest[0], start));
      }

      case 'last': {
        if (rest.length < 2 || rest.length > 3) throw new Error('wrong # args: should be "string last needleString haystackString ?lastIndex?"');
        const pos = rest.length === 3 ? resolveTclIndex(rest[2], rest[1].length) : rest[1].length;
        return String(rest[1].lastIndexOf(rest[0], pos));
      }

      case 'map': {
        let nocase = false;
        let idx = 0;
        if (rest[0] === '-nocase') { nocase = true; idx++; }
        if (rest.length - idx !== 2) throw new Error('wrong # args: should be "string map ?-nocase? charMap string"');
        const mapList = parseTclList(rest[idx]);
        if (mapList.length % 2 !== 0) throw new Error('char map list unbalanced');
        const pairs = [];
        for (let k = 0; k < mapList.length; k += 2) {
          if (mapList[k] !== '') {
            pairs.push([nocase ? mapList[k].toLowerCase() : mapList[k], mapList[k + 1]]);
          }
        }
        const s = rest[idx + 1];
        const cmpStr = nocase ? s.toLowerCase() : s;
        let out = '';
        let pos = 0;
        while (pos < s.length) {
          let matched = false;
          for (const [from, to] of pairs) {
            if (cmpStr.startsWith(from, pos)) {
              out += to;
              pos += from.length;
              matched = true;
              break;
            }
          }
          if (!matched) {
            out += s[pos++];
          }
        }
        return out;
      }

      case 'equal':
      case 'compare': {
        let nocase = false;
        let idx = 0;
        if (rest[0] === '-nocase') { nocase = true; idx++; }
        if (rest.length - idx !== 2) throw new Error(`wrong # args: should be "string ${sub} ?-nocase? string1 string2"`);
        const a = nocase ? rest[idx].toLowerCase() : rest[idx];
        const b = nocase ? rest[idx + 1].toLowerCase() : rest[idx + 1];
        if (sub === 'equal') return a === b ? '1' : '0';
        return a < b ? '-1' : a > b ? '1' : '0';
      }

      case 'repeat': {
        if (rest.length !== 2) throw new Error('wrong # args: should be "string repeat string count"');
        const count = Math.max(0, Math.min(10000, Math.trunc(toTclNumber(rest[1]).value)));
        return rest[0].repeat(count);
      }

      default:
        throw new Error(`unknown or ambiguous subcommand "${sub}": must be compare, equal, first, index, last, length, map, match, range, repeat, tolower, toupper, trim, trimleft, or trimright`);
    }
  }

  _execInfoCmd(args, scope) {
    if (args.length < 1) throw new Error('wrong # args: should be "info subcommand ?arg ...?"');
    const sub = args[0].toLowerCase();
    const rest = args.slice(1);

    switch (sub) {
      case 'exists': {
        if (rest.length !== 1) throw new Error('wrong # args: should be "info exists varName"');
        return this._hasScopeVar(scope, rest[0]) ? '1' : '0';
      }
      case 'commands': {
        const pat = rest[0] || '*';
        const re = tclGlobToRegExp(pat, false);
        return formatTclList(this.getCommandNames().filter((c) => re.test(c)));
      }
      case 'procs': {
        const pat = rest[0] || '*';
        const re = tclGlobToRegExp(pat, false);
        return formatTclList(Array.from(this._procs.keys()).filter((p) => re.test(p)));
      }
      case 'vars':
      case 'globals':
      case 'locals': {
        const pat = rest[0] || '*';
        const re = tclGlobToRegExp(pat, false);
        const keys = sub === 'globals'
          ? Array.from(this._globals.keys())
          : sub === 'locals'
            ? (scope ? Array.from(scope.locals.keys()) : [])
            : Array.from(this._snapshotScopeVars(scope).keys()).filter((k) => !k.startsWith('::'));
        return formatTclList(keys.filter((v) => re.test(v)));
      }
      case 'tclversion':
        return '8.6';
      default:
        throw new Error(`unknown info subcommand "${sub}"`);
    }
  }

  async _execSourceCmd(filePath, depth) {
    if (depth + 1 > MAX_CALL_DEPTH) {
      throw new Error(`Maximum call/source depth (${MAX_CALL_DEPTH}) exceeded sourcing "${filePath}".`);
    }
    const sourceHandler = this._handlers.get('source') || this._handlers.get('readfile');
    if (!sourceHandler) {
      throw new Error(`couldn't read file "${filePath}": no file loader configured`);
    }
    const res = await sourceHandler(filePath, {
      cmdName: 'source',
      rawArgs: filePath,
      interpreter: this,
      depth,
    });
    const scriptText = typeof res === 'string'
      ? res
      : (res && typeof res.content === 'string' ? res.content : null);
    if (scriptText == null) {
      throw new Error(`couldn't read file "${filePath}": no such file or directory`);
    }
    return await this.evalScript(scriptText, { depth: depth + 1 });
  }
}
