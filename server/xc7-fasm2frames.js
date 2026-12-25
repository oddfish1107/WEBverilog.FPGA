/**
 * WEBverilog.FPGA — Pure Node.js Project X-Ray FASM-to-Frames Assembler
 * Target FPGA: Digilent Basys 3 — AMD Artix-7 xc7a35tcpg236-1 (zero Python at runtime)
 *
 * Ports the exact feature-resolution, indexed segbit lookup, STEPDOWN bank
 * propagation, PUDC_B unused pull-up, and frame-bit packing logic from
 * `openXC7/prjxray` (`tile_segbits.py`, `fasm_assembler.py`, `fasm2frames.py`).
 */

import fs from 'node:fs';
import path from 'node:path';

export const FRAME_WORD_COUNT = 101;
export const WORD_SIZE_BITS = 32;

const _dbCache = new Map();
const _TILE_XY_RE = /^(.*)_X(\d+)Y(\d+)$/;
const _IOB33_TILE_RE = /^[LR]IOB33(_SING)?$/;

// Matches upstream prjxray/prjxray/fasm2frames.py PUDC_B_TEMPLATES
const PUDC_B_TEMPLATES = [
  {
    name: 'HR, 3.3 V',
    needsStepdown: false,
    siteLines: [
      '{site}.LVCMOS25_LVCMOS33_LVTTL.IN',
      '{site}.LVCMOS12_LVCMOS15_LVCMOS18_LVCMOS25_LVCMOS33_LVDS_25_LVTTL_SSTL135_SSTL15_TMDS_33.IN_ONLY',
      '{site}.PULLTYPE.PULLUP'
    ],
    partnerLines: ['{partner}.PULLTYPE.PULLDOWN']
  },
  {
    name: 'HR, 1.8 V',
    needsStepdown: true,
    siteLines: [
      '{site}.LVCMOS12_LVCMOS15_LVCMOS18.IN',
      '{site}.LVCMOS12_LVCMOS15_LVCMOS18_LVCMOS25_LVCMOS33_LVDS_25_LVTTL_SSTL135_SSTL15_TMDS_33.IN_ONLY',
      '{site}.LVCMOS12_LVCMOS15_LVCMOS18_SSTL135_SSTL15.STEPDOWN',
      '{site}.PULLTYPE.PULLUP'
    ],
    partnerLines: [
      '{partner}.LVCMOS12_LVCMOS15_LVCMOS18_SSTL135_SSTL15.STEPDOWN',
      '{partner}.PULLTYPE.PULLDOWN'
    ]
  }
];

function stripComments(line) {
  const hashIdx = line.indexOf('#');
  return (hashIdx >= 0 ? line.slice(0, hashIdx) : line).trim();
}

function parseNumericValue(rawVal) {
  const s = rawVal.replace(/_/g, '').trim();
  if (/^\d+'[bB][01]+$/.test(s)) return BigInt(`0b${s.split(/[bB]/)[1]}`);
  if (/^\d+'[hH][0-9a-fA-F]+$/.test(s)) return BigInt(`0x${s.split(/[hH]/)[1]}`);
  if (/^\d+'[dD]\d+$/.test(s)) return BigInt(s.split(/[dD]/)[1]);
  if (/^0[xX][0-9a-fA-F]+$/.test(s)) return BigInt(s);
  if (/^0[bB][01]+$/.test(s)) return BigInt(s);
  if (/^\d+$/.test(s)) return BigInt(s);
  throw new Error(`Invalid FASM numeric value: "${rawVal}"`);
}

/**
 * Parses a single FASM line into zero or more canonical single-bit features:
 *   `{ tile, feature, address, fullFeature, line }`
 * Matches `fasm.canonical_features` behavior.
 */
export function parseFasmLineCanonical(rawLine) {
  const line = stripComments(rawLine);
  if (!line || line.startsWith('!')) return [];

  const cleanLine = line.replace(/\s*\{[^}]*\}\s*$/, '').trim();
  if (!cleanLine) return [];

  let lhs = cleanLine;
  let rhs = null;
  const eqIdx = cleanLine.indexOf('=');
  if (eqIdx >= 0) {
    lhs = cleanLine.slice(0, eqIdx).trim();
    rhs = cleanLine.slice(eqIdx + 1).trim();
  }

  let start = null;
  let end = null;
  let featurePath = lhs;
  const sliceMatch = lhs.match(/^(.+)\[(\d+)(?::(\d+))?\]$/);
  if (sliceMatch) {
    featurePath = sliceMatch[1].trim();
    const a = Number.parseInt(sliceMatch[2], 10);
    if (sliceMatch[3] !== undefined) {
      const b = Number.parseInt(sliceMatch[3], 10);
      end = Math.max(a, b);
      start = Math.min(a, b);
    } else {
      start = a;
      end = a;
    }
  }

  const dotIdx = featurePath.indexOf('.');
  if (dotIdx <= 0 || dotIdx >= featurePath.length - 1) {
    throw new Error(`Malformed FASM feature line: "${line}"`);
  }
  const tile = featurePath.slice(0, dotIdx);
  const feature = featurePath.slice(dotIdx + 1);

  if (rhs === null) {
    // Matches fasm.canonical_features: default value is 1 (scalar enable at `start`).
    if (start === null) {
      return [{ tile, feature, address: 0, fullFeature: featurePath, line: cleanLine }];
    }
    return [{ tile, feature, address: start, fullFeature: featurePath, line: cleanLine }];
  }

  const val = parseNumericValue(rhs);
  if (val === 0n) return [];

  if (start === null) {
    if (val === 1n) {
      return [{ tile, feature, address: 0, fullFeature: featurePath, line: cleanLine }];
    }
    throw new Error(`Non-boolean value ${rhs} assigned to scalar FASM feature "${cleanLine}"`);
  }

  const out = [];
  const width = end - start + 1;
  for (let i = 0; i < width; i += 1) {
    if (((val >> BigInt(i)) & 1n) === 1n) {
      out.push({ tile, feature, address: start + i, fullFeature: featurePath, line: cleanLine });
    }
  }
  return out;
}

/**
 * Minimal YAML lookup for `mapping/parts.yaml` and `mapping/devices.yaml`.
 */
function parseSimpleYamlMap(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const raw = fs.readFileSync(filePath, 'utf8');
  let curKey = null;
  for (const rawLine of raw.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    const trimmed = rawLine.trim();
    if (indent === 0 && trimmed.endsWith(':')) {
      curKey = trimmed.slice(0, -1).trim().replace(/^["']|["']$/g, '');
      result[curKey] = {};
    } else if (curKey && indent > 0 && trimmed.includes(':')) {
      const idx = trimmed.indexOf(':');
      const k = trimmed.slice(0, idx).trim().replace(/^["']|["']$/g, '');
      const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      result[curKey][k] = v;
    }
  }
  return result;
}

function resolveFabricForPart(dbRoot, part, partData) {
  const partsMap = parseSimpleYamlMap(path.join(dbRoot, 'mapping', 'parts.yaml'));
  const devicesMap = parseSimpleYamlMap(path.join(dbRoot, 'mapping', 'devices.yaml'));
  const partEntry = partsMap[part];
  if (partEntry?.device && devicesMap[partEntry.device]?.fabric) {
    return devicesMap[partEntry.device].fabric;
  }
  if (partData?.fabric) return partData.fabric;
  const stripped = part.replace(/(cpg|csg|fgg|ftg|fbv|ffg|ffv|sbg|sbv)\d+.*$/i, '');
  if (stripped === 'xc7a35t') return 'xc7a50t';
  return stripped;
}

function parsePackagePinsCsv(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  const out = [];
  for (let i = 1; i < lines.length; i += 1) {
    const vals = lines[i].split(',').map((v) => v.trim());
    const row = {};
    for (let j = 0; j < headers.length; j += 1) row[headers[j]] = vals[j] ?? '';
    out.push(row);
  }
  return out;
}

function loadTilegridBundle(dbRoot, part) {
  const partJsonPath = path.join(dbRoot, part, 'part.json');
  const partData = fs.existsSync(partJsonPath)
    ? JSON.parse(fs.readFileSync(partJsonPath, 'utf8'))
    : {};
  const fabric = resolveFabricForPart(dbRoot, part, partData);

  const candidates = [
    path.join(dbRoot, fabric, 'tilegrid.json'),
    path.join(dbRoot, part, 'tilegrid.json'),
    path.join(dbRoot, 'xc7a50t', 'tilegrid.json'),
    path.join(dbRoot, 'tilegrid.json')
  ];
  const gridPath = candidates.find((p) => fs.existsSync(p));
  if (!gridPath) {
    throw new Error(`Could not locate tilegrid.json for part "${part}" (fabric "${fabric}") under "${dbRoot}"`);
  }

  const grid = JSON.parse(fs.readFileSync(gridPath, 'utf8'));
  const packagePins = parsePackagePinsCsv(path.join(dbRoot, part, 'package_pins.csv'));

  const reqPath = path.join(dbRoot, part, 'required_features.fasm');
  const requiredFeatures = fs.existsSync(reqPath)
    ? fs.readFileSync(reqPath, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    : [];

  return { partData, fabric, grid, packagePins, requiredFeatures };
}

/**
 * Parses a segbits `.db` file identically to `prjxray/tile_segbits.py`,
 * indexing both exact scalar keys and integer-addressed `base[N]` keys
 * (handles `[0]`, `[00]`, `[000]` zero-padding uniformly).
 */
function parseSegbitsDb(filePath) {
  const exact = new Map();
  const indexed = new Map(); // baseFeature -> Map<intAddr, Array<bit>>
  if (!fs.existsSync(filePath)) return { exact, indexed };

  const raw = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const key = parts[0];
    const bits = [];
    for (let i = 1; i < parts.length; i += 1) {
      let tok = parts[i];
      let isset = true;
      if (tok.startsWith('!')) {
        isset = false;
        tok = tok.slice(1);
      }
      const us = tok.indexOf('_');
      if (us < 0) continue;
      const wordColumn = Number.parseInt(tok.slice(0, us), 10);
      const wordBit = Number.parseInt(tok.slice(us + 1), 10);
      if (Number.isFinite(wordColumn) && Number.isFinite(wordBit)) {
        bits.push({ isset, wordColumn, wordBit });
      }
    }
    exact.set(key, bits);

    const sidx = key.lastIndexOf('[');
    const eidx = key.lastIndexOf(']');
    if (sidx !== -1 && eidx > sidx) {
      const base = key.slice(0, sidx);
      const addr = Number.parseInt(key.slice(sidx + 1, eidx), 10);
      if (Number.isFinite(addr)) {
        let addrMap = indexed.get(base);
        if (!addrMap) {
          addrMap = new Map();
          indexed.set(base, addrMap);
        }
        addrMap.set(addr, bits);
      }
    }
  }
  return { exact, indexed };
}

function parsePpipsDb(filePath) {
  const set = new Set();
  if (!fs.existsSync(filePath)) return set;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const sp = line.search(/\s/);
    set.add(sp >= 0 ? line.slice(0, sp) : line);
  }
  return set;
}

function getTileSegbits(dbRoot, tileType) {
  const cacheKey = `${dbRoot}::${tileType}`;
  const cached = _dbCache.get(cacheKey);
  if (cached) return cached;

  const lower = tileType.toLowerCase();
  const clbIoClk = parseSegbitsDb(path.join(dbRoot, `segbits_${lower}.db`));
  const blockRam = parseSegbitsDb(path.join(dbRoot, `segbits_${lower}.block_ram.db`));
  const ppips = parsePpipsDb(path.join(dbRoot, `ppips_${lower}.db`));
  const known = new Set(ppips);
  for (const k of clbIoClk.exact.keys()) known.add(k);
  for (const k of blockRam.exact.keys()) known.add(k);

  const entry = { clbIoClk, blockRam, ppips, known };
  _dbCache.set(cacheKey, entry);
  return entry;
}

function buildBankMaps(grid, partData, packagePins) {
  const tileToBank = new Map();
  const bankToTile = new Map();
  const addMapping = (bank, tile) => {
    if (!bank || !tile) return;
    let set = bankToTile.get(bank);
    if (!set) {
      set = new Set();
      bankToTile.set(bank, set);
    }
    set.add(tile);
    tileToBank.set(tile, bank);
  };

  if (partData?.iobanks) {
    for (const [bank, loc] of Object.entries(partData.iobanks)) {
      for (const prefix of ['HCLK_IOI3_', 'HCLK_IOI_']) {
        const tile = `${prefix}${loc}`;
        if (grid[tile]) {
          addMapping(bank, tile);
          break;
        }
      }
    }
  }

  for (const pin of packagePins) {
    addMapping(pin.bank, pin.tile);
  }

  // add_fabric_tilename_aliases (for package vs fabric X-offset differences)
  const byPrefixY = new Map();
  for (const [tile, bank] of tileToBank.entries()) {
    const m = _TILE_XY_RE.exec(tile);
    if (!m) continue;
    const key = `${m[1]}::${m[3]}`;
    if (!byPrefixY.has(key)) byPrefixY.set(key, { tile, bank });
  }
  for (const fabricTile of Object.keys(grid)) {
    if (tileToBank.has(fabricTile)) continue;
    const m = _TILE_XY_RE.exec(fabricTile);
    if (!m) continue;
    const hit = byPrefixY.get(`${m[1]}::${m[3]}`);
    if (!hit) continue;
    tileToBank.set(fabricTile, hit.bank);
    const set = bankToTile.get(hit.bank);
    if (set && !grid[hit.tile] && set.has(hit.tile)) {
      set.delete(hit.tile);
      set.add(fabricTile);
    }
  }

  // add_unbonded_iob33_tiles
  const byRegion = new Map();
  for (const [tile, info] of Object.entries(grid)) {
    if (!info?.clock_region || !_IOB33_TILE_RE.test(info.type || '')) continue;
    let list = byRegion.get(info.clock_region);
    if (!list) {
      list = [];
      byRegion.set(info.clock_region, list);
    }
    list.push({ x: info.grid_x, tile });
  }
  for (const [bank, tiles] of bankToTile.entries()) {
    const anchors = [...tiles].filter((t) => t.startsWith('HCLK_IOI3_'));
    for (const anchor of anchors) {
      const aInfo = grid[anchor];
      if (!aInfo?.clock_region) continue;
      const candidates = byRegion.get(aInfo.clock_region);
      if (!candidates || candidates.length === 0) continue;
      let bestDist = Infinity;
      let bestX = null;
      for (const c of candidates) {
        const d = Math.abs(c.x - aInfo.grid_x);
        if (d < bestDist) {
          bestDist = d;
          bestX = c.x;
        }
      }
      for (const c of candidates) {
        if (c.x === bestX) {
          tiles.add(c.tile);
          if (!tileToBank.has(c.tile)) tileToBank.set(c.tile, bank);
        }
      }
    }
  }

  return { tileToBank, bankToTile };
}

function findPudcB(grid) {
  for (const [tile, info] of Object.entries(grid)) {
    const pf = info?.pin_functions;
    if (!pf) continue;
    for (const [site, func] of Object.entries(pf)) {
      if (String(func).includes('PUDC_B')) {
        const iobY = Number.parseInt(site.slice(-1), 10) % 2;
        return { tile, site: `IOB_Y${iobY}` };
      }
    }
  }
  return null;
}

function getIobSites(grid, tileName) {
  const sites = grid[tileName]?.sites;
  if (!sites) return [];
  return Object.keys(sites).map((site) => `IOB_Y${Number.parseInt(site.slice(-1), 10) % 2}`);
}

function formatHex32(val) {
  return `0x${(val >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/**
 * Assembles a Project X-Ray `.fasm` text into `.frames` text for `xc7frames2bit.exe`.
 */
export function assembleFasmToFrames({
  fasmText,
  dbRoot,
  part = 'xc7a35tcpg236-1',
  sparse = false,
  allowMissing = false,
  emitPudcBPullup = false
}) {
  const gridCacheKey = `${dbRoot}::TILEGRID::${part}`;
  let gridBundle = _dbCache.get(gridCacheKey);
  if (!gridBundle) {
    gridBundle = loadTilegridBundle(dbRoot, part);
    _dbCache.set(gridCacheKey, gridBundle);
  }
  const { partData, grid, packagePins, requiredFeatures } = gridBundle;

  const frames = new Map();
  const ensureFrame = (addr) => {
    let words = frames.get(addr);
    if (!words) {
      words = new Uint32Array(FRAME_WORD_COUNT);
      frames.set(addr, words);
    }
    return words;
  };

  if (!sparse) {
    for (const tileInfo of Object.values(grid)) {
      const bitsMap = tileInfo?.bits;
      if (!bitsMap) continue;
      for (const blk of Object.values(bitsMap)) {
        const base = Number.parseInt(blk.baseaddr, 16);
        const count = Number(blk.frames) || 0;
        for (let i = 0; i < count; i += 1) ensureFrame(base + i);
      }
    }
  }

  const bitState = new Map();
  const bitOwner = new Map();
  const framesInUse = new Set();
  const missingFeatures = [];
  const setFeatureNames = new Set();
  let setBitCount = 0;

  const applyBit = (frameAddr, wordBit, isset, lineStr) => {
    const wordIdx = Math.floor(wordBit / WORD_SIZE_BITS);
    const bitIdx = wordBit % WORD_SIZE_BITS;
    if (wordIdx < 0 || wordIdx >= FRAME_WORD_COUNT) return;
    const key = `${frameAddr}:${wordIdx}:${bitIdx}`;
    const want = isset ? 1 : 0;
    const prev = bitState.get(key);
    if (prev !== undefined && prev !== want) {
      throw new Error(
        `FASM bit conflict at frame 0x${frameAddr.toString(16)} word ${wordIdx} bit ${bitIdx}: ` +
        `"${lineStr}" wants ${want}, "${bitOwner.get(key)}" set ${prev}`
      );
    }
    if (prev === undefined) {
      bitState.set(key, want);
      bitOwner.set(key, lineStr);
      if (want === 1) setBitCount += 1;
    }
  };

  const applyFeature = (tile, feature, address, lineStr) => {
    const tileInfo = grid[tile];
    if (!tileInfo) {
      missingFeatures.push(`Tile "${tile}" not found in tilegrid for line: ${lineStr}`);
      return;
    }
    const tileType = tileInfo.type;
    const segDb = getTileSegbits(dbRoot, tileType);
    const dbKey = `${tileType}.${feature}`;

    // Pseudo-pip (no config bits)
    if (segDb.ppips.has(dbKey)) return;

    const bitsMeta = tileInfo.bits || {};
    let matchedAny = false;

    const trySection = (sectionName, db, effectiveTileType, effectiveFeature, effectiveOffset) => {
      const secMeta = bitsMeta[sectionName];
      if (!secMeta || db.exact.size === 0) return;
      const key = `${effectiveTileType}.${effectiveFeature}`;
      let entries = null;
      if (address === 0 && db.exact.has(key)) {
        entries = db.exact.get(key);
      } else {
        const addrMap = db.indexed.get(key);
        if (addrMap && addrMap.has(address)) entries = addrMap.get(address);
      }
      if (!entries) return;

      matchedAny = true;
      const baseAddr = Number.parseInt(secMeta.baseaddr, 16);
      const frameCount = Number(secMeta.frames) || 0;

      for (const bit of entries) {
        applyBit(baseAddr + bit.wordColumn, effectiveOffset * WORD_SIZE_BITS + bit.wordBit, bit.isset, lineStr);
      }
      for (let i = 0; i < frameCount; i += 1) framesInUse.add(baseAddr + i);
    };

    const resolveAliasAndTry = (sectionName, dbKeyName) => {
      const secMeta = bitsMeta[sectionName];
      if (!secMeta) return;
      const alias = secMeta.alias;
      const aliasType = alias ? (alias.type || alias.tile_type) : null;
      if (alias && aliasType) {
        const aliasDb = getTileSegbits(dbRoot, aliasType);
        const parts = feature.split('.');
        if (parts.length > 0 && alias.sites && Object.prototype.hasOwnProperty.call(alias.sites, parts[0])) {
          parts[0] = alias.sites[parts[0]];
        }
        const aliasFeature = parts.join('.');
        const aliasOffset = (Number(secMeta.offset) || 0) - (Number(alias.start_offset) || 0);
        trySection(sectionName, aliasDb[dbKeyName], aliasType, aliasFeature, aliasOffset);
      } else {
        trySection(sectionName, segDb[dbKeyName], tileType, feature, Number(secMeta.offset) || 0);
      }
    };

    resolveAliasAndTry('CLB_IO_CLK', 'clbIoClk');
    resolveAliasAndTry('BLOCK_RAM', 'blockRam');

    if (!matchedAny) {
      missingFeatures.push(`Segment DB ${tileType}, key ${dbKey}[${address}] not found from line: ${lineStr}`);
    }
  };

  const processLine = (rawLine) => {
    const canon = parseFasmLineCanonical(rawLine);
    for (const item of canon) {
      setFeatureNames.add(item.fullFeature);
      applyFeature(item.tile, item.feature, item.address, item.line);
    }
  };

  const allLines = [
    ...String(fasmText || '').split(/\r?\n/),
    ...requiredFeatures,
    ...(Array.isArray(partData?.required_features) ? partData.required_features : [])
  ];
  for (const rawLine of allLines) processLine(rawLine);

  const { tileToBank, bankToTile } = buildBankMaps(grid, partData, packagePins);

  // Optional unused PUDC_B pull-up (matches fasm2frames.py --emit_pudc_b_pullup)
  const pudcBLines = new Set();
  if (emitPudcBPullup) {
    const pudc = findPudcB(grid);
    if (pudc) {
      const pudcInUse = [...setFeatureNames].some((f) => f.startsWith(`${pudc.tile}.${pudc.site}.`));
      const pudcBank = tileToBank.get(pudc.tile);
      const bankHasIo = pudcBank !== undefined && [...setFeatureNames].some((f) => {
        const t = f.split('.')[0];
        return t.includes('IOB') && tileToBank.get(t) === pudcBank;
      });
      if (!pudcInUse && bankHasIo) {
        const partner = pudc.site === 'IOB_Y0' ? 'IOB_Y1' : 'IOB_Y0';
        const partnerUsed = [...setFeatureNames].some((f) => f.startsWith(`${pudc.tile}.${partner}.`));
        const stepdown = [...setFeatureNames].some((f) => {
          const t = f.split('.')[0];
          return f.includes('STEPDOWN') && tileToBank.get(t) === pudcBank;
        });
        const tileType = grid[pudc.tile].type;
        const { known } = getTileSegbits(dbRoot, tileType);
        for (const tpl of PUDC_B_TEMPLATES) {
          if (tpl.needsStepdown !== null && tpl.needsStepdown !== stepdown) continue;
          const rel = [...tpl.siteLines, ...(partnerUsed ? [] : tpl.partnerLines)]
            .map((s) => s.replaceAll('{site}', pudc.site).replaceAll('{partner}', partner));
          if (rel.every((f) => known.has(`${tileType}.${f}`))) {
            for (const f of rel) {
              const full = `${pudc.tile}.${f}`;
              pudcBLines.add(full);
              processLine(full);
            }
            break;
          }
        }
      }
    }
  }

  // Bank-wide STEPDOWN propagation (matches prjxray/fasm2frames.py)
  const stepdownTags = new Map();
  const stepdownBanks = new Set();
  const usedIobSites = new Set();

  for (const fullFeature of setFeatureNames) {
    if (pudcBLines.has(fullFeature)) continue;
    const d1 = fullFeature.indexOf('.');
    if (d1 < 0) continue;
    const d2 = fullFeature.indexOf('.', d1 + 1);
    if (d2 < 0) continue;
    const tile = fullFeature.slice(0, d1);
    const site = fullFeature.slice(d1 + 1, d2);
    const tag = fullFeature.slice(d2 + 1);
    if (tile.includes('IOB33')) usedIobSites.add(`${tile}.${site}`);
    if (tag.includes('STEPDOWN')) {
      const bank = tileToBank.get(tile);
      if (bank === undefined) continue;
      stepdownBanks.add(bank);
      let tags = stepdownTags.get(bank);
      if (!tags) {
        tags = new Set();
        stepdownTags.set(bank, tags);
      }
      tags.add(tag);
    }
  }

  for (const bank of stepdownBanks) {
    const tiles = bankToTile.get(bank);
    if (!tiles) continue;
    const tags = stepdownTags.get(bank);
    for (const tile of tiles) {
      if (tile.includes('IOB33')) {
        for (const site of getIobSites(grid, tile)) {
          if (usedIobSites.has(`${tile}.${site}`)) continue;
          for (const tag of tags) processLine(`${tile}.${site}.${tag}`);
        }
      }
      if (tile.includes('HCLK_IOI3') || tile.startsWith('HCLK_IOI_')) {
        processLine(`${tile}.STEPDOWN`);
      }
    }
  }

  if (missingFeatures.length > 0 && !allowMissing) {
    const preview = missingFeatures.slice(0, 12).join('\n');
    throw new Error(`FASM assembly failed with ${missingFeatures.length} unknown feature(s):\n${preview}`);
  }

  if (sparse) {
    for (const frameAddr of framesInUse) ensureFrame(frameAddr);
  }

  for (const [key, val] of bitState.entries()) {
    if (val !== 1) continue;
    const c1 = key.indexOf(':');
    const c2 = key.indexOf(':', c1 + 1);
    const frameAddr = Number.parseInt(key.slice(0, c1), 10);
    const wordIdx = Number.parseInt(key.slice(c1 + 1, c2), 10);
    const bitIdx = Number.parseInt(key.slice(c2 + 1), 10);
    const words = ensureFrame(frameAddr);
    words[wordIdx] = (words[wordIdx] | (1 << bitIdx)) >>> 0;
  }

  const sortedAddrs = [...frames.keys()].sort((a, b) => a - b);
  const outLines = new Array(sortedAddrs.length);
  for (let i = 0; i < sortedAddrs.length; i += 1) {
    const addr = sortedAddrs[i];
    const words = frames.get(addr);
    const wordStrs = new Array(FRAME_WORD_COUNT);
    for (let j = 0; j < FRAME_WORD_COUNT; j += 1) wordStrs[j] = formatHex32(words[j]);
    outLines[i] = `${formatHex32(addr)} ${wordStrs.join(',')}`;
  }

  return {
    framesText: outLines.length > 0 ? `${outLines.join('\n')}\n` : '# no frames\n',
    frameCount: outLines.length,
    setBitCount,
    missingFeatures
  };
}
