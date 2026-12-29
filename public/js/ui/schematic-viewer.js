/**
 * WEBverilog.FPGA — Vivado 2025.2 Interactive Orthogonal RTL & Artix-7 Schematic Viewer
 * Target Device: Digilent Basys 3 — AMD Artix-7 (xc7a35tcpg236-1)
 *
 * Renders Yosys `write_json` netlists (`rtl` Elaborated RTL & `xc7` Synthesized Artix-7)
 * using ELK.js (`layered`, `RIGHT`, `ORTHOGONAL`, `FIXED_POS`) into interactive Vivado SVG
 * with multi-bit bus bundling, bit-slice annotations, exact T-junction dots, LUT truth-table
 * decoding, net/cell highlighting, search/jump, pan/zoom, and SVG/PNG export.
 */

const STYLE_TAG_ID = 'vivado-schematic-viewer-styles-v2025';

let cachedElkInstancePromise = null;

/**
 * Resolves a singleton ELK layout engine across Browser (`window.ELK`) and Node.js (`elkjs`).
 */
async function getElkInstance() {
  if (cachedElkInstancePromise) return cachedElkInstancePromise;

  cachedElkInstancePromise = (async () => {
    // 1. Browser global from <script src="./vendor/elk.bundled.js"></script>
    if (typeof globalThis !== 'undefined' && globalThis.ELK) {
      const Ctor = typeof globalThis.ELK === 'function' ? globalThis.ELK : globalThis.ELK.default;
      if (typeof Ctor === 'function') return new Ctor();
    }
    if (typeof window !== 'undefined' && window.ELK) {
      const Ctor = typeof window.ELK === 'function' ? window.ELK : window.ELK.default;
      if (typeof Ctor === 'function') return new Ctor();
    }

    // 2. Node.js or bundler dynamic import
    try {
      const mod = await import('elkjs/lib/elk.bundled.js');
      const Ctor = typeof mod === 'function' ? mod : (mod.default || globalThis.ELK);
      if (typeof Ctor === 'function') return new Ctor();
    } catch (_err) {
      // Fallback for standalone browser test without preloaded script tag
    }

    // 3. Browser dynamic script injection fallback (local vendor -> jsDelivr CDN)
    if (typeof document !== 'undefined' && document.head) {
      const urls = [
        './vendor/elk.bundled.js',
        '/vendor/elk.bundled.js',
        'https://cdn.jsdelivr.net/npm/elkjs@0.12.2/lib/elk.bundled.js'
      ];
      for (const src of urls) {
        try {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.async = true;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
          const gElk = globalThis.ELK || (typeof window !== 'undefined' ? window.ELK : null);
          const Ctor = typeof gElk === 'function' ? gElk : gElk?.default;
          if (typeof Ctor === 'function') return new Ctor();
        } catch (_loadErr) {
          // Try next fallback URL
        }
      }
    }

    throw new Error('ELK.js layout engine could not be loaded.');
  })();

  try {
    return await cachedElkInstancePromise;
  } catch (err) {
    cachedElkInstancePromise = null;
    throw err;
  }
}

/* ============================================================================
 * Utilities: Escaping, Yosys Parameter Decoding & LUT Truth-Table Analyzer
 * ============================================================================ */

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function snapHalf(n) {
  return Math.round(Number(n || 0) * 2) / 2;
}

/**
 * Parses a Yosys `attributes.src` string (e.g. `"/src/top.v:42.5-42.18"` or
 * `"src/a.v:12.1-12.9|src/b.v:4.1-4.8"`) into `{ srcFile, srcLine, raw }`.
 * Strips leading `/` or `./` so paths match workspace project files cleanly.
 */
export function parseYosysSrc(srcAttr) {
  if (!srcAttr || typeof srcAttr !== 'string') {
    return { srcFile: '', srcLine: null, raw: '' };
  }
  const raw = srcAttr.trim();
  if (!raw) return { srcFile: '', srcLine: null, raw: '' };

  const segments = raw.split('|').map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    // Match `<path>:<line>(.<col>)?(-<endLine>(.<endCol>)?)?`
    // Allow Windows drive letter like `C:/foo.v:10.1` by matching from the last `:<digits>`
    const m = seg.match(/^(.+?):(\d+)(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/);
    if (m) {
      const cleanedFile = m[1].trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
      const lineNum = parseInt(m[2], 10);
      if (cleanedFile && Number.isFinite(lineNum) && lineNum > 0) {
        return { srcFile: cleanedFile, srcLine: lineNum, raw };
      }
    }
  }

  // Fallback: file without line number
  const first = segments[0]?.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '') || '';
  return { srcFile: first, srcLine: null, raw };
}

function isBlackboxYosysModule(modObj) {
  if (!modObj || typeof modObj !== 'object') return true;
  const bb = modObj.attributes?.blackbox;
  if (bb !== undefined && decodeYosysParam(bb).bigInt === 1n) {
    const hasCells = modObj.cells && Object.keys(modObj.cells).length > 0;
    if (!hasCells) return true;
  }
  return false;
}

/**
 * Decodes a Yosys JSON parameter value (binary string, Verilog literal, hex, or integer)
 * using BigInt so wide 64-bit LUT6 INIT masks remain 100% bit-accurate.
 */
export function decodeYosysParam(rawVal, widthHint = null) {
  if (rawVal === undefined || rawVal === null) {
    return { raw: '', bigInt: 0n, bitWidth: widthHint || 0, hex: '0', isNumeric: false };
  }
  if (typeof rawVal === 'number') {
    const bi = BigInt(Math.trunc(rawVal));
    const bw = widthHint || Math.max(1, bi.toString(2).length);
    const hexDigits = Math.max(1, Math.ceil(bw / 4));
    return {
      raw: String(rawVal),
      bigInt: bi,
      bitWidth: bw,
      hex: (bi < 0n ? 0n : bi).toString(16).toUpperCase().padStart(hexDigits, '0'),
      isNumeric: true
    };
  }

  const s = String(rawVal).trim();

  // Verilog sized literal: e.g. 16'h6996, 64'h8000000000000000, 4'b1010, 8'd42
  const verilogMatch = s.match(/^(\d+)'([sS]?[bBhHdDoO])([0-9a-fA-F_xXzZ]+)$/);
  if (verilogMatch) {
    const bw = widthHint || parseInt(verilogMatch[1], 10) || 1;
    const baseChar = verilogMatch[2].slice(-1).toLowerCase();
    const digits = verilogMatch[3].replace(/_/g, '').replace(/[xXzZ]/g, '0');
    const radix = baseChar === 'h' ? 16 : baseChar === 'b' ? 2 : baseChar === 'o' ? 8 : 10;
    const prefix = radix === 16 ? '0x' : radix === 2 ? '0b' : radix === 8 ? '0o' : '';
    const bi = digits.length ? BigInt(prefix + digits) : 0n;
    const mask = (1n << BigInt(bw)) - 1n;
    const masked = bi & mask;
    const hexDigits = Math.max(1, Math.ceil(bw / 4));
    return {
      raw: s,
      bigInt: masked,
      bitWidth: bw,
      hex: masked.toString(16).toUpperCase().padStart(hexDigits, '0'),
      isNumeric: true
    };
  }

  // Yosys $paramod binary literal: e.g. s32'00000000000011110100001001000000 or 32'00000000000000000000000000001000
  const yosysParamodBinMatch = s.match(/^([sS])?(\d+)'([01xXzZ_]+)$/);
  if (yosysParamodBinMatch) {
    const isSigned = Boolean(yosysParamodBinMatch[1]);
    const bw = widthHint || parseInt(yosysParamodBinMatch[2], 10) || 1;
    const cleanBin = yosysParamodBinMatch[3].replace(/_/g, '').replace(/[xXzZ]/g, '0');
    const rawBi = cleanBin.length ? BigInt('0b' + cleanBin) : 0n;
    const mask = (1n << BigInt(bw)) - 1n;
    const masked = rawBi & mask;
    let signedBi = masked;
    if (isSigned && bw > 0 && (masked & (1n << BigInt(bw - 1))) !== 0n) {
      signedBi = masked - (1n << BigInt(bw));
    }
    const hexDigits = Math.max(1, Math.ceil(bw / 4));
    return {
      raw: s,
      bigInt: signedBi,
      bitWidth: bw,
      hex: masked.toString(16).toUpperCase().padStart(hexDigits, '0'),
      isNumeric: true,
      isSigned
    };
  }

  // Hex prefix: 0x...
  if (/^0[xX][0-9a-fA-F_]+$/.test(s)) {
    const clean = s.slice(2).replace(/_/g, '');
    const bi = BigInt('0x' + clean);
    const bw = widthHint || Math.max(4, clean.length * 4);
    const mask = (1n << BigInt(bw)) - 1n;
    const masked = bi & mask;
    return {
      raw: s,
      bigInt: masked,
      bitWidth: bw,
      hex: masked.toString(16).toUpperCase().padStart(Math.max(1, Math.ceil(bw / 4)), '0'),
      isNumeric: true
    };
  }

  // Standard Yosys write_json binary bitstring: e.g. "0110100110010110" or "0000000000000100"
  if (/^[01xXzZ]+$/.test(s) && s.length > 0) {
    const cleanBin = s.replace(/[xXzZ]/g, '0');
    const bi = BigInt('0b' + cleanBin);
    const bw = widthHint || s.length;
    const mask = (1n << BigInt(bw)) - 1n;
    const masked = bi & mask;
    const hexDigits = Math.max(1, Math.ceil(bw / 4));
    return {
      raw: s,
      bigInt: masked,
      bitWidth: bw,
      hex: masked.toString(16).toUpperCase().padStart(hexDigits, '0'),
      isNumeric: true
    };
  }

  // Plain decimal integer string
  if (/^-?\d+$/.test(s)) {
    const bi = BigInt(s);
    const bw = widthHint || Math.max(1, (bi < 0n ? -bi : bi).toString(2).length);
    const hexDigits = Math.max(1, Math.ceil(bw / 4));
    return {
      raw: s,
      bigInt: bi,
      bitWidth: bw,
      hex: (bi < 0n ? 0n : bi).toString(16).toUpperCase().padStart(hexDigits, '0'),
      isNumeric: true
    };
  }

  return { raw: s, bigInt: 0n, bitWidth: widthHint || s.length, hex: s, isNumeric: false };
}

/**
 * Parses a Yosys module/cell type name, decoding parameterized `$paramod` identifiers:
 *  - `$paramod$<hexhash>\<baseName>` -> `{ isParamod: true, baseName, displayName: baseName, paramsSummary: '', decodedParams: {} }`
 *  - `$paramod\<baseName>\<P1>=<V1>\<P2>=<V2>...` -> decodes each `V` via `decodeYosysParam`
 *    (e.g. `COUNT_MAX=s32'00000000000011110100001001000000` -> `COUNT_MAX=1000000`)
 *  - Normal module/primitive types -> `{ isParamod: false, rawType, baseName, displayName, paramsSummary: '', decodedParams: {} }`
 */
export function parseYosysModuleType(rawType) {
  const raw = String(rawType ?? '').trim();
  const cleaned = raw.replace(/^\\+/, '');

  const decodeParamAssignmentValue = (vRaw) => {
    const trimmed = String(vRaw ?? '').trim();
    if (!trimmed) return '';
    if (/^".*"$/.test(trimmed)) return trimmed;
    const dec = decodeYosysParam(trimmed);
    if (dec.isNumeric) {
      if (dec.bitWidth <= 53 && dec.bigInt >= -9007199254740991n && dec.bigInt <= 9007199254740991n) {
        return dec.bigInt.toString(10);
      }
      return `${dec.bitWidth}'h${dec.hex}`;
    }
    return dec.raw;
  };

  // Form 1: `$paramod$<hash>\<baseName>` (with optional trailing `\K=V` segments)
  const hashMatch = cleaned.match(/^\$paramod\$[^\\]+\\(.+)$/);
  if (hashMatch) {
    const segs = hashMatch[1].split('\\').filter(Boolean);
    const baseName = segs[0] || cleaned;
    const decodedParams = {};
    const summaryParts = [];
    for (let i = 1; i < segs.length; i++) {
      const seg = segs[i];
      const eqIdx = seg.indexOf('=');
      if (eqIdx > 0) {
        const k = seg.slice(0, eqIdx).trim();
        const vFormatted = decodeParamAssignmentValue(seg.slice(eqIdx + 1));
        if (k) {
          decodedParams[k] = vFormatted;
          summaryParts.push(`${k}=${vFormatted}`);
        }
      }
    }
    return {
      isParamod: true,
      rawType: raw,
      baseName,
      displayName: baseName,
      paramsSummary: summaryParts.join(', '),
      decodedParams
    };
  }

  // Form 2: `$paramod\<baseName>\<P1>=<V1>\<P2>=<V2>...`
  if (cleaned.startsWith('$paramod\\')) {
    const parts = cleaned.split('\\').filter(Boolean);
    const baseName = parts[1] || cleaned;
    const decodedParams = {};
    const summaryParts = [];
    for (let i = 2; i < parts.length; i++) {
      const seg = parts[i];
      const eqIdx = seg.indexOf('=');
      if (eqIdx > 0) {
        const k = seg.slice(0, eqIdx).trim();
        const vFormatted = decodeParamAssignmentValue(seg.slice(eqIdx + 1));
        if (k) {
          decodedParams[k] = vFormatted;
          summaryParts.push(`${k}=${vFormatted}`);
        }
      }
    }
    return {
      isParamod: true,
      rawType: raw,
      baseName,
      displayName: baseName,
      paramsSummary: summaryParts.join(', '),
      decodedParams
    };
  }

  return {
    isParamod: false,
    rawType: raw,
    baseName: cleaned,
    displayName: cleaned,
    paramsSummary: '',
    decodedParams: {}
  };
}

/**
 * Truncates a label string with an ellipsis (`…`) so its estimated rendered width
 * fits cleanly inside `maxPx` pixels.
 */
export function truncateLabelToPx(text, maxPx, pxPerChar = 6.2) {
  const s = String(text ?? '');
  if (!s) return '';
  if (!Number.isFinite(maxPx) || maxPx <= 0) return '';
  const maxChars = Math.floor(maxPx / pxPerChar);
  if (maxChars <= 0) return '';
  if (s.length <= maxChars) return s;
  if (maxChars === 1) return '…';
  return s.slice(0, maxChars - 1) + '…';
}

function toSafeSvgId(prefix, raw) {
  const s = String(raw ?? '');
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = s.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20);
  return `${prefix}-${slug}-${(hash >>> 0).toString(36)}`;
}

/**
 * Decodes Xilinx `LUT1..LUT6` or Yosys `$lut` INIT table into formatted hex,
 * truth table rows, recognized gate function, and compact Boolean SOP expression.
 */
export function analyzeLutCell(cellType, parameters = {}) {
  const lutMatch = String(cellType).match(/^LUT([1-6])$/i);
  let k = lutMatch ? parseInt(lutMatch[1], 10) : null;
  if (!k && (cellType === '$lut' || cellType === '\\$lut')) {
    const wDec = decodeYosysParam(parameters.WIDTH ?? 1);
    k = Math.max(1, Math.min(6, Number(wDec.bigInt) || 1));
  }
  if (!k) return null;

  const tableBits = 1 << k; // 2..64
  const rawInit = parameters.INIT ?? parameters.LUT ?? '0';
  const decoded = decodeYosysParam(rawInit, tableBits);
  const initVal = decoded.bigInt & ((1n << BigInt(tableBits)) - 1n);
  const hexDigits = Math.max(1, Math.ceil(tableBits / 4));
  const hexClean = initVal.toString(16).toUpperCase().padStart(hexDigits, '0');
  const initLiteral = `${tableBits}'h${hexClean}`;

  // Compact badge string for symbol face (splits 64-bit hex nicely)
  const shortHex = hexClean.length > 8
    ? `${tableBits}'h${hexClean.slice(0, 4)}_${hexClean.slice(4, 8)}..`
    : initLiteral;

  const rows = [];
  const onMinterms = [];
  for (let idx = 0; idx < tableBits; idx++) {
    const outBit = Number((initVal >> BigInt(idx)) & 1n);
    const inputs = [];
    for (let bit = k - 1; bit >= 0; bit--) {
      inputs.push((idx >> bit) & 1);
    }
    rows.push({ index: idx, inputs, output: outBit });
    if (outBit === 1) onMinterms.push(idx);
  }

  // Classify recognizable Boolean logic functions
  const allOnesMask = (1n << BigInt(tableBits)) - 1n;
  let classification = '';
  if (initVal === 0n) {
    classification = "Constant 0 (GND)";
  } else if (initVal === allOnesMask) {
    classification = "Constant 1 (VCC)";
  } else if (initVal === (1n << BigInt(tableBits - 1))) {
    classification = `AND${k} (${Array.from({ length: k }, (_, i) => `I${i}`).join(' & ')})`;
  } else if (initVal === (allOnesMask ^ (1n << BigInt(tableBits - 1)))) {
    classification = `NAND${k}`;
  } else if (initVal === (allOnesMask - 1n)) {
    classification = `OR${k} (${Array.from({ length: k }, (_, i) => `I${i}`).join(' | ')})`;
  } else if (initVal === 1n) {
    classification = `NOR${k}`;
  } else if (k === 1 && initVal === 1n) {
    classification = 'INV (~I0)';
  } else if (k === 1 && initVal === 2n) {
    classification = 'BUF (I0)';
  } else {
    // Check parity (XOR / XNOR)
    let isXor = true;
    let isXnor = true;
    for (let idx = 0; idx < tableBits; idx++) {
      let pop = 0;
      for (let b = 0; b < k; b++) pop ^= (idx >> b) & 1;
      const out = Number((initVal >> BigInt(idx)) & 1n);
      if (out !== pop) isXor = false;
      if (out !== (pop ^ 1)) isXnor = false;
    }
    if (isXor) classification = `XOR${k} (${Array.from({ length: k }, (_, i) => `I${i}`).join(' ^ ')})`;
    else if (isXnor) classification = `XNOR${k}`;
    else if (k === 3 && initVal === 0xCAn) classification = 'MUX2 (I2 ? I1 : I0)';
    else if (k === 3 && initVal === 0xACn) classification = 'MUX2 (I2 ? I0 : I1)';
    else if (k === 3 && initVal === 0xE8n) classification = 'MAJ3 / Carry (I0&I1 | I1&I2 | I0&I2)';
  }

  // Generate readable SOP expression (exact for <= 12 minterms, summarized otherwise)
  let sopExpression = '';
  if (onMinterms.length === 0) {
    sopExpression = "O = 1'b0";
  } else if (onMinterms.length === tableBits) {
    sopExpression = "O = 1'b1";
  } else if (classification && k === 1) {
    sopExpression = initVal === 1n ? 'O = ~I0' : 'O = I0';
  } else if (onMinterms.length <= 10) {
    const terms = onMinterms.map((m) => {
      const lits = [];
      for (let b = k - 1; b >= 0; b--) {
        lits.push(((m >> b) & 1) ? `I${b}` : `~I${b}`);
      }
      return lits.length > 1 ? `(${lits.join(' & ')})` : lits[0];
    });
    sopExpression = `O = ${terms.join(' | ')}`;
  } else {
    sopExpression = `O = Σm(${onMinterms.slice(0, 10).join(',')}${onMinterms.length > 10 ? ',…' : ''}) [${onMinterms.length}/${tableBits} ones]`;
  }

  return {
    k,
    tableBits,
    initHex: hexClean,
    initLiteral,
    shortBadge: `INIT=${shortHex}`,
    initBin: initVal.toString(2).padStart(tableBits, '0'),
    onesCount: onMinterms.length,
    classification: classification || `${k}-Input Lookup Table (${onMinterms.length}/${tableBits} minterms)`,
    sopExpression,
    truthTableRows: rows
  };
}

/**
 * Cleans verbose Yosys internal cell names (`$abc$182$auto$blifparse.cc:396$91`)
 * into readable Vivado-style short instance identifiers while preserving full name in tooltip.
 */
function formatDisplayCellName(rawName, fallbackIndex = 0) {
  const s = String(rawName || '').replace(/^\\/, '');
  if (!s.startsWith('$')) {
    return s.length > 26 ? `${s.slice(0, 24)}..` : s;
  }
  const parts = s.split('$').filter(Boolean);
  const tailNum = parts[parts.length - 1]?.match(/^\d+$/) ? parts[parts.length - 1] : String(fallbackIndex);
  const meaningful = parts.find((p) => !p.startsWith('auto') && !p.startsWith('abc') && !p.includes('.cc') && !/^\d+$/.test(p));
  if (meaningful) {
    const clean = meaningful.replace(/[^a-zA-Z0-9_[\]]/g, '_');
    return `U_${clean}_${tailNum}`.slice(0, 24);
  }
  return `U_${tailNum}`;
}

/* ============================================================================
 * Cell Classification & Vivado Symbol Geometry (FIXED_POS Ports)
 * ============================================================================ */

const ALU_GLYPHS = {
  $add: '+',
  $sub: '−',
  $neg: '−',
  $pos: '+',
  $mul: '×',
  $div: '÷',
  $mod: '%',
  $pow: '**',
  $eq: '==',
  $eqx: '===',
  $ne: '!=',
  $nex: '!==',
  $lt: '<',
  $le: '<=',
  $gt: '>',
  $ge: '>=',
  $shl: '<<',
  $sshl: '<<<',
  $shr: '>>',
  $sshr: '>>>',
  $shift: '>>',
  $shiftx: '>>'
};

const GATE_TYPES = {
  $and: { shape: 'and', invert: false, label: 'AND' },
  $_AND_: { shape: 'and', invert: false, label: 'AND' },
  $logic_and: { shape: 'and', invert: false, label: '&&' },
  $reduce_and: { shape: 'and', invert: false, label: '&' },
  $nand: { shape: 'and', invert: true, label: 'NAND' },
  $_NAND_: { shape: 'and', invert: true, label: 'NAND' },
  $_ANDNOT_: { shape: 'and', invert: false, label: 'AND~' },

  $or: { shape: 'or', invert: false, label: 'OR' },
  $_OR_: { shape: 'or', invert: false, label: 'OR' },
  $logic_or: { shape: 'or', invert: false, label: '||' },
  $reduce_or: { shape: 'or', invert: false, label: '|' },
  $reduce_bool: { shape: 'or', invert: false, label: '|' },
  $nor: { shape: 'or', invert: true, label: 'NOR' },
  $_NOR_: { shape: 'or', invert: true, label: 'NOR' },
  $_ORNOT_: { shape: 'or', invert: false, label: 'OR~' },

  $xor: { shape: 'xor', invert: false, label: 'XOR' },
  $_XOR_: { shape: 'xor', invert: false, label: 'XOR' },
  $reduce_xor: { shape: 'xor', invert: false, label: '^' },
  XORCY: { shape: 'xor', invert: false, label: 'XORCY' },
  $xnor: { shape: 'xor', invert: true, label: 'XNOR' },
  $_XNOR_: { shape: 'xor', invert: true, label: 'XNOR' },
  $reduce_xnor: { shape: 'xor', invert: true, label: '~^' },

  $not: { shape: 'tri', invert: true, label: 'NOT' },
  $_NOT_: { shape: 'tri', invert: true, label: 'NOT' },
  $logic_not: { shape: 'tri', invert: true, label: '!' },
  INV: { shape: 'tri', invert: true, label: 'INV' },

  $buf: { shape: 'tri', invert: false, label: 'BUF' },
  $_BUF_: { shape: 'tri', invert: false, label: 'BUF' },
  $pos_buf: { shape: 'tri', invert: false, label: 'BUF' }
};

const RTL_ALU_GLYPHS = {
  RTL_ADD: '+',
  RTL_SUB: '-',
  RTL_EQ: '=',
  RTL_NEQ: '!=',
  RTL_LT: '<',
  RTL_LE: '<=',
  RTL_GT: '>',
  RTL_GE: '>='
};

const RTL_GATE_TYPES = {
  RTL_INV: { shape: 'tri', invert: true, label: 'INV' },
  RTL_AND: { shape: 'and', invert: false, label: 'AND' },
  RTL_OR: { shape: 'or', invert: false, label: 'OR' },
  RTL_XOR: { shape: 'xor', invert: false, label: 'XOR' }
};

export function classifyCellType(cellType, parameters = {}, options = {}) {
  const t = String(cellType || '').trim();
  const parsedType = parseYosysModuleType(t);

  if (parsedType.isParamod) {
    return {
      family: 'hier',
      badge: parsedType.baseName,
      cleanType: parsedType.baseName,
      paramsSummary: parsedType.paramsSummary,
      isParamod: true
    };
  }

  const upper = t.toUpperCase();

  if (/^LUT[1-6]$/i.test(t) || t === '$lut' || t === '\\$lut') {
    return { family: 'lut', badge: upper.replace(/^\$/, '').toUpperCase(), lutInfo: analyzeLutCell(t, parameters) };
  }
  if (/^(FDRE|FDCE|FDSE|FDPE|FDRE_1|FDCE_1|FDSE_1|FDPE_1|LDCE|LDPE|ODDR)$/i.test(t)) {
    return { family: 'fd_xc7', badge: upper };
  }
  if (upper === 'RTL_REG_ASYNC' || upper === 'RTL_REG_SYNC') {
    return { family: 'reg_rtl', badge: upper, isAsync: upper === 'RTL_REG_ASYNC' };
  }
  if (upper === 'CARRY4') {
    return { family: 'carry4', badge: 'CARRY4' };
  }
  if (upper === 'RTL_MUX') {
    return { family: 'mux', badge: 'RTL_MUX', isRtlMux: true };
  }
  if (/^(MUXF7|MUXF8|MUXF9|MUXCY)$/i.test(t) || t === '$mux' || t === '$pmux' || t === '$_MUX_' || t === '$tribuf' || t === '$_TBUF_') {
    const badge = upper.startsWith('MUX') ? upper : (t === '$pmux' ? 'PMUX' : (t.includes('buf') || t.includes('BUF') ? 'TBUF' : 'MUX'));
    return { family: 'mux', badge, isRtlMux: false };
  }
  if (/^(BUFG|BUFGCE|BUFGCTRL|BUFH|BUFHCE|BUFMR|BUFIO|BUFR)$/i.test(t)) {
    return { family: 'bufg', badge: upper };
  }
  if (/^(IBUF|IBUFG|IBUFDS|OBUF|OBUFT|OBUFDS|IOBUF)$/i.test(t)) {
    return { family: 'buf_io', badge: upper };
  }
  if (/^(RAMB18E1|RAMB36E1|RAM32M|RAM64M|RAM128X1D|RAM32X1S|RAM64X1S)$/i.test(t) || t.startsWith('$mem')) {
    return { family: 'bram', badge: upper.replace(/^\$/, '') };
  }
  if (/^DSP48E1$/i.test(t)) {
    return { family: 'dsp', badge: 'DSP48E1' };
  }
  if (Object.prototype.hasOwnProperty.call(RTL_ALU_GLYPHS, upper)) {
    return { family: 'alu', badge: upper, glyph: RTL_ALU_GLYPHS[upper], isRtlSymbol: true };
  }
  if (Object.prototype.hasOwnProperty.call(RTL_GATE_TYPES, upper)) {
    return { family: 'gate', badge: upper, ...RTL_GATE_TYPES[upper], isRtlSymbol: true };
  }
  if (Object.prototype.hasOwnProperty.call(ALU_GLYPHS, t)) {
    return { family: 'alu', badge: t.replace(/^\$/, '').toUpperCase(), glyph: ALU_GLYPHS[t] };
  }
  if (Object.prototype.hasOwnProperty.call(GATE_TYPES, t)) {
    return { family: 'gate', ...GATE_TYPES[t] };
  }
  if (
    /^\$(dff|dffe|adff|adffe|sdff|sdffe|sdffce|dffsr|dffsre|aldff|aldffe|dlatch|dlatchsr)$/i.test(t) ||
    /^\$_(DFF|DFFE|SDFF|SDFFE|DFFSR|DFFSRE|ALDFF|ALDFFE|DLATCH)_/i.test(t)
  ) {
    const clean = t.replace(/^\$_?/, '').replace(/_+$/, '');
    const negClk = /_N/.test(t) || (parameters.CLK_POLARITY !== undefined && decodeYosysParam(parameters.CLK_POLARITY).bigInt === 0n);
    return { family: 'dff_rtl', badge: clean, negClk };
  }

  // User hierarchical submodule vs unknown macro
  const isHier = parsedType.isParamod || !t.startsWith('$') || Boolean(options?.isExpandableSubmodule);
  return {
    family: isHier ? 'hier' : 'box',
    badge: parsedType.baseName,
    cleanType: parsedType.baseName,
    paramsSummary: parsedType.paramsSummary,
    isParamod: parsedType.isParamod
  };
}

function classifyCell(cellType, parameters = {}, options = {}) {
  return classifyCellType(cellType, parameters, options);
}

/**
 * Canonical pin ordering for Xilinx primitives and RTL cells so inputs/outputs
 * appear in natural Vivado schematic order.
 */
function sortCellPins(pins, family, side) {
  const rankMap = {
    // Muxes
    A: 1, I0: 1, B: 2, I1: 2, S: 10, EN: 11,
    // Sequential FDs & RTL DFFs
    D: 1, CE: 2, EN_PIN: 2, C: 3, CLK: 3, R: 4, CLR: 4, S_SET: 4, PRE: 4, ARST: 4, SRST: 4,
    // CARRY4
    DI: 1, CYINIT: 3, CI: 4,
    // Outputs
    Q: 1, O: 1, Y: 1, CO: 2
  };
  return [...pins].sort((a, b) => {
    // LUT I0..I5 ascending
    const la = a.name.match(/^I(\d+)$/);
    const lb = b.name.match(/^I(\d+)$/);
    if (la && lb) return parseInt(la[1], 10) - parseInt(lb[1], 10);

    if (family === 'fd_xc7' && side === 'WEST') {
      const fdOrder = { D: 1, CE: 2, C: 3, G: 3, R: 4, CLR: 4, S: 4, PRE: 4 };
      return (fdOrder[a.name] ?? 9) - (fdOrder[b.name] ?? 9);
    }
    if (family === 'reg_rtl' && side === 'WEST') {
      const regOrder = { D: 1, CE: 2, C: 3, SR: 4, CLR: 4, PRE: 4 };
      return (regOrder[a.name] ?? 9) - (regOrder[b.name] ?? 9);
    }
    if (family === 'carry4' && side === 'WEST') {
      const c4Order = { DI: 1, S: 2, CYINIT: 3, CI: 4 };
      return (c4Order[a.name] ?? 9) - (c4Order[b.name] ?? 9);
    }
    if (family === 'carry4' && side === 'EAST') {
      const c4Out = { CO: 1, O: 2 };
      return (c4Out[a.name] ?? 9) - (c4Out[b.name] ?? 9);
    }

    const ra = rankMap[a.name] ?? 5;
    const rb = rankMap[b.name] ?? 5;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Computes exact bounding box and FIXED_POS port coordinates for a schematic node.
 */
function layoutNodeGeometry(node) {
  if (node.kind === 'port') {
    if (node.isInnerPort) {
      const width = 10;
      const height = 18;
      node.width = width;
      node.height = height;
      if (node.direction === 'input') {
        node.pins[0].x = width;
        node.pins[0].y = height / 2;
        node.pins[0].side = 'EAST';
      } else if (node.direction === 'output') {
        node.pins[0].x = 0;
        node.pins[0].y = height / 2;
        node.pins[0].side = 'WEST';
      } else {
        node.pins.forEach((p) => {
          p.x = p.side === 'EAST' ? width : 0;
          p.y = height / 2;
        });
      }
      return;
    }
    const labelLen = node.displayLabel.length;
    const width = Math.max(92, Math.min(220, 34 + labelLen * 7.4));
    const height = 30;
    if (node.direction === 'input') {
      node.width = width;
      node.height = height;
      node.pins[0].x = width;
      node.pins[0].y = height / 2;
      node.pins[0].side = 'EAST';
    } else if (node.direction === 'output') {
      node.width = width;
      node.height = height;
      node.pins[0].x = 0;
      node.pins[0].y = height / 2;
      node.pins[0].side = 'WEST';
    } else {
      node.width = width;
      node.height = height;
      node.pins.forEach((p) => {
        p.x = p.side === 'EAST' ? width : 0;
        p.y = height / 2;
      });
    }
    return;
  }

  if (node.kind === 'const') {
    if (node.category === 'vcc' || node.meta?.family === 'vcc') {
      node.width = 36;
      node.height = 40;
      node.pins[0].x = 36;
      node.pins[0].y = 22;
      node.pins[0].side = 'EAST';
      return;
    }
    if (node.category === 'gnd' || node.meta?.family === 'gnd') {
      node.width = 36;
      node.height = 40;
      node.pins[0].x = 36;
      node.pins[0].y = 10;
      node.pins[0].side = 'EAST';
      return;
    }
    const labelLen = node.displayLabel.length;
    const width = Math.max(46, Math.min(130, 20 + labelLen * 7.0));
    const height = 22;
    node.width = width;
    node.height = height;
    node.pins[0].x = width;
    node.pins[0].y = height / 2;
    node.pins[0].side = 'EAST';
    return;
  }

  const { family } = node.meta;
  const westPins = sortCellPins(node.pins.filter((p) => p.side === 'WEST'), family, 'WEST');
  const eastPins = sortCellPins(node.pins.filter((p) => p.side === 'EAST'), family, 'EAST');
  const southPins = sortCellPins(node.pins.filter((p) => p.side === 'SOUTH'), family, 'SOUTH');
  const northPins = sortCellPins(node.pins.filter((p) => p.side === 'NORTH'), family, 'NORTH');
  node.westPins = westPins;
  node.eastPins = eastPins;
  node.southPins = southPins;
  node.northPins = northPins;

  const maxSidePins = Math.max(1, westPins.length, eastPins.length);

  if (family === 'buf_io' || family === 'bufg') {
    const width = family === 'bufg' ? 78 : 72;
    const height = Math.max(46, maxSidePins * 22 + 16);
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, 10, height - 10);
    placeSidePins(eastPins, width, height, 10, height - 10);
    return;
  }

  if (family === 'gate') {
    const isTri = node.meta.shape === 'tri';
    const width = isTri ? 68 : 82;
    const height = isTri ? 46 : Math.max(52, maxSidePins * 20 + 16);
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, 10, height - 10);
    placeSidePins(eastPins, width, height, 10, height - 10);
    return;
  }

  if (family === 'alu') {
    const width = 76;
    const height = Math.max(60, maxSidePins * 22 + 16);
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, 12, height - 12);
    placeSidePins(eastPins, width, height, 12, height - 12);
    return;
  }

  if (family === 'mux') {
    const g = getMuxGeometry(node);
    node.width = g.width;
    node.height = g.height;
    node.muxGeo = g;
    placeSidePins(westPins, 0, g.height, g.topY + 18, g.bodyBottom - 18);
    placeSidePins(eastPins, g.width, g.height, g.topY + g.inset + 12, g.bodyBottom - g.inset - 12);
    if (southPins.length === 1) {
      southPins[0].x = g.sxSingle;
      southPins[0].y = g.height;
    } else if (southPins.length > 1) {
      const span = Math.max(16, (g.x1 - 14) - (g.x0 + 14));
      const step = span / (southPins.length - 1);
      southPins.forEach((pin, idx) => {
        pin.x = snapHalf(g.x0 + 14 + idx * step);
        pin.y = g.height;
      });
    }
    return;
  }

  if (family === 'lut') {
    const width = 122;
    const height = Math.max(72, maxSidePins * 18 + 34);
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, 28, height - 10);
    placeSidePins(eastPins, width, height, 28, height - 10);
    return;
  }

  if (family === 'fd_xc7' || family === 'dff_rtl') {
    const width = 104;
    const height = Math.max(82, maxSidePins * 20 + 28);
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, 26, height - 10);
    placeSidePins(eastPins, width, height, 26, height - 10);
    return;
  }

  if (family === 'reg_rtl') {
    const width = 96;
    const topOffset = northPins.length > 0 ? 10 : 2;
    const height = Math.max(76, maxSidePins * 20 + 20 + (northPins.length > 0 ? 8 : 0));
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, topOffset + 14, height - 10);
    placeSidePins(eastPins, width, height, topOffset + 14, height - 10);
    if (northPins.length === 1) {
      northPins[0].x = snapHalf(width / 2);
      northPins[0].y = 0;
    } else if (northPins.length > 1) {
      const span = Math.max(20, width - 36);
      const step = span / (northPins.length - 1);
      northPins.forEach((pin, idx) => {
        pin.x = snapHalf(18 + idx * step);
        pin.y = 0;
      });
    }
    return;
  }

  if (family === 'carry4') {
    const width = 118;
    const height = Math.max(132, maxSidePins * 24 + 34);
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, 30, height - 12);
    placeSidePins(eastPins, width, height, 30, height - 12);
    return;
  }

  if (family === 'bram' || family === 'dsp') {
    const isExpandable = Boolean(node.isExpandableSubmodule || node.meta?.isExpandableSubmodule);
    const toggleGutter = isExpandable ? 24 : 0;
    const cleanBadgeLen = String(node.meta?.badge || '').length;
    const width = snapHalf(Math.max(148, Math.min(260, cleanBadgeLen * 6.8 + 28 + toggleGutter)));
    const height = Math.max(118, maxSidePins * 19 + 36);
    node.width = width;
    node.height = height;
    placeSidePins(westPins, 0, height, 30, height - 12);
    placeSidePins(eastPins, width, height, 30, height - 12);
    return;
  }

  // Hierarchical module or generic box
  const isExpandable = Boolean(node.isExpandableSubmodule || node.meta?.isExpandableSubmodule);
  const toggleGutter = isExpandable ? 24 : 0;
  const cleanBadge = String(node.meta?.badge || node.cleanType || '');
  const maxWestLabel = westPins.reduce((acc, p) => Math.max(acc, (p.displayLabel || '').length), 0);
  const maxEastLabel = eastPins.reduce((acc, p) => Math.max(acc, (p.displayLabel || '').length), 0);
  const maxPinLabel = node.pins.reduce((acc, p) => Math.max(acc, (p.displayLabel || '').length), 3);
  const headerNeededW = cleanBadge.length * 6.8 + 30 + toggleGutter;
  const pinsNeededW = Math.max((maxWestLabel + maxEastLabel) * 6.2 + 44, maxPinLabel * 10 + 48);
  const width = snapHalf(Math.max(120, Math.min(260, Math.max(headerNeededW, pinsNeededW))));
  const height = snapHalf(Math.max(68, maxSidePins * 20 + 32));
  node.width = width;
  node.height = height;
  placeSidePins(westPins, 0, height, 28, height - 10);
  placeSidePins(eastPins, width, height, 28, height - 10);
}

function getMuxGeometry(node) {
  const westPins = node.westPins || [];
  const eastPins = node.eastPins || [];
  const southPins = node.southPins || [];
  const maxWestLen = westPins.reduce((m, p) => Math.max(m, (p.displayLabel || p.name || '').length), 2);
  const maxEastLen = eastPins.reduce((m, p) => Math.max(m, (p.displayLabel || p.name || '').length), 1);
  const maxSouthLen = southPins.reduce((m, p) => Math.max(m, (p.displayLabel || p.name || '').length), 0);
  const badgeLen = (node.meta?.badge || 'MUX').length;

  const leftPad = Math.max(24, Math.min(62, Math.ceil(maxWestLen * 6.2 + 10)));
  const rightPad = Math.max(20, Math.min(62, Math.ceil(maxEastLen * 6.2 + 10)));
  const badgeW = Math.ceil(badgeLen * 6.2);
  const bodyW = Math.max(66, badgeW + 22);

  const topY = 4;
  const maxSide = Math.max(2, westPins.length, eastPins.length);
  const bodyH = Math.max(76, maxSide * 26 + 24);
  const bodyBottom = topY + bodyH;
  const inset = Math.min(18, Math.round(bodyH * 0.22));
  const bottomPad = southPins.length > 0 ? 24 : 18;

  let x0 = leftPad;
  const minSx = maxSouthLen > 0 ? Math.ceil(maxSouthLen * 6.2 + 10) : 0;
  let sxSingle = snapHalf(x0 + bodyW * 0.42);
  if (southPins.length === 1 && sxSingle < minSx) {
    x0 += Math.ceil(minSx - sxSingle);
    sxSingle = snapHalf(x0 + bodyW * 0.42);
  }

  const x1 = x0 + bodyW;
  const minRightEdge = southPins.length === 1
    ? Math.ceil(sxSingle + 8 + badgeW + 6)
    : Math.ceil(x1 + rightPad);
  const width = Math.max(x1 + rightPad, minRightEdge);
  const height = bodyBottom + bottomPad;

  return {
    x0,
    x1,
    bodyW,
    topY,
    bodyH,
    bodyBottom,
    inset,
    width,
    height,
    sxSingle
  };
}

function placeSidePins(pins, xPos, totalHeight, topPad, bottomPad) {
  if (pins.length === 0) return;
  if (pins.length === 1) {
    pins[0].x = xPos;
    pins[0].y = snapHalf((topPad + bottomPad) / 2);
    return;
  }
  const span = Math.max(16, bottomPad - topPad);
  const step = span / (pins.length - 1);
  pins.forEach((pin, idx) => {
    pin.x = xPos;
    pin.y = snapHalf(topPad + idx * step);
  });
}

/* ============================================================================
 * Yosys JSON Netlist -> Bundled Bus/Slice Graph Builder
 * ============================================================================ */

function selectTargetModule(yosysJson, requestedTop = '') {
  const modules = yosysJson?.modules;
  if (!modules || typeof modules !== 'object') return null;
  const names = Object.keys(modules);
  if (names.length === 0) return null;

  if (requestedTop && modules[requestedTop]) {
    return { name: requestedTop, mod: modules[requestedTop] };
  }

  // Check Yosys `top` attribute
  for (const name of names) {
    const topAttr = modules[name]?.attributes?.top;
    if (topAttr !== undefined && decodeYosysParam(topAttr).bigInt === 1n) {
      return { name, mod: modules[name] };
    }
  }

  // Fallback: non-blackbox module with cells or ports
  const nonBlackbox = names.filter((n) => {
    const bb = modules[n]?.attributes?.blackbox;
    return bb === undefined || decodeYosysParam(bb).bigInt === 0n;
  });
  const chosen = nonBlackbox[0] || names[0];
  return { name: chosen, mod: modules[chosen] };
}

function isConstantBit(bit) {
  return bit === '0' || bit === '1' || bit === 'x' || bit === 'z' || bit === 'X' || bit === 'Z';
}

function formatBitRange(msb, lsb) {
  return msb === lsb ? `[${msb}]` : `[${msb}:${lsb}]`;
}

/**
 * Formats a vector of constant bits (`["1", "0", "1", "0"]`, LSB-first per Yosys convention)
 * into a clean Verilog literal (`1'b0`, `1'b1`, `4'h5`, `4'b1x01`).
 */
function formatConstantVector(bits) {
  if (bits.length === 1) {
    return `1'b${String(bits[0]).toLowerCase()}`;
  }
  const msbFirst = [...bits].reverse().map((b) => String(b).toLowerCase());
  const binStr = msbFirst.join('');
  if (/^[01]+$/.test(binStr)) {
    const val = BigInt('0b' + binStr);
    if (bits.length >= 4) {
      const hexLen = Math.ceil(bits.length / 4);
      return `${bits.length}'h${val.toString(16).toUpperCase().padStart(hexLen, '0')}`;
    }
    return `${bits.length}'b${binStr}`;
  }
  return `${bits.length}'b${binStr.slice(0, 8)}${binStr.length > 8 ? '..' : ''}`;
}

/**
 * Vivado 2025.2-style RTL graph normalization (only applied when `mode === 'rtl'`):
 *  1. Trims redundant 32-bit Verilog integer constant/output slices on `$mux` cells
 *     whose upper output bits are never consumed (e.g., `assign Out = cond ? 1 : 0;`)
 *     and trims matching zero-padding MSBs on `$eq`/`$ne`.
 *  2. Folds `$logic_not` / `$eq(sig, K)` / `$ne(sig, K)` driving `$mux.S` into a single
 *     authentic Vivado `RTL_MUX` block (`I0`, `I1`, `S` on SOUTH, `O` on EAST) with
 *     wire condition annotations (`S=2'b00`, `S=default`, etc.).
 * Never mutates the original `yosysJson` object.
 */
function normalizeRtlModuleForVivado(rawPorts, rawCells, bitInfo) {
  // Clone cells so caller's Yosys JSON remains untouched
  const cells = {};
  for (const [name, cell] of Object.entries(rawCells)) {
    const clonedConns = {};
    for (const [pName, bits] of Object.entries(cell.connections || {})) {
      clonedConns[pName] = Array.isArray(bits) ? [...bits] : [];
    }
    cells[name] = {
      ...cell,
      parameters: { ...(cell.parameters || {}) },
      attributes: { ...(cell.attributes || {}) },
      port_directions: { ...(cell.port_directions || {}) },
      connections: clonedConns
    };
  }

  // Helper: collect all bits consumed by top-level output/inout ports or any cell input/inout
  const computeConsumedBits = () => {
    const counts = new Map();
    const bump = (b) => {
      if (typeof b !== 'number') return;
      counts.set(b, (counts.get(b) || 0) + 1);
    };
    for (const portObj of Object.values(rawPorts)) {
      if (portObj.direction === 'output' || portObj.direction === 'inout') {
        for (const b of portObj.bits || []) bump(b);
      }
    }
    for (const cell of Object.values(cells)) {
      const dirs = cell.port_directions || {};
      for (const [pName, bits] of Object.entries(cell.connections || {})) {
        const dir = dirs[pName] || inferPinDirection(cell.type, pName);
        if (dir === 'input' || dir === 'inout') {
          for (const b of bits) bump(b);
        }
      }
    }
    return counts;
  };

  // Pass 1A: Trim unused upper output/input bits on `$mux` (fixed-point up to 3 iterations)
  // and trim matching high `'0'` padding on `$eq` / `$ne`.
  for (let iter = 0; iter < 3; iter++) {
    let changed = false;
    const consumedCounts = computeConsumedBits();

    for (const cell of Object.values(cells)) {
      if (cell.type === '$mux') {
        const yBits = cell.connections.Y || [];
        const aBits = cell.connections.A || [];
        const bBits = cell.connections.B || [];
        if (yBits.length > 1 && aBits.length === yBits.length && bBits.length === yBits.length) {
          let hiUsed = -1;
          for (let i = yBits.length - 1; i >= 0; i--) {
            const b = yBits[i];
            if (typeof b === 'number' && (consumedCounts.get(b) || 0) > 0) {
              hiUsed = i;
              break;
            }
          }
          if (hiUsed >= 0 && hiUsed + 1 < yBits.length) {
            const newW = hiUsed + 1;
            cell.connections.Y = yBits.slice(0, newW);
            cell.connections.A = aBits.slice(0, newW);
            cell.connections.B = bBits.slice(0, newW);
            cell.parameters.WIDTH = newW;
            changed = true;
          }
        }
      } else if (cell.type === '$eq' || cell.type === '$ne') {
        const aBits = cell.connections.A || [];
        const bBits = cell.connections.B || [];
        if (aBits.length > 1 && bBits.length === aBits.length) {
          let newLen = aBits.length;
          while (newLen > 1 && aBits[newLen - 1] === '0' && bBits[newLen - 1] === '0') {
            newLen--;
          }
          if (newLen < aBits.length) {
            cell.connections.A = aBits.slice(0, newLen);
            cell.connections.B = bBits.slice(0, newLen);
            if (cell.parameters.A_WIDTH !== undefined) cell.parameters.A_WIDTH = newLen;
            if (cell.parameters.B_WIDTH !== undefined) cell.parameters.B_WIDTH = newLen;
            changed = true;
          }
        }
      }
    }
    if (!changed) break;
  }

  // Helpers for Vivado RTL normalization
  const outputPortBitsMap = new Map(); // bitId -> portName (for output ports)
  for (const [pName, pObj] of Object.entries(rawPorts)) {
    if (pObj.direction === 'output' || pObj.direction === 'inout') {
      for (const b of pObj.bits || []) {
        if (typeof b === 'number') outputPortBitsMap.set(b, pName);
      }
    }
  }

  const buildBitDriverMap = () => {
    const map = new Map();
    for (const [cName, cell] of Object.entries(cells)) {
      const dirs = cell.port_directions || {};
      for (const [pName, bits] of Object.entries(cell.connections || {})) {
        const dir = dirs[pName] || inferPinDirection(cell.type, pName);
        if (dir === 'output') {
          for (const b of bits) {
            if (typeof b === 'number') {
              map.set(b, { cellName: cName, cell, pinName: pName });
            }
          }
        }
      }
    }
    return map;
  };

  const usedInstanceNames = new Set();
  for (const [cName, cell] of Object.entries(cells)) {
    const clean = String(cName).replace(/^\\/, '');
    if (!clean.startsWith('$')) usedInstanceNames.add(clean);
  }
  const claimUniqueName = (base) => {
    let candidate = base;
    let suffix = 1;
    while (usedInstanceNames.has(candidate)) {
      candidate = `${base}_${suffix++}`;
    }
    usedInstanceNames.add(candidate);
    return candidate;
  };

  const bitsEqual = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

  const formatVivadoRegName = (baseName, width) => {
    const bracketIdx = baseName.indexOf('[');
    const regBase = bracketIdx >= 0
      ? `${baseName.slice(0, bracketIdx)}_reg${baseName.slice(bracketIdx)}`
      : `${baseName}_reg`;
    return width > 1 ? `${regBase}[${width - 1}:0]` : regBase;
  };

  const deriveVivadoInstName = (outBits, fallbackBase) => {
    const outPortsHit = new Set(outBits.map((b) => (typeof b === 'number' ? outputPortBitsMap.get(b) : null)).filter(Boolean));
    if (outPortsHit.size === 1 && outBits.every((b) => typeof b === 'number' && outputPortBitsMap.has(b))) {
      return claimUniqueName(`${[...outPortsHit][0]}_i`);
    }
    const netBase = inferPinSignalName(outBits, bitInfo);
    if (netBase && !netBase.startsWith('$')) {
      return claimUniqueName(`${netBase}_i`);
    }
    return fallbackBase ? claimUniqueName(fallbackBase) : null;
  };

  // Pass 1B: Register + Reset / Clock Enable Folding -> `RTL_REG_ASYNC` & `RTL_REG_SYNC`
  let consumedCounts = computeConsumedBits();
  let bitDriverCell = buildBitDriverMap();
  const cellsToDelete = new Set();

  const REG_CELL_RE = /^\$(dff|dffe|adff|adffe|sdff|sdffe|sdffce|dffsr|dffsre|aldff|aldffe)$/i;
  const ASYNC_REG_RE = /^\$(adff|adffe|dffsr|dffsre|aldff|aldffe)$/i;

  const findSingleFanoutMux = (targetBits) => {
    if (!targetBits || targetBits.length === 0) return null;
    if (!targetBits.every((b) => typeof b === 'number' && (consumedCounts.get(b) || 0) === 1 && !outputPortBitsMap.has(b))) {
      return null;
    }
    const firstDrv = bitDriverCell.get(targetBits[0]);
    if (!firstDrv || cellsToDelete.has(firstDrv.cellName) || firstDrv.cell.type !== '$mux') return null;
    for (let i = 1; i < targetBits.length; i++) {
      const d = bitDriverCell.get(targetBits[i]);
      if (!d || d.cellName !== firstDrv.cellName) return null;
    }
    const yBits = firstDrv.cell.connections.Y || [];
    if (!bitsEqual(yBits, targetBits)) return null;
    return firstDrv;
  };

  for (const [regName, regCell] of Object.entries(cells)) {
    if (cellsToDelete.has(regName) || !REG_CELL_RE.test(regCell.type)) continue;

    const isAsync = ASYNC_REG_RE.test(regCell.type);
    const clkBits = regCell.connections.CLK || regCell.connections.C || [];
    let dBits = [...(regCell.connections.D || [])];
    const qBits = [...(regCell.connections.Q || [])];
    if (clkBits.length === 0 || dBits.length === 0 || qBits.length === 0) continue;

    let enBits = regCell.connections.EN ? [...regCell.connections.EN] : null;
    let rstBits = regCell.connections.ARST
      ? [...regCell.connections.ARST]
      : (regCell.connections.CLR
        ? [...regCell.connections.CLR]
        : (regCell.connections.SRST ? [...regCell.connections.SRST] : null));
    let rstValue = regCell.parameters.ARST_VALUE !== undefined
      ? decodeYosysParam(regCell.parameters.ARST_VALUE).hex
      : (regCell.parameters.SRST_VALUE !== undefined ? decodeYosysParam(regCell.parameters.SRST_VALUE).hex : null);

    // Helper to fold a CE loopback mux (`A === Q` or `B === Q`)
    const tryFoldCeMux = () => {
      if (enBits) return false;
      const muxDrv = findSingleFanoutMux(dBits);
      if (!muxDrv || muxDrv.cellName === regName) return false;
      const mc = muxDrv.cell;
      const ma = mc.connections.A || [];
      const mb = mc.connections.B || [];
      const ms = mc.connections.S || [];
      if (ms.length !== 1) return false;
      if (bitsEqual(ma, qBits)) {
        enBits = [...ms];
        dBits = [...mb];
        cellsToDelete.add(muxDrv.cellName);
        return true;
      }
      if (bitsEqual(mb, qBits)) {
        enBits = [...ms];
        dBits = [...ma];
        cellsToDelete.add(muxDrv.cellName);
        return true;
      }
      return false;
    };

    // 1) Try CE loopback directly on D
    if (!tryFoldCeMux() && !rstBits) {
      // 2) Try Reset mux directly on D (one branch constant, not all-X), then inner CE loopback mux
      const muxDrv = findSingleFanoutMux(dBits);
      if (muxDrv && muxDrv.cellName !== regName) {
        const mc = muxDrv.cell;
        const ma = mc.connections.A || [];
        const mb = mc.connections.B || [];
        const ms = mc.connections.S || [];
        if (ms.length === 1 && ma.length === dBits.length && mb.length === dBits.length) {
          const aConst = ma.every((b) => isConstantBit(b)) && !ma.every((b) => String(b).toLowerCase() === 'x');
          const bConst = mb.every((b) => isConstantBit(b)) && !mb.every((b) => String(b).toLowerCase() === 'x');
          if (bConst && !aConst) {
            rstBits = [...ms];
            rstValue = formatConstantVector(mb);
            dBits = [...ma];
            cellsToDelete.add(muxDrv.cellName);
            tryFoldCeMux();
          } else if (aConst && !bConst) {
            rstBits = [...ms];
            rstValue = formatConstantVector(ma);
            dBits = [...mb];
            cellsToDelete.add(muxDrv.cellName);
            tryFoldCeMux();
          }
        }
      }
    }

    const rtlRegType = isAsync ? 'RTL_REG_ASYNC' : 'RTL_REG_SYNC';
    const rstPinName = isAsync ? 'CLR' : 'SR';
    const newConns = {
      C: [...clkBits],
      ...(rstBits ? { [rstPinName]: rstBits } : {}),
      ...(enBits ? { CE: enBits } : {}),
      D: dBits,
      Q: qBits
    };
    const newDirs = {
      C: 'input',
      ...(rstBits ? { [rstPinName]: 'input' } : {}),
      ...(enBits ? { CE: 'input' } : {}),
      D: 'input',
      Q: 'output'
    };

    const qBase = inferPinSignalName(qBits, bitInfo);
    const shortRegName = qBase && !qBase.startsWith('$')
      ? claimUniqueName(formatVivadoRegName(qBase, qBits.length))
      : claimUniqueName(qBits.length > 1 ? `reg[${qBits.length - 1}:0]` : 'reg');

    cells[regName] = {
      ...regCell,
      type: rtlRegType,
      parameters: {
        WIDTH: qBits.length,
        ...(rstValue !== null ? { INIT: rstValue } : {})
      },
      port_directions: newDirs,
      connections: newConns,
      _vivadoShortName: shortRegName
    };
  }

  for (const delName of cellsToDelete) {
    delete cells[delName];
  }
  cellsToDelete.clear();

  // Pass 1C: Fold `$pmux` & `$mux` + Compare Decoders (`$logic_not` / `$eq` / `$ne`) into `RTL_MUX`
  consumedCounts = computeConsumedBits();
  bitDriverCell = buildBitDriverMap();

  const parseConstBigInt = (bits) => {
    const binStr = [...bits].reverse().map((b) => String(b).toLowerCase()).join('');
    return /^[01]+$/.test(binStr) ? BigInt('0b' + binStr) : null;
  };

  const formatRtlMuxBranch = (branchBits, condLiteral, isDefault = false) => {
    const condStr = isDefault ? 'S=default' : `S=${condLiteral}`;
    if (branchBits.length > 1 && branchBits.every((b) => isConstantBit(b))) {
      const bigVal = parseConstBigInt(branchBits);
      const valStr = bigVal !== null
        ? `X"${bigVal.toString(16).toUpperCase()}"`
        : formatConstantVector(branchBits);
      const tieBit = bigVal === 0n ? '0' : '1';
      return {
        connBits: [tieBit],
        condLabel: `V=${valStr}, ${condStr}`,
        paramValue: formatConstantVector(branchBits)
      };
    }
    return {
      connBits: [...branchBits],
      condLabel: condStr,
      paramValue: null
    };
  };

  const decodeCompareDriver = (selBit, parentName) => {
    if (typeof selBit !== 'number') return null;
    if ((consumedCounts.get(selBit) || 0) !== 1 || outputPortBitsMap.has(selBit)) return null;
    const drv = bitDriverCell.get(selBit);
    if (!drv || drv.cellName === parentName || cellsToDelete.has(drv.cellName)) return null;
    const cmpCell = drv.cell;
    if (cmpCell.type === '$logic_not') {
      const candSig = cmpCell.connections.A || [];
      if (candSig.length > 0 && candSig.every((b) => typeof b === 'number')) {
        return {
          drvName: drv.cellName,
          op: '$eq',
          sigBits: [...candSig],
          condLiteral: formatConstantVector(new Array(candSig.length).fill('0')),
          sortVal: 0n
        };
      }
      return null;
    }
    if (cmpCell.type === '$eq' || cmpCell.type === '$ne') {
      const ca = cmpCell.connections.A || [];
      const cb = cmpCell.connections.B || [];
      let sigBits = null;
      let constBits = null;
      if (ca.length > 0 && cb.length > 0) {
        if (ca.every((b) => typeof b === 'number') && cb.every((b) => isConstantBit(b))) {
          sigBits = [...ca];
          constBits = [...cb];
        } else if (cb.every((b) => typeof b === 'number') && ca.every((b) => isConstantBit(b))) {
          sigBits = [...cb];
          constBits = [...ca];
        }
      }
      if (sigBits && constBits) {
        return {
          drvName: drv.cellName,
          op: cmpCell.type,
          sigBits,
          condLiteral: formatConstantVector(constBits),
          sortVal: parseConstBigInt(constBits)
        };
      }
    }
    return null;
  };

  // 1C-1: Multi-input `$pmux` -> single `RTL_MUX` (`I0..In-1`, `S[k:0]`)
  for (const [pmuxName, pmuxCell] of Object.entries(cells)) {
    if (pmuxCell.type !== '$pmux' || cellsToDelete.has(pmuxName)) continue;

    const sBits = pmuxCell.connections.S || [];
    const aBits = pmuxCell.connections.A || [];
    const bBits = pmuxCell.connections.B || [];
    const yBits = pmuxCell.connections.Y || [];
    const width = yBits.length;
    const nBranches = sBits.length;
    if (width === 0 || nBranches === 0 || aBits.length !== width || bBits.length !== nBranches * width) continue;

    const decoded = [];
    let commonSigBits = null;
    let valid = true;
    for (let j = 0; j < nBranches; j++) {
      const dec = decodeCompareDriver(sBits[j], pmuxName);
      if (!dec || dec.op !== '$eq') {
        valid = false;
        break;
      }
      if (!commonSigBits) {
        commonSigBits = dec.sigBits;
      } else if (!bitsEqual(commonSigBits, dec.sigBits)) {
        valid = false;
        break;
      }
      decoded.push({
        ...dec,
        branchBits: bBits.slice(j * width, (j + 1) * width)
      });
    }
    if (!valid || !commonSigBits) continue;

    decoded.sort((x, y) => {
      if (x.sortVal !== null && y.sortVal !== null) {
        return x.sortVal < y.sortVal ? -1 : (x.sortVal > y.sortVal ? 1 : 0);
      }
      return x.condLiteral.localeCompare(y.condLiteral);
    });

    const isDefaultAllX = aBits.every((b) => String(b).toLowerCase() === 'x');
    const uniqueSortVals = new Set(decoded.map((d) => (d.sortVal !== null ? d.sortVal.toString() : d.condLiteral)));
    const allCasesCovered = commonSigBits.length <= 16 && uniqueSortVals.size === (1 << commonSigBits.length);

    const branches = decoded.map((d) => ({
      bits: d.branchBits,
      condLiteral: d.condLiteral,
      isDefault: false
    }));
    if (!isDefaultAllX && !allCasesCovered) {
      branches.push({ bits: [...aBits], condLiteral: 'default', isDefault: true });
    }

    const newParams = {
      WIDTH: width,
      SELECT_WIDTH: commonSigBits.length,
      INPUTS: branches.length
    };
    const newDirs = { S: 'input', O: 'output' };
    const newConns = { S: commonSigBits, O: [...yBits] };
    const pinConditions = {};

    branches.forEach((br, idx) => {
      const pinName = `I${idx}`;
      const formatted = formatRtlMuxBranch(br.bits, br.condLiteral, br.isDefault);
      newDirs[pinName] = 'input';
      newConns[pinName] = formatted.connBits;
      pinConditions[pinName] = formatted.condLabel;
      newParams[`${pinName}_COND`] = formatted.condLabel;
      if (formatted.paramValue) newParams[`${pinName}_VALUE`] = formatted.paramValue;
    });

    const preferredShortName = deriveVivadoInstName(yBits, 'mux_i');
    cells[pmuxName] = {
      ...pmuxCell,
      type: 'RTL_MUX',
      parameters: newParams,
      port_directions: newDirs,
      connections: newConns,
      _rtlMuxMeta: { pinConditions, preferredShortName }
    };

    for (const d of decoded) {
      cellsToDelete.add(d.drvName);
    }
  }

  // 1C-2: 2-input `$mux` + Compare Decoder -> `RTL_MUX`
  for (const [muxName, muxCell] of Object.entries(cells)) {
    if (muxCell.type !== '$mux' || cellsToDelete.has(muxName)) continue;

    const sBits = muxCell.connections.S || [];
    const aBits = muxCell.connections.A || [];
    const bBits = muxCell.connections.B || [];
    const yBits = muxCell.connections.Y || [];
    if (sBits.length !== 1 || typeof sBits[0] !== 'number') continue;
    if (aBits.length === 0 || bBits.length === 0 || yBits.length === 0) continue;

    const dec = decodeCompareDriver(sBits[0], muxName);
    if (!dec) continue;

    const i0Raw = dec.op === '$ne' ? aBits : bBits;
    const i1Raw = dec.op === '$ne' ? bBits : aBits;
    const f0 = formatRtlMuxBranch(i0Raw, dec.condLiteral, false);
    const f1 = formatRtlMuxBranch(i1Raw, 'default', true);
    const preferredShortName = deriveVivadoInstName(yBits, 'mux_i');

    cells[muxName] = {
      ...muxCell,
      type: 'RTL_MUX',
      parameters: {
        WIDTH: yBits.length,
        SELECT_WIDTH: dec.sigBits.length,
        I0_COND: f0.condLabel,
        I1_COND: f1.condLabel
      },
      port_directions: {
        I0: 'input',
        I1: 'input',
        S: 'input',
        O: 'output'
      },
      connections: {
        I0: f0.connBits,
        I1: f1.connBits,
        S: dec.sigBits,
        O: [...yBits]
      },
      _rtlMuxMeta: {
        pinConditions: {
          I0: f0.condLabel,
          I1: f1.condLabel
        },
        preferredShortName
      }
    };

    cellsToDelete.add(dec.drvName);
  }

  for (const delName of cellsToDelete) {
    delete cells[delName];
  }

  // Pass 1D: Vivado RTL Arithmetic, Compare & Gate Operator Mapping + Clean Instance Naming
  const RTL_OP_MAP = {
    $add: 'RTL_ADD',
    $sub: 'RTL_SUB',
    $eq: 'RTL_EQ',
    $ne: 'RTL_NEQ',
    $lt: 'RTL_LT',
    $le: 'RTL_LE',
    $gt: 'RTL_GT',
    $ge: 'RTL_GE',
    $logic_not: 'RTL_INV',
    $not: 'RTL_INV',
    $and: 'RTL_AND',
    $logic_and: 'RTL_AND',
    $reduce_and: 'RTL_AND',
    $or: 'RTL_OR',
    $logic_or: 'RTL_OR',
    $reduce_or: 'RTL_OR',
    $reduce_bool: 'RTL_OR',
    $xor: 'RTL_XOR',
    $reduce_xor: 'RTL_XOR'
  };

  for (const [cName, cell] of Object.entries(cells)) {
    if (cell.type === '$mux') {
      const aBits = cell.connections?.A || [];
      const bBits = cell.connections?.B || [];
      const sBits = cell.connections?.S || [];
      const yBits = cell.connections?.Y || [];
      if (aBits.length > 0 && bBits.length > 0 && sBits.length === 1 && yBits.length > 0) {
        const f0 = formatRtlMuxBranch(bBits, "1'b1", false);
        const f1 = formatRtlMuxBranch(aBits, 'default', true);
        cell.type = 'RTL_MUX';
        cell.parameters = {
          WIDTH: yBits.length,
          SELECT_WIDTH: 1,
          I0_COND: f0.condLabel,
          I1_COND: f1.condLabel
        };
        cell.port_directions = { I0: 'input', I1: 'input', S: 'input', O: 'output' };
        cell.connections = { I0: f0.connBits, I1: f1.connBits, S: [...sBits], O: [...yBits] };
        cell._rtlMuxMeta = {
          pinConditions: { I0: f0.condLabel, I1: f1.condLabel },
          preferredShortName: deriveVivadoInstName(yBits, 'mux_i')
        };
      }
    }
    const mappedType = RTL_OP_MAP[cell.type];
    if (mappedType) {
      cell.type = mappedType;
    }
    if (!cell._vivadoShortName && !cell._rtlMuxMeta?.preferredShortName && String(cName).replace(/^\\/, '').startsWith('$')) {
      const outBits = cell.connections?.Y || cell.connections?.O || cell.connections?.Q || [];
      const fallbackBase = cell.type.replace(/^(\$+|RTL_)/, '').toLowerCase() + '_i';
      cell._vivadoShortName = deriveVivadoInstName(outBits, fallbackBase);
    }
  }

  return cells;
}

/**
 * Builds the logical schematic graph (nodes, pins, bundled multi-bit & bit-slice edges,
 * and logical net metadata) from a Yosys `write_json` object.
 */
export function buildSchematicGraph(
  yosysJson,
  {
    mode = 'rtl',
    topModule = '',
    placementsByName = null,
    expandedInstPaths = null,
    _instPrefix = '',
    _visitedModules = null
  } = {}
) {
  const parsed = typeof yosysJson === 'string' ? JSON.parse(yosysJson) : yosysJson;
  const target = selectTargetModule(parsed, topModule);
  if (!target) {
    return {
      topModule: topModule || '',
      cleanTopModule: parseYosysModuleType(topModule || '').baseName,
      mode,
      nodes: [],
      nodeById: new Map(),
      edges: [],
      netsById: new Map(),
      _isInnerGraph: Boolean(_instPrefix),
      _instPrefix: _instPrefix || '',
      stats: { cells: 0, nets: 0, ports: 0 }
    };
  }

  const expandedSet = expandedInstPaths instanceof Set
    ? expandedInstPaths
    : new Set(Array.isArray(expandedInstPaths) ? expandedInstPaths : []);
  const visitedSet = _visitedModules instanceof Set
    ? _visitedModules
    : new Set(_visitedModules ? [_visitedModules] : []);
  const isInnerGraph = Boolean(_instPrefix);
  const idPrefix = isInnerGraph ? `${_instPrefix}::` : '';

  const modName = target.name;
  const mod = target.mod;
  const rawPorts = mod.ports || {};
  const rawCells = mod.cells || {};
  const rawNetnames = mod.netnames || {};

  // 1. Index user-visible bit names & bus memberships from module ports + netnames
  const bitInfo = new Map(); // bitId (number) -> { baseName, bitIndex, fullBitName, priority }

  const registerNamedBits = (signalName, entry, basePriority) => {
    const cleanName = String(signalName || '').replace(/^\\/, '');
    if (!cleanName || cleanName.startsWith('$')) return;
    const bits = Array.isArray(entry?.bits) ? entry.bits : [];
    const offset = Number(entry?.offset || 0);
    const upto = Number(entry?.upto || 0) === 1;
    bits.forEach((b, i) => {
      if (typeof b !== 'number') return;
      const bitIndex = upto ? (offset + bits.length - 1 - i) : (offset + i);
      const fullBitName = bits.length > 1 ? `${cleanName}[${bitIndex}]` : cleanName;
      const prev = bitInfo.get(b);
      if (!prev || basePriority > prev.priority) {
        bitInfo.set(b, {
          baseName: cleanName,
          bitIndex,
          busWidth: bits.length,
          fullBitName,
          priority: basePriority
        });
      }
    });
  };

  for (const [netName, netObj] of Object.entries(rawNetnames)) {
    if (!netObj.hide_name) {
      registerNamedBits(netName, netObj, 1);
    }
  }
  for (const [portName, portObj] of Object.entries(rawPorts)) {
    registerNamedBits(portName, portObj, 2);
  }

/**
 * Normalizes Artix-7 Synthesized/Implemented (`xc7` / `impl`) netlists to match
 * AMD Vivado 2025.2 Desktop's exact cell topology & instance naming:
 *  1. Prunes dangling / unloaded IBUF cells whose output bit drives nothing
 *     (matching Vivado `[Synth 8-7129] Port ... is either unconnected or has no load`).
 *  2. Assigns clean Vivado-style instance names (`In_IBUF[0]_inst`, `Out_OBUF_inst`,
 *     `Out_OBUF_inst_i_1`) instead of raw Yosys `$iopadmap$` / `$auto$` strings.
 */
function normalizeXc7ModuleForVivado(rawPorts, rawCells, bitInfo) {
  const consumedBits = new Set();

  // Bits consumed by top-level output/inout ports
  for (const portObj of Object.values(rawPorts || {})) {
    const dir = portObj.direction || 'input';
    if (dir === 'output' || dir === 'inout') {
      for (const b of (portObj.bits || [])) {
        if (typeof b === 'number') consumedBits.add(b);
      }
    }
  }

  // Bits consumed by inputs of all non-IBUF cells
  for (const cellObj of Object.values(rawCells || {})) {
    const ctype = String(cellObj.type || '').replace(/^\\/, '');
    if (ctype === 'IBUF' || ctype === 'IBUFDS') continue;
    const dirs = cellObj.port_directions || {};
    const conns = cellObj.connections || {};
    for (const [pName, bits] of Object.entries(conns)) {
      const dir = dirs[pName] || inferPinDirection(ctype, pName);
      if (dir === 'input' || dir === 'inout') {
        for (const b of (Array.isArray(bits) ? bits : [])) {
          if (typeof b === 'number') consumedBits.add(b);
        }
      }
    }
  }

  // Map top-level port bit -> { portName, bitIndex, width, direction }
  const portBitLookup = new Map();
  for (const [portName, portObj] of Object.entries(rawPorts || {})) {
    const bits = Array.isArray(portObj.bits) ? portObj.bits : [];
    const width = bits.length || 1;
    const offset = Number(portObj.offset || 0);
    const upto = Number(portObj.upto || 0) === 1;
    const msb = offset + width - 1;
    bits.forEach((b, idx) => {
      if (typeof b === 'number') {
        const bitIdx = upto ? (msb - idx) : (offset + idx);
        portBitLookup.set(b, {
          portName,
          bitIdx,
          width,
          direction: portObj.direction || 'input',
        });
      }
    });
  }

  // First pass: prune unloaded IBUFs & compute clean IBUF/OBUF names
  const keptCells = {};
  const obufInputBitToName = new Map();
  for (const [cellName, cellObj] of Object.entries(rawCells || {})) {
    const ctype = String(cellObj.type || '').replace(/^\\/, '');
    const conns = cellObj.connections || {};

    if (ctype === 'IBUF' || ctype === 'IBUFDS') {
      const outBits = Array.isArray(conns.O) ? conns.O : [];
      const hasLoad = outBits.some((b) => typeof b === 'number' && consumedBits.has(b));
      if (!hasLoad) {
        // Pruned — exact parity with Vivado removing unloaded input buffers!
        continue;
      }
      const inBit = Array.isArray(conns.I) ? conns.I[0] : null;
      const pInfo = typeof inBit === 'number' ? portBitLookup.get(inBit) : null;
      const cleanName = pInfo
        ? (pInfo.width > 1 ? `${pInfo.portName}_IBUF[${pInfo.bitIdx}]_inst` : `${pInfo.portName}_IBUF_inst`)
        : null;
      keptCells[cellName] = cleanName
        ? { ...cellObj, _vivadoShortName: cleanName }
        : { ...cellObj };
      continue;
    }

    if (ctype === 'OBUF' || ctype === 'OBUFT' || ctype === 'OBUFDS') {
      const outBit = Array.isArray(conns.O) ? conns.O[0] : null;
      const inBit = Array.isArray(conns.I) ? conns.I[0] : null;
      const pInfo = typeof outBit === 'number' ? portBitLookup.get(outBit) : null;
      const cleanName = pInfo
        ? (pInfo.width > 1 ? `${pInfo.portName}_OBUF[${pInfo.bitIdx}]_inst` : `${pInfo.portName}_OBUF_inst`)
        : null;
      if (cleanName && typeof inBit === 'number') {
        obufInputBitToName.set(inBit, cleanName);
      }
      keptCells[cellName] = cleanName
        ? { ...cellObj, _vivadoShortName: cleanName }
        : { ...cellObj };
      continue;
    }

    keptCells[cellName] = { ...cellObj };
  }

  // Second pass: give LUTs directly feeding an OBUF clean Vivado names (`Out_OBUF_inst_i_1`)
  const obufDriverCounter = new Map();
  for (const [cellName, cellObj] of Object.entries(keptCells)) {
    const ctype = String(cellObj.type || '').replace(/^\\/, '');
    if (/^LUT[1-6]$/.test(ctype) && !cellObj._vivadoShortName) {
      const outBits = Array.isArray(cellObj.connections?.O) ? cellObj.connections.O : [];
      const obufName = outBits.length === 1 && typeof outBits[0] === 'number'
        ? obufInputBitToName.get(outBits[0])
        : null;
      if (obufName) {
        const idx = (obufDriverCounter.get(obufName) || 0) + 1;
        obufDriverCounter.set(obufName, idx);
        cellObj._vivadoShortName = `${obufName}_i_${idx}`;
      }
    }
  }

  return keptCells;
}

  // Apply Vivado-style RTL graph normalization in Elaborated RTL mode (`mode === 'rtl'`),
  // and Vivado-style unloaded-IBUF pruning + clean naming in Artix-7 (`xc7` / `impl`) mode.
  const effectiveCells = mode === 'rtl'
    ? normalizeRtlModuleForVivado(rawPorts, rawCells, bitInfo)
    : normalizeXc7ModuleForVivado(rawPorts, rawCells, bitInfo);

  const nodes = [];
  const nodeById = new Map();
  // bitDrivers: bitId (number) -> Array<{ nodeId, pinId, pinBitOffset, pinTotalBits, baseSignal }>
  const bitDrivers = new Map();
  // bitConsumers: bitId (number) -> Array<{ nodeId, pinId, pinBitOffset }>
  const bitConsumers = new Map();

  const addBitDriver = (bit, ref) => {
    if (typeof bit !== 'number') return;
    if (!bitDrivers.has(bit)) bitDrivers.set(bit, []);
    bitDrivers.get(bit).push(ref);
  };
  const addBitConsumer = (bit, ref) => {
    if (typeof bit !== 'number') return;
    if (!bitConsumers.has(bit)) bitConsumers.set(bit, []);
    bitConsumers.get(bit).push(ref);
  };

  // Pre-scan cells to see which bits are driven by internal cell outputs (helps resolve `inout` top ports)
  const cellDrivenBits = new Set();
  for (const cell of Object.values(effectiveCells)) {
    const dirs = cell.port_directions || {};
    const conns = cell.connections || {};
    for (const [pName, bits] of Object.entries(conns)) {
      const dir = dirs[pName] || inferPinDirection(cell.type, pName);
      if (dir === 'output' || dir === 'inout') {
        for (const b of bits) {
          if (typeof b === 'number') cellDrivenBits.add(b);
        }
      }
    }
  }

  // 2. Create Top-Level Port Nodes
  let portCount = 0;
  for (const [portName, portObj] of Object.entries(rawPorts)) {
    portCount++;
    const bits = Array.isArray(portObj.bits) ? portObj.bits : [];
    const width = bits.length || 1;
    const offset = Number(portObj.offset || 0);
    const upto = Number(portObj.upto || 0) === 1;
    const lsb = offset;
    const msb = offset + width - 1;
    const rangeStr = width > 1 ? (upto ? `[${lsb}:${msb}]` : `[${msb}:${lsb}]`) : '';
    const displayLabel = `${portName}${rangeStr}`;
    const direction = portObj.direction || 'input';
    const nodeId = `${idPrefix}port:${portName}`;

    const pins = [];
    if (direction === 'input') {
      const pinId = `${nodeId}:OUT`;
      pins.push({
        id: pinId,
        name: portName,
        displayLabel: portName,
        direction: 'output',
        side: 'EAST',
        bits,
        offset,
        upto
      });
      bits.forEach((b, idx) => {
        const bitIdx = upto ? (msb - idx) : (lsb + idx);
        addBitDriver(b, {
          nodeId,
          pinId,
          pinBitOffset: idx,
          logicalBitIndex: bitIdx,
          pinTotalBits: width,
          baseSignal: portName
        });
      });
    } else if (direction === 'output') {
      const pinId = `${nodeId}:IN`;
      pins.push({
        id: pinId,
        name: portName,
        displayLabel: portName,
        direction: 'input',
        side: 'WEST',
        bits,
        offset,
        upto
      });
      bits.forEach((b, idx) => {
        addBitConsumer(b, { nodeId, pinId, pinBitOffset: idx });
      });
    } else {
      // inout port
      const anyCellDrives = bits.some((b) => typeof b === 'number' && cellDrivenBits.has(b));
      if (anyCellDrives) {
        const pinId = `${nodeId}:IN`;
        pins.push({
          id: pinId,
          name: portName,
          displayLabel: portName,
          direction: 'input',
          side: 'WEST',
          bits,
          offset,
          upto
        });
        bits.forEach((b, idx) => addBitConsumer(b, { nodeId, pinId, pinBitOffset: idx }));
      } else {
        const pinId = `${nodeId}:OUT`;
        pins.push({
          id: pinId,
          name: portName,
          displayLabel: portName,
          direction: 'output',
          side: 'EAST',
          bits,
          offset,
          upto
        });
        bits.forEach((b, idx) => {
          const bitIdx = upto ? (msb - idx) : (lsb + idx);
          addBitDriver(b, {
            nodeId,
            pinId,
            pinBitOffset: idx,
            logicalBitIndex: bitIdx,
            pinTotalBits: width,
            baseSignal: portName
          });
        });
      }
    }

    const parsedPortSrc = parseYosysSrc(portObj.attributes?.src);
    const portNode = {
      id: nodeId,
      kind: 'port',
      name: portName,
      shortName: portName,
      displayLabel,
      direction,
      busWidth: width,
      rangeStr,
      type: `${direction.toUpperCase()}_PORT`,
      isInnerPort: isInnerGraph,
      parentInstPath: _instPrefix || '',
      srcFile: parsedPortSrc.srcFile,
      srcLine: parsedPortSrc.srcLine,
      parameters: {
        DIRECTION: direction,
        WIDTH: width,
        ...(rangeStr ? { RANGE: rangeStr } : {})
      },
      attributes: portObj.attributes || {},
      meta: { family: `port_${direction}`, badge: direction.toUpperCase() },
      pins
    };
    layoutNodeGeometry(portNode);
    nodes.push(portNode);
    nodeById.set(nodeId, portNode);
  }

  // 3. Create Cell Nodes
  let cellIndex = 0;
  for (const [cellName, cellObj] of Object.entries(effectiveCells)) {
    cellIndex++;
    const cellType = cellObj.type || 'CELL';
    const params = cellObj.parameters || {};
    const dirs = cellObj.port_directions || {};
    const conns = cellObj.connections || {};
    const parsedType = parseYosysModuleType(cellType);
    const subModKey = parsed?.modules?.[cellType]
      ? cellType
      : (parsed?.modules?.[String(cellType).replace(/^\\/, '')] ? String(cellType).replace(/^\\/, '') : null);
    const targetSubMod = subModKey ? parsed.modules[subModKey] : null;
    const isExpandableSubmodule = Boolean(
      targetSubMod &&
      subModKey !== modName &&
      !isBlackboxYosysModule(targetSubMod) &&
      (Object.keys(targetSubMod.cells || {}).length > 0 || Object.keys(targetSubMod.ports || {}).length > 0)
    );
    const meta = classifyCellType(cellType, params, { isExpandableSubmodule });
    if (isExpandableSubmodule) {
      meta.isExpandableSubmodule = true;
    }
    const rtlMuxMeta = cellObj._rtlMuxMeta || null;
    const nodeId = `${idPrefix}cell:${cellIndex}:${cellName}`;
    const cleanCellName = String(cellName).replace(/^\\/, '');
    const shortName = rtlMuxMeta?.preferredShortName || cellObj._vivadoShortName || formatDisplayCellName(cellName, cellIndex);
    const instPath = _instPrefix ? `${_instPrefix}/${shortName || cleanCellName}` : (shortName || cleanCellName);

    const pins = [];
    for (const [pinName, rawBits] of Object.entries(conns)) {
      const bits = Array.isArray(rawBits) ? rawBits : [];
      if (bits.length === 0) continue;
      const dir = dirs[pinName] || inferPinDirection(cellType, pinName);
      const side = dir === 'output'
        ? 'EAST'
        : (meta.family === 'mux' && pinName === 'S'
          ? 'SOUTH'
          : (meta.family === 'reg_rtl' && pinName === 'CLR' ? 'NORTH' : 'WEST'));
      const pinId = `${nodeId}:pin:${pinName}`;
      const isClock = /^(C|CLK|G|CLKA|CLKB|CLKARDCLK|CLKBWRCLK)$/i.test(pinName);
      const rangeSuffix = bits.length > 1 ? `[${bits.length - 1}:0]` : '';

      pins.push({
        id: pinId,
        name: pinName,
        displayLabel: `${pinName}${rangeSuffix}`,
        direction: dir,
        side,
        isClock,
        conditionLabel: rtlMuxMeta?.pinConditions?.[pinName] || '',
        bits,
        offset: 0,
        upto: false
      });

      if (dir === 'output' || dir === 'inout') {
        // Infer signal base name if all output bits belong to one named bus
        const namedBase = inferPinSignalName(bits, bitInfo);
        bits.forEach((b, idx) => {
          addBitDriver(b, {
            nodeId,
            pinId,
            pinBitOffset: idx,
            logicalBitIndex: idx,
            pinTotalBits: bits.length,
            baseSignal: namedBase || `${shortName}.${pinName}`
          });
        });
      }
      if (dir === 'input' || dir === 'inout') {
        bits.forEach((b, idx) => {
          addBitConsumer(b, { nodeId, pinId, pinBitOffset: idx });
        });
      }
    }

    // Decoded human-readable parameters for Vivado Properties inspector
    const decodedParameters = { ...(parsedType.decodedParams || {}) };
    for (const [pk, pv] of Object.entries(params)) {
      if (meta.lutInfo && (pk === 'INIT' || pk === 'LUT')) {
        decodedParameters[pk] = meta.lutInfo.initLiteral;
      } else {
        const dec = decodeYosysParam(pv);
        decodedParameters[pk] = dec.isNumeric
          ? (dec.bitWidth <= 16 ? `${Number(dec.bigInt)} (${dec.bitWidth}'h${dec.hex})` : `${dec.bitWidth}'h${dec.hex}`)
          : dec.raw;
      }
    }

    const parsedCellSrc = parseYosysSrc(cellObj.attributes?.src);

    // Two-Stage In-Place Recursive Submodule Expansion (with cycle guard)
    const nextVisited = new Set(visitedSet);
    nextVisited.add(modName);
    let isExpandedContainer = false;
    let innerGraph = null;
    if (isExpandableSubmodule && expandedSet.has(instPath) && subModKey && !nextVisited.has(subModKey)) {
      innerGraph = buildSchematicGraph(parsed, {
        mode,
        topModule: subModKey,
        placementsByName,
        expandedInstPaths: expandedSet,
        _instPrefix: instPath,
        _visitedModules: nextVisited
      });
      if (innerGraph && innerGraph.nodes.length > 0) {
        isExpandedContainer = true;
      }
    }

    const cellNode = {
      id: nodeId,
      kind: 'cell',
      name: cleanCellName,
      rawName: cellName,
      shortName,
      instPath,
      parentInstPath: _instPrefix || '',
      displayLabel: meta.badge,
      type: cellType,
      cleanType: parsedType.baseName,
      paramsSummary: parsedType.paramsSummary,
      isParamod: parsedType.isParamod,
      srcFile: parsedCellSrc.srcFile,
      srcLine: parsedCellSrc.srcLine,
      isExpandableSubmodule,
      isExpandedContainer,
      innerGraph,
      parameters: decodedParameters,
      rawParameters: params,
      attributes: cellObj.attributes || {},
      lutInfo: meta.lutInfo || null,
      meta,
      pins
    };
    layoutNodeGeometry(cellNode);
    nodes.push(cellNode);
    nodeById.set(nodeId, cellNode);
  }

  // 4. Build Bundled Multi-Bit / Bit-Slice Edges & Local Constant Tie-Offs
  const edges = [];
  const netsById = new Map();
  let constIndex = 0;
  let edgeIndex = 0;

  // Helper to ensure logical net record exists
  const ensureLogicalNet = (netId, defaultInfo) => {
    if (!netsById.has(netId)) {
      netsById.set(netId, {
        id: netId,
        name: defaultInfo.name,
        bits: new Set(),
        driverLabel: defaultInfo.driverLabel || '',
        loads: [],
        edgeIds: []
      });
    }
    return netsById.get(netId);
  };

  // Helper to create a constant driver node (in RTL mode, 1'b1 -> VCC and 1'b0 -> GND symbols)
  const createConstDriverNode = (constBits) => {
    const constLiteral = formatConstantVector(constBits);
    const cId = `${idPrefix}const:${++constIndex}`;
    const cPinId = `${cId}:OUT`;
    const isRtlPower = mode === 'rtl' && constBits.length === 1 && (constBits[0] === '1' || constBits[0] === '0');

    let constNode;
    if (isRtlPower) {
      const isVcc = constBits[0] === '1';
      const symLabel = isVcc ? 'VCC' : 'GND';
      const cat = isVcc ? 'vcc' : 'gnd';
      constNode = {
        id: cId,
        kind: 'const',
        category: cat,
        parentInstPath: _instPrefix || '',
        name: symLabel,
        shortName: symLabel,
        displayLabel: symLabel,
        constValue: String(constBits[0]),
        type: symLabel,
        parameters: { VALUE: constLiteral, WIDTH: 1 },
        attributes: {},
        meta: { family: cat, badge: symLabel },
        pins: [{ id: cPinId, name: 'Y', displayLabel: '', direction: 'output', side: 'EAST', bits: [...constBits] }]
      };
    } else {
      constNode = {
        id: cId,
        kind: 'const',
        category: 'const',
        parentInstPath: _instPrefix || '',
        name: constLiteral,
        shortName: constLiteral,
        displayLabel: constLiteral,
        constValue: constBits.length === 1 ? String(constBits[0]) : 'bus',
        type: 'CONSTANT',
        parameters: { VALUE: constLiteral, WIDTH: constBits.length },
        attributes: {},
        meta: { family: 'const', badge: constLiteral },
        pins: [{ id: cPinId, name: 'Y', displayLabel: '', direction: 'output', side: 'EAST', bits: [...constBits] }]
      };
    }
    layoutNodeGeometry(constNode);
    nodes.push(constNode);
    nodeById.set(cId, constNode);
    return { cId, cPinId, constNode, constLiteral };
  };

  // Snapshot original consumer nodes (ports & cells) before adding local const driver nodes
  const consumerNodes = [...nodes];

  for (const dstNode of consumerNodes) {
    for (const dstPin of dstNode.pins) {
      if (dstPin.direction !== 'input' && !(dstNode.kind === 'port' && dstPin.side === 'WEST')) {
        if (!(dstNode.kind === 'cell' && dstPin.direction === 'inout')) continue;
      }

      const bits = dstPin.bits;
      if (!bits || bits.length === 0) continue;

      let condAssigned = false;
      const takePinCondition = () => {
        if (!dstPin.conditionLabel || condAssigned) return '';
        condAssigned = true;
        return dstPin.conditionLabel;
      };

      // 4a. Check constant bits on this input pin -> group contiguous constant runs into compact local tie-off tag
      const allConst = bits.every((b) => isConstantBit(b));
      if (allConst) {
        const { cId, cPinId, constNode, constLiteral } = createConstDriverNode(bits);

        const netId = `net:const:${cId}`;
        const netLabel = constNode.category === 'vcc' || constNode.category === 'gnd'
          ? constNode.displayLabel
          : `<${constLiteral}>`;
        const netRec = ensureLogicalNet(netId, {
          name: netLabel,
          driverLabel: constNode.displayLabel
        });
        netRec.loads.push(`${dstNode.shortName}.${dstPin.name}`);

        const eid = `${idPrefix}e:${++edgeIndex}`;
        netRec.edgeIds.push(eid);
        edges.push({
          id: eid,
          netId,
          netName: netLabel,
          sourceNodeId: cId,
          sourcePinId: cPinId,
          targetNodeId: dstNode.id,
          targetPinId: dstPin.id,
          width: bits.length,
          isBus: bits.length > 1,
          isConst: true,
          sliceLabel: '',
          conditionLabel: takePinCondition()
        });
        continue;
      }

      // Mixed constant + dynamic bits on the same multi-bit input pin (e.g. zero-padded concatenation `{4'b0, sw[3:0]}`)
      let runStart = -1;
      let runBits = [];
      const flushConstRun = (endIdx) => {
        if (runBits.length === 0) return;
        const { cId, cPinId, constNode, constLiteral } = createConstDriverNode(runBits);

        const dstRange = formatBitRange(endIdx, runStart);
        const netId = `net:const:${cId}`;
        const netLabel = constNode.category === 'vcc' || constNode.category === 'gnd'
          ? constNode.displayLabel
          : `<${constLiteral}>`;
        const netRec = ensureLogicalNet(netId, { name: netLabel, driverLabel: constNode.displayLabel });
        netRec.loads.push(`${dstNode.shortName}.${dstPin.name}${dstRange}`);

        const eid = `${idPrefix}e:${++edgeIndex}`;
        netRec.edgeIds.push(eid);
        edges.push({
          id: eid,
          netId,
          netName: netLabel,
          sourceNodeId: cId,
          sourcePinId: cPinId,
          targetNodeId: dstNode.id,
          targetPinId: dstPin.id,
          width: runBits.length,
          isBus: runBits.length > 1,
          isConst: true,
          sliceLabel: dstRange,
          conditionLabel: ''
        });
        runStart = -1;
        runBits = [];
      };

      for (let i = 0; i < bits.length; i++) {
        if (isConstantBit(bits[i])) {
          if (runStart < 0) runStart = i;
          runBits.push(bits[i]);
        } else {
          flushConstRun(i - 1);
        }
      }
      flushConstRun(bits.length - 1);

      // 4b. Group dynamic signal bits by driver pin `(drv.nodeId, drv.pinId)`
      // so multi-bit buses and bit-slices become ONE clean edge per `(driverPin, consumerPin)`!
      const groupedByDriverPin = new Map();
      bits.forEach((b, dstIdx) => {
        if (typeof b !== 'number') return;
        const drivers = bitDrivers.get(b) || [];
        for (const drv of drivers) {
          if (drv.nodeId === dstNode.id && drv.pinId === dstPin.id) continue; // skip self-pin echo
          const key = `${drv.nodeId}|${drv.pinId}`;
          if (!groupedByDriverPin.has(key)) {
            groupedByDriverPin.set(key, {
              drv,
              pairs: [] // { bitId, srcLogicalBit, dstBit }
            });
          }
          groupedByDriverPin.get(key).pairs.push({
            bitId: b,
            srcLogicalBit: drv.logicalBitIndex,
            dstBit: dstIdx
          });
        }
      });

      for (const group of groupedByDriverPin.values()) {
        const { drv, pairs } = group;
        const sharedWidth = pairs.length;
        const srcIndices = pairs.map((p) => p.srcLogicalBit);
        const minSrc = Math.min(...srcIndices);
        const maxSrc = Math.max(...srcIndices);
        const isContiguousSlice = (maxSrc - minSrc + 1 === sharedWidth);

        // Determine logical net ID & human-readable net name
        const namedSignal = resolveGroupSignalName(pairs, bitInfo, drv);
        // Note: all slices tapping off the same multi-bit driver trunk share the driver trunk's
        // logical net when tapping the full bus, OR share exact bit-set net ID when highlighting!
        // Sharing driver-pin trunk ID (`net:drv:${drv.pinId}`) when driver is a bus means T-junctions
        // where `[3:0]` and `[7:4]` branch off `sw[15:0]` get true T-junction dots AND clicking the
        // trunk highlights the bus tree! And for 1-bit drivers, `drv.pinId` is that exact 1-bit net!
        const netId = `net:drv:${drv.pinId}`;
        const srcNode = nodeById.get(drv.nodeId);
        const driverLabel = srcNode?.kind === 'port'
          ? srcNode.displayLabel
          : `${srcNode?.shortName || drv.nodeId}`;

        const netRec = ensureLogicalNet(netId, {
          name: namedSignal.trunkName,
          driverLabel
        });
        pairs.forEach((p) => netRec.bits.add(p.bitId));
        netRec.loads.push(
          dstNode.kind === 'port'
            ? dstNode.displayLabel
            : `${dstNode.shortName}.${dstPin.name}`
        );

        // Compute crisp bit-slice / bus width annotation for this edge
        let sliceLabel = '';
        const isPartialOfDriver = sharedWidth < drv.pinTotalBits;
        const isPartialOfDest = sharedWidth < bits.length;

        if (isPartialOfDriver) {
          sliceLabel = isContiguousSlice
            ? formatBitRange(maxSrc, minSrc)
            : `[${srcIndices.slice(0, 3).join(',')}${srcIndices.length > 3 ? '..' : ''}]`;
        } else if (sharedWidth > 1) {
          sliceLabel = isContiguousSlice ? formatBitRange(maxSrc, minSrc) : `[${sharedWidth}b]`;
        } else if (isPartialOfDest) {
          sliceLabel = `[${pairs[0].dstBit}]`;
        }

        const eid = `${idPrefix}e:${++edgeIndex}`;
        netRec.edgeIds.push(eid);
        edges.push({
          id: eid,
          netId,
          netName: namedSignal.edgeName,
          trunkName: namedSignal.trunkName,
          sourceNodeId: drv.nodeId,
          sourcePinId: drv.pinId,
          targetNodeId: dstNode.id,
          targetPinId: dstPin.id,
          width: sharedWidth,
          isBus: sharedWidth > 1,
          isConst: false,
          sliceLabel,
          conditionLabel: takePinCondition(),
          bitIds: pairs.map((p) => p.bitId)
        });
      }
    }
  }

  // Populate human-readable connection summaries & fanin/fanout/logic-level stats on each node
  const inEdgesByNode = new Map();
  const outEdgesByNode = new Map();
  for (const edge of edges) {
    if (!inEdgesByNode.has(edge.targetNodeId)) inEdgesByNode.set(edge.targetNodeId, []);
    inEdgesByNode.get(edge.targetNodeId).push(edge);
    if (!outEdgesByNode.has(edge.sourceNodeId)) outEdgesByNode.set(edge.sourceNodeId, []);
    outEdgesByNode.get(edge.sourceNodeId).push(edge);
  }

  // Compute approximate combinational logic level per node (BFS from ports / sequential cells)
  const logicLevelByNode = new Map();
  const isSeqNode = (n) => {
    const f = n?.meta?.family;
    return f === 'fd_xc7' || f === 'dff_rtl' || f === 'reg_rtl' || f === 'bram';
  };
  const levelQueue = [];
  for (const node of nodes) {
    if (node.kind === 'port' || node.kind === 'const' || isSeqNode(node)) {
      logicLevelByNode.set(node.id, 0);
      levelQueue.push(node.id);
    }
  }
  let qHead = 0;
  const maxBfsSteps = Math.max(100, nodes.length * 6);
  while (qHead < levelQueue.length && qHead < maxBfsSteps) {
    const curId = levelQueue[qHead++];
    const curLvl = logicLevelByNode.get(curId) || 0;
    for (const e of outEdgesByNode.get(curId) || []) {
      const dst = nodeById.get(e.targetNodeId);
      if (!dst || dst.kind === 'port' || isSeqNode(dst)) continue;
      const nextLvl = curLvl + 1;
      const prevLvl = logicLevelByNode.get(dst.id);
      if (prevLvl === undefined || (nextLvl > prevLvl && nextLvl <= 64)) {
        logicLevelByNode.set(dst.id, nextLvl);
        levelQueue.push(dst.id);
      }
    }
  }

  for (const node of nodes) {
    const connMap = {};
    for (const pin of node.pins) {
      connMap[pin.name] = summarizePinConnection(pin.bits, bitInfo);
    }
    node.connections = connMap;

    const inList = (inEdgesByNode.get(node.id) || []).filter((e) => !e.isConst);
    const outList = outEdgesByNode.get(node.id) || [];
    const logicLevel = logicLevelByNode.get(node.id) ?? 0;
    const estDelayNs = node.kind === 'cell'
      ? Number((node.meta?.family === 'lut' ? 0.124 : node.meta?.family === 'carry4' ? 0.114 : node.meta?.family === 'fd_xc7' ? 0.456 : node.meta?.family === 'buf_io' ? 0.92 : 0.18).toFixed(3))
      : null;

    node.stats = {
      fanin: inList.length,
      fanout: outList.length,
      logicLevel,
      estimatedDelayNs: estDelayNs
    };

    if (placementsByName && typeof placementsByName === 'object') {
      const p = placementsByName[node.rawName] || placementsByName[node.name] || placementsByName[node.shortName] || null;
      if (p) {
        node.meta = { ...(node.meta || {}), loc: p.loc, bel: p.bel, clockRegion: p.clockRegion, pin: p.pin };
        node.stats.loc = p.loc || null;
        node.stats.bel = p.bel || null;
        node.stats.clockRegion = p.clockRegion || null;
        node.stats.pin = p.pin || null;
      }
    }
  }

  // Count distinct non-constant logical nets
  let realNetCount = 0;
  for (const n of netsById.values()) {
    if (!n.id.startsWith('net:const:')) realNetCount++;
  }
  if (realNetCount === 0 && Object.keys(rawNetnames).length > 0) {
    realNetCount = Object.values(rawNetnames).filter((n) => !n.hide_name).length;
  }

  return {
    topModule: modName,
    cleanTopModule: parseYosysModuleType(modName).baseName,
    mode,
    nodes,
    nodeById,
    edges,
    netsById,
    _isInnerGraph: isInnerGraph,
    _instPrefix: _instPrefix || '',
    stats: {
      cells: cellIndex,
      nets: realNetCount,
      ports: portCount
    }
  };
}

function inferPinDirection(cellType, pinName) {
  const p = String(pinName).toUpperCase();
  if (/^(Y|O|Q|CO|LO|CASC_OUT|DOPADOP|DOPBDOP|DOADO|DOBDO|P|PCOUT|ACOUT|BCOUT|CARRYOUT|CARRYCASCOUT)$/.test(p)) {
    return 'output';
  }
  if (/^O\d+$/.test(p) || /^Q\d+$/.test(p)) return 'output';
  return 'input';
}

function inferPinSignalName(bits, bitInfo) {
  const bases = new Set();
  for (const b of bits) {
    if (typeof b === 'number' && bitInfo.has(b)) {
      bases.add(bitInfo.get(b).baseName);
    }
  }
  return bases.size === 1 ? [...bases][0] : '';
}

function resolveGroupSignalName(pairs, bitInfo, drv) {
  const infos = pairs.map((p) => bitInfo.get(p.bitId)).filter(Boolean);
  if (infos.length > 0) {
    const firstBase = infos[0].baseName;
    const sameBase = infos.every((inf) => inf.baseName === firstBase);
    if (sameBase) {
      const idxs = infos.map((inf) => inf.bitIndex);
      const lo = Math.min(...idxs);
      const hi = Math.max(...idxs);
      const trunkRange = infos[0].busWidth > 1 ? `[${infos[0].busWidth - 1}:0]` : '';
      const edgeRange = pairs.length > 1
        ? `[${hi}:${lo}]`
        : (infos[0].busWidth > 1 ? `[${lo}]` : '');
      return {
        trunkName: `${firstBase}${trunkRange}`,
        edgeName: `${firstBase}${edgeRange}`
      };
    }
  }
  const base = drv.baseSignal || 'net';
  const trunkRange = drv.pinTotalBits > 1 ? `[${drv.pinTotalBits - 1}:0]` : '';
  return {
    trunkName: `${base}${trunkRange}`,
    edgeName: `${base}${trunkRange}`
  };
}

function summarizePinConnection(bits, bitInfo) {
  if (!bits || bits.length === 0) return 'unconnected';
  if (bits.every((b) => isConstantBit(b))) {
    return formatConstantVector(bits);
  }
  const infos = bits.map((b) => (typeof b === 'number' ? bitInfo.get(b) : null));
  if (infos.every(Boolean)) {
    const base = infos[0].baseName;
    if (infos.every((i) => i.baseName === base)) {
      if (bits.length === 1) return infos[0].fullBitName;
      const idxs = infos.map((i) => i.bitIndex);
      const lo = Math.min(...idxs);
      const hi = Math.max(...idxs);
      if (hi - lo + 1 === bits.length) return `${base}[${hi}:${lo}]`;
    }
  }
  if (bits.length <= 4) {
    return bits
      .map((b) => (isConstantBit(b) ? `1'b${b}` : (bitInfo.get(b)?.fullBitName || `n${b}`)))
      .reverse()
      .join(', ');
  }
  const first = bitInfo.get(bits[bits.length - 1])?.fullBitName || (isConstantBit(bits[bits.length - 1]) ? `1'b${bits[bits.length - 1]}` : `n${bits[bits.length - 1]}`);
  const last = bitInfo.get(bits[0])?.fullBitName || (isConstantBit(bits[0]) ? `1'b${bits[0]}` : `n${bits[0]}`);
  return `{${first} .. ${last}} (${bits.length}b)`;
}

/* ============================================================================
 * ELK.js Orthogonal Layout & Exact T-Junction Dot Computation
 * ============================================================================ */

/**
 * Aligns an expanded hierarchical container's WEST/EAST boundary pins with the exact `y`
 * positions of its matching internal port nodes so wires enter/exit horizontally,
 * resolving any collisions with `minGap = 14px`.
 */
function alignContainerBoundaryPins(containerNode, innerLayout, headerH = 26) {
  const innerPortByName = new Map();
  for (const n of innerLayout.nodes || []) {
    if (n.kind === 'port' && n.parentInstPath === containerNode.instPath) {
      innerPortByName.set(n.name, n);
    }
  }

  const minGap = 14;
  const minY = headerH + 14;
  const sides = ['WEST', 'EAST'];

  for (const side of sides) {
    const sidePins = (containerNode.pins || []).filter((p) => p.side === side);
    if (sidePins.length === 0) continue;

    const neededSpan = sidePins.length > 1 ? (sidePins.length - 1) * minGap : 0;
    if (minY + neededSpan + 14 > containerNode.height) {
      containerNode.height = snapHalf(minY + neededSpan + 14);
    }
  }

  const maxY = containerNode.height - 14;

  for (const side of sides) {
    const sidePins = (containerNode.pins || []).filter((p) => p.side === side);
    if (sidePins.length === 0) continue;

    const entries = sidePins.map((pin) => {
      const innerPort = innerPortByName.get(pin.name) || null;
      pin._matchedInnerPortId = innerPort ? innerPort.id : null;
      const desiredY = innerPort
        ? snapHalf(containerNode.innerOffsetY + innerPort.y + (innerPort.pins?.[0]?.y ?? innerPort.height / 2))
        : null;
      return { pin, desiredY };
    });

    entries.sort((a, b) => {
      if (a.desiredY !== null && b.desiredY !== null) {
        return a.desiredY - b.desiredY || a.pin.name.localeCompare(b.pin.name);
      }
      if (a.desiredY !== null) return -1;
      if (b.desiredY !== null) return 1;
      return a.pin.name.localeCompare(b.pin.name);
    });

    const ys = new Array(entries.length);
    for (let i = 0; i < entries.length; i++) {
      const target = entries[i].desiredY !== null
        ? entries[i].desiredY
        : (i > 0 ? ys[i - 1] + minGap : minY);
      const floor = i > 0 ? ys[i - 1] + minGap : minY;
      ys[i] = Math.max(floor, Math.max(minY, target));
    }

    // Backward clamp within [minY, maxY]
    if (ys[ys.length - 1] > maxY) {
      ys[ys.length - 1] = maxY;
      for (let i = ys.length - 2; i >= 0; i--) {
        ys[i] = Math.min(ys[i], ys[i + 1] - minGap);
      }
    }

    const xPos = side === 'WEST' ? 0 : containerNode.width;
    const sortedPins = [];
    for (let i = 0; i < entries.length; i++) {
      entries[i].pin.x = xPos;
      entries[i].pin.y = snapHalf(Math.max(minY, Math.min(maxY, ys[i])));
      sortedPins.push(entries[i].pin);
    }

    if (side === 'WEST') containerNode.westPins = sortedPins;
    else containerNode.eastPins = sortedPins;
  }
}

/**
 * Translates an already laid-out inner subgraph (including any nested containers,
 * wires, slice/condition labels, and T-junction dots) into parent world coordinates.
 */
function translateLaidOutSubgraph(innerLayout, ox, oy) {
  for (const n of innerLayout.nodes || []) {
    n.x = snapHalf((n.x || 0) + ox);
    n.y = snapHalf((n.y || 0) + oy);
  }
  for (const e of innerLayout.edges || []) {
    if (Array.isArray(e.polylines)) {
      for (const pts of e.polylines) {
        for (const pt of pts) {
          pt.x = snapHalf(pt.x + ox);
          pt.y = snapHalf(pt.y + oy);
        }
      }
    }
    if (e.labelPoint) {
      e.labelPoint.x = snapHalf(e.labelPoint.x + ox);
      e.labelPoint.y = snapHalf(e.labelPoint.y + oy);
    }
    if (e.conditionPoint) {
      e.conditionPoint.x = snapHalf(e.conditionPoint.x + ox);
      e.conditionPoint.y = snapHalf(e.conditionPoint.y + oy);
    }
  }
  for (const ng of innerLayout.netGeometries || []) {
    for (const h of ng.mergedH || []) {
      h.y = snapHalf(h.y + oy);
      h.x1 = snapHalf(h.x1 + ox);
      h.x2 = snapHalf(h.x2 + ox);
    }
    for (const v of ng.mergedV || []) {
      v.x = snapHalf(v.x + ox);
      v.y1 = snapHalf(v.y1 + oy);
      v.y2 = snapHalf(v.y2 + oy);
    }
    for (const j of ng.junctions || []) {
      j.x = snapHalf(j.x + ox);
      j.y = snapHalf(j.y + oy);
    }
  }
}

function appendPolylineSegmentsAndRecomputeJunctions(netGeo, pts) {
  const horizByY = new Map();
  const vertByX = new Map();

  for (const h of netGeo.mergedH || []) {
    if (!horizByY.has(h.y)) horizByY.set(h.y, []);
    horizByY.get(h.y).push([h.x1, h.x2]);
  }
  for (const v of netGeo.mergedV || []) {
    if (!vertByX.has(v.x)) vertByX.set(v.x, []);
    vertByX.get(v.x).push([v.y1, v.y2]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (Math.abs(a.y - b.y) < 0.25 && Math.abs(a.x - b.x) >= 0.25) {
      const y = snapHalf(a.y);
      const x1 = Math.min(a.x, b.x);
      const x2 = Math.max(a.x, b.x);
      if (!horizByY.has(y)) horizByY.set(y, []);
      horizByY.get(y).push([x1, x2]);
    } else if (Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) >= 0.25) {
      const x = snapHalf(a.x);
      const y1 = Math.min(a.y, b.y);
      const y2 = Math.max(a.y, b.y);
      if (!vertByX.has(x)) vertByX.set(x, []);
      vertByX.get(x).push([y1, y2]);
    }
  }

  const mergedH = [];
  const mergedV = [];
  for (const [y, ranges] of horizByY.entries()) {
    for (const [x1, x2] of mergeIntervals(ranges)) mergedH.push({ y, x1, x2 });
  }
  for (const [x, ranges] of vertByX.entries()) {
    for (const [y1, y2] of mergeIntervals(ranges)) mergedV.push({ x, y1, y2 });
  }

  const candidateMap = new Map();
  const addCandidate = (x, y) => {
    const k = `${x},${y}`;
    if (!candidateMap.has(k)) candidateMap.set(k, { x, y });
  };
  for (const h of mergedH) { addCandidate(h.x1, h.y); addCandidate(h.x2, h.y); }
  for (const v of mergedV) { addCandidate(v.x, v.y1); addCandidate(v.x, v.y2); }
  for (const h of mergedH) {
    for (const v of mergedV) {
      if (v.x >= h.x1 - 0.25 && v.x <= h.x2 + 0.25 && h.y >= v.y1 - 0.25 && h.y <= v.y2 + 0.25) {
        addCandidate(v.x, h.y);
      }
    }
  }

  const junctions = [];
  const EPS = 0.25;
  for (const pt of candidateMap.values()) {
    let hasLeft = false;
    let hasRight = false;
    let hasUp = false;
    let hasDown = false;
    for (const h of mergedH) {
      if (Math.abs(h.y - pt.y) <= EPS && pt.x >= h.x1 - EPS && pt.x <= h.x2 + EPS) {
        if (h.x1 < pt.x - EPS) hasLeft = true;
        if (h.x2 > pt.x + EPS) hasRight = true;
      }
    }
    for (const v of mergedV) {
      if (Math.abs(v.x - pt.x) <= EPS && pt.y >= v.y1 - EPS && pt.y <= v.y2 + EPS) {
        if (v.y1 < pt.y - EPS) hasUp = true;
        if (v.y2 > pt.y + EPS) hasDown = true;
      }
    }
    const degree = (hasLeft ? 1 : 0) + (hasRight ? 1 : 0) + (hasUp ? 1 : 0) + (hasDown ? 1 : 0);
    if (degree >= 3) junctions.push({ x: pt.x, y: pt.y, degree });
  }

  netGeo.mergedH = mergedH;
  netGeo.mergedV = mergedV;
  netGeo.junctions = junctions;
}

/**
 * Runs ELK `layered` orthogonal layout with `FIXED_POS` port constraints,
 * including two-stage bottom-up recursive layout for any in-place expanded submodules.
 */
export async function runElkSchematicLayout(schematicGraph) {
  const elk = await getElkInstance();

  // Stage 1: Bottom-up recursive ELK layout for any expanded hierarchical containers
  for (const node of schematicGraph.nodes) {
    if (!node.isExpandedContainer || !node.innerGraph) continue;

    const innerLayout = await runElkSchematicLayout(node.innerGraph);
    node.innerLayout = innerLayout;

    const headerH = 26;
    const padLeft = 26;
    const padRight = 26;
    const padTop = 14;
    const padBottom = 16;

    const innerW = Math.max(180, innerLayout.width || 0);
    const innerH = Math.max(96, innerLayout.height || 0);

    const headerTitle = `${node.shortName} (${node.cleanType || node.meta?.badge || ''})`;
    const minHeaderW = Math.min(420, Math.max(220, headerTitle.length * 6.4 + 54));

    node.width = snapHalf(Math.max(minHeaderW, innerW + padLeft + padRight));
    node.height = snapHalf(Math.max(130, headerH + padTop + innerH + padBottom));
    node.innerOffsetX = snapHalf(padLeft + Math.max(0, (node.width - padLeft - padRight - innerW) / 2));
    node.innerOffsetY = snapHalf(headerH + padTop);

    alignContainerBoundaryPins(node, innerLayout, headerH);
  }

  const isInner = Boolean(schematicGraph._isInnerGraph);
  const isRtlMode = schematicGraph.mode === 'rtl';
  const hasCondLabels = schematicGraph.edges.some((e) => Boolean(e.conditionLabel));
  const hasLongCondLabels = schematicGraph.edges.some((e) => (e.conditionLabel || '').length > 12);

  const layerSpacing = isInner
    ? (isRtlMode && hasLongCondLabels ? '110' : (isRtlMode && hasCondLabels ? '78' : (isRtlMode ? '64' : '56')))
    : (isRtlMode && hasLongCondLabels ? '132' : (isRtlMode && hasCondLabels ? '92' : (isRtlMode ? '78' : '68')));

  const elkGraph = {
    id: isInner ? `vivado_sub_${toSafeSvgId('g', schematicGraph._instPrefix)}` : 'vivado_schematic_root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': layerSpacing,
      'elk.spacing.nodeNode': isInner ? '22' : '28',
      'elk.spacing.edgeNode': isInner ? '14' : '18',
      'elk.spacing.edgeEdge': isInner ? '10' : '12',
      'elk.layered.spacing.edgeNodeBetweenLayers': isInner ? '18' : '22',
      'elk.layered.spacing.edgeEdgeBetweenLayers': isInner ? '10' : '12',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.padding': isInner ? '[top=14,left=22,bottom=14,right=22]' : '[top=36,left=36,bottom=36,right=36]'
    },
    children: schematicGraph.nodes.map((node) => {
      const nodeLayoutOpts = {
        'elk.portConstraints': 'FIXED_POS'
      };
      if (node.kind === 'port' && node.direction === 'input') {
        nodeLayoutOpts['elk.layered.layering.layerConstraint'] = 'FIRST';
      } else if (node.kind === 'port' && node.direction === 'output') {
        nodeLayoutOpts['elk.layered.layering.layerConstraint'] = 'LAST';
      }
      return {
        id: node.id,
        width: node.width,
        height: node.height,
        layoutOptions: nodeLayoutOpts,
        ports: node.pins.map((pin) => ({
          id: pin.id,
          x: pin.x,
          y: pin.y,
          width: 0,
          height: 0,
          layoutOptions: {
            'elk.port.side': pin.side
          }
        }))
      };
    }),
    edges: schematicGraph.edges.map((edge) => ({
      id: edge.id,
      sources: [edge.sourcePinId],
      targets: [edge.targetPinId]
    }))
  };

  const laidOut = await elk.layout(elkGraph);

  const posById = new Map();
  for (const child of laidOut.children || []) {
    posById.set(child.id, { x: snapHalf(child.x), y: snapHalf(child.y) });
  }
  for (const node of schematicGraph.nodes) {
    const pos = posById.get(node.id) || { x: 0, y: 0 };
    node.x = pos.x;
    node.y = pos.y;
  }

  const elkEdgeMap = new Map();
  for (const e of laidOut.edges || []) {
    elkEdgeMap.set(e.id, e);
  }

  // Extract orthogonal polylines per edge and group by logical net for merged segments + T-junctions
  const netPolylines = new Map(); // netId -> { isBus, isConst, edges: [], rawSegments: [] }

  for (const edge of schematicGraph.edges) {
    const elkE = elkEdgeMap.get(edge.id);
    const sections = elkE?.sections || [];
    const polylines = [];

    if (sections.length > 0) {
      for (const sec of sections) {
        const pts = [];
        if (sec.startPoint) pts.push({ x: snapHalf(sec.startPoint.x), y: snapHalf(sec.startPoint.y) });
        if (Array.isArray(sec.bendPoints)) {
          for (const bp of sec.bendPoints) {
            pts.push({ x: snapHalf(bp.x), y: snapHalf(bp.y) });
          }
        }
        if (sec.endPoint) pts.push({ x: snapHalf(sec.endPoint.x), y: snapHalf(sec.endPoint.y) });
        if (pts.length >= 2) polylines.push(pts);
      }
    } else {
      // Fallback orthogonal L-bend if ELK omitted section
      const sNode = schematicGraph.nodeById.get(edge.sourceNodeId);
      const tNode = schematicGraph.nodeById.get(edge.targetNodeId);
      const sPin = sNode?.pins.find((p) => p.id === edge.sourcePinId);
      const tPin = tNode?.pins.find((p) => p.id === edge.targetPinId);
      if (sNode && tNode && sPin && tPin) {
        const sx = snapHalf(sNode.x + sPin.x);
        const sy = snapHalf(sNode.y + sPin.y);
        const tx = snapHalf(tNode.x + tPin.x);
        const ty = snapHalf(tNode.y + tPin.y);
        const mx = snapHalf((sx + tx) / 2);
        polylines.push([{ x: sx, y: sy }, { x: mx, y: sy }, { x: mx, y: ty }, { x: tx, y: ty }]);
      }
    }

    edge.polylines = polylines;
    edge.labelPoint = computeEdgeSliceLabelPoint(polylines);
    edge.conditionPoint = edge.conditionLabel ? computeEdgeConditionLabelPoint(polylines) : null;
    if (edge.conditionPoint && edge.labelPoint && edge.sliceLabel) {
      // Avoid collision when an edge carries both a bit-slice badge and a mux condition annotation
      if (Math.hypot(edge.conditionPoint.x - edge.labelPoint.x, edge.conditionPoint.y - edge.labelPoint.y) < 38) {
        edge.labelPoint = {
          x: edge.labelPoint.x,
          y: snapHalf(edge.labelPoint.y + 18)
        };
      }
    }

    if (!netPolylines.has(edge.netId)) {
      netPolylines.set(edge.netId, {
        netId: edge.netId,
        isBus: edge.isBus,
        isConst: edge.isConst,
        horizByY: new Map(),
        vertByX: new Map(),
        edges: []
      });
    }
    const bucket = netPolylines.get(edge.netId);
    if (edge.isBus) bucket.isBus = true;
    bucket.edges.push(edge);

    for (const pts of polylines) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (Math.abs(a.y - b.y) < 0.25 && Math.abs(a.x - b.x) >= 0.25) {
          const y = snapHalf(a.y);
          const x1 = Math.min(a.x, b.x);
          const x2 = Math.max(a.x, b.x);
          if (!bucket.horizByY.has(y)) bucket.horizByY.set(y, []);
          bucket.horizByY.get(y).push([x1, x2]);
        } else if (Math.abs(a.x - b.x) < 0.25 && Math.abs(a.y - b.y) >= 0.25) {
          const x = snapHalf(a.x);
          const y1 = Math.min(a.y, b.y);
          const y2 = Math.max(a.y, b.y);
          if (!bucket.vertByX.has(x)) bucket.vertByX.set(x, []);
          bucket.vertByX.get(x).push([y1, y2]);
        }
      }
    }
  }

  // Merge collinear overlapping trunk intervals per net & detect exact T-junction / 4-way dots (degree >= 3)
  const netGeometries = [];
  for (const bucket of netPolylines.values()) {
    const mergedH = []; // { y, x1, x2 }
    const mergedV = []; // { x, y1, y2 }

    for (const [y, ranges] of bucket.horizByY.entries()) {
      for (const [x1, x2] of mergeIntervals(ranges)) {
        mergedH.push({ y, x1, x2 });
      }
    }
    for (const [x, ranges] of bucket.vertByX.entries()) {
      for (const [y1, y2] of mergeIntervals(ranges)) {
        mergedV.push({ x, y1, y2 });
      }
    }

    // Collect candidate vertices: endpoints + orthogonal H/V intersections within THIS net
    const candidateMap = new Map();
    const addCandidate = (x, y) => {
      const k = `${x},${y}`;
      if (!candidateMap.has(k)) candidateMap.set(k, { x, y });
    };

    for (const h of mergedH) {
      addCandidate(h.x1, h.y);
      addCandidate(h.x2, h.y);
    }
    for (const v of mergedV) {
      addCandidate(v.x, v.y1);
      addCandidate(v.x, v.y2);
    }
    for (const h of mergedH) {
      for (const v of mergedV) {
        if (v.x >= h.x1 - 0.25 && v.x <= h.x2 + 0.25 && h.y >= v.y1 - 0.25 && h.y <= v.y2 + 0.25) {
          addCandidate(v.x, h.y);
        }
      }
    }

    const junctions = [];
    const EPS = 0.25;
    for (const pt of candidateMap.values()) {
      let hasLeft = false;
      let hasRight = false;
      let hasUp = false;
      let hasDown = false;

      for (const h of mergedH) {
        if (Math.abs(h.y - pt.y) <= EPS && pt.x >= h.x1 - EPS && pt.x <= h.x2 + EPS) {
          if (h.x1 < pt.x - EPS) hasLeft = true;
          if (h.x2 > pt.x + EPS) hasRight = true;
        }
      }
      for (const v of mergedV) {
        if (Math.abs(v.x - pt.x) <= EPS && pt.y >= v.y1 - EPS && pt.y <= v.y2 + EPS) {
          if (v.y1 < pt.y - EPS) hasUp = true;
          if (v.y2 > pt.y + EPS) hasDown = true;
        }
      }

      const degree = (hasLeft ? 1 : 0) + (hasRight ? 1 : 0) + (hasUp ? 1 : 0) + (hasDown ? 1 : 0);
      if (degree >= 3) {
        junctions.push({ x: pt.x, y: pt.y, degree });
      }
    }

    // Build single deduplicated SVG path `d` for all segments of this net (when uniform stroke)
    // plus keep individual edge paths so bit-slice branches off a bus trunk keep exact 1.3px vs 2.4px stroke!
    netGeometries.push({
      netId: bucket.netId,
      isBus: bucket.isBus,
      isConst: bucket.isConst,
      mergedH,
      mergedV,
      junctions,
      edges: bucket.edges
    });
  }

  const totalWidth = isInner
    ? Math.max(180, Math.ceil(laidOut.width || 180))
    : Math.max(420, Math.ceil((laidOut.width || 600) + 40));
  const totalHeight = isInner
    ? Math.max(96, Math.ceil(laidOut.height || 96))
    : Math.max(280, Math.ceil((laidOut.height || 360) + 40));

  // Stage 2: Translate all expanded container subgraphs into world coordinates,
  // connect boundary pins to internal ports with crisp orthogonal bridges, and merge metadata.
  const allNodes = [...schematicGraph.nodes];
  const allEdges = [...schematicGraph.edges];
  const allNetGeometries = [...netGeometries];
  const mergedNodeById = new Map(schematicGraph.nodeById);
  const mergedNetsById = new Map(schematicGraph.netsById);
  const expandedContainers = [];

  for (const node of schematicGraph.nodes) {
    if (!node.isExpandedContainer || !node.innerLayout) continue;

    expandedContainers.push(node);
    const innerLayout = node.innerLayout;
    const ox = snapHalf((node.x || 0) + (node.innerOffsetX || 0));
    const oy = snapHalf((node.y || 0) + (node.innerOffsetY || 0));

    translateLaidOutSubgraph(innerLayout, ox, oy);

    if (Array.isArray(innerLayout.expandedContainers)) {
      for (const nestedC of innerLayout.expandedContainers) {
        expandedContainers.push(nestedC);
      }
    }

    // Index inner net geometries by netId for seamless boundary bridge attachment
    const innerNetGeoById = new Map();
    for (const ng of innerLayout.netGeometries || []) {
      innerNetGeoById.set(ng.netId, ng);
    }

    // Route crisp orthogonal boundary bridges from container boundary pins into inner ports
    for (const pin of node.pins || []) {
      const innerPort = pin._matchedInnerPortId ? innerLayout.nodeById?.get(pin._matchedInnerPortId) : null;
      if (!innerPort || !innerPort.pins?.[0]) continue;
      const innerPin = innerPort.pins[0];

      const touchingInnerEdges = (innerLayout.edges || []).filter(
        (e) => e.sourcePinId === innerPin.id || e.targetPinId === innerPin.id
      );
      if (touchingInnerEdges.length === 0) continue;

      const bx = snapHalf((node.x || 0) + pin.x);
      const by = snapHalf((node.y || 0) + pin.y);
      const ix = snapHalf((innerPort.x || 0) + innerPin.x);
      const iy = snapHalf((innerPort.y || 0) + innerPin.y);

      let pts;
      if (Math.abs(by - iy) < 0.5) {
        pts = [{ x: bx, y: by }, { x: ix, y: iy }];
      } else {
        const midX = snapHalf(
          pin.side === 'WEST'
            ? bx + Math.max(12, (ix - bx) * 0.48)
            : ix + Math.max(12, (bx - ix) * 0.52)
        );
        pts = [
          { x: bx, y: by },
          { x: midX, y: by },
          { x: midX, y: iy },
          { x: ix, y: iy }
        ];
      }

      const targetNetId = touchingInnerEdges[0].netId || `net:bridge:${pin.id}`;
      const isWest = pin.side === 'WEST';
      const bridgeEdge = {
        id: `${node.instPath}::bridge:${pin.name}`,
        netId: targetNetId,
        netName: pin.name,
        sourceNodeId: isWest ? node.id : innerPort.id,
        sourcePinId: isWest ? pin.id : innerPin.id,
        targetNodeId: isWest ? innerPort.id : node.id,
        targetPinId: isWest ? innerPin.id : pin.id,
        width: pin.bits?.length || 1,
        isBus: (pin.bits?.length || 1) > 1,
        isConst: false,
        isBoundaryBridge: true,
        sliceLabel: '',
        conditionLabel: '',
        polylines: [pts],
        labelPoint: null,
        conditionPoint: null
      };
      allEdges.push(bridgeEdge);

      const existingNetGeo = innerNetGeoById.get(targetNetId);
      if (existingNetGeo) {
        existingNetGeo.edges.push(bridgeEdge);
        if (bridgeEdge.isBus) existingNetGeo.isBus = true;
        appendPolylineSegmentsAndRecomputeJunctions(existingNetGeo, pts);
      } else {
        const bridgeNetGeo = {
          netId: targetNetId,
          isBus: bridgeEdge.isBus,
          isConst: false,
          mergedH: [],
          mergedV: [],
          junctions: [],
          edges: [bridgeEdge]
        };
        appendPolylineSegmentsAndRecomputeJunctions(bridgeNetGeo, pts);
        innerLayout.netGeometries.push(bridgeNetGeo);
        innerNetGeoById.set(targetNetId, bridgeNetGeo);
      }
    }

    for (const n of innerLayout.nodes || []) {
      allNodes.push(n);
      mergedNodeById.set(n.id, n);
    }
    for (const e of innerLayout.edges || []) {
      allEdges.push(e);
    }
    for (const ng of innerLayout.netGeometries || []) {
      allNetGeometries.push(ng);
    }
    if (innerLayout.netsById) {
      for (const [nid, nRec] of innerLayout.netsById.entries()) {
        mergedNetsById.set(nid, nRec);
      }
    }
  }

  let finalStats = schematicGraph.stats;
  if (expandedContainers.length > 0) {
    let leafCells = 0;
    let topPorts = 0;
    for (const n of allNodes) {
      if (n.kind === 'cell' && !n.isExpandedContainer) leafCells++;
      else if (n.kind === 'port' && !n.isInnerPort) topPorts++;
    }
    let realNets = 0;
    for (const nRec of mergedNetsById.values()) {
      if (!nRec.id.startsWith('net:const:') && !nRec.id.startsWith('net:bridge:')) realNets++;
    }
    finalStats = {
      cells: leafCells,
      nets: realNets,
      ports: topPorts,
      expandedSubmodules: expandedContainers.length
    };
  }

  return {
    ...schematicGraph,
    nodes: allNodes,
    allNodes,
    nodeById: mergedNodeById,
    edges: allEdges,
    netsById: mergedNetsById,
    netGeometries: allNetGeometries,
    expandedContainers,
    stats: finalStats,
    width: totalWidth,
    height: totalHeight
  };
}

function mergeIntervals(intervals) {
  if (!intervals || intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [sorted[0].slice()];
  for (let i = 1; i < sorted.length; i++) {
    const prev = out[out.length - 1];
    const cur = sorted[i];
    if (cur[0] <= prev[1] + 0.25) {
      prev[1] = Math.max(prev[1], cur[1]);
    } else {
      out.push(cur.slice());
    }
  }
  return out;
}

/**
 * Picks a clean horizontal segment near the destination end of an edge for `[msb:lsb]` slice labels.
 */
function computeEdgeSliceLabelPoint(polylines) {
  if (!polylines || polylines.length === 0) return null;
  const pts = polylines[polylines.length - 1];
  if (!pts || pts.length < 2) return null;

  // Prefer the last horizontal segment of length >= 20px (closest to destination pin)
  for (let i = pts.length - 2; i >= 0; i--) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = Math.abs(b.x - a.x);
    if (Math.abs(a.y - b.y) < 0.5 && dx >= 20) {
      // Position slightly towards target pin so trunk splits don't collide
      const t = i === pts.length - 2 ? 0.58 : 0.5;
      return {
        x: snapHalf(a.x + (b.x - a.x) * t),
        y: snapHalf(a.y - 6)
      };
    }
  }
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  return {
    x: snapHalf((prev.x + last.x) / 2),
    y: snapHalf((prev.y + last.y) / 2 - 6)
  };
}

/**
 * Picks the exact horizontal wire segment entering a mux input (`I0`/`I1`)
 * for Vivado wire condition annotations (`S=2'b00`, `S=default`).
 */
function computeEdgeConditionLabelPoint(polylines) {
  if (!polylines || polylines.length === 0) return null;
  const pts = polylines[polylines.length - 1];
  if (!pts || pts.length < 2) return null;

  for (let i = pts.length - 2; i >= 0; i--) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = Math.abs(b.x - a.x);
    if (Math.abs(a.y - b.y) < 0.5 && dx >= 14) {
      const endX = Math.max(a.x, b.x);
      if (dx >= 104) {
        return { x: snapHalf(endX - 42), y: snapHalf(a.y - 5.5), anchor: 'middle' };
      }
      if (dx >= 28) {
        return { x: snapHalf((a.x + b.x) / 2), y: snapHalf(a.y - 5.5), anchor: 'middle' };
      }
      return { x: snapHalf(endX - 4), y: snapHalf(a.y - 5.5), anchor: 'end' };
    }
  }
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  return {
    x: snapHalf((prev.x + last.x) / 2),
    y: snapHalf((prev.y + last.y) / 2 - 5.5),
    anchor: 'middle'
  };
}

/* ============================================================================
 * Authentic Vivado 2025.2 SVG Renderer
 * ============================================================================ */

const EMBEDDED_SVG_RULES = `
  .vsch-svg-root {
    font-family: "JetBrains Mono", "Cascadia Mono", Consolas, "SFMono-Regular", monospace;
    user-select: none;
    -webkit-user-select: none;
  }
  .vsch-wire-hit {
    fill: none;
    stroke: transparent;
    stroke-width: 11px;
    cursor: pointer;
    pointer-events: stroke;
  }
  .vsch-wire-bit {
    fill: none;
    stroke: var(--vsch-wire-1b, #2b4c7e);
    stroke-width: 1.3px;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke 0.12s ease;
  }
  .vsch-wire-bus {
    fill: none;
    stroke: var(--vsch-wire-bus, #163767);
    stroke-width: 2.4px;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke 0.12s ease;
  }
  .vsch-wire-const {
    stroke: var(--vsch-wire-const, #64748b);
  }
  .vsch-mode-rtl .vsch-wire-bit,
  .vsch-mode-rtl .vsch-wire-const {
    stroke: var(--vsch-rtl-wire-1b, #2e9e2e);
    stroke-width: 1.4px;
  }
  .vsch-mode-rtl .vsch-wire-bus {
    stroke: var(--vsch-rtl-wire-bus, #2e9e2e);
    stroke-width: 2.6px;
  }
  .vsch-junction-dot {
    fill: var(--vsch-wire-1b, #2b4c7e);
    transition: fill 0.12s ease, r 0.12s ease;
  }
  .vsch-junction-dot.is-bus {
    fill: var(--vsch-wire-bus, #163767);
  }
  .vsch-mode-rtl .vsch-junction-dot {
    fill: var(--vsch-rtl-wire-1b, #2e9e2e);
  }
  .vsch-mode-rtl .vsch-junction-dot.is-bus {
    fill: var(--vsch-rtl-wire-bus, #2e9e2e);
  }
  .vsch-slice-pill {
    fill: var(--vsch-pill-bg, rgba(248, 250, 252, 0.9));
    stroke: var(--vsch-pill-border, rgba(148, 163, 184, 0.45));
    stroke-width: 0.8px;
  }
  .vsch-slice-text {
    fill: var(--vsch-slice-fg, #1e40af);
    font-size: 9.5px;
    font-weight: 600;
  }
  .vsch-cond-label {
    fill: var(--vsch-cond-fg, #1e293b);
    font-size: 9.5px;
    font-weight: 600;
    paint-order: stroke;
    stroke: var(--vsch-canvas-bg, #f8fafc);
    stroke-width: 3px;
    stroke-linejoin: round;
    pointer-events: none;
  }
  .vsch-mux-type-label {
    fill: var(--vsch-mux-type-fg, #334155);
    font-size: 9.5px;
    font-weight: 700;
  }
  .vsch-pwr-label {
    fill: var(--vsch-pwr-fg, #1f7a1f);
    font-size: 8.5px;
    font-weight: 700;
  }
  .vsch-net-group:hover .vsch-wire-bit,
  .vsch-net-group:hover .vsch-wire-bus {
    stroke: #0ea5e9;
  }
  .vsch-net-group:hover .vsch-junction-dot {
    fill: #0ea5e9;
  }
  .vsch-net-group.is-selected .vsch-wire-bit {
    stroke: #06b6d4;
    stroke-width: 2.3px;
    filter: drop-shadow(0 0 3px rgba(6, 182, 212, 0.55));
  }
  .vsch-net-group.is-selected .vsch-wire-bus {
    stroke: #f97316;
    stroke-width: 3.4px;
    filter: drop-shadow(0 0 3.5px rgba(249, 115, 22, 0.55));
  }
  .vsch-net-group.is-selected .vsch-junction-dot {
    fill: #f97316;
  }
  .vsch-net-group.is-selected .vsch-slice-pill {
    stroke: #f97316;
    stroke-width: 1.2px;
  }
  .vsch-node {
    cursor: pointer;
  }
  .vsch-node.is-dimmed,
  .vsch-net-group.is-dimmed {
    opacity: 0.25;
  }
  .vsch-node:hover .vsch-shape-main {
    stroke: #0284c7;
    stroke-width: 2px;
  }
  .vsch-node.is-selected .vsch-shape-main {
    stroke: #f97316 !important;
    stroke-width: 2.5px !important;
    filter: drop-shadow(0 0 5px rgba(249, 115, 22, 0.45));
  }
  .vsch-node.is-cone-root .vsch-shape-main {
    stroke: #0ea5e9 !important;
    stroke-width: 2.6px !important;
    filter: drop-shadow(0 0 6px rgba(14, 165, 233, 0.55));
  }
  .vsch-mark-ring {
    pointer-events: none;
  }
  .vsch-hier-badge {
    cursor: pointer;
  }
  .vsch-hier-badge rect {
    fill: rgba(255, 255, 255, 0.22);
    stroke: rgba(255, 255, 255, 0.85);
    stroke-width: 1px;
    transition: fill 0.12s ease, stroke 0.12s ease;
  }
  .vsch-hier-badge:hover rect {
    fill: rgba(255, 255, 255, 0.44);
    stroke: #ffffff;
  }
  .vsch-hier-badge text {
    fill: #ffffff;
    font-size: 10px;
    font-weight: 800;
    pointer-events: none;
  }
  .vsch-hier-container-body {
    fill: var(--vsch-hier-container-bg, rgba(239, 246, 255, 0.72));
    stroke: var(--vsch-hier-container-stroke, #2563eb);
    stroke-width: 1.8px;
  }
  .vsch-hier-container[data-depth="1"] .vsch-hier-container-body,
  .vsch-hier-container[data-depth="3"] .vsch-hier-container-body {
    fill: var(--vsch-hier-container-bg-alt, rgba(224, 242, 254, 0.78));
    stroke: var(--vsch-hier-container-stroke-alt, #0284c7);
  }
  .vsch-hier-container-frame {
    fill: none;
    stroke: var(--vsch-hier-container-stroke, #2563eb);
    stroke-width: 0.9px;
    stroke-dasharray: 4 2.5;
    opacity: 0.42;
    pointer-events: none;
  }
  .vsch-hier-container-hdr {
    fill: var(--vsch-hier-container-hdr, #1e40af);
  }
  .vsch-hier-container[data-depth="1"] .vsch-hier-container-hdr,
  .vsch-hier-container[data-depth="3"] .vsch-hier-container-hdr {
    fill: var(--vsch-hier-container-hdr-alt, #0369a1);
  }
  .vsch-container-pin-box {
    fill: var(--vsch-hier-container-bg, #eff6ff);
    stroke: var(--vsch-hier-container-stroke, #2563eb);
    stroke-width: 1.2px;
  }
  .vsch-container-pin-label {
    font-size: 9px;
    paint-order: stroke;
    stroke: var(--vsch-canvas-bg, #f8fafc);
    stroke-width: 2.8px;
    stroke-linejoin: round;
  }
  .vsch-pin-stub {
    stroke: var(--vsch-pin-stub, #334155);
    stroke-width: 1.4px;
    stroke-linecap: round;
  }
  .vsch-pin-stub.is-bus {
    stroke-width: 2.4px;
  }
  .vsch-mode-rtl .vsch-pin-stub {
    stroke: var(--vsch-rtl-wire-1b, #2e9e2e);
    stroke-width: 1.4px;
  }
  .vsch-mode-rtl .vsch-pin-stub.is-bus {
    stroke-width: 2.6px;
  }
  .vsch-pin-dot {
    fill: transparent;
    stroke: none;
    pointer-events: none;
  }
  .vsch-pin-group.is-net-active .vsch-pin-stub {
    stroke: #f97316;
    stroke-width: 2.6px;
  }
  .vsch-pin-group.is-net-active .vsch-pin-dot {
    fill: #06b6d4;
    stroke: #f97316;
    stroke-width: 1.5px;
  }
  .vsch-inst-label {
    fill: var(--vsch-inst-fg, #475569);
    font-size: 9.5px;
    font-weight: 500;
  }
  .vsch-pin-label {
    fill: var(--vsch-pin-fg, #1e293b);
    font-size: 9.5px;
    font-weight: 600;
  }
`;

/**
 * Generates the complete inner `<g class="vsch-scene">` SVG markup for a laid-out schematic.
 */
export function renderSchematicSceneSvg(laidOutGraph) {
  const containerParts = [];
  const wireParts = [];
  const labelParts = [];
  const nodeParts = [];

  // 0. Render Expanded Hierarchical Container Backdrops FIRST (sorted shallowest -> deepest
  //    so nested containers render cleanly over outer containers, and all wires/gates render on top!)
  const expandedNodes = laidOutGraph.nodes.filter((n) => n.isExpandedContainer);
  expandedNodes.sort((a, b) => {
    const da = (String(a.instPath || '').match(/\//g) || []).length;
    const db = (String(b.instPath || '').match(/\//g) || []).length;
    return da - db;
  });
  for (const containerNode of expandedNodes) {
    containerParts.push(renderExpandedContainerSvg(containerNode));
  }

  // 1. Render Orthogonal Nets, Hit Targets, T-Junction Dots & Bit-Slice Pills
  for (const netGeo of laidOutGraph.netGeometries) {
    const subPaths = [];
    for (const edge of netGeo.edges) {
      const d = polylinesToSvgPath(edge.polylines);
      if (!d) continue;
      const cls = [
        edge.isBus ? 'vsch-wire-bus' : 'vsch-wire-bit',
        edge.isConst ? 'vsch-wire-const' : ''
      ].filter(Boolean).join(' ');
      subPaths.push(
        `<path class="vsch-wire-hit" d="${d}" data-edge-id="${escapeXml(edge.id)}" data-net-id="${escapeXml(netGeo.netId)}"/>` +
        `<path class="${cls}" d="${d}" data-edge-id="${escapeXml(edge.id)}"/>`
      );

      if (edge.sliceLabel && edge.labelPoint && !edge.isConst) {
        const txt = edge.sliceLabel;
        const pillW = Math.max(22, txt.length * 6.0 + 8);
        const lx = edge.labelPoint.x;
        const ly = edge.labelPoint.y;
        labelParts.push(
          `<g class="vsch-slice-badge" data-net-id="${escapeXml(netGeo.netId)}" transform="translate(${lx},${ly})">` +
            `<rect class="vsch-slice-pill" x="${(-pillW / 2).toFixed(1)}" y="-7.5" width="${pillW.toFixed(1)}" height="13" rx="3"/>` +
            `<text class="vsch-slice-text" x="0" y="2.2" text-anchor="middle">${escapeXml(txt)}</text>` +
          `</g>`
        );
      }

      if (edge.conditionLabel && edge.conditionPoint) {
        const cx = edge.conditionPoint.x;
        const cy = edge.conditionPoint.y;
        const anchor = edge.conditionPoint.anchor || 'middle';
        labelParts.push(
          `<text class="vsch-cond-label" x="${cx}" y="${cy}" text-anchor="${anchor}" data-net-id="${escapeXml(netGeo.netId)}">${escapeXml(edge.conditionLabel)}</text>`
        );
      }
    }

    const dotEls = netGeo.junctions.map((j) => {
      const r = netGeo.isBus ? 3.5 : 2.7;
      const busCls = netGeo.isBus ? ' is-bus' : '';
      return `<circle class="vsch-junction-dot${busCls}" cx="${j.x}" cy="${j.y}" r="${r}"/>`;
    });

    const netMeta = laidOutGraph.netsById.get(netGeo.netId);
    const titleStr = netMeta ? `${netMeta.name} (fanout: ${netMeta.loads.length})` : netGeo.netId;

    wireParts.push(
      `<g class="vsch-net-group" data-net-id="${escapeXml(netGeo.netId)}" data-net-name="${escapeXml(netMeta?.name || '')}">` +
        `<title>${escapeXml(titleStr)}</title>` +
        subPaths.join('') +
        dotEls.join('') +
      `</g>`
    );
  }

  // 2. Render Vivado Schematic Leaf Symbols (skipping expanded containers in layer 0 & inner boundary port anchors)
  for (const node of laidOutGraph.nodes) {
    if (node.isExpandedContainer || node.isInnerPort) continue;
    nodeParts.push(renderNodeSymbolSvg(node));
  }

  const modeCls = (laidOutGraph.mode === 'xc7' || laidOutGraph.mode === 'impl') ? 'vsch-mode-xc7' : 'vsch-mode-rtl';
  return (
    `<g class="vsch-containers-layer ${modeCls}">${containerParts.join('')}</g>` +
    `<g class="vsch-wires-layer ${modeCls}">${wireParts.join('')}${labelParts.join('')}</g>` +
    `<g class="vsch-nodes-layer ${modeCls}">${nodeParts.join('')}</g>`
  );
}

/**
 * Renders an authentic AMD Vivado expanded hierarchical submodule container box with:
 *  - translucent tinted backdrop & subtle dashed inner frame
 *  - blue header bar (`height=24`) with `<clipPath>`-protected title `${shortName} (${cleanType})`
 *  - clickable top-right `[-]` collapse toggle button
 *  - boundary port stubs, terminal boxes, and haloed pin labels right on the container walls
 */
function renderExpandedContainerSvg(node) {
  const { x, y, width: w, height: h, meta } = node;
  const STUB = 9;
  const x0 = STUB;
  const x1 = w - STUB;
  const bw = x1 - x0;
  const headerH = 24;
  const depth = (String(node.instPath || '').match(/\//g) || []).length;

  const cleanType = node.cleanType || meta?.cleanType || parseYosysModuleType(node.type).baseName;
  const rawTitle = `${node.shortName} (${cleanType})`;
  const clipX = x0 + 8;
  const clipRight = x1 - 24;
  const clipW = Math.max(16, clipRight - clipX);
  const clipId = toSafeSvgId('vsch-cont-clip', node.id);
  const titleDisplay = truncateLabelToPx(rawTitle, clipW - 4, 6.2);

  const paramsSuffix = node.paramsSummary ? `\nParams: ${node.paramsSummary}` : '';
  const titleTip = `${node.instPath || node.name} (${cleanType})${paramsSuffix}\nClick [-] or double-click to collapse`;
  const searchTokens = `${node.name} ${node.shortName} ${cleanType} ${meta?.badge || ''} ${node.paramsSummary || ''} ${node.instPath || ''}`.toLowerCase();

  const markRingSvg = node.markColor
    ? `<rect class="vsch-mark-ring" x="-4" y="-4" width="${(w + 8).toFixed(1)}" height="${(h + 8).toFixed(1)}" rx="7" fill="none" stroke="${escapeXml(node.markColor)}" stroke-width="2.6" stroke-dasharray="6 2.5"/>`
    : '';

  const collapseBadge =
    `<g class="vsch-hier-badge vsch-hier-toggle" data-hier-toggle-id="${escapeXml(node.id)}" transform="translate(${(x1 - 20).toFixed(1)},5.5)">` +
      `<title>Click [-] to collapse submodule ${escapeXml(node.shortName)}</title>` +
      `<rect x="0" y="0" width="15" height="13" rx="2.5"/>` +
      `<text x="7.5" y="9.8" text-anchor="middle">-</text>` +
    `</g>`;

  const pinEls = (node.pins || []).map((pin) => {
    const isWest = pin.side === 'WEST';
    const busCls = pin.bits.length > 1 ? ' is-bus' : '';
    const sx1 = isWest ? 0 : x1;
    const sx2 = isWest ? x0 : w;
    const boxX = isWest ? (x0 - 2.5) : (x1 - 2.5);
    const labelX = isWest ? (x0 + 5.5) : (x1 - 5.5);
    const labelY = snapHalf(pin.y - 4);
    return (
      `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
        `<line class="vsch-pin-stub${busCls}" x1="${sx1}" y1="${pin.y}" x2="${sx2}" y2="${pin.y}"/>` +
        `<rect class="vsch-container-pin-box" x="${boxX.toFixed(1)}" y="${(pin.y - 2.5).toFixed(1)}" width="5" height="5" rx="1"/>` +
        `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3.4"/>` +
        `<text class="vsch-pin-label vsch-container-pin-label" x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${isWest ? 'start' : 'end'}">${escapeXml(pin.displayLabel)}</text>` +
      `</g>`
    );
  });

  return (
    `<g class="vsch-node vsch-node-cell vsch-hier-container${node.markColor ? ' is-marked' : ''}" transform="translate(${x},${y})" data-node-id="${escapeXml(node.id)}" data-node-kind="cell" data-inst-path="${escapeXml(node.instPath || node.shortName)}" data-expanded="true" data-depth="${depth}" data-expandable-module="${escapeXml(node.type)}" data-search="${escapeXml(searchTokens)}">` +
      `<title>${escapeXml(titleTip)}</title>` +
      `<defs><clipPath id="${clipId}"><rect x="${clipX.toFixed(1)}" y="2" width="${clipW.toFixed(1)}" height="${headerH}"/></clipPath></defs>` +
      markRingSvg +
      `<rect class="vsch-shape-main vsch-hier-container-body" x="${x0}" y="2" width="${bw}" height="${h - 4}" rx="5"/>` +
      `<rect class="vsch-hier-container-frame" x="${x0 + 3}" y="${headerH + 3}" width="${bw - 6}" height="${Math.max(10, h - headerH - 8)}" rx="3"/>` +
      `<path class="vsch-hier-container-hdr" d="M ${x0} 7 Q ${x0} 2 ${x0 + 5} 2 L ${x1 - 5} 2 Q ${x1} 2 ${x1} 7 L ${x1} ${headerH} L ${x0} ${headerH} Z"/>` +
      `<text x="${clipX.toFixed(1)}" y="16.5" text-anchor="start" font-size="10" font-weight="800" fill="#ffffff" clip-path="url(#${clipId})">${escapeXml(titleDisplay)}</text>` +
      collapseBadge +
      pinEls.join('') +
    `</g>`
  );
}

function polylinesToSvgPath(polylines) {
  if (!polylines || polylines.length === 0) return '';
  const cmds = [];
  for (const pts of polylines) {
    if (!pts || pts.length < 2) continue;
    cmds.push(`M ${pts[0].x} ${pts[0].y}`);
    for (let i = 1; i < pts.length; i++) {
      cmds.push(`L ${pts[i].x} ${pts[i].y}`);
    }
  }
  return cmds.join(' ');
}

/**
 * Renders an authentic Vivado 2025.2 SVG symbol for each port, constant, RTL operator,
 * or Artix-7 (`xc7`) hardware primitive.
 */
function renderNodeSymbolSvg(node) {
  const { x, y, width: w, height: h, meta } = node;

  // Top-level I/O Pentagon Tag
  if (node.kind === 'port') {
    const isInput = node.direction === 'input';
    const isInout = node.direction === 'inout';
    const fill = isInput
      ? 'var(--vsch-port-in-bg, #fef3c7)'
      : isInout
        ? 'var(--vsch-port-io-bg, #ede9fe)'
        : 'var(--vsch-port-out-bg, #ccfbf1)';
    const stroke = isInput
      ? 'var(--vsch-port-in-fg, #d97706)'
      : isInout
        ? 'var(--vsch-port-io-fg, #7c3aed)'
        : 'var(--vsch-port-out-fg, #0d9488)';
    const pin = node.pins[0];
    const busCls = node.busWidth > 1 ? ' is-bus' : '';

    let polyPoints;
    let stubLine;
    let textX;
    if (isInput) {
      polyPoints = `2,3 ${w - 18},3 ${w - 7},${h / 2} ${w - 18},${h - 3} 2,${h - 3}`;
      stubLine = `<line class="vsch-pin-stub${busCls}" x1="${w - 7}" y1="${h / 2}" x2="${w}" y2="${h / 2}"/>`;
      textX = (w - 16) / 2 + 1;
    } else {
      polyPoints = `7,3 ${w - 13},3 ${w - 2},${h / 2} ${w - 13},${h - 3} 7,${h - 3}`;
      stubLine = `<line class="vsch-pin-stub${busCls}" x1="0" y1="${h / 2}" x2="7" y2="${h / 2}"/>`;
      textX = (w - 9) / 2 + 5;
    }

    return (
      `<g class="vsch-node vsch-node-port" transform="translate(${x},${y})" data-node-id="${escapeXml(node.id)}" data-node-kind="port" data-search="${escapeXml(node.name.toLowerCase())}">` +
        `<title>${escapeXml(`${node.direction.toUpperCase()} Port: ${node.displayLabel}`)}</title>` +
        `<polygon class="vsch-shape-main" points="${polyPoints}" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>` +
        `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
          stubLine +
          `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3.4"/>` +
        `</g>` +
        `<text x="${textX.toFixed(1)}" y="${(h / 2 + 3.6).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--vsch-text-strong, #0f172a)">${escapeXml(node.displayLabel)}</text>` +
      `</g>`
    );
  }

  // Local Constant Tie-Off Tag (`1'b0`, `1'b1`, `4'hF`) + Vivado RTL `VCC` / `GND` Power Symbols
  if (node.kind === 'const') {
    const pin = node.pins[0];
    if (node.category === 'vcc' || node.meta?.family === 'vcc') {
      const pwrStroke = 'var(--vsch-pwr-fg, #1f7a1f)';
      return (
        `<g class="vsch-node vsch-node-const vsch-node-vcc" transform="translate(${x},${y})" data-node-id="${escapeXml(node.id)}" data-node-kind="const" data-category="vcc" data-search="vcc 1'b1">` +
          `<title>VCC (1'b1 Power Supply)</title>` +
          `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" fill="transparent"/>` +
          `<g class="vsch-shape-main" stroke="${pwrStroke}" fill="none" stroke-linecap="round">` +
            `<line x1="6" y1="7" x2="28" y2="7" stroke-width="2.4"/>` +
            `<line x1="17" y1="7" x2="17" y2="${pin.y}" stroke-width="1.6"/>` +
          `</g>` +
          `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
            `<line class="vsch-pin-stub" x1="17" y1="${pin.y}" x2="${w}" y2="${pin.y}"/>` +
            `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3"/>` +
          `</g>` +
          `<text class="vsch-pwr-label" x="17" y="35.5" text-anchor="middle">VCC</text>` +
        `</g>`
      );
    }

    if (node.category === 'gnd' || node.meta?.family === 'gnd') {
      const pwrStroke = 'var(--vsch-pwr-fg, #1f7a1f)';
      return (
        `<g class="vsch-node vsch-node-const vsch-node-gnd" transform="translate(${x},${y})" data-node-id="${escapeXml(node.id)}" data-node-kind="const" data-category="gnd" data-search="gnd 1'b0">` +
          `<title>GND (1'b0 Ground)</title>` +
          `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" fill="transparent"/>` +
          `<g class="vsch-shape-main" stroke="${pwrStroke}" fill="none" stroke-linecap="round">` +
            `<line x1="17" y1="${pin.y}" x2="17" y2="20" stroke-width="1.6"/>` +
            `<line x1="6" y1="20" x2="28" y2="20" stroke-width="2.1"/>` +
            `<line x1="10" y1="24" x2="24" y2="24" stroke-width="1.8"/>` +
            `<line x1="14" y1="28" x2="20" y2="28" stroke-width="1.6"/>` +
          `</g>` +
          `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
            `<line class="vsch-pin-stub" x1="17" y1="${pin.y}" x2="${w}" y2="${pin.y}"/>` +
            `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3"/>` +
          `</g>` +
          `<text class="vsch-pwr-label" x="17" y="38" text-anchor="middle">GND</text>` +
        `</g>`
      );
    }

    const isZero = node.constValue === '0';
    const isOne = node.constValue === '1';
    const fill = isZero
      ? 'var(--vsch-const0-bg, #f1f5f9)'
      : isOne
        ? 'var(--vsch-const1-bg, #ecfdf5)'
        : 'var(--vsch-constb-bg, #eff6ff)';
    const stroke = isZero
      ? 'var(--vsch-const0-fg, #64748b)'
      : isOne
        ? 'var(--vsch-const1-fg, #059669)'
        : 'var(--vsch-constb-fg, #3b82f6)';
    return (
      `<g class="vsch-node vsch-node-const" transform="translate(${x},${y})" data-node-id="${escapeXml(node.id)}" data-node-kind="const" data-category="const" data-search="${escapeXml(node.name.toLowerCase())}">` +
        `<title>Constant Tie-Off: ${escapeXml(node.displayLabel)}</title>` +
        `<rect class="vsch-shape-main" x="1" y="2" width="${w - 8}" height="${h - 4}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1.2"/>` +
        `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
          `<line class="vsch-pin-stub${pin.bits.length > 1 ? ' is-bus' : ''}" x1="${w - 7}" y1="${h / 2}" x2="${w}" y2="${h / 2}"/>` +
          `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3"/>` +
        `</g>` +
        `<text x="${((w - 7) / 2).toFixed(1)}" y="${(h / 2 + 3.2).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${stroke}">${escapeXml(node.displayLabel)}</text>` +
      `</g>`
    );
  }

  const STUB = 9;
  const x0 = STUB;
  const x1 = w - STUB;
  const bw = x1 - x0;
  const { family } = meta;

  let bodySvg = '';
  let showPinLabels = true;
  let instLabelX = w / 2;

  // --- 1. Multiplexer Trapezoid (`RTL_MUX`, `$mux`, `$pmux`, `MUXF7`, `MUXF8`) ---
  if (family === 'mux') {
    const g = node.muxGeo || getMuxGeometry(node);
    const pts = `${g.x0},${g.topY} ${g.x1},${g.topY + g.inset} ${g.x1},${g.bodyBottom - g.inset} ${g.x0},${g.bodyBottom}`;
    const muxFill = meta.isRtlMux
      ? 'var(--vsch-rtl-mux-bg, #fdf9c8)'
      : 'var(--vsch-mux-bg, #fffbeb)';
    const muxStroke = meta.isRtlMux
      ? 'var(--vsch-rtl-mux-fg, #222222)'
      : 'var(--vsch-mux-fg, #b45309)';
    const southCount = (node.southPins || []).length;
    let typeX;
    let typeAnchor;
    if (southCount === 1) {
      typeX = g.sxSingle + 8;
      typeAnchor = 'start';
    } else if (southCount > 1) {
      typeX = g.x1 + 4;
      typeAnchor = 'end';
    } else {
      typeX = (g.x0 + g.x1) / 2;
      typeAnchor = 'middle';
    }
    const typeY = g.bodyBottom + 13;
    instLabelX = (g.x0 + g.x1) / 2;
    bodySvg =
      `<polygon class="vsch-shape-main" points="${pts}" fill="${muxFill}" stroke="${muxStroke}" stroke-width="1.6" stroke-linejoin="round"/>` +
      `<text class="vsch-mux-type-label" x="${typeX.toFixed(1)}" y="${typeY.toFixed(1)}" text-anchor="${typeAnchor}">${escapeXml(meta.badge)}</text>`;
  }

  // --- 2. Arithmetic / Relational ALU Circle (`+`, `-`, `×`, `==`, `<`) ---
  else if (family === 'alu') {
    const cx = (x0 + x1) / 2;
    const cy = h / 2;
    const r = Math.min(bw / 2, (h - 8) / 2);
    const outPin = node.eastPins?.[0];
    const widthNote = outPin && outPin.bits.length > 1 ? `${outPin.bits.length}b` : '';
    const aluFill = meta.isRtlSymbol ? 'var(--vsch-rtl-mux-bg, #fdf9c8)' : 'var(--vsch-alu-bg, #eef2ff)';
    const aluStroke = meta.isRtlSymbol ? 'var(--vsch-rtl-mux-fg, #222222)' : 'var(--vsch-alu-fg, #4338ca)';
    const aluText = meta.isRtlSymbol ? 'var(--vsch-rtl-mux-fg, #222222)' : 'var(--vsch-alu-fg, #3730a3)';
    const typeLabel = meta.isRtlSymbol
      ? `<text class="vsch-mux-type-label" x="${cx.toFixed(1)}" y="${(h + 11).toFixed(1)}" text-anchor="middle">${escapeXml(meta.badge)}</text>`
      : '';
    bodySvg =
      `<circle class="vsch-shape-main" cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="${aluFill}" stroke="${aluStroke}" stroke-width="1.7"/>` +
      `<text x="${cx}" y="${(cy + (widthNote ? 1 : 5)).toFixed(1)}" text-anchor="middle" font-size="${meta.glyph.length > 2 ? 12 : 15}" font-weight="800" fill="${aluText}">${escapeXml(meta.glyph)}</text>` +
      (widthNote ? `<text x="${cx}" y="${(cy + 13).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="600" fill="${meta.isRtlSymbol ? aluText : 'var(--vsch-inst-fg, #6366f1)'}">${escapeXml(widthNote)}</text>` : '') +
      typeLabel;
    showPinLabels = false;
  }

  // --- 3. IEEE Curved Logic Gates (`AND`, `NAND`, `OR`, `NOR`, `XOR`, `XNOR`, `NOT`, `INV`, `BUF`) ---
  else if (family === 'gate') {
    showPinLabels = false;
    const gateFill = meta.isRtlSymbol ? 'var(--vsch-rtl-mux-bg, #fdf9c8)' : 'var(--vsch-gate-bg, #eff6ff)';
    const gateStroke = meta.isRtlSymbol ? 'var(--vsch-rtl-mux-fg, #222222)' : 'var(--vsch-gate-fg, #1d4ed8)';
    const gateText = meta.isRtlSymbol ? 'var(--vsch-rtl-mux-fg, #222222)' : 'var(--vsch-gate-fg, #1e40af)';
    const bubbleR = meta.invert ? 3.6 : 0;
    const gx1 = x1 - (meta.invert ? bubbleR * 2 : 0);
    const gbw = gx1 - x0;
    const gy0 = 5;
    const gy1 = h - 5;
    const gh = gy1 - gy0;
    const gym = h / 2;

    let gatePath = '';
    let extraXorArc = '';
    if (meta.shape === 'tri') {
      gatePath = `M ${x0} ${gy0} L ${gx1} ${gym} L ${x0} ${gy1} Z`;
    } else if (meta.shape === 'and') {
      const xm = x0 + gbw * 0.5;
      const rx = gbw * 0.5;
      const ry = gh / 2;
      gatePath = `M ${x0} ${gy0} L ${xm.toFixed(1)} ${gy0} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 1 ${xm.toFixed(1)} ${gy1} L ${x0} ${gy1} Z`;
    } else {
      // IEEE OR / XOR curved ogive contour
      const off = meta.shape === 'xor' ? 5 : 0;
      const bx = x0 + off;
      const c1x = bx + (gx1 - bx) * 0.55;
      const backDepth = bx + 9;
      gatePath =
        `M ${bx} ${gy0} ` +
        `C ${c1x.toFixed(1)} ${gy0}, ${(gx1 - 6).toFixed(1)} ${(gym - gh * 0.24).toFixed(1)}, ${gx1} ${gym} ` +
        `C ${(gx1 - 6).toFixed(1)} ${(gym + gh * 0.24).toFixed(1)}, ${c1x.toFixed(1)} ${gy1}, ${bx} ${gy1} ` +
        `Q ${backDepth.toFixed(1)} ${gym}, ${bx} ${gy0} Z`;
      if (meta.shape === 'xor') {
        extraXorArc = `<path d="M ${x0} ${gy0} Q ${(x0 + 9).toFixed(1)} ${gym}, ${x0} ${gy1}" fill="none" stroke="${gateStroke}" stroke-width="1.6" stroke-linecap="round"/>`;
      }
    }

    const bubbleSvg = meta.invert
      ? `<circle cx="${(gx1 + bubbleR).toFixed(1)}" cy="${gym}" r="${bubbleR}" fill="${gateFill}" stroke="${gateStroke}" stroke-width="1.6"/>`
      : '';
    const gateTypeLabel = meta.isRtlSymbol
      ? `<text class="vsch-mux-type-label" x="${((x0 + x1) / 2).toFixed(1)}" y="${(h + 11).toFixed(1)}" text-anchor="middle">${escapeXml(meta.badge)}</text>`
      : '';

    bodySvg =
      extraXorArc +
      `<path class="vsch-shape-main" d="${gatePath}" fill="${gateFill}" stroke="${gateStroke}" stroke-width="1.6" stroke-linejoin="round"/>` +
      bubbleSvg +
      `<text x="${((x0 + gx1) / 2 - (meta.shape === 'tri' ? 6 : 1)).toFixed(1)}" y="${(gym + 3.2).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${gateText}">${escapeXml(meta.label)}</text>` +
      gateTypeLabel;
  }

  // --- 4. Xilinx Buffers (`IBUF`, `OBUF`, `BUFG`) ---
  else if (family === 'buf_io' || family === 'bufg') {
    showPinLabels = false;
    const isBufg = family === 'bufg';
    const isObuf = meta.badge.startsWith('OBUF');
    const fill = isBufg
      ? 'var(--vsch-bufg-bg, #fef9c3)'
      : isObuf
        ? 'var(--vsch-port-out-bg, #ccfbf1)'
        : 'var(--vsch-port-in-bg, #fef3c7)';
    const stroke = isBufg
      ? 'var(--vsch-bufg-fg, #ca8a04)'
      : isObuf
        ? 'var(--vsch-port-out-fg, #0d9488)'
        : 'var(--vsch-port-in-fg, #d97706)';
    const gy0 = 5;
    const gy1 = h - 5;
    const gym = h / 2;
    const bufgBar = isBufg
      ? `<line x1="${x0 + 5}" y1="${gy0 + 6}" x2="${x0 + 5}" y2="${gy1 - 6}" stroke="${stroke}" stroke-width="1.5"/>`
      : '';
    bodySvg =
      `<polygon class="vsch-shape-main" points="${x0},${gy0} ${x1},${gym} ${x0},${gy1}" fill="${fill}" stroke="${stroke}" stroke-width="1.7" stroke-linejoin="round"/>` +
      bufgBar +
      `<text x="${(x0 + bw * 0.36).toFixed(1)}" y="${(gym + 3.2).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${stroke}">${escapeXml(meta.badge)}</text>`;
  }

  // --- 5. Xilinx Artix-7 `LUT1..LUT6` with `INIT=16'h...` Badge ---
  else if (family === 'lut') {
    const lut = node.lutInfo;
    const initText = lut ? lut.shortBadge : 'LUT';
    bodySvg =
      `<rect class="vsch-shape-main" x="${x0}" y="2" width="${bw}" height="${h - 4}" rx="4" fill="var(--vsch-lut-bg, #f8fafc)" stroke="var(--vsch-lut-fg, #334155)" stroke-width="1.6"/>` +
      `<path d="M ${x0} 6 Q ${x0} 2 ${x0 + 4} 2 L ${x1 - 4} 2 Q ${x1} 2 ${x1} 6 L ${x1} 20 L ${x0} 20 Z" fill="var(--vsch-lut-hdr, #312e81)"/>` +
      `<text x="${(x0 + bw / 2).toFixed(1)}" y="14.5" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${escapeXml(meta.badge)}</text>` +
      `<rect x="${x0 + 18}" y="${(h / 2 - 1).toFixed(1)}" width="${Math.max(40, bw - 34)}" height="16" rx="3" fill="var(--vsch-lut-pill-bg, #eef2ff)" stroke="var(--vsch-lut-pill-fg, #6366f1)" stroke-width="0.9"/>` +
      `<text x="${(x0 + 18 + Math.max(40, bw - 34) / 2).toFixed(1)}" y="${(h / 2 + 10.2).toFixed(1)}" text-anchor="middle" font-size="8.2" font-weight="700" fill="var(--vsch-lut-pill-text, #3730a3)">${escapeXml(initText)}</text>`;
  }

  // --- 6. Xilinx `FDRE`/`FDCE`/`FDSE`/`FDPE` & RTL `$dff`/`$adff`/`$sdff` ---
  else if (family === 'fd_xc7' || family === 'dff_rtl') {
    const outPin = node.eastPins?.[0];
    const widthSub = outPin && outPin.bits.length > 1 ? `[${outPin.bits.length - 1}:0]` : '';
    bodySvg =
      `<rect class="vsch-shape-main" x="${x0}" y="2" width="${bw}" height="${h - 4}" rx="4" fill="var(--vsch-fd-bg, #e0f2fe)" stroke="var(--vsch-fd-fg, #0284c7)" stroke-width="1.7"/>` +
      `<path d="M ${x0} 6 Q ${x0} 2 ${x0 + 4} 2 L ${x1 - 4} 2 Q ${x1} 2 ${x1} 6 L ${x1} 20 L ${x0} 20 Z" fill="var(--vsch-fd-hdr, #0369a1)"/>` +
      `<text x="${(x0 + bw / 2).toFixed(1)}" y="14.5" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">${escapeXml(meta.badge)}${escapeXml(widthSub)}</text>`;
  }

  // --- 6B. Vivado Elaborated RTL Register (`RTL_REG_ASYNC` / `RTL_REG_SYNC`) ---
  else if (family === 'reg_rtl') {
    const outPin = node.eastPins?.[0];
    const isMultiBit = outPin && outPin.bits.length > 1;
    const hasNorth = (node.northPins || []).length > 0;
    const topY = hasNorth ? 9 : 2;
    const bodyH = h - topY - 2;
    const regFill = 'var(--vsch-rtl-mux-bg, #fdf9c8)';
    const regStroke = 'var(--vsch-rtl-mux-fg, #222222)';
    const stackSvg = isMultiBit
      ? `<rect x="${x0 + 4}" y="${topY - 4}" width="${bw}" height="${bodyH}" rx="2" fill="${regFill}" stroke="${regStroke}" stroke-width="1.1" opacity="0.75"/>` +
        `<rect x="${x0 + 2}" y="${topY - 2}" width="${bw}" height="${bodyH}" rx="2" fill="${regFill}" stroke="${regStroke}" stroke-width="1.2" opacity="0.88"/>`
      : '';
    bodySvg =
      stackSvg +
      `<rect class="vsch-shape-main" x="${x0}" y="${topY}" width="${bw}" height="${bodyH}" rx="2" fill="${regFill}" stroke="${regStroke}" stroke-width="1.6"/>` +
      `<text class="vsch-mux-type-label" x="${(x0 + bw / 2).toFixed(1)}" y="${(h + 12).toFixed(1)}" text-anchor="middle">${escapeXml(meta.badge)}</text>`;
  }

  // --- 7. Xilinx Artix-7 `CARRY4` Vertical Carry-Chain Block ---
  else if (family === 'carry4') {
    const midX = x0 + bw / 2;
    bodySvg =
      `<rect class="vsch-shape-main" x="${x0}" y="2" width="${bw}" height="${h - 4}" rx="4" fill="var(--vsch-c4-bg, #faf5ff)" stroke="var(--vsch-c4-fg, #7e22ce)" stroke-width="1.7"/>` +
      `<path d="M ${x0} 6 Q ${x0} 2 ${x0 + 4} 2 L ${x1 - 4} 2 Q ${x1} 2 ${x1} 6 L ${x1} 21 L ${x0} 21 Z" fill="var(--vsch-c4-hdr, #6b21a8)"/>` +
      `<text x="${midX.toFixed(1)}" y="15" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff">CARRY4</text>` +
      // Internal vertical carry chain spine emblem
      `<line x1="${midX.toFixed(1)}" y1="${h - 14}" x2="${midX.toFixed(1)}" y2="30" stroke="var(--vsch-c4-spine, rgba(126,34,206,0.35))" stroke-width="2" stroke-dasharray="3 2"/>` +
      `<polygon points="${(midX - 4).toFixed(1)},34 ${(midX + 4).toFixed(1)},34 ${midX.toFixed(1)},27" fill="var(--vsch-c4-spine, rgba(126,34,206,0.5))"/>` +
      `<text x="${midX.toFixed(1)}" y="${(h / 2 + 6).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="700" fill="var(--vsch-c4-fg, #7e22ce)" opacity="0.75">MUXCY/XORCY</text>`;
  }

  // --- 8. Block RAM (`RAMB18E1` / `RAMB36E1`) & `DSP48E1` & Hierarchical Submodules ---
  else {
    const isBram = family === 'bram';
    const isDsp = family === 'dsp';
    const isHier = family === 'hier';
    const hdrFill = isBram ? '#0f766e' : isDsp ? '#9a3412' : isHier ? '#1e40af' : '#334155';
    const boxFill = isBram
      ? 'var(--vsch-bram-bg, #f0fdfa)'
      : isDsp
        ? 'var(--vsch-dsp-bg, #fff7ed)'
        : isHier
          ? 'var(--vsch-hier-bg, #eff6ff)'
          : 'var(--vsch-box-bg, #f8fafc)';
    const boxStroke = isBram ? '#0d9488' : isDsp ? '#ea580c' : isHier ? '#2563eb' : '#475569';
    const innerFrame = isHier
      ? `<rect x="${x0 + 3}" y="23" width="${bw - 6}" height="${h - 28}" rx="2" fill="none" stroke="${boxStroke}" stroke-width="0.8" stroke-dasharray="3 2" opacity="0.5"/>`
      : '';
    const isExpandable = Boolean(node.isExpandableSubmodule || meta.isExpandableSubmodule);
    const cleanBadge = node.cleanType || meta.cleanType || meta.badge;
    const clipX = x0 + 5;
    const clipRight = x1 - (isExpandable ? 21 : 5);
    const clipW = Math.max(12, clipRight - clipX);
    const clipId = toSafeSvgId('vsch-hdr-clip', node.id);
    const truncatedBadge = truncateLabelToPx(cleanBadge, clipW - 2, 6.2);
    const titleX = clipX + clipW / 2;
    const hierPlusBadge = isExpandable
      ? `<g class="vsch-hier-badge vsch-hier-toggle" data-hier-toggle-id="${escapeXml(node.id)}" transform="translate(${(x1 - 18.5).toFixed(1)},4.5)">` +
          `<title>Click [+] to expand submodule ${escapeXml(cleanBadge)}${node.paramsSummary ? ` (${escapeXml(node.paramsSummary)})` : ''} in-place</title>` +
          `<rect x="0" y="0" width="15" height="13" rx="2.5"/>` +
          `<text x="7.5" y="9.8" text-anchor="middle">+</text>` +
        `</g>`
      : '';
    bodySvg =
      `<defs><clipPath id="${clipId}"><rect x="${clipX.toFixed(1)}" y="2" width="${clipW.toFixed(1)}" height="19"/></clipPath></defs>` +
      `<rect class="vsch-shape-main" x="${x0}" y="2" width="${bw}" height="${h - 4}" rx="4" fill="${boxFill}" stroke="${boxStroke}" stroke-width="1.7"/>` +
      `<path d="M ${x0} 6 Q ${x0} 2 ${x0 + 4} 2 L ${x1 - 4} 2 Q ${x1} 2 ${x1} 6 L ${x1} 21 L ${x0} 21 Z" fill="${hdrFill}"/>` +
      `<text x="${titleX.toFixed(1)}" y="15" text-anchor="middle" font-size="10" font-weight="800" fill="#ffffff" clip-path="url(#${clipId})">${escapeXml(truncatedBadge)}</text>` +
      hierPlusBadge +
      innerFrame;
  }

  // Render Pin Stubs, Clock Wedges `>`, and Pin Labels
  const muxGeo = family === 'mux' ? (node.muxGeo || getMuxGeometry(node)) : null;
  const pinEls = node.pins.map((pin) => {
    const busCls = pin.bits.length > 1 ? ' is-bus' : '';

    if (family === 'mux' && muxGeo) {
      if (pin.side === 'SOUTH') {
        const t = Math.max(0, Math.min(1, (pin.x - muxGeo.x0) / muxGeo.bodyW));
        const edgeY = snapHalf(muxGeo.bodyBottom - t * muxGeo.inset);
        return (
          `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
            `<line class="vsch-pin-stub${busCls}" x1="${pin.x}" y1="${edgeY}" x2="${pin.x}" y2="${muxGeo.height}"/>` +
            `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3.4"/>` +
            `<text class="vsch-pin-label" x="${(pin.x - 5).toFixed(1)}" y="${(muxGeo.bodyBottom + 13).toFixed(1)}" text-anchor="end">${escapeXml(pin.displayLabel)}</text>` +
          `</g>`
        );
      }
      const isWest = pin.side === 'WEST';
      const sx1 = isWest ? 0 : muxGeo.x1;
      const sx2 = isWest ? muxGeo.x0 : muxGeo.width;
      const labelX = isWest ? (muxGeo.x0 - 4) : (muxGeo.x1 + 4);
      const labelY = snapHalf(pin.y - 4.5);
      return (
        `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
          `<line class="vsch-pin-stub${busCls}" x1="${sx1}" y1="${pin.y}" x2="${sx2}" y2="${pin.y}"/>` +
          `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3.4"/>` +
          `<text class="vsch-pin-label" x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${isWest ? 'end' : 'start'}">${escapeXml(pin.displayLabel)}</text>` +
        `</g>`
      );
    }

    if (pin.side === 'NORTH') {
      const topY = family === 'reg_rtl' ? 9 : 2;
      return (
        `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
          `<line class="vsch-pin-stub${busCls}" x1="${pin.x}" y1="0" x2="${pin.x}" y2="${topY}"/>` +
          `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3.4"/>` +
          `<text class="vsch-pin-label" x="${pin.x}" y="${topY + 11}" text-anchor="middle">${escapeXml(pin.displayLabel)}</text>` +
        `</g>`
      );
    }

    const isWest = pin.side === 'WEST';
    const sx1 = isWest ? 0 : x1;
    const sx2 = isWest ? x0 : w;

    let clockWedge = '';
    let labelX = isWest ? x0 + 4 : x1 - 4;
    if (pin.isClock && isWest && (family === 'fd_xc7' || family === 'dff_rtl' || family === 'reg_rtl' || family === 'bram' || family === 'dsp')) {
      const wedgeStroke = family === 'reg_rtl' ? 'var(--vsch-rtl-mux-fg, #222222)' : 'var(--vsch-fd-fg, #0284c7)';
      clockWedge = `<polygon points="${x0},${pin.y - 4.5} ${x0 + 6.5},${pin.y} ${x0},${pin.y + 4.5}" fill="none" stroke="${wedgeStroke}" stroke-width="1.3"/>`;
      labelX = x0 + 8.5;
    }

    const pinText = showPinLabels
      ? `<text class="vsch-pin-label" x="${labelX}" y="${(pin.y + 3.2).toFixed(1)}" text-anchor="${isWest ? 'start' : 'end'}">${escapeXml(pin.displayLabel)}</text>`
      : '';

    return (
      `<g class="vsch-pin-group" data-pin-id="${escapeXml(pin.id)}">` +
        `<line class="vsch-pin-stub${busCls}" x1="${sx1}" y1="${pin.y}" x2="${sx2}" y2="${pin.y}"/>` +
        clockWedge +
        `<circle class="vsch-pin-dot" cx="${pin.x}" cy="${pin.y}" r="3.4"/>` +
        pinText +
      `</g>`
    );
  });

  const cleanType = node.cleanType || meta.cleanType || parseYosysModuleType(node.type).baseName;
  const paramsSuffix = node.paramsSummary ? `\nParams: ${node.paramsSummary}` : '';
  const searchTokens = `${node.name} ${node.shortName} ${cleanType} ${meta.badge} ${node.paramsSummary || ''} ${node.instPath || ''}`.toLowerCase();
  const titleTip = node.lutInfo
    ? `${node.name} (${cleanType})\n${node.lutInfo.initLiteral} — ${node.lutInfo.classification}\n${node.lutInfo.sopExpression}`
    : `${node.name} (${cleanType})${paramsSuffix}`;

  const hasNorthPins = (node.northPins || []).length > 0;
  const finalInstX = hasNorthPins ? x0 : instLabelX;
  const finalInstAnchor = hasNorthPins ? 'start' : 'middle';
  const expandAttr = (node.isExpandableSubmodule || meta.isExpandableSubmodule)
    ? ` data-expandable-module="${escapeXml(node.type)}"`
    : '';
  const instPathAttr = node.instPath
    ? ` data-inst-path="${escapeXml(node.instPath)}"`
    : '';
  const markRingSvg = node.markColor
    ? `<rect class="vsch-mark-ring" x="-4" y="-4" width="${(w + 8).toFixed(1)}" height="${(h + 8).toFixed(1)}" rx="6" fill="none" stroke="${escapeXml(node.markColor)}" stroke-width="2.6" stroke-dasharray="6 2.5"/>`
    : '';

  return (
    `<g class="vsch-node vsch-node-cell${node.markColor ? ' is-marked' : ''}" transform="translate(${x},${y})" data-node-id="${escapeXml(node.id)}" data-node-kind="cell" data-search="${escapeXml(searchTokens)}"${instPathAttr}${expandAttr}>` +
      `<title>${escapeXml(titleTip)}</title>` +
      markRingSvg +
      `<text class="vsch-inst-label" x="${finalInstX.toFixed(1)}" y="-3.5" text-anchor="${finalInstAnchor}">${escapeXml(node.shortName)}</text>` +
      bodySvg +
      pinEls.join('') +
    `</g>`
  );
}

/**
 * Wraps the rendered scene into a complete standalone `<svg>` document string (used for `.SVG` & `.PNG` export
 * and headless Node tests).
 */
export function buildStandaloneSvgDocument(laidOutGraph, { dark = false } = {}) {
  const bg = dark ? '#0f172a' : '#f8fafc';
  const gridDot = dark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.2)';
  const themeVars = dark
    ? `
      --vsch-canvas-bg: #0f172a;
      --vsch-wire-1b: #93c5fd;
      --vsch-wire-bus: #60a5fa;
      --vsch-wire-const: #64748b;
      --vsch-rtl-wire-1b: #4ade80;
      --vsch-rtl-wire-bus: #4ade80;
      --vsch-pwr-fg: #4ade80;
      --vsch-cond-fg: #e2e8f0;
      --vsch-mux-type-fg: #cbd5e1;
      --vsch-rtl-mux-bg: #464022;
      --vsch-rtl-mux-fg: #e5d283;
      --vsch-pill-bg: rgba(15, 23, 42, 0.92);
      --vsch-pill-border: rgba(100, 116, 139, 0.5);
      --vsch-slice-fg: #7dd3fc;
      --vsch-pin-stub: #94a3b8;
      --vsch-inst-fg: #94a3b8;
      --vsch-pin-fg: #e2e8f0;
      --vsch-text-strong: #f8fafc;
      --vsch-port-in-bg: #452708;
      --vsch-port-in-fg: #fbbf24;
      --vsch-port-out-bg: #083344;
      --vsch-port-out-fg: #2dd4bf;
      --vsch-lut-bg: #1e293b;
      --vsch-lut-fg: #818cf8;
      --vsch-lut-pill-bg: #312e81;
      --vsch-lut-pill-fg: #818cf8;
      --vsch-lut-pill-text: #e0e7ff;
      --vsch-fd-bg: #0c2d48;
      --vsch-fd-fg: #38bdf8;
      --vsch-mux-bg: #3b2506;
      --vsch-mux-fg: #fbbf24;
      --vsch-alu-bg: #1e1b4b;
      --vsch-alu-fg: #a5b4fc;
      --vsch-gate-bg: #172554;
      --vsch-gate-fg: #60a5fa;
      --vsch-c4-bg: #2e1065;
      --vsch-c4-fg: #c084fc;
      --vsch-const0-bg: #1e293b;
      --vsch-const0-fg: #94a3b8;
      --vsch-const1-bg: #064e3b;
      --vsch-const1-fg: #34d399;
      --vsch-hier-bg: #172554;
      --vsch-hier-container-bg: rgba(23, 37, 84, 0.56);
      --vsch-hier-container-bg-alt: rgba(12, 74, 110, 0.54);
      --vsch-hier-container-stroke: #3b82f6;
      --vsch-hier-container-stroke-alt: #38bdf8;
      --vsch-hier-container-hdr: #1d4ed8;
      --vsch-hier-container-hdr-alt: #0284c7;
    `
    : '';

  const w = laidOutGraph.width;
  const h = laidOutGraph.height;
  const sceneSvg = renderSchematicSceneSvg(laidOutGraph);

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" class="vsch-svg-root" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="${themeVars.replace(/\s+/g, ' ').trim()}">` +
      `<defs>` +
        `<pattern id="vsch-export-grid" width="20" height="20" patternUnits="userSpaceOnUse">` +
          `<circle cx="10" cy="10" r="0.9" fill="${gridDot}"/>` +
        `</pattern>` +
      `</defs>` +
      `<style>${EMBEDDED_SVG_RULES}</style>` +
      `<rect width="100%" height="100%" fill="${bg}"/>` +
      `<rect width="100%" height="100%" fill="url(#vsch-export-grid)"/>` +
      sceneSvg +
    `</svg>`
  );
}

/* ============================================================================
 * Interactive Vivado 2025.2 Schematic Viewer UI Component
 * ============================================================================ */

function injectViewerStyles() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.getElementById(STYLE_TAG_ID)) return;

  const style = document.createElement('style');
  style.id = STYLE_TAG_ID;
  style.textContent = `
    .vsch-wrapper {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 320px;
      background: var(--vsch-canvas-bg, #f8fafc);
      color: var(--vsch-ui-fg, #1e293b);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      overflow: hidden;
      --vsch-toolbar-bg: #f1f5f9;
      --vsch-toolbar-border: #cbd5e1;
      --vsch-btn-bg: #ffffff;
      --vsch-btn-border: #cbd5e1;
      --vsch-btn-hover: #e2e8f0;
      --vsch-grid-dot: rgba(100, 116, 139, 0.22);
    }

    [data-theme="dark"] .vsch-wrapper,
    .theme-dark .vsch-wrapper,
    .dark .vsch-wrapper,
    body.dark-mode .vsch-wrapper {
      --vsch-canvas-bg: #0b1220;
      --vsch-ui-fg: #e2e8f0;
      --vsch-toolbar-bg: #111827;
      --vsch-toolbar-border: #263248;
      --vsch-btn-bg: #1e293b;
      --vsch-btn-border: #334155;
      --vsch-btn-hover: #293548;
      --vsch-grid-dot: rgba(148, 163, 184, 0.16);
      --vsch-wire-1b: #93c5fd;
      --vsch-wire-bus: #60a5fa;
      --vsch-wire-const: #64748b;
      --vsch-rtl-wire-1b: #4ade80;
      --vsch-rtl-wire-bus: #4ade80;
      --vsch-pwr-fg: #4ade80;
      --vsch-cond-fg: #e2e8f0;
      --vsch-mux-type-fg: #cbd5e1;
      --vsch-rtl-mux-bg: #464022;
      --vsch-rtl-mux-fg: #e5d283;
      --vsch-pill-bg: rgba(15, 23, 42, 0.92);
      --vsch-pill-border: rgba(100, 116, 139, 0.5);
      --vsch-slice-fg: #7dd3fc;
      --vsch-pin-stub: #94a3b8;
      --vsch-inst-fg: #94a3b8;
      --vsch-pin-fg: #e2e8f0;
      --vsch-text-strong: #f8fafc;
      --vsch-port-in-bg: #452708;
      --vsch-port-in-fg: #fbbf24;
      --vsch-port-out-bg: #083344;
      --vsch-port-out-fg: #2dd4bf;
      --vsch-lut-bg: #1e293b;
      --vsch-lut-fg: #818cf8;
      --vsch-lut-pill-bg: #312e81;
      --vsch-lut-pill-fg: #818cf8;
      --vsch-lut-pill-text: #e0e7ff;
      --vsch-fd-bg: #0c2d48;
      --vsch-fd-fg: #38bdf8;
      --vsch-mux-bg: #3b2506;
      --vsch-mux-fg: #fbbf24;
      --vsch-alu-bg: #1e1b4b;
      --vsch-alu-fg: #a5b4fc;
      --vsch-gate-bg: #172554;
      --vsch-gate-fg: #60a5fa;
      --vsch-c4-bg: #2e1065;
      --vsch-c4-fg: #c084fc;
      --vsch-bram-bg: #042f2e;
      --vsch-dsp-bg: #431407;
      --vsch-hier-bg: #172554;
      --vsch-hier-container-bg: rgba(23, 37, 84, 0.56);
      --vsch-hier-container-bg-alt: rgba(12, 74, 110, 0.54);
      --vsch-hier-container-stroke: #3b82f6;
      --vsch-hier-container-stroke-alt: #38bdf8;
      --vsch-hier-container-hdr: #1d4ed8;
      --vsch-hier-container-hdr-alt: #0284c7;
      --vsch-box-bg: #1e293b;
      --vsch-const0-bg: #1e293b;
      --vsch-const0-fg: #94a3b8;
      --vsch-const1-bg: #064e3b;
      --vsch-const1-fg: #34d399;
      --vsch-constb-bg: #172554;
      --vsch-constb-fg: #60a5fa;
    }

    .vsch-toolbar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      padding: 6px 10px;
      background: var(--vsch-toolbar-bg);
      border-bottom: 1px solid var(--vsch-toolbar-border);
      z-index: 5;
      font-size: 12px;
    }

    .vsch-mode-group {
      display: inline-flex;
      border: 1px solid var(--vsch-btn-border);
      border-radius: 5px;
      overflow: hidden;
      background: var(--vsch-btn-bg);
    }

    .vsch-mode-btn {
      border: none;
      background: transparent;
      color: var(--vsch-ui-fg);
      padding: 4px 10px;
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.12s, color 0.12s;
    }
    .vsch-mode-btn + .vsch-mode-btn {
      border-left: 1px solid var(--vsch-btn-border);
    }
    .vsch-mode-btn:hover {
      background: var(--vsch-btn-hover);
    }
    .vsch-mode-btn.is-active {
      background: #0284c7;
      color: #ffffff;
    }

    .vsch-search-wrap {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .vsch-search-input {
      width: 185px;
      padding: 4px 8px;
      font-size: 11.5px;
      border: 1px solid var(--vsch-btn-border);
      border-radius: 4px;
      background: var(--vsch-btn-bg);
      color: var(--vsch-ui-fg);
      outline: none;
    }
    .vsch-search-input:focus {
      border-color: #0284c7;
      box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.18);
    }

    .vsch-search-count {
      font-size: 10.5px;
      font-family: monospace;
      opacity: 0.78;
      min-width: 32px;
    }

    .vsch-search-dropdown {
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      width: 260px;
      max-height: 220px;
      overflow-y: auto;
      background: var(--vsch-btn-bg);
      border: 1px solid var(--vsch-btn-border);
      border-radius: 5px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22);
      z-index: 25;
      display: none;
    }
    .vsch-search-dropdown.is-open {
      display: block;
    }
    .vsch-search-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 5px 8px;
      font-size: 11px;
      cursor: pointer;
      border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    }
    .vsch-search-item:hover {
      background: rgba(2, 132, 199, 0.15);
    }
    .vsch-search-badge {
      font-size: 9.5px;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 3px;
      background: rgba(2, 132, 199, 0.14);
      color: #0284c7;
    }

    .vsch-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      font-size: 11.5px;
      font-weight: 600;
      border: 1px solid var(--vsch-btn-border);
      border-radius: 4px;
      background: var(--vsch-btn-bg);
      color: var(--vsch-ui-fg);
      cursor: pointer;
      transition: background 0.12s;
    }
    .vsch-btn:hover {
      background: var(--vsch-btn-hover);
    }

    .vsch-sep {
      width: 1px;
      height: 18px;
      background: var(--vsch-toolbar-border);
      margin: 0 2px;
    }

    .vsch-zoom-pill {
      font-family: monospace;
      font-size: 11px;
      min-width: 44px;
      text-align: center;
      font-weight: 600;
    }

    .vsch-stats-pill {
      margin-left: auto;
      padding: 3px 9px;
      border-radius: 999px;
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 11px;
      font-weight: 600;
      background: rgba(2, 132, 199, 0.12);
      color: var(--vsch-ui-fg);
      border: 1px solid rgba(2, 132, 199, 0.28);
      white-space: nowrap;
    }

    .vsch-viewport {
      position: relative;
      flex: 1;
      width: 100%;
      height: 100%;
      overflow: hidden;
      cursor: grab;
      background-color: var(--vsch-canvas-bg);
      background-image: radial-gradient(var(--vsch-grid-dot) 1px, transparent 1px);
      background-size: 20px 20px;
    }
    .vsch-viewport.is-panning {
      cursor: grabbing;
    }
    .vsch-viewport.no-grid {
      background-image: none;
    }

    .vsch-canvas-svg {
      width: 100%;
      height: 100%;
      display: block;
    }

    .vsch-empty-state {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px;
      pointer-events: none;
      opacity: 0.78;
    }
    .vsch-empty-title {
      font-size: 14px;
      font-weight: 700;
      margin-bottom: 6px;
    }
    .vsch-empty-sub {
      font-size: 12px;
      max-width: 440px;
      line-height: 1.45;
      opacity: 0.85;
    }

    .vsch-lut-drawer {
      position: absolute;
      right: 12px;
      bottom: 12px;
      width: 300px;
      max-height: 250px;
      overflow-y: auto;
      background: var(--vsch-btn-bg);
      border: 1px solid var(--vsch-btn-border);
      border-radius: 6px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
      padding: 9px 11px;
      font-size: 11px;
      z-index: 10;
      display: none;
    }
    .vsch-lut-drawer.is-visible {
      display: block;
    }
    .vsch-lut-title {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 700;
      margin-bottom: 4px;
      color: #0284c7;
    }
    .vsch-lut-eq {
      font-family: monospace;
      font-size: 10.5px;
      padding: 4px 6px;
      border-radius: 4px;
      background: rgba(99, 102, 241, 0.1);
      margin: 5px 0;
      word-break: break-word;
    }
    .vsch-tt-table {
      width: 100%;
      border-collapse: collapse;
      font-family: monospace;
      font-size: 10px;
      margin-top: 4px;
    }
    .vsch-tt-table th,
    .vsch-tt-table td {
      border: 1px solid rgba(148, 163, 184, 0.25);
      padding: 1.5px 4px;
      text-align: center;
    }
    .vsch-tt-one {
      font-weight: 700;
      color: #059669;
      background: rgba(16, 185, 129, 0.1);
    }

    /* Hierarchy Drill-Down Breadcrumb Bar */
    .vsch-breadcrumb-bar {
      display: none;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      background: var(--vsch-toolbar-bg);
      border-bottom: 1px solid var(--vsch-toolbar-border);
      font-size: 11.5px;
      z-index: 4;
      flex-wrap: wrap;
    }
    .vsch-breadcrumb-bar.is-visible {
      display: flex;
    }
    .vsch-bc-prefix {
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      opacity: 0.65;
      margin-right: 4px;
    }
    .vsch-bc-item {
      border: 1px solid transparent;
      background: transparent;
      color: #0284c7;
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 11px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 3px;
      cursor: pointer;
    }
    .vsch-bc-item:hover {
      background: var(--vsch-btn-hover);
      border-color: var(--vsch-btn-border);
    }
    .vsch-bc-item.is-current {
      color: var(--vsch-ui-fg);
      cursor: default;
      background: rgba(2, 132, 199, 0.12);
      border-color: rgba(2, 132, 199, 0.28);
    }
    .vsch-bc-sep {
      opacity: 0.5;
      font-weight: 700;
      user-select: none;
    }
    .vsch-bc-parent-btn {
      margin-left: auto;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--vsch-btn-border);
      border-radius: 4px;
      background: var(--vsch-btn-bg);
      color: var(--vsch-ui-fg);
      cursor: pointer;
    }
    .vsch-bc-parent-btn:hover {
      background: var(--vsch-btn-hover);
    }

    /* Fanin / Fanout Cone Floating Banner */
    .vsch-cone-banner {
      position: absolute;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      display: none;
      align-items: center;
      gap: 8px;
      padding: 5px 10px 5px 12px;
      border-radius: 999px;
      background: var(--vsch-btn-bg);
      color: var(--vsch-ui-fg);
      border: 1.5px solid #0284c7;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18);
      font-size: 11.5px;
      font-weight: 600;
      z-index: 14;
      white-space: nowrap;
    }
    .vsch-cone-banner.is-visible {
      display: inline-flex;
    }
    .vsch-cone-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #0284c7;
      flex-shrink: 0;
    }
    .vsch-cone-btn {
      border: 1px solid var(--vsch-btn-border);
      background: var(--vsch-toolbar-bg);
      color: var(--vsch-ui-fg);
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 10.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .vsch-cone-btn:hover {
      background: #0284c7;
      border-color: #0284c7;
      color: #ffffff;
    }

    /* Schematic Node Context Menu */
    .vsch-ctx-menu {
      position: fixed;
      z-index: 10050;
      min-width: 215px;
      max-width: 310px;
      padding: 4px 0;
      background: var(--viv-bg-dropdown, #ffffff);
      color: var(--viv-text-primary, #181c23);
      border: 1px solid var(--viv-border-strong, #b6beca);
      border-radius: 4px;
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.24), 0 2px 6px rgba(15, 23, 42, 0.12);
      font-family: var(--viv-font-sans, "Segoe UI", -apple-system, Roboto, sans-serif);
      font-size: 12px;
      user-select: none;
    }
    [data-theme="dark"] .vsch-ctx-menu,
    body.dark-theme .vsch-ctx-menu {
      background: #1e242d;
      color: #e2e8f0;
      border-color: #334155;
    }
    .vsch-ctx-header {
      padding: 4px 11px 5px;
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 10.5px;
      font-weight: 700;
      color: #0284c7;
      border-bottom: 1px solid var(--viv-border-subtle, #e4e7ec);
      margin-bottom: 3px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .vsch-ctx-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 5px 12px;
      border: none;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      white-space: nowrap;
    }
    .vsch-ctx-item:hover:not(:disabled) {
      background: var(--viv-bg-row-selected, #dbeafe);
    }
    [data-theme="dark"] .vsch-ctx-item:hover:not(:disabled),
    body.dark-theme .vsch-ctx-item:hover:not(:disabled) {
      background: #1e3a5f;
    }
    .vsch-ctx-item:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .vsch-ctx-hint {
      margin-left: auto;
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 10px;
      opacity: 0.65;
    }
    .vsch-ctx-sep {
      height: 1px;
      margin: 4px 8px;
      background: var(--viv-border-subtle, #e4e7ec);
    }
    [data-theme="dark"] .vsch-ctx-sep,
    body.dark-theme .vsch-ctx-sep {
      background: #334155;
    }
    .vsch-ctx-swatch {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      display: inline-block;
      border: 1px solid rgba(0, 0, 0, 0.25);
      flex-shrink: 0;
    }

    ${EMBEDDED_SVG_RULES}
  `;
  document.head.appendChild(style);
}

export class VivadoSchematicViewer {
  /**
   * @param {HTMLElement|null} containerEl
   * @param {{
   *   onSelectObject?: Function,
   *   onModeChange?: Function,
   *   onRequestImplPlacements?: Function,
   *   onGoToSource?: Function,
   *   onHighlightInDevice?: Function
   * }} [options]
   */
  constructor(containerEl, {
    onSelectObject,
    onModeChange,
    onRequestImplPlacements,
    onGoToSource,
    onHighlightInDevice
  } = {}) {
    this.containerEl = containerEl || null;
    this.onSelectObject = typeof onSelectObject === 'function' ? onSelectObject : null;
    this.onModeChange = typeof onModeChange === 'function' ? onModeChange : null;
    this._onRequestImplPlacements =
      typeof onRequestImplPlacements === 'function' ? onRequestImplPlacements : null;
    this.onRequestImplPlacements = this._onRequestImplPlacements;
    this.onGoToSource = typeof onGoToSource === 'function' ? onGoToSource : null;
    this.onHighlightInDevice = typeof onHighlightInDevice === 'function' ? onHighlightInDevice : null;

    this.mode = 'rtl';
    this.topModule = '';
    this.cachedNetlists = { rtl: null, xc7: null, impl: null };
    this.implPlacements = null;
    this.currentLayout = null;
    this.selectedId = null;
    this.selectedKind = null;

    // Hierarchy drill-down stack, in-place expanded submodules, fanin/fanout cone filter, and cell mark colors
    this.hierarchyStack = [];
    this.expandedInstPaths = new Set();
    this.markedCells = new Map(); // cellName -> colorHex
    this.activeCone = null;       // { direction, rootCellName, rootNodeId, nodeIds, netIds }
    this._ctxMenuEl = null;
    this._boundCloseCtx = null;

    this.transform = { x: 24, y: 24, scale: 1 };
    this.searchMatches = [];
    this.searchCursor = -1;
    this._destroyed = false;
    this._boundResize = null;

    if (this.containerEl && typeof document !== 'undefined') {
      injectViewerStyles();
      this._buildDom();
      this._bindInteractions();
    }
  }

  get rtlJson() {
    return this.cachedNetlists.rtl;
  }

  get xc7Json() {
    return this.cachedNetlists.xc7;
  }

  /**
   * Pulls latest implementation placements from the host callback when not yet cached.
   */
  async _pullImplPlacementsIfNeeded() {
    if (this.implPlacements !== null) return this.implPlacements;
    if (typeof this._onRequestImplPlacements !== 'function') return null;
    try {
      const pulled = await this._onRequestImplPlacements();
      if (pulled !== undefined && pulled !== null) {
        if (
          typeof pulled === 'object' &&
          ('implPlacements' in pulled || 'xc7Json' in pulled || 'implJson' in pulled)
        ) {
          if (pulled.xc7Json) this.cachedNetlists.xc7 = pulled.xc7Json;
          if (pulled.implJson) this.cachedNetlists.impl = pulled.implJson;
          if (pulled.topModule) this.topModule = pulled.topModule;
          if (pulled.implPlacements !== undefined) {
            this.implPlacements = pulled.implPlacements;
          }
        } else if (typeof pulled === 'object') {
          this.implPlacements = pulled;
        }
      }
    } catch (_err) {
      // Ignore host callback errors and keep current placement state
    }
    return this.implPlacements;
  }

  /**
   * Stores Post-Route placement map (`cellName -> { loc, bel, clockRegion, pin }`)
   * and immediately re-renders if the viewer is currently active in `'impl'` mode.
   */
  async setImplPlacements(implPlacements, { autoRenderIfActive = true } = {}) {
    this.implPlacements = implPlacements !== undefined ? implPlacements : null;
    const activeImplJson = this.cachedNetlists.impl || this.cachedNetlists.xc7;
    if (autoRenderIfActive && this.mode === 'impl' && this.implPlacements !== null && activeImplJson) {
      return this.renderNetlist(activeImplJson, {
        mode: 'impl',
        topModule: this.topModule,
        implPlacements: this.implPlacements,
      });
    }
    return null;
  }

  /**
   * Optionally caches Elaborated RTL, Artix-7 Synthesized, and Implemented netlists/placements
   * so the toolbar mode switcher toggles instantaneously. Partial updates preserve omitted fields.
   */
  async setNetlists(opts = {}) {
    const {
      rtlJson,
      xc7Json,
      implJson,
      implPlacements,
      topModule,
      defaultMode = null,
    } = opts || {};

    if (rtlJson !== undefined && rtlJson !== null) this.cachedNetlists.rtl = rtlJson;
    if (xc7Json !== undefined && xc7Json !== null) this.cachedNetlists.xc7 = xc7Json;
    if (implJson !== undefined && implJson !== null) this.cachedNetlists.impl = implJson;
    if (implPlacements !== undefined) this.implPlacements = implPlacements;
    if (topModule) this.topModule = topModule;

    const hasImplNetlist = Boolean(this.cachedNetlists.impl || this.cachedNetlists.xc7);
    const currentModeAvailable =
      this.mode === 'impl'
        ? hasImplNetlist && this.implPlacements !== null
        : Boolean(this.cachedNetlists[this.mode]);

    const targetMode =
      defaultMode ||
      (currentModeAvailable
        ? this.mode
        : (this.cachedNetlists.xc7 ? 'xc7' : 'rtl'));

    if (targetMode === 'impl' && this.implPlacements === null) {
      await this._pullImplPlacementsIfNeeded();
    }

    const activeJson = targetMode === 'impl'
      ? (this.cachedNetlists.impl || this.cachedNetlists.xc7)
      : targetMode === 'xc7'
        ? this.cachedNetlists.xc7
        : this.cachedNetlists.rtl;
    if (activeJson && (targetMode !== 'impl' || this.implPlacements !== null)) {
      return this.renderNetlist(activeJson, {
        mode: targetMode,
        topModule: this.topModule,
        implPlacements: this.implPlacements,
      });
    }
    this._updateModeButtons();
    return null;
  }

  /**
   * Renders a Yosys `write_json` netlist (`mode`: `'rtl' | 'xc7' | 'impl'`) with ELK orthogonal routing.
   */
  async renderNetlist(
    yosysJson,
    {
      mode = 'rtl',
      topModule = '',
      rtlJson = null,
      xc7Json = null,
      implPlacements = undefined,
      _preserveHierarchy = false,
      _preserveExpanded = false,
      _targetModule = ''
    } = {}
  ) {
    const normalizedMode = mode === 'impl' ? 'impl' : (mode === 'xc7' ? 'xc7' : 'rtl');
    const prevTopModule = this.topModule;
    this.mode = normalizedMode;
    if (topModule && !_preserveHierarchy) this.topModule = topModule;
    if (!_preserveExpanded) {
      const nextMod = _targetModule || topModule || this.topModule;
      if (!prevTopModule || (nextMod && nextMod !== prevTopModule) || !_preserveHierarchy) {
        this.expandedInstPaths.clear();
      }
    }
    if (rtlJson) this.cachedNetlists.rtl = rtlJson;
    if (xc7Json) this.cachedNetlists.xc7 = xc7Json;
    if (implPlacements !== undefined && implPlacements !== null) {
      this.implPlacements = implPlacements;
    }
    if (yosysJson) this.cachedNetlists[normalizedMode] = yosysJson;

    if (normalizedMode === 'impl' && this.implPlacements === null) {
      await this._pullImplPlacementsIfNeeded();
    }

    this._updateModeButtons();
    this._closeContextMenu();

    const effectiveJson =
      yosysJson ||
      (normalizedMode === 'impl'
        ? (this.cachedNetlists.impl || this.cachedNetlists.xc7)
        : this.cachedNetlists[normalizedMode]);

    if (!effectiveJson) {
      this.currentLayout = null;
      this.activeCone = null;
      if (!_preserveHierarchy) this.hierarchyStack = [];
      this._renderBreadcrumbBar();
      this._renderConeBanner();
      this._renderEmptyState(
        normalizedMode === 'impl'
          ? 'Implemented Post-Route netlist not loaded yet — click "Run Implementation" in Flow Navigator.'
          : 'No Netlist Available for Selected Mode'
      );
      return null;
    }

    const renderModuleName = _targetModule || this.topModule;
    const graph = buildSchematicGraph(effectiveJson, {
      mode: normalizedMode,
      topModule: renderModuleName,
      placementsByName: normalizedMode === 'impl' ? this.implPlacements : null,
      expandedInstPaths: this.expandedInstPaths
    });
    if (normalizedMode === 'impl' && this.implPlacements !== null && graph?.nodes) {
      const applyImplPlacements = (g) => {
        for (const node of g.nodes || []) {
          const lookupKeys = [
            node.rawName,
            node.name,
            node.shortName,
            node.displayLabel,
            node.meta?.rawName,
          ].filter(Boolean);
          let p = null;
          for (const k of lookupKeys) {
            if (this.implPlacements[k]) {
              p = this.implPlacements[k];
              break;
            }
          }
          if (p) {
            const locStr = p.pin ? `${p.loc} (${p.pin})` : p.loc;
            node.meta = { ...(node.meta || {}), loc: p.loc, bel: p.bel, clockRegion: p.clockRegion, pin: p.pin };
            node.stats = { ...(node.stats || {}), loc: p.loc, bel: p.bel, clockRegion: p.clockRegion, pin: p.pin };
            if (node.kind === 'cell' && locStr) {
              node.shortName = `${node.shortName || node.name} [${locStr}]`;
            } else if (node.kind === 'port' && locStr) {
              node.displayLabel = `${node.displayLabel || node.name} [${p.pin || p.loc}]`;
            }
          }
          if (node.isExpandedContainer && node.innerGraph) {
            applyImplPlacements(node.innerGraph);
          }
        }
      };
      applyImplPlacements(graph);
    }

    // Apply any active mark colors onto graph nodes (including expanded inner subgraphs) before SVG generation
    if (this.markedCells.size > 0 && graph?.nodes) {
      const applyMarks = (g) => {
        for (const node of g.nodes || []) {
          const c = this._getNodeMarkColor(node);
          if (c) node.markColor = c;
          if (node.isExpandedContainer && node.innerGraph) applyMarks(node.innerGraph);
        }
      };
      applyMarks(graph);
    }

    if (!_preserveHierarchy) {
      if (graph.topModule) this.topModule = graph.topModule;
      this.hierarchyStack = graph.topModule
        ? [{ moduleName: graph.topModule, instanceName: graph.topModule }]
        : [];
    }

    const laidOut = await runElkSchematicLayout(graph);
    this.currentLayout = laidOut;
    this.activeCone = null;
    this.clearSelection();
    this._renderBreadcrumbBar();
    this._renderConeBanner();

    if (this.els) {
      this.els.statsPill.textContent =
        `Cells: ${laidOut.stats.cells} | Nets: ${laidOut.stats.nets} | Ports: ${laidOut.stats.ports}`;

      if (laidOut.nodes.length === 0) {
        this._renderEmptyState(`Module "${laidOut.topModule || 'top'}" contains no ports or cells.`);
      } else {
        this.els.emptyState.style.display = 'none';
        this.els.sceneGroup.innerHTML = renderSchematicSceneSvg(laidOut);
        this.fitToScreen();
      }

      if (this.els.searchInput.value.trim()) {
        this._applySearchQuery(this.els.searchInput.value.trim(), { jump: false });
      }
    }

    return {
      topModule: laidOut.topModule,
      mode: normalizedMode,
      width: laidOut.width,
      height: laidOut.height,
      stats: laidOut.stats,
      svg: !this.els ? buildStandaloneSvgDocument(laidOut) : undefined
    };
  }

  getStats() {
    return this.currentLayout?.stats || { cells: 0, nets: 0, ports: 0 };
  }

  /* ------------------------------------------------------------------------
   * DOM Construction & Event Wiring
   * ------------------------------------------------------------------------ */

  _buildDom() {
    this.containerEl.innerHTML = `
      <div class="vsch-wrapper">
        <div class="vsch-toolbar" role="toolbar" aria-label="Vivado Schematic Controls">
          <div class="vsch-mode-group">
            <button type="button" class="vsch-mode-btn is-active" data-vsch-mode="rtl" title="Elaborated RTL Design (Word-Level Operators)">Elaborated RTL</button>
            <button type="button" class="vsch-mode-btn" data-vsch-mode="xc7" title="Synthesized Artix-7 (xc7a35tcpg236-1 Primitives)">Synthesized Artix-7 (XC7)</button>
            <button type="button" class="vsch-mode-btn" data-vsch-mode="impl" title="Implemented Post-Route Schematic with SLICE / IOB Placement Locations">Implemented (Post-Route)</button>
          </div>

          <div class="vsch-sep"></div>

          <div class="vsch-search-wrap">
            <input type="search" class="vsch-search-input" placeholder="Search cell, port, net..." aria-label="Search schematic objects"/>
            <span class="vsch-search-count"></span>
            <div class="vsch-search-dropdown"></div>
          </div>

          <div class="vsch-sep"></div>

          <button type="button" class="vsch-btn" data-vsch-action="zoom-out" title="Zoom Out">−</button>
          <span class="vsch-zoom-pill">100%</span>
          <button type="button" class="vsch-btn" data-vsch-action="zoom-in" title="Zoom In">+</button>
          <button type="button" class="vsch-btn" data-vsch-action="fit" title="Fit Schematic to Screen">Fit</button>
          <button type="button" class="vsch-btn" data-vsch-action="grid" title="Toggle Sheet Grid">Grid</button>
          <button type="button" class="vsch-btn" data-vsch-action="expand-all" title="Expand All Hierarchical Submodules In-Place">Expand All</button>
          <button type="button" class="vsch-btn" data-vsch-action="collapse-all" title="Collapse All Expanded Submodules">Collapse All</button>

          <div class="vsch-sep"></div>

          <button type="button" class="vsch-btn" data-vsch-action="export-svg" title="Download Standalone .SVG Schematic">Export .SVG</button>
          <button type="button" class="vsch-btn" data-vsch-action="export-png" title="Download High-DPI .PNG Schematic">Export .PNG</button>

          <div class="vsch-stats-pill">Cells: 0 | Nets: 0 | Ports: 0</div>
        </div>

        <div class="vsch-breadcrumb-bar" role="navigation" aria-label="Schematic Hierarchy Path"></div>

        <div class="vsch-viewport" tabindex="0">
          <div class="vsch-cone-banner" role="status" aria-live="polite"></div>

          <svg class="vsch-canvas-svg" xmlns="http://www.w3.org/2000/svg">
            <g class="vsch-panzoom-root">
              <g class="vsch-scene"></g>
            </g>
          </svg>

          <div class="vsch-empty-state">
            <div class="vsch-empty-title">Vivado Schematic Viewer — Ready</div>
            <div class="vsch-empty-sub">Run <b>Open Elaborated Design</b> or <b>Run Synthesis</b> from the Flow Navigator to inspect RTL operators and Artix-7 LUT/FDRE/CARRY4 primitives.</div>
          </div>

          <div class="vsch-lut-drawer" aria-live="polite"></div>
        </div>
      </div>
    `;

    const root = this.containerEl.querySelector('.vsch-wrapper');
    this.els = {
      root,
      toolbar: root.querySelector('.vsch-toolbar'),
      breadcrumbBar: root.querySelector('.vsch-breadcrumb-bar'),
      coneBanner: root.querySelector('.vsch-cone-banner'),
      modeBtns: [...root.querySelectorAll('[data-vsch-mode]')],
      searchInput: root.querySelector('.vsch-search-input'),
      searchCount: root.querySelector('.vsch-search-count'),
      searchDropdown: root.querySelector('.vsch-search-dropdown'),
      zoomPill: root.querySelector('.vsch-zoom-pill'),
      statsPill: root.querySelector('.vsch-stats-pill'),
      viewport: root.querySelector('.vsch-viewport'),
      svg: root.querySelector('.vsch-canvas-svg'),
      panZoomGroup: root.querySelector('.vsch-panzoom-root'),
      sceneGroup: root.querySelector('.vsch-scene'),
      emptyState: root.querySelector('.vsch-empty-state'),
      lutDrawer: root.querySelector('.vsch-lut-drawer')
    };
  }

  _bindInteractions() {
    const { toolbar, viewport, searchInput, searchDropdown } = this.els;

    // Toolbar buttons & mode switcher
    toolbar.addEventListener('click', (ev) => {
      const modeBtn = ev.target.closest('[data-vsch-mode]');
      if (modeBtn) {
        const targetMode = modeBtn.getAttribute('data-vsch-mode');
        this._handleModeSwitch(targetMode);
        return;
      }

      const actionBtn = ev.target.closest('[data-vsch-action]');
      if (!actionBtn) return;
      const act = actionBtn.getAttribute('data-vsch-action');
      if (act === 'zoom-in') this.zoomIn();
      else if (act === 'zoom-out') this.zoomOut();
      else if (act === 'fit') this.fitToScreen();
      else if (act === 'grid') viewport.classList.toggle('no-grid');
      else if (act === 'expand-all') this.expandAllSubmodules();
      else if (act === 'collapse-all') this.collapseAllSubmodules();
      else if (act === 'export-svg') this.exportSvg();
      else if (act === 'export-png') this.exportPng();
    });

    // Live Search & Enter-to-Cycle
    searchInput.addEventListener('input', () => {
      this._applySearchQuery(searchInput.value.trim(), { jump: false, openDropdown: true });
    });
    searchInput.addEventListener('focus', () => {
      if (this.searchMatches.length > 0) {
        searchDropdown.classList.add('is-open');
      }
    });
    searchInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && this.searchMatches.length > 0) {
        ev.preventDefault();
        this.searchCursor = (this.searchCursor + 1) % this.searchMatches.length;
        this._jumpToMatch(this.searchMatches[this.searchCursor]);
        this._updateSearchCounter();
      } else if (ev.key === 'Escape') {
        searchDropdown.classList.remove('is-open');
      }
    });

    searchDropdown.addEventListener('click', (ev) => {
      const item = ev.target.closest('[data-match-idx]');
      if (!item) return;
      const idx = parseInt(item.getAttribute('data-match-idx'), 10);
      if (this.searchMatches[idx]) {
        this.searchCursor = idx;
        this._jumpToMatch(this.searchMatches[idx]);
        this._updateSearchCounter();
        searchDropdown.classList.remove('is-open');
      }
    });

    // Mouse-wheel zoom centered on cursor
    viewport.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const rect = viewport.getBoundingClientRect();
        const cx = ev.clientX - rect.left;
        const cy = ev.clientY - rect.top;
        const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
        this._zoomAtPoint(factor, cx, cy);
      },
      { passive: false }
    );

    // Drag pan + Click selection on wires, cells, and ports
    let dragState = null;
    viewport.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      searchDropdown.classList.remove('is-open');
      dragState = {
        pointerId: ev.pointerId,
        startX: ev.clientX,
        startY: ev.clientY,
        origX: this.transform.x,
        origY: this.transform.y,
        moved: false,
        downTarget: ev.target
      };
      viewport.setPointerCapture?.(ev.pointerId);
    });

    viewport.addEventListener('pointermove', (ev) => {
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      const dx = ev.clientX - dragState.startX;
      const dy = ev.clientY - dragState.startY;
      if (!dragState.moved && Math.hypot(dx, dy) > 4) {
        dragState.moved = true;
        viewport.classList.add('is-panning');
      }
      if (dragState.moved) {
        this.transform.x = dragState.origX + dx;
        this.transform.y = dragState.origY + dy;
        this._applyTransform();
      }
    });

    const finishPointer = (ev) => {
      if (!dragState || ev.pointerId !== dragState.pointerId) return;
      viewport.classList.remove('is-panning');
      viewport.releasePointerCapture?.(ev.pointerId);

      if (!dragState.moved) {
        this._handleCanvasClick(dragState.downTarget || ev.target);
      }
      dragState = null;
    };

    viewport.addEventListener('pointerup', finishPointer);
    viewport.addEventListener('pointercancel', finishPointer);

    // Double-click hierarchical submodule cell or expanded container to toggle in-place expand/collapse
    viewport.addEventListener('dblclick', (ev) => {
      if (!this.currentLayout) return;
      if (ev.target?.closest?.('.vsch-hier-toggle')) return;
      const nodeEl = ev.target?.closest?.('.vsch-node-cell');
      if (!nodeEl) return;
      const nodeId = nodeEl.getAttribute('data-node-id');
      const node = this.currentLayout.nodeById.get(nodeId);
      if (node && (node.isExpandedContainer || this._isExpandableSubmodule(node))) {
        ev.preventDefault();
        ev.stopPropagation();
        this.toggleExpandSubmodule(node.id);
      }
    });

    // Right-click Vivado context menu on schematic cells/ports
    viewport.addEventListener('contextmenu', (ev) => {
      if (!this.currentLayout) return;
      const nodeEl = ev.target?.closest?.('.vsch-node');
      if (!nodeEl) {
        this._closeContextMenu();
        return;
      }
      const nodeId = nodeEl.getAttribute('data-node-id');
      const node = this.currentLayout.nodeById.get(nodeId);
      if (!node) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.selectNode(nodeId);
      this._openNodeContextMenu(node, ev.clientX, ev.clientY);
    });

    // Breadcrumb bar navigation
    if (this.els.breadcrumbBar) {
      this.els.breadcrumbBar.addEventListener('click', (ev) => {
        const bcBtn = ev.target.closest('[data-bc-idx]');
        if (bcBtn) {
          const idx = parseInt(bcBtn.getAttribute('data-bc-idx'), 10);
          if (Number.isFinite(idx)) this.navigateBreadcrumb(idx);
          return;
        }
        if (ev.target.closest('[data-bc-parent]')) {
          if (this.hierarchyStack.length > 1) {
            this.navigateBreadcrumb(this.hierarchyStack.length - 2);
          }
        }
      });
    }

    // Floating cone banner actions
    if (this.els.coneBanner) {
      this.els.coneBanner.addEventListener('click', (ev) => {
        if (ev.target.closest('[data-cone-clear]')) {
          this.clearConeFilter();
        } else if (ev.target.closest('[data-cone-fit]')) {
          this._fitToActiveCone();
        }
      });
    }

    // Close schematic context menu on outside click
    this._boundCloseCtx = (ev) => {
      if (this._ctxMenuEl && !this._ctxMenuEl.contains(ev.target)) {
        this._closeContextMenu();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', this._boundCloseCtx, true);
    }

    // Keyboard shortcuts when schematic viewport has focus
    viewport.addEventListener('keydown', (ev) => {
      if (ev.key === 'f' || ev.key === 'F') this.fitToScreen();
      else if (ev.key === '+' || ev.key === '=') this.zoomIn();
      else if (ev.key === '-') this.zoomOut();
      else if (ev.key === 'Escape') {
        if (this._ctxMenuEl) this._closeContextMenu();
        else if (this.activeCone) this.clearConeFilter();
        else this.clearSelection();
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      this._boundResize = new ResizeObserver(() => {
        if (this.currentLayout && this.transform.autoFitPending) {
          this.fitToScreen();
        }
      });
      this._boundResize.observe(viewport);
    }
  }

  async _handleModeSwitch(targetMode) {
    if (targetMode !== 'rtl' && targetMode !== 'xc7' && targetMode !== 'impl') return;
    const prevMode = this.mode;
    this.mode = targetMode;
    this._updateModeButtons();

    if (targetMode === 'impl' && this.implPlacements === null) {
      await this._pullImplPlacementsIfNeeded();
    }

    const targetJson = targetMode === 'impl'
      ? (this.cachedNetlists.impl || this.cachedNetlists.xc7)
      : this.cachedNetlists[targetMode];
    if (targetJson && (targetMode !== 'impl' || this.implPlacements !== null)) {
      await this.renderNetlist(targetJson, {
        mode: targetMode,
        topModule: this.topModule,
        implPlacements: this.implPlacements,
      });
    } else if (prevMode !== targetMode || !this.currentLayout) {
      this._renderEmptyState(
        targetMode === 'impl'
          ? 'Implemented Post-Route netlist not loaded yet — click "Run Implementation" in Flow Navigator.'
          : targetMode === 'xc7'
            ? 'Synthesized Artix-7 (XC7) netlist not loaded yet — click "Run Synthesis" in Flow Navigator.'
            : 'Elaborated RTL netlist not loaded yet — click "Open Elaborated Design" in Flow Navigator.'
      );
    }

    if (this.onModeChange) {
      this.onModeChange(targetMode);
    }
  }

  focusCellByName(cellName) {
    if (!cellName || !this.currentLayout?.nodes?.length) return false;
    const q = String(cellName).trim().toLowerCase();
    const qClean = q.replace(/^\\/, '');
    const visibleNodes = this.currentLayout.nodes.filter((n) => !n.isInnerPort);
    const match =
      visibleNodes.find((n) => {
        const raw = String(n.rawName || '').toLowerCase();
        const name = String(n.name || '').toLowerCase();
        const shortN = String(n.shortName || '').toLowerCase();
        const instP = String(n.instPath || '').toLowerCase();
        const metaRaw = String(n.meta?.rawName || '').toLowerCase();
        return raw === q || name === qClean || shortN === qClean || instP === qClean || metaRaw === q;
      }) ||
      visibleNodes.find((n) =>
        String(n.name || '').toLowerCase().includes(qClean) ||
        String(n.shortName || '').toLowerCase().includes(qClean) ||
        String(n.instPath || '').toLowerCase().includes(qClean) ||
        String(n.cleanType || '').toLowerCase().includes(qClean) ||
        String(n.displayLabel || '').toLowerCase().includes(qClean)
      );
    if (!match) return false;
    if (typeof this._jumpToMatch === 'function') {
      this._jumpToMatch({ kind: match.kind || 'cell', id: match.id, label: match.shortName || match.name, node: match });
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------------
   * Hierarchy Expansion / Drill-Down & Breadcrumb Bar
   * ------------------------------------------------------------------------ */

  _getActiveNetlistJson() {
    if (this.mode === 'impl') {
      return this.cachedNetlists.impl || this.cachedNetlists.xc7 || this.cachedNetlists.rtl;
    }
    if (this.mode === 'xc7') {
      return this.cachedNetlists.xc7 || this.cachedNetlists.rtl;
    }
    return this.cachedNetlists.rtl || this.cachedNetlists.xc7;
  }

  _findJsonWithModule(moduleName) {
    if (!moduleName) return null;
    const candidates = [
      this._getActiveNetlistJson(),
      this.cachedNetlists.rtl,
      this.cachedNetlists.xc7,
      this.cachedNetlists.impl
    ].filter(Boolean);
    for (const json of candidates) {
      const mod = json?.modules?.[moduleName];
      if (mod && !isBlackboxYosysModule(mod)) {
        return json;
      }
    }
    return null;
  }

  _isExpandableSubmodule(node) {
    if (!node || node.kind !== 'cell') return false;
    if (node.isExpandableSubmodule || node.meta?.isExpandableSubmodule) return true;
    const json = this._findJsonWithModule(node.type);
    return Boolean(json && node.type !== this.currentLayout?.topModule);
  }

  /**
   * Toggles authentic Vivado in-place hierarchical expansion (`[+]` / `[-]`) for a submodule
   * instance by node ID or hierarchical `instPath` (e.g. `'u_db_btnU'` or `'u_player/u_rx'`).
   */
  async toggleExpandSubmodule(nodeIdOrInstPath) {
    if (!this.currentLayout || !nodeIdOrInstPath) return null;
    const node =
      this.currentLayout.nodeById.get(nodeIdOrInstPath) ||
      this.currentLayout.nodes.find((n) => n.instPath === nodeIdOrInstPath);

    if (node && !node.isExpandedContainer && !this._isExpandableSubmodule(node)) {
      return null;
    }

    const instPath = node?.instPath || node?.shortName || node?.name || String(nodeIdOrInstPath);
    if (!instPath) return null;

    if (this.expandedInstPaths.has(instPath)) {
      this.expandedInstPaths.delete(instPath);
      const prefix = `${instPath}/`;
      for (const p of [...this.expandedInstPaths]) {
        if (p.startsWith(prefix)) this.expandedInstPaths.delete(p);
      }
    } else {
      this.expandedInstPaths.add(instPath);
    }

    const activeMod = this.currentLayout.topModule || this.topModule;
    const sourceJson = this._findJsonWithModule(activeMod) || this._getActiveNetlistJson();
    if (!sourceJson) return null;

    return this.renderNetlist(sourceJson, {
      mode: this.mode,
      implPlacements: this.implPlacements,
      _preserveHierarchy: true,
      _preserveExpanded: true,
      _targetModule: activeMod
    });
  }

  /**
   * Recursively expands all hierarchical submodules in-place (bounded to 4 nesting levels / 32 instances).
   */
  async expandAllSubmodules() {
    if (!this.currentLayout) return null;
    const activeMod = this.currentLayout.topModule || this.topModule;
    const sourceJson = this._findJsonWithModule(activeMod) || this._getActiveNetlistJson();
    if (!sourceJson) return null;

    const MAX_EXPANDED = 32;
    const MAX_DEPTH = 4;
    for (let depth = 0; depth < MAX_DEPTH && this.expandedInstPaths.size < MAX_EXPANDED; depth++) {
      const probe = buildSchematicGraph(sourceJson, {
        mode: this.mode,
        topModule: activeMod,
        expandedInstPaths: this.expandedInstPaths
      });
      const discovered = [];
      const walk = (g) => {
        for (const n of g.nodes || []) {
          if (n.isExpandedContainer && n.innerGraph) {
            walk(n.innerGraph);
          } else if (n.isExpandableSubmodule && n.instPath && !this.expandedInstPaths.has(n.instPath)) {
            discovered.push(n.instPath);
          }
        }
      };
      walk(probe);
      if (discovered.length === 0) break;
      for (const p of discovered) {
        if (this.expandedInstPaths.size >= MAX_EXPANDED) break;
        this.expandedInstPaths.add(p);
      }
    }

    return this.renderNetlist(sourceJson, {
      mode: this.mode,
      implPlacements: this.implPlacements,
      _preserveHierarchy: true,
      _preserveExpanded: true,
      _targetModule: activeMod
    });
  }

  /**
   * Collapses all in-place expanded submodules back into compact Vivado hierarchical blocks.
   */
  async collapseAllSubmodules() {
    if (!this.currentLayout) return null;
    this.expandedInstPaths.clear();
    const activeMod = this.currentLayout.topModule || this.topModule;
    const sourceJson = this._findJsonWithModule(activeMod) || this._getActiveNetlistJson();
    if (!sourceJson) return null;

    return this.renderNetlist(sourceJson, {
      mode: this.mode,
      implPlacements: this.implPlacements,
      _preserveHierarchy: true,
      _preserveExpanded: true,
      _targetModule: activeMod
    });
  }

  async drillIntoModule(moduleName, instanceName = '') {
    if (!moduleName) return null;
    const sourceJson = this._findJsonWithModule(moduleName);
    if (!sourceJson) return null;

    if (this.hierarchyStack.length === 0) {
      const rootMod = this.currentLayout?.topModule || this.topModule || moduleName;
      this.hierarchyStack = [{ moduleName: rootMod, instanceName: rootMod }];
    }
    this.hierarchyStack.push({
      moduleName,
      instanceName: instanceName || moduleName
    });

    return this.renderNetlist(sourceJson, {
      mode: this.mode,
      implPlacements: this.implPlacements,
      _preserveHierarchy: true,
      _targetModule: moduleName
    });
  }

  async navigateBreadcrumb(idx) {
    const i = Number(idx);
    if (!Number.isInteger(i) || i < 0 || i >= this.hierarchyStack.length) return null;
    this.hierarchyStack = this.hierarchyStack.slice(0, i + 1);
    const entry = this.hierarchyStack[i];
    const sourceJson = this._findJsonWithModule(entry.moduleName) || this._getActiveNetlistJson();
    if (!sourceJson) return null;
    return this.renderNetlist(sourceJson, {
      mode: this.mode,
      implPlacements: this.implPlacements,
      _preserveHierarchy: true,
      _targetModule: entry.moduleName
    });
  }

  _renderBreadcrumbBar() {
    if (!this.els?.breadcrumbBar) return;
    if (!this.hierarchyStack || this.hierarchyStack.length <= 1) {
      this.els.breadcrumbBar.classList.remove('is-visible');
      this.els.breadcrumbBar.innerHTML = '';
      return;
    }

    const crumbs = this.hierarchyStack.map((item, idx) => {
      const isLast = idx === this.hierarchyStack.length - 1;
      const parsedMod = parseYosysModuleType(item.moduleName);
      const cleanMod = parsedMod.baseName;
      const label = idx === 0
        ? cleanMod
        : (item.instanceName && item.instanceName !== item.moduleName && item.instanceName !== cleanMod
          ? `${item.instanceName} (${cleanMod})`
          : cleanMod);
      const crumbTitle = parsedMod.paramsSummary ? `${cleanMod} — ${parsedMod.paramsSummary}` : cleanMod;
      const sep = idx > 0 ? '<span class="vsch-bc-sep">&rsaquo;</span>' : '';
      return (
        `${sep}<button type="button" class="vsch-bc-item${isLast ? ' is-current' : ''}" data-bc-idx="${idx}" title="${escapeXml(crumbTitle)}" ${isLast ? 'disabled' : ''}>` +
          `${escapeXml(label)}` +
        `</button>`
      );
    }).join('');

    this.els.breadcrumbBar.innerHTML =
      `<span class="vsch-bc-prefix">Hierarchy:</span>` +
      crumbs +
      `<button type="button" class="vsch-bc-parent-btn" data-bc-parent="true" title="Go up one hierarchy level">&uarr; Parent</button>`;
    this.els.breadcrumbBar.classList.add('is-visible');
  }

  /* ------------------------------------------------------------------------
   * Fanin / Fanout Cone Tracing
   * ------------------------------------------------------------------------ */

  _resolveNodeByCellName(cellName) {
    if (!cellName || !this.currentLayout?.nodes?.length) return null;
    if (this.currentLayout.nodeById.has(cellName)) {
      return this.currentLayout.nodeById.get(cellName);
    }
    const q = String(cellName).trim().toLowerCase();
    const qClean = q.replace(/^\\/, '');
    return (
      this.currentLayout.nodes.find((n) =>
        String(n.rawName || '').toLowerCase() === q ||
        String(n.name || '').toLowerCase() === qClean ||
        String(n.shortName || '').toLowerCase() === qClean
      ) ||
      this.currentLayout.nodes.find((n) =>
        String(n.name || '').toLowerCase().includes(qClean) ||
        String(n.shortName || '').toLowerCase().includes(qClean)
      ) ||
      null
    );
  }

  expandFaninCone(cellName) {
    return this._applyConeTrace(cellName, 'fanin');
  }

  expandFanoutCone(cellName) {
    return this._applyConeTrace(cellName, 'fanout');
  }

  _applyConeTrace(cellName, direction) {
    if (!this.currentLayout) return { ok: false, count: 0, nodeIds: [] };
    const rootNode = this._resolveNodeByCellName(cellName);
    if (!rootNode) return { ok: false, count: 0, nodeIds: [] };

    const visitedNodes = new Set([rootNode.id]);
    const visitedNets = new Set();
    const queue = [rootNode.id];

    // Build adjacency map for fast BFS
    const adj = new Map();
    for (const edge of this.currentLayout.edges) {
      const from = direction === 'fanin' ? edge.targetNodeId : edge.sourceNodeId;
      const to = direction === 'fanin' ? edge.sourceNodeId : edge.targetNodeId;
      if (!adj.has(from)) adj.set(from, []);
      adj.get(from).push({ nextId: to, netId: edge.netId });
    }

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      for (const link of adj.get(cur) || []) {
        if (link.netId) visitedNets.add(link.netId);
        if (!visitedNodes.has(link.nextId)) {
          visitedNodes.add(link.nextId);
          queue.push(link.nextId);
        }
      }
    }

    let cellCount = 0;
    for (const nid of visitedNodes) {
      const n = this.currentLayout.nodeById.get(nid);
      if (n && n.kind === 'cell') cellCount++;
    }

    this.activeCone = {
      direction,
      rootCellName: rootNode.shortName || rootNode.name,
      rootNodeId: rootNode.id,
      nodeIds: visitedNodes,
      netIds: visitedNets,
      cellCount
    };

    if (this.els) {
      this.els.sceneGroup.querySelectorAll('.vsch-node').forEach((el) => {
        const nid = el.getAttribute('data-node-id');
        const inCone = visitedNodes.has(nid);
        el.classList.toggle('is-dimmed', !inCone);
        el.classList.toggle('is-cone-root', nid === rootNode.id);
      });
      this.els.sceneGroup.querySelectorAll('.vsch-net-group').forEach((el) => {
        const netId = el.getAttribute('data-net-id');
        el.classList.toggle('is-dimmed', !visitedNets.has(netId));
      });
      this._renderConeBanner();
      this._fitToActiveCone();
    }

    return { ok: true, count: cellCount, nodeIds: [...visitedNodes] };
  }

  clearConeFilter() {
    this.activeCone = null;
    if (!this.els) return;
    this.els.sceneGroup.querySelectorAll('.vsch-node').forEach((el) => {
      el.classList.remove('is-dimmed', 'is-cone-root');
    });
    this.els.sceneGroup.querySelectorAll('.vsch-net-group').forEach((el) => {
      el.classList.remove('is-dimmed');
    });
    this._renderConeBanner();
    if (this.els.searchInput?.value.trim()) {
      this._applySearchQuery(this.els.searchInput.value.trim(), { jump: false });
    }
  }

  _renderConeBanner() {
    if (!this.els?.coneBanner) return;
    if (!this.activeCone) {
      this.els.coneBanner.classList.remove('is-visible');
      this.els.coneBanner.innerHTML = '';
      return;
    }
    const dirLabel = this.activeCone.direction === 'fanin' ? 'Fanin Cone' : 'Fanout Cone';
    const cnt = this.activeCone.cellCount;
    this.els.coneBanner.innerHTML =
      `<span class="vsch-cone-dot"></span>` +
      `<span>${dirLabel} of <code>${escapeXml(this.activeCone.rootCellName)}</code> (${cnt} ${cnt === 1 ? 'cell' : 'cells'})</span>` +
      `<button type="button" class="vsch-cone-btn" data-cone-fit="true">Fit Cone</button>` +
      `<button type="button" class="vsch-cone-btn" data-cone-clear="true">Show Full Schematic</button>`;
    this.els.coneBanner.classList.add('is-visible');
  }

  _fitToActiveCone() {
    if (!this.els || !this.currentLayout || !this.activeCone) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const nid of this.activeCone.nodeIds) {
      const n = this.currentLayout.nodeById.get(nid);
      if (!n) continue;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    if (!Number.isFinite(minX) || maxX <= minX) return;
    const rect = this.els.viewport.getBoundingClientRect();
    const vw = rect.width || 800;
    const vh = rect.height || 500;
    const pad = 54;
    const bw = Math.max(80, maxX - minX);
    const bh = Math.max(80, maxY - minY);
    const scale = Math.max(0.2, Math.min(1.6, Math.min((vw - pad * 2) / bw, (vh - pad * 2) / bh)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    this.transform.scale = scale;
    this.transform.x = vw / 2 - cx * scale;
    this.transform.y = vh / 2 - cy * scale;
    this.transform.autoFitPending = false;
    this._applyTransform();
  }

  /* ------------------------------------------------------------------------
   * Mark / Highlight Colors & Right-Click Context Menu
   * ------------------------------------------------------------------------ */

  _getNodeMarkColor(node) {
    if (!node || this.markedCells.size === 0) return null;
    const keys = [node.name, node.rawName, node.shortName].filter(Boolean);
    for (const k of keys) {
      if (this.markedCells.has(k)) return this.markedCells.get(k);
    }
    return null;
  }

  markCellColor(cellName, colorHex) {
    if (!cellName) return;
    const node = this._resolveNodeByCellName(cellName);
    const canonicalKey = node ? node.name : String(cellName).replace(/^\\/, '');
    if (!colorHex) {
      this.markedCells.delete(canonicalKey);
      if (node?.rawName) this.markedCells.delete(node.rawName);
      if (node?.shortName) this.markedCells.delete(node.shortName);
      if (node) node.markColor = null;
    } else {
      this.markedCells.set(canonicalKey, colorHex);
      if (node) node.markColor = colorHex;
    }
    this._applyMarksToDom();
  }

  clearAllMarks() {
    this.markedCells.clear();
    if (this.currentLayout?.nodes) {
      for (const n of this.currentLayout.nodes) {
        n.markColor = null;
      }
    }
    this._applyMarksToDom();
  }

  _applyMarksToDom() {
    if (!this.els || !this.currentLayout) return;
    const SVG_NS = 'http://www.w3.org/2000/svg';
    for (const node of this.currentLayout.nodes) {
      const domNode = this.els.sceneGroup.querySelector(`[data-node-id="${CSS.escape(node.id)}"]`);
      if (!domNode) continue;
      const color = this._getNodeMarkColor(node);
      node.markColor = color;
      const existingRing = domNode.querySelector('.vsch-mark-ring');
      if (!color) {
        domNode.classList.remove('is-marked');
        if (existingRing) existingRing.remove();
      } else {
        domNode.classList.add('is-marked');
        let ring = existingRing;
        if (!ring) {
          ring = document.createElementNS(SVG_NS, 'rect');
          ring.setAttribute('class', 'vsch-mark-ring');
          ring.setAttribute('x', '-4');
          ring.setAttribute('y', '-4');
          ring.setAttribute('width', (node.width + 8).toFixed(1));
          ring.setAttribute('height', (node.height + 8).toFixed(1));
          ring.setAttribute('rx', '6');
          ring.setAttribute('fill', 'none');
          ring.setAttribute('stroke-width', '2.6');
          ring.setAttribute('stroke-dasharray', '6 2.5');
          domNode.insertBefore(ring, domNode.firstChild);
        }
        ring.setAttribute('stroke', color);
      }
    }
  }

  _closeContextMenu() {
    if (this._ctxMenuEl) {
      this._ctxMenuEl.remove();
      this._ctxMenuEl = null;
    }
  }

  _openNodeContextMenu(node, clientX, clientY) {
    if (typeof document === 'undefined' || !node) return;
    this._closeContextMenu();

    const menu = document.createElement('div');
    menu.className = 'vsch-ctx-menu';
    menu.setAttribute('role', 'menu');

    const cleanNodeType = node.cleanType || parseYosysModuleType(node.type).baseName;
    const header = document.createElement('div');
    header.className = 'vsch-ctx-header';
    header.textContent = `${node.shortName || node.name} (${cleanNodeType})`;
    if (node.paramsSummary) header.title = `${cleanNodeType} — ${node.paramsSummary}`;
    menu.appendChild(header);

    const addItem = ({ label, hint = '', swatch = '', disabled = false, onClick }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'vsch-ctx-item';
      btn.setAttribute('role', 'menuitem');
      if (disabled) btn.disabled = true;
      if (swatch) {
        const dot = document.createElement('span');
        dot.className = 'vsch-ctx-swatch';
        dot.style.background = swatch;
        btn.appendChild(dot);
      }
      const lbl = document.createElement('span');
      lbl.textContent = label;
      btn.appendChild(lbl);
      if (hint) {
        const h = document.createElement('span');
        h.className = 'vsch-ctx-hint';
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

    const addSep = () => {
      const sep = document.createElement('div');
      sep.className = 'vsch-ctx-sep';
      menu.appendChild(sep);
    };

    let hasTopSection = false;
    if (node.srcFile) {
      hasTopSection = true;
      addItem({
        label: 'Go to Source',
        hint: `${node.srcFile.split('/').pop()}${node.srcLine ? `:${node.srcLine}` : ''}`,
        disabled: !this.onGoToSource,
        onClick: () => this.onGoToSource?.({ file: node.srcFile, line: node.srcLine || 1, symbol: node.name })
      });
    }

    if (this.mode === 'impl' || this.onHighlightInDevice) {
      hasTopSection = true;
      addItem({
        label: 'Highlight in Device',
        hint: node.meta?.loc || '',
        disabled: !this.onHighlightInDevice,
        onClick: () => this.onHighlightInDevice?.(node.rawName || node.name)
      });
    }

    if (node.isExpandedContainer) {
      hasTopSection = true;
      addItem({
        label: 'Collapse Submodule (-)',
        hint: cleanNodeType,
        onClick: () => this.toggleExpandSubmodule(node.id)
      });
      addItem({
        label: 'Open in Isolated Sheet (Drill Down)',
        hint: cleanNodeType,
        onClick: () => this.drillIntoModule(node.type, node.shortName || node.name)
      });
    } else if (this._isExpandableSubmodule(node)) {
      hasTopSection = true;
      addItem({
        label: 'Expand Submodule In-Place (+)',
        hint: cleanNodeType,
        onClick: () => this.toggleExpandSubmodule(node.id)
      });
      addItem({
        label: 'Open in Isolated Sheet (Drill Down)',
        hint: cleanNodeType,
        onClick: () => this.drillIntoModule(node.type, node.shortName || node.name)
      });
    }

    if (hasTopSection) addSep();

    addItem({
      label: 'Trace Fanin Cone',
      onClick: () => this.expandFaninCone(node.id)
    });
    addItem({
      label: 'Trace Fanout Cone',
      onClick: () => this.expandFanoutCone(node.id)
    });
    if (this.activeCone) {
      addItem({
        label: 'Show Full Schematic',
        onClick: () => this.clearConeFilter()
      });
    }

    addSep();

    addItem({ label: 'Mark Yellow', swatch: '#eab308', onClick: () => this.markCellColor(node.id, '#eab308') });
    addItem({ label: 'Mark Cyan', swatch: '#06b6d4', onClick: () => this.markCellColor(node.id, '#06b6d4') });
    addItem({ label: 'Mark Magenta', swatch: '#d946ef', onClick: () => this.markCellColor(node.id, '#d946ef') });
    addItem({ label: 'Mark Green', swatch: '#22c55e', onClick: () => this.markCellColor(node.id, '#22c55e') });

    if (this._getNodeMarkColor(node)) {
      addItem({ label: 'Clear Mark', onClick: () => this.markCellColor(node.id, null) });
    }
    if (this.markedCells.size > 0) {
      addItem({ label: 'Clear All Marks', onClick: () => this.clearAllMarks() });
    }

    document.body.appendChild(menu);
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const mw = menu.offsetWidth || 220;
    const mh = menu.offsetHeight || 260;
    const left = Math.max(6, Math.min(clientX, vw - mw - 8));
    const top = Math.max(6, Math.min(clientY, vh - mh - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    this._ctxMenuEl = menu;
  }

  _updateModeButtons() {
    if (!this.els) return;
    for (const btn of this.els.modeBtns) {
      const m = btn.getAttribute('data-vsch-mode');
      btn.classList.toggle('is-active', m === this.mode);
    }
  }

  _renderEmptyState(message) {
    if (!this.els) return;
    this.els.sceneGroup.innerHTML = '';
    this.els.lutDrawer.classList.remove('is-visible');
    this.els.statsPill.textContent = 'Cells: 0 | Nets: 0 | Ports: 0';
    this.els.emptyState.style.display = 'flex';
    const sub = this.els.emptyState.querySelector('.vsch-empty-sub');
    if (sub && message) sub.textContent = message;
  }

  /* ------------------------------------------------------------------------
   * Selection, Net Highlighting, LUT Truth-Table Drawer & Properties Callback
   * ------------------------------------------------------------------------ */

  _handleCanvasClick(targetEl) {
    if (!this.currentLayout || !targetEl) return;

    const toggleEl = targetEl.closest?.('.vsch-hier-toggle');
    if (toggleEl) {
      const toggleId = toggleEl.getAttribute('data-hier-toggle-id');
      if (toggleId) {
        this.toggleExpandSubmodule(toggleId);
      }
      return;
    }

    const nodeEl = targetEl.closest?.('.vsch-node');
    if (nodeEl) {
      const nodeId = nodeEl.getAttribute('data-node-id');
      this.selectNode(nodeId);
      return;
    }

    const netEl = targetEl.closest?.('[data-net-id]');
    if (netEl) {
      const netId = netEl.getAttribute('data-net-id');
      this.selectNet(netId);
      return;
    }

    this.clearSelection();
  }

  clearSelection() {
    this.selectedId = null;
    this.selectedKind = null;
    if (!this.els) return;
    this.els.sceneGroup.querySelectorAll('.is-selected').forEach((el) => el.classList.remove('is-selected'));
    this.els.sceneGroup.querySelectorAll('.is-net-active').forEach((el) => el.classList.remove('is-net-active'));
    this.els.lutDrawer.classList.remove('is-visible');
  }

  selectNode(nodeId) {
    if (!this.currentLayout) return;
    const node = this.currentLayout.nodeById.get(nodeId);
    if (!node) return;

    this.clearSelection();
    this.selectedId = nodeId;
    this.selectedKind = node.kind;

    if (this.els) {
      const domNode = this.els.sceneGroup.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`);
      if (domNode) domNode.classList.add('is-selected');

      // Highlight directly attached pins on this node
      for (const pin of node.pins) {
        const pinEl = this.els.sceneGroup.querySelector(`[data-pin-id="${CSS.escape(pin.id)}"]`);
        if (pinEl) pinEl.classList.add('is-net-active');
      }

      if (node.lutInfo) {
        this._renderLutDrawer(node);
      }
    }

    if (this.onSelectObject) {
      const kind = node.kind === 'port' ? 'port' : 'cell';
      const pinsList = (node.pins || []).map((p) => ({
        name: p.name,
        dir: p.direction || 'input',
        width: Array.isArray(p.bits) ? p.bits.length : 1,
        net: node.connections?.[p.name] || 'unconnected'
      }));
      const statsObj = {
        fanin: node.stats?.fanin ?? 0,
        fanout: node.stats?.fanout ?? 0,
        logicLevel: node.stats?.logicLevel ?? 0,
        loc: node.meta?.loc || node.stats?.loc || null,
        bel: node.meta?.bel || node.stats?.bel || null,
        clockRegion: node.meta?.clockRegion || node.stats?.clockRegion || null,
        pin: node.meta?.pin || node.stats?.pin || null,
        estimatedDelayNs: node.stats?.estimatedDelayNs ?? null
      };
      const cleanNodeType = node.cleanType || parseYosysModuleType(node.type).baseName;
      const richMeta = {
        kind,
        cellName: node.rawName || node.name,
        shortName: node.shortName,
        instPath: node.instPath || node.shortName || node.name,
        type: node.type,
        cleanType: cleanNodeType,
        paramsSummary: node.paramsSummary || '',
        mode: this.mode,
        pins: pinsList,
        initHex: node.lutInfo?.initLiteral || null,
        truthTable: node.lutInfo || null,
        srcFile: node.srcFile || null,
        srcLine: node.srcLine || null,
        loc: statsObj.loc,
        bel: statsObj.bel,
        clockRegion: statsObj.clockRegion,
        pin: statsObj.pin,
        isExpandableSubmodule: Boolean(node.isExpandableSubmodule),
        isExpandedContainer: Boolean(node.isExpandedContainer),
        stats: statsObj
      };
      this.onSelectObject({
        kind,
        name: node.name,
        rawName: node.rawName || node.name,
        shortName: node.shortName,
        instPath: node.instPath || node.shortName || node.name,
        type: cleanNodeType,
        rawType: node.type,
        paramsSummary: node.paramsSummary || '',
        mode: this.mode,
        srcFile: node.srcFile || null,
        srcLine: node.srcLine || null,
        loc: statsObj.loc,
        pins: pinsList,
        stats: statsObj,
        parameters: {
          ...node.parameters,
          ...(node.srcFile ? { SOURCE: `${node.srcFile}${node.srcLine ? `:${node.srcLine}` : ''}` } : {}),
          ...(statsObj.loc ? { LOC: statsObj.loc } : {}),
          ...(statsObj.bel ? { BEL: statsObj.bel } : {}),
          ...(node.lutInfo
            ? {
                FUNCTION: node.lutInfo.classification,
                EQUATION: node.lutInfo.sopExpression
              }
            : {})
        },
        connections: node.connections || {},
        lutInfo: node.lutInfo || null,
        meta: richMeta
      });
    }
  }

  selectNet(netId) {
    if (!this.currentLayout) return;
    const netMeta = this.currentLayout.netsById.get(netId);
    const netGeo = this.currentLayout.netGeometries.find((g) => g.netId === netId);
    if (!netMeta && !netGeo) return;

    this.clearSelection();
    this.selectedId = netId;
    this.selectedKind = 'net';

    const attachedPinIds = new Set();
    const attachedEndpoints = {};
    if (netGeo) {
      for (const edge of netGeo.edges) {
        attachedPinIds.add(edge.sourcePinId);
        attachedPinIds.add(edge.targetPinId);
        const sNode = this.currentLayout.nodeById.get(edge.sourceNodeId);
        const tNode = this.currentLayout.nodeById.get(edge.targetNodeId);
        const sPin = sNode?.pins.find((p) => p.id === edge.sourcePinId);
        const tPin = tNode?.pins.find((p) => p.id === edge.targetPinId);
        if (sNode && sPin) attachedEndpoints[`DRV:${sNode.shortName}.${sPin.name}`] = 'output';
        if (tNode && tPin) attachedEndpoints[`LOAD:${tNode.shortName}.${tPin.name}`] = edge.sliceLabel || 'input';
      }
    }

    if (this.els) {
      const netGroupEl = this.els.sceneGroup.querySelector(`.vsch-net-group[data-net-id="${CSS.escape(netId)}"]`);
      if (netGroupEl) netGroupEl.classList.add('is-selected');

      for (const pinId of attachedPinIds) {
        const pinEl = this.els.sceneGroup.querySelector(`[data-pin-id="${CSS.escape(pinId)}"]`);
        if (pinEl) pinEl.classList.add('is-net-active');
      }
    }

    if (this.onSelectObject) {
      const width = Math.max(1, netMeta?.bits?.size || (netGeo?.isBus ? 2 : 1));
      const fanout = netMeta?.loads?.length || 0;
      const statsObj = {
        fanin: netMeta?.driverLabel ? 1 : 0,
        fanout,
        logicLevel: null,
        loc: null,
        bel: null,
        clockRegion: null,
        estimatedDelayNs: null
      };
      this.onSelectObject({
        kind: 'net',
        name: netMeta?.name || netId,
        type: width > 1 ? 'BUS_NET' : 'WIRE_NET',
        mode: this.mode,
        parameters: {
          WIDTH: width,
          DRIVER: netMeta?.driverLabel || 'n/a',
          FANOUT: fanout,
          JUNCTIONS: netGeo?.junctions?.length || 0
        },
        connections: attachedEndpoints,
        stats: statsObj,
        meta: {
          kind: 'net',
          netName: netMeta?.name || netId,
          width,
          driver: netMeta?.driverLabel || 'n/a',
          loads: netMeta?.loads || [],
          stats: statsObj
        }
      });
    }
  }

  _renderLutDrawer(node) {
    if (!this.els || !node.lutInfo) return;
    const lut = node.lutInfo;
    const maxRows = Math.min(16, lut.truthTableRows.length);
    const hdrCols = Array.from({ length: lut.k }, (_, i) => `<th>I${lut.k - 1 - i}</th>`).join('');
    const bodyRows = lut.truthTableRows
      .slice(0, maxRows)
      .map((r) => {
        const cls = r.output === 1 ? ' class="vsch-tt-one"' : '';
        const inCells = r.inputs.map((b) => `<td>${b}</td>`).join('');
        return `<tr${cls}>${inCells}<td>${r.output}</td></tr>`;
      })
      .join('');
    const moreNote = lut.truthTableRows.length > maxRows
      ? `<div style="margin-top:4px;opacity:0.75;font-size:10px;">Showing first 16 of ${lut.truthTableRows.length} rows (${lut.onesCount} high minterms)</div>`
      : '';

    this.els.lutDrawer.innerHTML = `
      <div class="vsch-lut-title">
        <span>${escapeXml(node.shortName)} — ${escapeXml(node.type)}</span>
        <span>${escapeXml(lut.initLiteral)}</span>
      </div>
      <div style="font-weight:600;opacity:0.9;">${escapeXml(lut.classification)}</div>
      <div class="vsch-lut-eq">${escapeXml(lut.sopExpression)}</div>
      <table class="vsch-tt-table">
        <thead><tr>${hdrCols}<th>O</th></tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
      ${moreNote}
    `;
    this.els.lutDrawer.classList.add('is-visible');
  }

  /* ------------------------------------------------------------------------
   * Search / Filter / Jump
   * ------------------------------------------------------------------------ */

  selectByName(query) {
    this._applySearchQuery(String(query || '').trim(), { jump: true, openDropdown: false });
  }

  _applySearchQuery(q, { jump = false, openDropdown = false } = {}) {
    if (!this.currentLayout || !this.els) return;
    const needle = q.toLowerCase();
    this.searchMatches = [];
    this.searchCursor = -1;

    const nodeEls = this.els.sceneGroup.querySelectorAll('.vsch-node');
    const netEls = this.els.sceneGroup.querySelectorAll('.vsch-net-group');

    if (!needle) {
      nodeEls.forEach((el) => el.classList.remove('is-dimmed'));
      netEls.forEach((el) => el.classList.remove('is-dimmed'));
      this.els.searchCount.textContent = '';
      this.els.searchDropdown.classList.remove('is-open');
      this.els.searchDropdown.innerHTML = '';
      return;
    }

    const matchedNodeIds = new Set();
    const matchedNetIds = new Set();

    for (const node of this.currentLayout.nodes) {
      if (node.kind === 'const' || node.isInnerPort) continue;
      const cleanType = node.cleanType || parseYosysModuleType(node.type).baseName;
      const hay = `${node.name} ${node.shortName} ${node.instPath || ''} ${cleanType} ${node.paramsSummary || ''} ${node.type}`.toLowerCase();
      if (hay.includes(needle)) {
        matchedNodeIds.add(node.id);
        this.searchMatches.push({
          kind: node.kind,
          id: node.id,
          label: node.kind === 'port' ? node.displayLabel : `${node.shortName} (${cleanType})`,
          badge: node.kind === 'port' ? 'PORT' : cleanType
        });
      }
    }

    for (const net of this.currentLayout.netsById.values()) {
      if (net.id.startsWith('net:const:')) continue;
      if (net.name.toLowerCase().includes(needle)) {
        matchedNetIds.add(net.id);
        this.searchMatches.push({
          kind: 'net',
          id: net.id,
          label: net.name,
          badge: 'NET'
        });
      }
    }

    nodeEls.forEach((el) => {
      const id = el.getAttribute('data-node-id');
      el.classList.toggle('is-dimmed', !matchedNodeIds.has(id));
    });
    netEls.forEach((el) => {
      const id = el.getAttribute('data-net-id');
      el.classList.toggle('is-dimmed', !matchedNetIds.has(id));
    });

    if (this.searchMatches.length > 0) {
      this.searchCursor = 0;
      if (jump) this._jumpToMatch(this.searchMatches[0]);
    }
    this._updateSearchCounter();

    if (openDropdown && this.searchMatches.length > 0) {
      this.els.searchDropdown.innerHTML = this.searchMatches
        .slice(0, 30)
        .map(
          (m, idx) =>
            `<div class="vsch-search-item" data-match-idx="${idx}">` +
              `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:185px;">${escapeXml(m.label)}</span>` +
              `<span class="vsch-search-badge">${escapeXml(m.badge)}</span>` +
            `</div>`
        )
        .join('');
      this.els.searchDropdown.classList.add('is-open');
    } else {
      this.els.searchDropdown.classList.remove('is-open');
    }
  }

  _updateSearchCounter() {
    if (!this.els) return;
    if (this.searchMatches.length === 0) {
      this.els.searchCount.textContent = this.els.searchInput.value.trim() ? '0/0' : '';
    } else {
      this.els.searchCount.textContent = `${this.searchCursor + 1}/${this.searchMatches.length}`;
    }
  }

  _jumpToMatch(match) {
    if (!match || !this.currentLayout || !this.els) return;
    if (match.kind === 'net') {
      this.selectNet(match.id);
      const netGeo = this.currentLayout.netGeometries.find((g) => g.netId === match.id);
      const firstPt = netGeo?.edges?.[0]?.polylines?.[0]?.[0];
      if (firstPt) this._centerOnGraphPoint(firstPt.x, firstPt.y);
    } else {
      this.selectNode(match.id);
      const node = this.currentLayout.nodeById.get(match.id);
      if (node) {
        this._centerOnGraphPoint(node.x + node.width / 2, node.y + node.height / 2);
      }
    }
  }

  /* ------------------------------------------------------------------------
   * Pan, Cursor-Centered Zoom & Fit-to-Screen
   * ------------------------------------------------------------------------ */

  _applyTransform() {
    if (!this.els) return;
    const { x, y, scale } = this.transform;
    this.els.panZoomGroup.setAttribute('transform', `translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${scale.toFixed(4)})`);
    this.els.zoomPill.textContent = `${Math.round(scale * 100)}%`;
  }

  _zoomAtPoint(factor, viewX, viewY) {
    const prevScale = this.transform.scale;
    const nextScale = Math.max(0.12, Math.min(5.0, prevScale * factor));
    const ratio = nextScale / prevScale;
    this.transform.x = viewX - (viewX - this.transform.x) * ratio;
    this.transform.y = viewY - (viewY - this.transform.y) * ratio;
    this.transform.scale = nextScale;
    this.transform.autoFitPending = false;
    this._applyTransform();
  }

  _centerOnGraphPoint(gx, gy) {
    if (!this.els) return;
    const rect = this.els.viewport.getBoundingClientRect();
    const vw = rect.width || 800;
    const vh = rect.height || 500;
    const targetScale = Math.max(this.transform.scale, 1.05);
    this.transform.scale = Math.min(2.2, targetScale);
    this.transform.x = vw / 2 - gx * this.transform.scale;
    this.transform.y = vh / 2 - gy * this.transform.scale;
    this._applyTransform();
  }

  zoomIn() {
    if (!this.els) return;
    const rect = this.els.viewport.getBoundingClientRect();
    this._zoomAtPoint(1.22, (rect.width || 600) / 2, (rect.height || 400) / 2);
  }

  zoomOut() {
    if (!this.els) return;
    const rect = this.els.viewport.getBoundingClientRect();
    this._zoomAtPoint(1 / 1.22, (rect.width || 600) / 2, (rect.height || 400) / 2);
  }

  setZoom(scale) {
    if (!this.els) return;
    const clamped = Math.max(0.12, Math.min(5.0, Number(scale) || 1));
    const rect = this.els.viewport.getBoundingClientRect();
    this._zoomAtPoint(clamped / this.transform.scale, (rect.width || 600) / 2, (rect.height || 400) / 2);
  }

  fitToScreen() {
    if (!this.els || !this.currentLayout) return;
    const rect = this.els.viewport.getBoundingClientRect();
    const vw = rect.width;
    const vh = rect.height;
    if (!vw || !vh) {
      // Container tab is currently hidden (`display: none`); auto-fit as soon as ResizeObserver fires
      this.transform.autoFitPending = true;
      this.transform.scale = 1;
      this.transform.x = 20;
      this.transform.y = 20;
      this._applyTransform();
      return;
    }

    this.transform.autoFitPending = false;
    const gw = Math.max(100, this.currentLayout.width);
    const gh = Math.max(100, this.currentLayout.height);
    const pad = 28;
    const scaleX = (vw - pad * 2) / gw;
    const scaleY = (vh - pad * 2) / gh;
    const fitScale = Math.max(0.15, Math.min(1.5, Math.min(scaleX, scaleY)));

    this.transform.scale = fitScale;
    this.transform.x = (vw - gw * fitScale) / 2;
    this.transform.y = (vh - gh * fitScale) / 2;
    this._applyTransform();
  }

  /* ------------------------------------------------------------------------
   * Export Standalone .SVG & High-DPI .PNG
   * ------------------------------------------------------------------------ */

  _isDarkActive() {
    if (typeof document === 'undefined') return false;
    const html = document.documentElement;
    const body = document.body;
    return Boolean(
      html?.getAttribute('data-theme') === 'dark' ||
      body?.getAttribute('data-theme') === 'dark' ||
      html?.classList.contains('theme-dark') ||
      html?.classList.contains('dark') ||
      body?.classList.contains('theme-dark') ||
      body?.classList.contains('dark-mode')
    );
  }

  exportSvg() {
    if (!this.currentLayout) return '';
    const svgString = buildStandaloneSvgDocument(this.currentLayout, { dark: this._isDarkActive() });
    if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
      const filename = `${this.topModule || 'design'}_${this.mode}_schematic.svg`;
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      triggerBrowserDownload(blob, filename);
    }
    return svgString;
  }

  async exportPng() {
    if (!this.currentLayout || typeof document === 'undefined') return null;
    const svgString = buildStandaloneSvgDocument(this.currentLayout, { dark: this._isDarkActive() });
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = url;
      });

      const dpr = Math.min(2.5, Math.max(2, (typeof window !== 'undefined' ? window.devicePixelRatio : 2) || 2));
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(8192, Math.ceil(this.currentLayout.width * dpr));
      canvas.height = Math.min(8192, Math.ceil(this.currentLayout.height * dpr));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const pngBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (pngBlob) {
        const filename = `${this.topModule || 'design'}_${this.mode}_schematic.png`;
        triggerBrowserDownload(pngBlob, filename);
      }
      return pngBlob;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  destroy() {
    this._destroyed = true;
    this._closeContextMenu();
    if (this._boundCloseCtx && typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this._boundCloseCtx, true);
      this._boundCloseCtx = null;
    }
    if (this._boundResize) {
      this._boundResize.disconnect();
      this._boundResize = null;
    }
    if (this.containerEl) {
      this.containerEl.innerHTML = '';
    }
    this.els = null;
    this.currentLayout = null;
  }
}

function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
