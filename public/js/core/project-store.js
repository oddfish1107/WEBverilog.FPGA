/**
 * WEBverilog.FPGA — Universal Portable Project Storage Engine
 *
 * Zero external dependencies. Runs cleanly in:
 *  - Browser on GitHub Pages (IndexedDB + localStorage fallback + optional File System Access API)
 *  - Browser with Local / Codespaces Backend (automatic two-way sync with `/api/projects` -> `projects/`)
 *  - Node.js (shared `.xpr` generator, ZIP encoder/decoder, and project tree parser)
 */

export const DEFAULT_FPGA_PART = 'xc7a35tcpg236-1';
export const DEFAULT_WORKSPACE_SCHEMA_VERSION = '2025.2';
export const PROJECT_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export const ARTIX7_TARGET_CATALOG = [
  {
    id: 'basys3',
    boardName: 'Digilent Basys 3',
    boardPart: 'digilentinc.com:basys3:part0:1.2',
    part: 'xc7a35tcpg236-1',
    family: 'Artix-7',
    package: 'cpg236',
    speed: '-1',
    luts: 20800,
    ffs: 41600,
    brams: 50,
    dsps: 90,
    ios: 106,
    clockMhz: 100,
    virtualBoardSupported: true,
    recommended: true,
    description: 'Default target with photorealistic Virtual Basys 3 PCB, BGA cpg236 Pin Planner, and VoiceBridge Pmods.'
  },
  {
    id: 'arty_a7_35t',
    boardName: 'Digilent Arty A7-35T',
    boardPart: 'digilentinc.com:arty-a7-35:part0:1.1',
    part: 'xc7a35ticsg324-1L',
    family: 'Artix-7L',
    package: 'csg324',
    speed: '-1L',
    luts: 20800,
    ffs: 41600,
    brams: 50,
    dsps: 90,
    ios: 210,
    clockMhz: 100,
    virtualBoardSupported: false,
    recommended: false,
    description: 'Low-power Artix-7 35T development board with DDR3L, Ethernet, Arduino/Pmod headers.'
  },
  {
    id: 'arty_a7_100t',
    boardName: 'Digilent Arty A7-100T',
    boardPart: 'digilentinc.com:arty-a7-100:part0:1.1',
    part: 'xc7a100tcsg324-1',
    family: 'Artix-7',
    package: 'csg324',
    speed: '-1',
    luts: 63400,
    ffs: 126800,
    brams: 135,
    dsps: 240,
    ios: 210,
    clockMhz: 100,
    virtualBoardSupported: false,
    recommended: false,
    description: 'High-capacity Artix-7 100T board for RISC-V SoCs, DSP pipelines, and soft-CPU projects.'
  },
  {
    id: 'nexys_a7_100t',
    boardName: 'Digilent Nexys A7-100T',
    boardPart: 'digilentinc.com:nexys-a7-100t:part0:1.3',
    part: 'xc7a100tcsg324-1',
    family: 'Artix-7',
    package: 'csg324',
    speed: '-1',
    luts: 63400,
    ffs: 126800,
    brams: 135,
    dsps: 240,
    ios: 210,
    clockMhz: 100,
    virtualBoardSupported: false,
    recommended: false,
    description: 'University flagship Artix-7 100T board with 8-digit 7-Seg, PDM Mic, Audio Out, VGA, Ethernet.'
  },
  {
    id: 'ac701',
    boardName: 'AMD/Xilinx AC701 Evaluation Kit',
    boardPart: 'xilinx.com:ac701:part0:1.4',
    part: 'xc7a200tfbg676-2',
    family: 'Artix-7',
    package: 'fbg676',
    speed: '-2',
    luts: 134600,
    ffs: 269200,
    brams: 365,
    dsps: 740,
    ios: 400,
    clockMhz: 200,
    virtualBoardSupported: false,
    recommended: false,
    description: 'Flagship Artix-7 200T evaluation kit matching Vivado MicroBlaze-V project_2 preset.'
  }
];

export function getTargetBoardById(idOrPart) {
  const key = String(idOrPart || '').trim().toLowerCase();
  if (!key) return ARTIX7_TARGET_CATALOG[0];
  return (
    ARTIX7_TARGET_CATALOG.find((b) => b.id.toLowerCase() === key) ||
    ARTIX7_TARGET_CATALOG.find((b) => b.boardPart.toLowerCase() === key) ||
    ARTIX7_TARGET_CATALOG.find((b) => b.part.toLowerCase() === key) ||
    ARTIX7_TARGET_CATALOG.find((b) => b.boardName.toLowerCase() === key) ||
    ARTIX7_TARGET_CATALOG[0]
  );
}

const WINDOWS_RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9'
]);

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder('utf-8', { fatal: false });

const IGNORED_PATH_SEGMENTS = new Set([
  '__macosx',
  '.git',
  '.svn',
  'node_modules',
  '.xil',
  '.cache',
  '.runs',
  '.sim',
  '.hw',
  '.ip_user_files',
  '.gen'
]);

const IGNORED_FILE_NAMES = new Set([
  '.ds_store',
  'thumbs.db',
  'desktop.ini'
]);

export const SUPPORTED_PROJECT_FILE_EXTS = new Set([
  '.v', '.sv', '.vh', '.svh', '.vhd', '.vhdl',
  '.xdc', '.sdc',
  '.xci', '.xcix', '.coe', '.mem', '.hex', '.mif', '.dat',
  '.tcl', '.txt', '.md'
]);

export const ALLOWED_EXTS = SUPPORTED_PROJECT_FILE_EXTS;

// ============================================================================
// 1. BASIC STRING, PATH & XML UTILITIES
// ============================================================================

export function stripBom(value) {
  if (typeof value !== 'string') return '';
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}

export function isValidProjectId(id) {
  if (typeof id !== 'string') return false;
  const trimmed = stripBom(id).trim();
  if (!PROJECT_ID_REGEX.test(trimmed)) return false;
  const base = trimmed.split('.')[0].toLowerCase();
  if (WINDOWS_RESERVED_NAMES.has(base)) return false;
  return true;
}

export function sanitizeProjectId(raw, fallback = 'basys3_project') {
  const cleaned = stripBom(String(raw || ''))
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^[^a-zA-Z0-9]+/, '')
    .replace(/[.]+$/, '')
    .slice(0, 64);
  if (isValidProjectId(cleaned)) return cleaned;
  const fb = String(fallback || 'basys3_project')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^[^a-zA-Z0-9]+/, '')
    .slice(0, 64);
  return isValidProjectId(fb) ? fb : 'basys3_project';
}

export function sanitizeProjectName(raw, fallback = 'basys3_project') {
  const cleaned = stripBom(String(raw || ''))
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

/**
 * Strictly validate and normalize a relative file path inside a project directory.
 * Rejects traversal (`..`), leading `/`, Windows drive letters, backslashes as escapes, and control chars.
 */
export function sanitizeRelativeProjectPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const stripped = stripBom(rawPath).trim();
  if (!stripped || stripped.includes('\0')) return null;
  const normalizedSlashes = stripped.replace(/\\/g, '/');
  if (normalizedSlashes.startsWith('/')) return null;
  if (/^[A-Za-z]:/.test(normalizedSlashes)) return null;

  const rawSegments = normalizedSlashes.split('/');
  const cleanSegments = [];
  for (const seg of rawSegments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') return null;
    if (/[<>:"|?*\x00-\x1f]/.test(seg)) return null;
    cleanSegments.push(seg);
  }
  if (cleanSegments.length === 0) return null;
  return cleanSegments.join('/');
}

export function getPosixExt(filePath) {
  const base = getPosixBasename(filePath);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot).toLowerCase() : '';
}

export function getPosixBasename(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/');
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

export function getPosixDirname(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/').replace(/\/+$/, '');
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(0, idx) : '';
}

export function inferProjectFileType(relPath, explicitType = '') {
  const rawType = String(explicitType || '').toLowerCase().trim();
  const normPath = String(relPath || '').replace(/\\/g, '/');
  const ext = getPosixExt(normPath);
  const base = getPosixBasename(normPath);

  if (rawType === 'xdc' || rawType === 'constraints' || rawType === 'constraint' || ext === '.xdc' || ext === '.sdc') {
    return 'xdc';
  }
  if (
    rawType === 'data' ||
    rawType === 'mem' ||
    rawType === 'memory' ||
    ext === '.mem' ||
    ext === '.hex' ||
    ext === '.mif' ||
    ext === '.dat' ||
    (ext === '.coe' && rawType !== 'ip')
  ) {
    return 'data';
  }
  if (
    rawType === 'ip' ||
    ext === '.xci' ||
    ext === '.xcix' ||
    ext === '.coe' ||
    /^ip\//i.test(normPath)
  ) {
    return 'ip';
  }
  if (
    rawType === 'sim' ||
    rawType === 'tb' ||
    rawType === 'testbench' ||
    /^(sim|tb|testbench)\//i.test(normPath) ||
    /(^|[/_.-])(tb|testbench)([/_.-]|\.)/i.test(base)
  ) {
    return 'sim';
  }
  if (rawType === 'header' || ext === '.vh' || ext === '.svh') {
    return 'header';
  }
  return 'verilog';
}

export function getFileCategory(relPath, explicitType = '') {
  return inferProjectFileType(relPath, explicitType);
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str) {
  return String(str ?? '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function cloneJson(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

// ============================================================================
// 2. LIGHTWEIGHT VERILOG MODULE DETECTOR (FOR IMPORT / DEFAULT METADATA)
// ============================================================================

function stripVerilogComments(code = '') {
  return String(code)
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
}

function detectTopModulesFromFiles(files = []) {
  const synthModules = [];
  const simModules = [];
  const instantiated = new Set();

  const keywords = new Set([
    'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic',
    'always', 'always_ff', 'always_comb', 'always_latch', 'initial', 'assign',
    'begin', 'end', 'if', 'else', 'case', 'casez', 'casex', 'endcase', 'for',
    'while', 'repeat', 'forever', 'function', 'endfunction', 'task', 'endtask',
    'generate', 'endgenerate', 'genvar', 'parameter', 'localparam', 'integer'
  ]);

  for (const file of files) {
    const ext = getPosixExt(file.path);
    if (ext !== '.v' && ext !== '.sv') continue;
    const clean = stripVerilogComments(file.content || '');
    const modRe = /\bmodule\s+(?:automatic\s+|static\s+)?([A-Za-z_][A-Za-z0-9_$]*)\s*(?:#\s*\([\s\S]*?\)\s*)?(?:\([\s\S]*?\))?\s*;([\s\S]*?)\bendmodule\b/g;
    let match;
    while ((match = modRe.exec(clean)) !== null) {
      const modName = match[1];
      const body = match[2] || '';
      if (file.type === 'sim') {
        simModules.push(modName);
      } else {
        synthModules.push(modName);
        const instRe = /(?:^|[;\n])\s*([A-Za-z_][A-Za-z0-9_$]*)\s+(?:#\s*\([\s\S]*?\)\s*)?([A-Za-z_][A-Za-z0-9_$]*)\s*\(/g;
        let im;
        while ((im = instRe.exec(body)) !== null) {
          if (!keywords.has(im[1]) && !keywords.has(im[2])) {
            instantiated.add(im[1]);
          }
        }
      }
    }
  }

  const rootSynth = synthModules.find((m) => !instantiated.has(m)) || synthModules[0] || 'top';
  const rootSim = simModules[0] || (rootSynth ? `tb_${rootSynth}` : 'tb_top');
  return { topModule: rootSynth, simTop: rootSim };
}

// ============================================================================
// 3. PROJECT NORMALIZATION & VIVADO 2025.2 `.xpr` XML GENERATOR
// ============================================================================

function ensureOrganizedZipPath(filePath, fileType) {
  const clean = sanitizeRelativeProjectPath(filePath);
  if (!clean) return null;
  if (clean.includes('/')) return clean;
  if (fileType === 'xdc') return `constrs/${clean}`;
  if (fileType === 'sim') return `sim/${clean}`;
  if (fileType === 'ip') return `ip/${clean}`;
  return `src/${clean}`;
}

function normalizeProjectType(rawType) {
  const key = stripBom(String(rawType || '')).trim().toLowerCase();
  if (key === 'post-synth' || key === 'post_synth' || key === 'post-synthesis' || key === 'post_synthesis' || key === 'gatelvl') {
    return 'post-synth';
  }
  if (key === 'io-planning' || key === 'io_planning' || key === 'io' || key === 'pinplanning') {
    return 'io-planning';
  }
  return 'rtl';
}

function projectTypeToXprDesignMode(projectType) {
  const norm = normalizeProjectType(projectType);
  if (norm === 'post-synth') return 'GateLvl';
  if (norm === 'io-planning') return 'PinPlanning';
  return 'RTL';
}

export function normalizeProjectRecord(raw = {}, fallbackId = null) {
  const id = sanitizeProjectId(raw.id || fallbackId || raw.name || raw.title || 'basys3_project');
  const name = sanitizeProjectName(raw.name || raw.id || id, id);
  const title = stripBom(String(raw.title || raw.name || name)).trim() || name;
  const description = stripBom(String(raw.description || '')).trim();

  const rawPart = stripBom(String(raw.part || '')).trim();
  const rawBoardPart = stripBom(String(raw.boardPart || '')).trim();
  const rawBoardName = stripBom(String(raw.boardName || raw.board || '')).trim();
  const rawBoardId = stripBom(String(raw.boardId || '')).trim();

  const matchedBoard =
    (rawBoardId && ARTIX7_TARGET_CATALOG.find((b) => b.id.toLowerCase() === rawBoardId.toLowerCase())) ||
    (rawBoardPart && ARTIX7_TARGET_CATALOG.find((b) => b.boardPart.toLowerCase() === rawBoardPart.toLowerCase())) ||
    (rawBoardName && ARTIX7_TARGET_CATALOG.find((b) => b.boardName.toLowerCase() === rawBoardName.toLowerCase())) ||
    (rawPart && ARTIX7_TARGET_CATALOG.find((b) => b.part.toLowerCase() === rawPart.toLowerCase())) ||
    (!rawPart && !rawBoardPart && !rawBoardName ? ARTIX7_TARGET_CATALOG[0] : null);

  const part = rawPart || matchedBoard?.part || DEFAULT_FPGA_PART;
  const boardName = rawBoardName || matchedBoard?.boardName || (part.toLowerCase() === DEFAULT_FPGA_PART ? ARTIX7_TARGET_CATALOG[0].boardName : '');
  const boardPart = rawBoardPart || matchedBoard?.boardPart || (part.toLowerCase() === DEFAULT_FPGA_PART ? ARTIX7_TARGET_CATALOG[0].boardPart : '');
  const projectType = normalizeProjectType(raw.projectType);

  const seenPaths = new Set();
  const normalizedFiles = [];
  const rawFiles = Array.isArray(raw.files) ? raw.files : [];
  for (const item of rawFiles) {
    if (!item || typeof item !== 'object') continue;
    const relPath = sanitizeRelativeProjectPath(item.path || item.name || '');
    if (!relPath) continue;
    const lower = relPath.toLowerCase();
    if (lower === 'project.json' || (lower.endsWith('.xpr') && !lower.includes('/'))) continue;
    if (seenPaths.has(lower)) continue;
    seenPaths.add(lower);
    const type = inferProjectFileType(relPath, item.type);
    normalizedFiles.push({
      path: relPath,
      type,
      content: stripBom(String(item.content ?? item.text ?? item.code ?? ''))
    });
  }

  const detected = detectTopModulesFromFiles(normalizedFiles);
  const topModule = stripBom(String(raw.topModule || '')).trim() || detected.topModule;
  const simTop = stripBom(String(raw.simTop || '')).trim() || detected.simTop;

  const nowIso = new Date().toISOString();
  const createdAt = (typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt)))
    ? raw.createdAt
    : nowIso;
  const updatedAt = (typeof raw.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)))
    ? raw.updatedAt
    : nowIso;

  const xprFile = `${name}.xpr`;
  const locationPath = `projects/${id}/${xprFile}`;

  const record = {
    id,
    name,
    title,
    description,
    topModule,
    simTop,
    part,
    boardName,
    boardPart,
    projectType,
    createdAt,
    updatedAt,
    fileCount: normalizedFiles.length,
    locationPath,
    xprFile,
    files: normalizedFiles
  };

  if (typeof raw.recommendedTurbo === 'boolean') {
    record.recommendedTurbo = raw.recommendedTurbo;
  }
  if (typeof raw.breadboardPreset === 'string' && raw.breadboardPreset.trim()) {
    record.breadboardPreset = raw.breadboardPreset.trim();
  }
  if (raw.breadboardState && typeof raw.breadboardState === 'object') {
    record.breadboardState = cloneJson(raw.breadboardState);
  }
  return record;
}

export function buildProjectMetadataSummary(project) {
  const part = project.part || DEFAULT_FPGA_PART;
  const matched =
    (project.boardPart && ARTIX7_TARGET_CATALOG.find((b) => b.boardPart.toLowerCase() === String(project.boardPart).toLowerCase())) ||
    (part.toLowerCase() === DEFAULT_FPGA_PART ? ARTIX7_TARGET_CATALOG[0] : null);
  return {
    id: project.id,
    name: project.name,
    title: project.title,
    description: project.description,
    topModule: project.topModule,
    simTop: project.simTop,
    part,
    boardName: project.boardName || matched?.boardName || '',
    boardPart: project.boardPart || matched?.boardPart || '',
    projectType: normalizeProjectType(project.projectType),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    fileCount: Array.isArray(project.files) ? project.files.length : (Number(project.fileCount) || 0),
    locationPath: project.locationPath || `projects/${project.id}/${project.name}.xpr`
  };
}

/**
 * Generates a real AMD Vivado 2025.2 compatible `.xpr` XML project file.
 * Uses `$PPRDIR/<relPath>` paths so the project folder can be opened directly in Desktop Vivado.
 */
export function generateVivadoXprXml(projectInput = {}) {
  const project = normalizeProjectRecord(projectInput);
  const part = project.part || DEFAULT_FPGA_PART;
  const boardName = project.boardName || '';
  const boardPart = project.boardPart || '';
  const projectType = normalizeProjectType(project.projectType);
  const designMode = projectTypeToXprDesignMode(projectType);
  const topModule = project.topModule || 'top';
  const simTop = project.simTop || `tb_${topModule}`;
  const xprPath = `$PPRDIR/${project.name}.xpr`;

  const sourcesFiles = [];
  const constrsFiles = [];
  const simFiles = [];

  for (const file of project.files) {
    if (file.type === 'xdc') {
      constrsFiles.push(file);
    } else if (file.type === 'sim') {
      simFiles.push(file);
    } else {
      sourcesFiles.push(file);
    }
  }

  const renderSourceEntry = (file, usedInTags) => {
    const ext = getPosixExt(file.path);
    let fileTypeName = '';
    if (ext === '.sv') fileTypeName = 'SystemVerilog';
    else if (ext === '.vh' || ext === '.svh') fileTypeName = 'Verilog Header';
    else if (ext === '.mem' || ext === '.hex' || ext === '.dat') fileTypeName = 'Memory File';
    else if (ext === '.mif') fileTypeName = 'Memory Initialization Files';
    else if (ext === '.coe') fileTypeName = 'Coefficient Files';
    else if (ext === '.xci' || ext === '.xcix') fileTypeName = 'IP';
    const fileTypeAttr = fileTypeName
      ? `\n          <Attr Name="FileType" Val="${escapeXml(fileTypeName)}"/>`
      : '';
    const usedInLines = usedInTags
      .map((tag) => `          <Attr Name="UsedIn" Val="${escapeXml(tag)}"/>`)
      .join('\n');
    return [
      `      <File Path="$PPRDIR/${escapeXml(file.path)}">`,
      '        <FileInfo>',
      usedInLines + fileTypeAttr,
      '        </FileInfo>',
      '      </File>'
    ].join('\n');
  };

  const sourcesXml = sourcesFiles.length > 0
    ? sourcesFiles.map((f) => renderSourceEntry(f, ['synthesis', 'implementation', 'simulation'])).join('\n')
    : '      <!-- No RTL source files yet -->';

  const constrsXml = constrsFiles.length > 0
    ? constrsFiles.map((f) => renderSourceEntry(f, ['synthesis', 'implementation'])).join('\n')
    : '      <!-- No XDC constraint files yet -->';

  const simXml = simFiles.length > 0
    ? simFiles.map((f) => renderSourceEntry(f, ['simulation'])).join('\n')
    : '      <!-- No simulation testbench files yet -->';

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<!-- Product Version: Vivado v2025.2 (WEBverilog.FPGA Studio) -->`,
    `<!-- Project: ${escapeXml(project.title || project.name)}${boardName ? ` | Board: ${escapeXml(boardName)}` : ''} | Type: ${escapeXml(projectType)} -->`,
    `<Project Product="Vivado" Version="7" Minor="71" Path="${escapeXml(xprPath)}">`,
    '  <DefaultLaunch Dir="$PRUNDIR"/>',
    '  <Configuration>',
    `    <Option Name="Id" Val="${escapeXml(project.id)}"/>`,
    `    <Option Name="Part" Val="${escapeXml(part)}"/>`,
    '    <Option Name="CompiledLibDir" Val="$PCACHEDIR/compile_simlib"/>',
    '    <Option Name="TargetLanguage" Val="Verilog"/>',
    '    <Option Name="SimulatorLanguage" Val="Mixed"/>',
    '    <Option Name="DefaultLib" Val="xil_defaultlib"/>',
    `    <Option Name="BoardPart" Val="${escapeXml(boardPart)}"/>`,
    `    <Option Name="ProjectType" Val="${escapeXml(projectType)}"/>`,
    '    <Option Name="ActiveSimSet" Val="sim_1"/>',
    '    <Option Name="EnableCoreContainer" Val="FALSE"/>',
    '    <Option Name="WTXSimLaunchSim" Val="0"/>',
    '  </Configuration>',
    '  <FileSets Version="1" Minor="32">',
    '    <FileSet Name="sources_1" Type="DesignSrcs" RelSrcDir="$PSRCDIR/sources_1" RelGenDir="$PGENDIR/sources_1">',
    '      <Filter Type="Srcs"/>',
    sourcesXml,
    '      <Config>',
    `        <Option Name="DesignMode" Val="${escapeXml(designMode)}"/>`,
    `        <Option Name="TopModule" Val="${escapeXml(topModule)}"/>`,
    '        <Option Name="TopAutoSet" Val="TRUE"/>',
    '      </Config>',
    '    </FileSet>',
    '    <FileSet Name="constrs_1" Type="Constrs" RelSrcDir="$PSRCDIR/constrs_1" RelGenDir="$PGENDIR/constrs_1">',
    '      <Filter Type="Constrs"/>',
    constrsXml,
    '      <Config>',
    '        <Option Name="ConstrsType" Val="XDC"/>',
    '      </Config>',
    '    </FileSet>',
    '    <FileSet Name="sim_1" Type="SimulationSrcs" RelSrcDir="$PSRCDIR/sim_1" RelGenDir="$PGENDIR/sim_1">',
    '      <Filter Type="Srcs"/>',
    simXml,
    '      <Config>',
    '        <Option Name="DesignMode" Val="RTL"/>',
    `        <Option Name="TopModule" Val="${escapeXml(simTop)}"/>`,
    '        <Option Name="TopLib" Val="xil_defaultlib"/>',
    '        <Option Name="TransportPathDelay" Val="0"/>',
    '        <Option Name="TransportIntDelay" Val="0"/>',
    '        <Option Name="SrcSet" Val="sources_1"/>',
    '      </Config>',
    '    </FileSet>',
    '  </FileSets>',
    '  <Simulators>',
    '    <Simulator Name="XSim">',
    '      <Option Name="Description" Val="Vivado Simulator"/>',
    '      <Option Name="CompiledLib" Val="0"/>',
    '    </Simulator>',
    '  </Simulators>',
    '  <Runs Version="1" Minor="22">',
    `    <Run Id="synth_1" Type="Ft3:Synth" SrcSet="sources_1" Part="${escapeXml(part)}" ConstrsSet="constrs_1" Description="Vivado Synthesis Defaults" AutoIncrementalCheckpoint="true" WriteIncrSynthDcp="false" State="current" IncludeInArchive="true">`,
    '      <Strategy Version="1" Minor="2">',
    '        <StratHandle Name="Vivado Synthesis Defaults" Flow="Vivado Synthesis 2025"/>',
    '        <Step Id="synth_design"/>',
    '      </Strategy>',
    '    </Run>',
    `    <Run Id="impl_1" Type="Ft2:EntireDesign" Part="${escapeXml(part)}" ConstrsSet="constrs_1" Description="Default settings for Implementation." AutoIncrementalCheckpoint="false" WriteIncrSynthDcp="false" State="current" SynthRun="synth_1" IncludeInArchive="true">`,
    '      <Strategy Version="1" Minor="2">',
    '        <StratHandle Name="Vivado Implementation Defaults" Flow="Vivado Implementation 2025"/>',
    '        <Step Id="init_design"/>',
    '        <Step Id="opt_design"/>',
    '        <Step Id="place_design"/>',
    '        <Step Id="route_design"/>',
    '        <Step Id="write_bitstream"/>',
    '      </Strategy>',
    '    </Run>',
    '  </Runs>',
    '</Project>',
    ''
  ].join('\n');
}

// ============================================================================
// 4. PURE-JS ZERO-DEPENDENCY PKZIP ENCODER & DECODER (IEEE CRC-32 + DEFLATE)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

function toUint8Array(data) {
  if (data instanceof Uint8Array) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return TEXT_ENCODER.encode(String(data ?? ''));
}

/**
 * Pure-JS PKZIP encoder (Method 0 STORE + exact IEEE CRC-32 + UTF-8 flag bit 11).
 * Compatible with Windows Explorer, macOS Finder, 7-Zip, Info-ZIP, and `parseZipBytes`.
 *
 * @param {Array<{ path: string, content: string | Uint8Array | ArrayBuffer }>} entries
 * @returns {Uint8Array}
 */
export function createZipBytes(entries = []) {
  const { dosTime, dosDate } = getDosDateTime(new Date());
  const prepared = [];
  const seen = new Set();

  for (const entry of entries) {
    if (!entry || typeof entry.path !== 'string') continue;
    const cleanPath = entry.path.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanPath || seen.has(cleanPath)) continue;
    seen.add(cleanPath);

    const nameBytes = TEXT_ENCODER.encode(cleanPath);
    const dataBytes = toUint8Array(entry.content ?? '');
    const crc = computeCrc32(dataBytes);
    prepared.push({ nameBytes, dataBytes, crc });
  }

  let localSectionSize = 0;
  let centralSectionSize = 0;
  for (const item of prepared) {
    localSectionSize += 30 + item.nameBytes.length + item.dataBytes.length;
    centralSectionSize += 46 + item.nameBytes.length;
  }

  const totalSize = localSectionSize + centralSectionSize + 22;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer);

  let offset = 0;
  const localOffsets = [];

  // Write Local File Headers + File Data
  for (const item of prepared) {
    localOffsets.push(offset);
    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, 20, true);     // Version needed (2.0)
    view.setUint16(offset + 6, 0x0800, true); // General purpose flag (UTF-8)
    view.setUint16(offset + 8, 0, true);      // Compression method (0 = STORE)
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.dataBytes.length, true);
    view.setUint32(offset + 22, item.dataBytes.length, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);     // Extra field length
    offset += 30;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.length;

    output.set(item.dataBytes, offset);
    offset += item.dataBytes.length;
  }

  // Write Central Directory Headers
  const centralDirOffset = offset;
  for (let i = 0; i < prepared.length; i += 1) {
    const item = prepared[i];
    view.setUint32(offset, 0x02014b50, true); // Central directory signature
    view.setUint16(offset + 4, 20, true);     // Version made by
    view.setUint16(offset + 6, 20, true);     // Version needed
    view.setUint16(offset + 8, 0x0800, true); // General purpose flag (UTF-8)
    view.setUint16(offset + 10, 0, true);     // Compression method (0 = STORE)
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.dataBytes.length, true);
    view.setUint32(offset + 24, item.dataBytes.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);     // Extra field length
    view.setUint16(offset + 32, 0, true);     // File comment length
    view.setUint16(offset + 34, 0, true);     // Disk number start
    view.setUint16(offset + 36, 0, true);     // Internal file attributes
    view.setUint32(offset + 38, 0, true);     // External file attributes
    view.setUint32(offset + 42, localOffsets[i], true);
    offset += 46;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  }

  // Write End of Central Directory Record (EOCD)
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true); // Disk number
  view.setUint16(offset + 6, 0, true); // Start disk
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralSectionSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  view.setUint16(offset + 20, 0, true); // Comment length

  return output;
}

async function inflateRawBytes(compressedBytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Cannot extract DEFLATE-compressed ZIP entry: DecompressionStream is not supported in this runtime.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  const writePromise = (async () => {
    try {
      await writer.write(compressedBytes);
      await writer.close();
    } catch (err) {
      try {
        await writer.abort(err);
      } catch {
        // Ignore abort error
      }
      throw err;
    }
  })();

  const readPromise = (async () => {
    const chunks = [];
    let totalLen = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        totalLen += value.byteLength;
      }
    }
    const merged = new Uint8Array(totalLen);
    let pos = 0;
    for (const chunk of chunks) {
      merged.set(chunk, pos);
      pos += chunk.byteLength;
    }
    return merged;
  })();

  const [, output] = await Promise.all([writePromise, readPromise]);
  return output;
}

/**
 * Pure-JS PKZIP decoder supporting Method 0 (STORE) and Method 8 (DEFLATE via DecompressionStream).
 * Parses Central Directory headers (falling back to Local File Headers when EOCD is absent).
 *
 * @param {Uint8Array | ArrayBuffer} input
 * @returns {Promise<Array<{ path: string, bytes: Uint8Array, text: string }>>}
 */
export async function parseZipBytes(input) {
  const bytes = toUint8Array(input);
  if (bytes.byteLength < 22) {
    throw new Error('Invalid ZIP archive: file is smaller than 22 bytes.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate End of Central Directory (EOCD) scanning backwards
  const minEocdPos = Math.max(0, bytes.byteLength - 65557);
  let eocdPos = -1;
  for (let pos = bytes.byteLength - 22; pos >= minEocdPos; pos -= 1) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen === bytes.byteLength) {
        eocdPos = pos;
        break;
      }
    }
  }

  const entriesToExtract = [];

  if (eocdPos >= 0) {
    const entryCount = view.getUint16(eocdPos + 10, true);
    const cdSize = view.getUint32(eocdPos + 12, true);
    const cdOffset = view.getUint32(eocdPos + 16, true);
    const cdEnd = Math.min(bytes.byteLength, cdOffset + cdSize);

    let pos = cdOffset;
    for (let i = 0; i < entryCount && pos + 46 <= cdEnd; i += 1) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const method = view.getUint16(pos + 10, true);
      const expectedCrc = view.getUint32(pos + 16, true);
      const compressedSize = view.getUint32(pos + 20, true);
      const uncompressedSize = view.getUint32(pos + 24, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);

      const rawName = TEXT_DECODER.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;

      if (rawName.endsWith('/')) continue;
      if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
        continue;
      }
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.byteLength) continue;

      entriesToExtract.push({
        path: rawName.replace(/\\/g, '/').replace(/^\/+/, ''),
        method,
        expectedCrc,
        uncompressedSize,
        compressedSlice: bytes.subarray(dataStart, dataEnd)
      });
    }
  } else {
    // Fallback: sequential Local File Header scan
    let pos = 0;
    while (pos + 30 <= bytes.byteLength && view.getUint32(pos, true) === 0x04034b50) {
      const method = view.getUint16(pos + 8, true);
      const expectedCrc = view.getUint32(pos + 14, true);
      const compressedSize = view.getUint32(pos + 18, true);
      const uncompressedSize = view.getUint32(pos + 22, true);
      const nameLen = view.getUint16(pos + 26, true);
      const extraLen = view.getUint16(pos + 28, true);

      const rawName = TEXT_DECODER.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
      const dataStart = pos + 30 + nameLen + extraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.byteLength) break;

      if (!rawName.endsWith('/')) {
        entriesToExtract.push({
          path: rawName.replace(/\\/g, '/').replace(/^\/+/, ''),
          method,
          expectedCrc,
          uncompressedSize,
          compressedSlice: bytes.subarray(dataStart, dataEnd)
        });
      }
      pos = dataEnd;
    }
  }

  const results = [];
  for (const item of entriesToExtract) {
    let rawBytes;
    if (item.method === 0) {
      rawBytes = new Uint8Array(item.compressedSlice);
    } else if (item.method === 8) {
      rawBytes = await inflateRawBytes(item.compressedSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method ${item.method} for entry "${item.path}".`);
    }

    if (item.expectedCrc !== 0 && computeCrc32(rawBytes) !== item.expectedCrc) {
      throw new Error(`CRC-32 mismatch while extracting "${item.path}".`);
    }

    const text = stripBom(TEXT_DECODER.decode(rawBytes));
    results.push({
      path: item.path,
      bytes: rawBytes,
      text
    });
  }

  return results;
}

// ============================================================================
// 5. SMART VIVADO / WORKSPACE PROJECT TREE PARSER
// ============================================================================

function isIgnoredEntryPath(normPath) {
  const parts = normPath.split('/');
  for (let i = 0; i < parts.length; i += 1) {
    const seg = parts[i].toLowerCase();
    if (!seg) continue;
    if (IGNORED_PATH_SEGMENTS.has(seg)) return true;
    // Ignore Vivado build artifact folders like <proj>.cache, <proj>.runs, <proj>.sim, <proj>.hw, <proj>.ip_user_files
    if (i < parts.length - 1 && /\.(cache|runs|sim|hw|ip_user_files|gen)$/i.test(seg)) {
      return true;
    }
  }
  const base = parts[parts.length - 1].toLowerCase();
  if (IGNORED_FILE_NAMES.has(base)) return true;
  if (/\.(jou|log|str|dcp|bit|bin|pb|vdb|wdb|bak)$/i.test(base)) return true;
  return false;
}

function parseXprMetadata(xprText = '') {
  const xml = stripBom(String(xprText));
  const partMatch = xml.match(/<Option\s+[^>]*Name=["']Part["'][^>]*Val=["']([^"']+)["']/i);
  const part = partMatch ? unescapeXml(partMatch[1]).trim() : DEFAULT_FPGA_PART;
  const boardPartMatch = xml.match(/<Option\s+[^>]*Name=["']BoardPart["'][^>]*Val=["']([^"']*)["']/i);
  const boardPart = boardPartMatch ? unescapeXml(boardPartMatch[1]).trim() : '';
  const projectTypeMatch = xml.match(/<Option\s+[^>]*Name=["']ProjectType["'][^>]*Val=["']([^"']+)["']/i);
  const designModeMatch = xml.match(/<Option\s+[^>]*Name=["']DesignMode["'][^>]*Val=["']([^"']+)["']/i);
  const projectType = normalizeProjectType(
    (projectTypeMatch ? unescapeXml(projectTypeMatch[1]).trim() : '') ||
    (designModeMatch ? unescapeXml(designModeMatch[1]).trim() : '')
  );

  let topModule = '';
  let simTop = '';
  const filesetMap = new Map(); // lowercase relpath -> 'verilog' | 'xdc' | 'sim' | 'ip'

  const fsRe = /<FileSet\s+([^>]*)>([\s\S]*?)<\/FileSet>/gi;
  let fsMatch;
  while ((fsMatch = fsRe.exec(xml)) !== null) {
    const attrs = fsMatch[1] || '';
    const body = fsMatch[2] || '';
    const nameMatch = attrs.match(/Name=["']([^"']+)["']/i);
    const typeMatch = attrs.match(/Type=["']([^"']+)["']/i);
    const fsName = (nameMatch ? nameMatch[1] : '').toLowerCase();
    const fsType = (typeMatch ? typeMatch[1] : '').toLowerCase();

    const topMatch = body.match(/<Option\s+[^>]*Name=["']TopModule["'][^>]*Val=["']([^"']+)["']/i);
    if (topMatch) {
      const val = unescapeXml(topMatch[1]).trim();
      if (fsName === 'sim_1' || fsType.includes('sim')) {
        if (!simTop) simTop = val;
      } else if (!topModule) {
        topModule = val;
      }
    }

    const fileRe = /<File\s+[^>]*Path=["']([^"']+)["']/gi;
    let fMatch;
    while ((fMatch = fileRe.exec(body)) !== null) {
      const rawRef = unescapeXml(fMatch[1])
        .replace(/\$PPRDIR\//gi, '')
        .replace(/\$PSRCDIR\//gi, '')
        .replace(/\\/g, '/')
        .replace(/^\/+/, '');
      let mappedType = 'verilog';
      const rawLower = rawRef.toLowerCase();
      if (fsName.includes('constrs') || fsType.includes('constrs') || rawLower.endsWith('.xdc')) {
        mappedType = 'xdc';
      } else if (/\.(mem|hex|mif|dat|coe)$/i.test(rawLower)) {
        mappedType = 'data';
      } else if (fsName.includes('sim') || fsType.includes('sim')) {
        mappedType = 'sim';
      } else if (rawLower.endsWith('.xci') || rawLower.endsWith('.xcix')) {
        mappedType = 'ip';
      }
      filesetMap.set(rawRef.toLowerCase(), mappedType);
      filesetMap.set(getPosixBasename(rawRef).toLowerCase(), mappedType);
    }
  }

  return { part, boardPart, projectType, topModule, simTop, filesetMap };
}

function mapVivadoNativeRelPath(relPath, fallbackType = '') {
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '');

  // Match Vivado desktop `<proj>.srcs/sources_1/ip/<rest>`
  const ipMatch = norm.match(/^[^/]+\.srcs\/sources_1\/ip\/(.+)$/i);
  if (ipMatch) {
    return { path: `ip/${ipMatch[1]}`, type: 'ip' };
  }

  // Match Vivado desktop `<proj>.srcs/sources_1/(new|imports)/<rest>` or `<proj>.srcs/sources_1/<rest>`
  const srcMatch = norm.match(/^[^/]+\.srcs\/sources_1\/(?:(?:new|imports)\/)?(.+)$/i);
  if (srcMatch) {
    const mapped = `src/${srcMatch[1]}`;
    return { path: mapped, type: inferProjectFileType(mapped, fallbackType || 'verilog') };
  }

  // Match Vivado desktop `<proj>.srcs/constrs_1/(new|imports)/<rest>`
  const xdcMatch = norm.match(/^[^/]+\.srcs\/constrs_1\/(?:(?:new|imports)\/)?(.+)$/i);
  if (xdcMatch) {
    const mapped = `constraints/${xdcMatch[1]}`;
    return { path: mapped, type: 'xdc' };
  }

  // Match Vivado desktop `<proj>.srcs/sim_1/(new|imports)/<rest>`
  const simMatch = norm.match(/^[^/]+\.srcs\/sim_1\/(?:(?:new|imports)\/)?(.+)$/i);
  if (simMatch) {
    const mapped = `sim/${simMatch[1]}`;
    return { path: mapped, type: 'sim' };
  }

  const inferred = inferProjectFileType(norm, fallbackType);
  if (norm.includes('/')) {
    return { path: norm, type: inferred };
  }
  if (inferred === 'xdc') return { path: `constraints/${norm}`, type: 'xdc' };
  if (inferred === 'sim') return { path: `sim/${norm}`, type: 'sim' };
  if (inferred === 'ip') return { path: `ip/${norm}`, type: 'ip' };
  return { path: `src/${norm}`, type: inferred };
}

/**
 * Smart multi-layout project importer. Recognizes:
 *  1. `projects/workspace-manifest.json` + `projects/<id>/project.json` layout
 *  2. Standalone JSON export bundles (`{ projects: [...] }`)
 *  3. Native AMD Vivado desktop folder layout (`*.xpr`, `*.srcs/sources_1/...`, `*.srcs/constrs_1/...`, `*.srcs/sim_1/...`)
 *  4. Flat or loosely organized `.v`/`.sv`/`.vh`/`.xdc`/`.xci` files
 *
 * @param {Array<{ path: string, content?: string, text?: string, bytes?: Uint8Array }>} fileEntries
 * @returns {{ projects: Array<object>, skippedCount: number }}
 */
export function parseVivadoProjectTree(fileEntries = []) {
  const normalizedEntries = [];
  let skippedCount = 0;

  for (const raw of fileEntries) {
    if (!raw || typeof raw.path !== 'string') {
      skippedCount += 1;
      continue;
    }
    const cleanPath = sanitizeRelativeProjectPath(raw.path);
    if (!cleanPath || isIgnoredEntryPath(cleanPath)) {
      skippedCount += 1;
      continue;
    }
    const content = typeof raw.text === 'string'
      ? stripBom(raw.text)
      : (typeof raw.content === 'string'
        ? stripBom(raw.content)
        : (raw.bytes ? stripBom(TEXT_DECODER.decode(toUint8Array(raw.bytes))) : ''));
    normalizedEntries.push({ path: cleanPath, content });
  }

  const parsedProjects = [];
  const claimedIndices = new Set();

  // Helper to check if an entry lies under a prefix dir ('' means root)
  const isUnderDir = (entryPath, dirPrefix) => {
    if (!dirPrefix) return true;
    return entryPath === dirPrefix || entryPath.startsWith(`${dirPrefix}/`);
  };
  const stripDirPrefix = (entryPath, dirPrefix) => {
    if (!dirPrefix) return entryPath;
    return entryPath.startsWith(`${dirPrefix}/`) ? entryPath.slice(dirPrefix.length + 1) : entryPath;
  };

  // --- PASS 1: Check for standalone JSON export bundles (e.g. `export-bundle.json` with embedded files) ---
  for (let i = 0; i < normalizedEntries.length; i += 1) {
    const entry = normalizedEntries[i];
    const base = getPosixBasename(entry.path).toLowerCase();
    if (!base.endsWith('.json') || base === 'project.json') continue;
    try {
      const json = JSON.parse(entry.content);
      if (json && Array.isArray(json.projects) && json.projects.length > 0) {
        // Check if projects inside this JSON carry embedded `files` arrays (bundle export) vs manifest index
        const embeddedProjects = json.projects.filter((p) => p && Array.isArray(p.files) && p.files.length > 0 && typeof p.files[0]?.content === 'string');
        if (embeddedProjects.length > 0) {
          claimedIndices.add(i);
          for (const proj of embeddedProjects) {
            parsedProjects.push(normalizeProjectRecord(proj));
          }
        } else if (base === 'workspace-manifest.json') {
          // Manifest file itself is metadata, mark claimed so it isn't counted as an unparsed stray file
          claimedIndices.add(i);
        }
      }
    } catch {
      // Ignore non-JSON or malformed JSON files
    }
  }

  // --- PASS 2: Detect `project.json` project folders (handles both `projects/<id>/project.json` and single `<proj>/project.json`) ---
  const projectJsonEntries = [];
  for (let i = 0; i < normalizedEntries.length; i += 1) {
    if (claimedIndices.has(i)) continue;
    if (getPosixBasename(normalizedEntries[i].path).toLowerCase() === 'project.json') {
      projectJsonEntries.push({ index: i, dir: getPosixDirname(normalizedEntries[i].path), entry: normalizedEntries[i] });
    }
  }
  // Process deeper directories first so nested folders don't swallow child projects
  projectJsonEntries.sort((a, b) => b.dir.length - a.dir.length);

  for (const pj of projectJsonEntries) {
    let meta = {};
    try {
      meta = JSON.parse(pj.entry.content) || {};
    } catch {
      continue;
    }
    claimedIndices.add(pj.index);

    const typeByPath = new Map();
    if (Array.isArray(meta.files)) {
      for (const mf of meta.files) {
        if (mf && typeof mf.path === 'string' && mf.type) {
          typeByPath.set(mf.path.replace(/\\/g, '/').toLowerCase(), mf.type);
        }
      }
    }

    const dirFiles = [];
    for (let i = 0; i < normalizedEntries.length; i += 1) {
      if (claimedIndices.has(i)) continue;
      const candidate = normalizedEntries[i];
      if (!isUnderDir(candidate.path, pj.dir)) continue;

      const rel = stripDirPrefix(candidate.path, pj.dir);
      const relLower = rel.toLowerCase();
      const ext = getPosixExt(rel);

      // Claim `.xpr` and `README.txt` inside this project folder without adding them as HDL editor tabs
      if (!rel.includes('/') && (ext === '.xpr' || relLower === 'readme.txt' || relLower === 'project.json')) {
        claimedIndices.add(i);
        continue;
      }

      if (SUPPORTED_PROJECT_FILE_EXTS.has(ext)) {
        claimedIndices.add(i);
        dirFiles.push({
          path: rel,
          type: inferProjectFileType(rel, typeByPath.get(relLower) || ''),
          content: candidate.content
        });
      }
    }

    // Fallback to embedded `meta.files` with content if no sibling files were present
    const finalFiles = dirFiles.length > 0
      ? dirFiles
      : (Array.isArray(meta.files) ? meta.files.filter((f) => typeof f?.content === 'string') : []);

    const folderName = pj.dir ? getPosixBasename(pj.dir) : (meta.id || meta.name || 'imported_project');
    parsedProjects.push(
      normalizeProjectRecord(
        {
          ...meta,
          id: meta.id || folderName,
          name: meta.name || folderName,
          files: finalFiles
        },
        folderName
      )
    );
  }

  // --- PASS 3: Detect Native Vivado Desktop `.xpr` folders ---
  const xprEntries = [];
  for (let i = 0; i < normalizedEntries.length; i += 1) {
    if (claimedIndices.has(i)) continue;
    if (getPosixExt(normalizedEntries[i].path) === '.xpr') {
      xprEntries.push({ index: i, dir: getPosixDirname(normalizedEntries[i].path), entry: normalizedEntries[i] });
    }
  }
  xprEntries.sort((a, b) => b.dir.length - a.dir.length);

  for (const xpr of xprEntries) {
    claimedIndices.add(xpr.index);
    const xprBase = getPosixBasename(xpr.entry.path);
    const projName = xprBase.slice(0, -4) || (xpr.dir ? getPosixBasename(xpr.dir) : 'vivado_project');
    const xprMeta = parseXprMetadata(xpr.entry.content);

    const collectedFiles = [];
    for (let i = 0; i < normalizedEntries.length; i += 1) {
      if (claimedIndices.has(i)) continue;
      const candidate = normalizedEntries[i];
      if (!isUnderDir(candidate.path, xpr.dir)) continue;

      const rel = stripDirPrefix(candidate.path, xpr.dir);
      const ext = getPosixExt(rel);
      if (!SUPPORTED_PROJECT_FILE_EXTS.has(ext)) continue;
      if (ext === '.txt' && !rel.includes('/')) continue;

      claimedIndices.add(i);
      const hintType = xprMeta.filesetMap.get(rel.toLowerCase()) ||
        xprMeta.filesetMap.get(getPosixBasename(rel).toLowerCase()) || '';
      const mapped = mapVivadoNativeRelPath(rel, hintType);
      collectedFiles.push({
        path: mapped.path,
        type: mapped.type,
        content: candidate.content
      });
    }

    if (collectedFiles.length > 0) {
      parsedProjects.push(
        normalizeProjectRecord(
          {
            id: sanitizeProjectId(projName),
            name: sanitizeProjectName(projName),
            title: projName,
            description: `Imported from Vivado project ${xprBase}`,
            part: xprMeta.part || DEFAULT_FPGA_PART,
            boardPart: xprMeta.boardPart || '',
            projectType: xprMeta.projectType || 'rtl',
            topModule: xprMeta.topModule || '',
            simTop: xprMeta.simTop || '',
            files: collectedFiles
          },
          projName
        )
      );
    }
  }

  // --- PASS 4: Remaining flat or loose HDL/XDC/IP files ---
  const remaining = [];
  for (let i = 0; i < normalizedEntries.length; i += 1) {
    if (claimedIndices.has(i)) continue;
    const candidate = normalizedEntries[i];
    const ext = getPosixExt(candidate.path);
    const baseLower = getPosixBasename(candidate.path).toLowerCase();
    if (baseLower === 'readme.txt' || baseLower === 'readme.md' || baseLower === 'workspace-manifest.json') {
      continue;
    }
    if (['.v', '.sv', '.vh', '.svh', '.xdc', '.xci', '.xcix', '.coe', '.mem', '.hex', '.mif', '.dat'].includes(ext)) {
      remaining.push(candidate);
      claimedIndices.add(i);
    } else {
      skippedCount += 1;
    }
  }

  if (remaining.length > 0) {
    // Strip common root wrapper directory if all loose files share one folder
    const topFolders = new Set(remaining.map((f) => (f.path.includes('/') ? f.path.split('/')[0] : '')));
    let commonRoot = '';
    if (topFolders.size === 1) {
      const only = [...topFolders][0];
      if (only && !/^(src|sources|constraints|constrs|sim|tb|ip)$/i.test(only)) {
        commonRoot = only;
      }
    }

    const mappedLoose = remaining.map((f) => {
      const rel = commonRoot ? stripDirPrefix(f.path, commonRoot) : f.path;
      const mapped = mapVivadoNativeRelPath(rel);
      return { path: mapped.path, type: mapped.type, content: f.content };
    });

    const detected = detectTopModulesFromFiles(mappedLoose);
    const derivedName = commonRoot || (detected.topModule !== 'top' ? detected.topModule : 'imported_verilog_project');
    parsedProjects.push(
      normalizeProjectRecord(
        {
          id: sanitizeProjectId(derivedName),
          name: sanitizeProjectName(derivedName),
          title: derivedName,
          description: `Imported ${mappedLoose.length} HDL/constraint file${mappedLoose.length === 1 ? '' : 's'}`,
          topModule: detected.topModule,
          simTop: detected.simTop,
          files: mappedLoose
        },
        derivedName
      )
    );
  }

  return {
    projects: parsedProjects,
    skippedCount
  };
}

// ============================================================================
// 6. DRAG-AND-DROP & FILE SYSTEM TRAVERSAL HELPERS (BROWSER-SAFE)
// ============================================================================

async function readDirectoryEntryRecursively(dirEntry, prefix = '') {
  const results = [];
  const reader = dirEntry.createReader();

  const readBatch = () =>
    new Promise((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });

  // `readEntries` returns up to 100 entries per call; loop until empty
  while (true) {
    const entries = await readBatch();
    if (!entries || entries.length === 0) break;
    for (const child of entries) {
      const childPath = prefix ? `${prefix}/${child.name}` : child.name;
      if (child.isFile) {
        const fileObj = await new Promise((resolve, reject) => child.file(resolve, reject));
        results.push({ path: childPath, file: fileObj });
      } else if (child.isDirectory) {
        if (IGNORED_PATH_SEGMENTS.has(child.name.toLowerCase())) continue;
        const nested = await readDirectoryEntryRecursively(child, childPath);
        results.push(...nested);
      }
    }
  }
  return results;
}

async function readFileAsBytes(fileObj) {
  if (typeof fileObj.arrayBuffer === 'function') {
    const ab = await fileObj.arrayBuffer();
    return new Uint8Array(ab);
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(new Uint8Array(fr.result));
      fr.onerror = () => reject(fr.error || new Error('Failed to read file.'));
      fr.readAsArrayBuffer(fileObj);
    });
  }
  throw new Error('Unable to read binary file in this runtime.');
}

async function readFileAsText(fileObj) {
  if (typeof fileObj.text === 'function') {
    return stripBom(await fileObj.text());
  }
  const bytes = await readFileAsBytes(fileObj);
  return stripBom(TEXT_DECODER.decode(bytes));
}

async function writeTextToDirHandle(rootHandle, relPath, content) {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length === 0) return;
  let dir = rootHandle;
  for (let i = 0; i < parts.length - 1; i += 1) {
    dir = await dir.getDirectoryHandle(parts[i], { create: true });
  }
  const fileHandle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(typeof content === 'string' ? content : toUint8Array(content));
  await writable.close();
}

async function readDirHandleRecursively(dirHandle, prefix = '') {
  const collected = [];
  for await (const [name, handle] of dirHandle.entries()) {
    const relPath = prefix ? `${prefix}/${name}` : name;
    if (handle.kind === 'directory') {
      if (IGNORED_PATH_SEGMENTS.has(name.toLowerCase())) continue;
      const nested = await readDirHandleRecursively(handle, relPath);
      collected.push(...nested);
    } else if (handle.kind === 'file') {
      if (isIgnoredEntryPath(relPath)) continue;
      const file = await handle.getFile();
      const text = await readFileAsText(file);
      collected.push({ path: relPath, text });
    }
  }
  return collected;
}

// ============================================================================
// 7. PROJECT WORKSPACE STORE CLASS
// ============================================================================

export class ProjectWorkspaceStore {
  constructor({
    dbName = 'webverilog_fpga_projects_v1',
    storeName = 'projects',
    localStorageKey = 'webverilog_fpga_projects_v1_fallback'
  } = {}) {
    this.dbName = dbName;
    this.storeName = storeName;
    this.localStorageKey = localStorageKey;

    this.backendAvailable = false;
    this.backendBaseUrl = '';
    this.backendAbsPath = null;
    this.storageDir = 'projects/';

    this.projectsMap = new Map();
    this.linkedDirHandle = null;
    this.linkedDirName = null;

    this._dbPromise = null;
    this._idbFailed = false;
    this._initialized = false;
  }

  // --------------------------------------------------------------------------
  // Internal Persistence: IndexedDB with automatic localStorage / Memory fallback
  // --------------------------------------------------------------------------

  async _openIndexedDb() {
    if (this._idbFailed || typeof indexedDB === 'undefined') {
      return null;
    }
    if (!this._dbPromise) {
      this._dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(this.dbName, 1);
          req.onupgradeneeded = (ev) => {
            const db = ev.target.result;
            if (!db.objectStoreNames.contains(this.storeName)) {
              db.createObjectStore(this.storeName, { keyPath: 'id' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => {
            this._idbFailed = true;
            resolve(null);
          };
          req.onblocked = () => {
            this._idbFailed = true;
            resolve(null);
          };
        } catch {
          this._idbFailed = true;
          resolve(null);
        }
      });
    }
    return this._dbPromise;
  }

  _readLocalStorageFallback() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = window.localStorage.getItem(this.localStorageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  _writeLocalStorageFallback() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const all = [...this.projectsMap.values()];
      window.localStorage.setItem(this.localStorageKey, JSON.stringify(all));
    } catch {
      // Ignore quota or privacy mode errors
    }
  }

  async _loadAllFromBrowserStore() {
    const db = await this._openIndexedDb();
    if (!db) {
      return this._readLocalStorageFallback();
    }
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readonly');
        const store = tx.objectStore(this.storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      this._idbFailed = true;
      return this._readLocalStorageFallback();
    }
  }

  async _putToBrowserStore(project) {
    const db = await this._openIndexedDb();
    if (!db) {
      this._writeLocalStorageFallback();
      return;
    }
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).put(project);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this._idbFailed = true;
      this._writeLocalStorageFallback();
    }
  }

  async _deleteFromBrowserStore(id) {
    const db = await this._openIndexedDb();
    if (!db) {
      this._writeLocalStorageFallback();
      return;
    }
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(this.storeName, 'readwrite');
        tx.objectStore(this.storeName).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      this._idbFailed = true;
      this._writeLocalStorageFallback();
    }
  }

  _apiUrl(pathSuffix) {
    return `${this.backendBaseUrl}${pathSuffix}`;
  }

  // --------------------------------------------------------------------------
  // Lifecycle & Storage Info
  // --------------------------------------------------------------------------

  async init({ backendAvailable = false, backendBaseUrl = '' } = {}) {
    this.backendAvailable = Boolean(backendAvailable);
    this.backendBaseUrl = String(backendBaseUrl || '').replace(/\/+$/, '');

    // 1. Load cached browser projects from IndexedDB / localStorage
    const cachedList = await this._loadAllFromBrowserStore();
    for (const raw of cachedList) {
      if (!raw || !raw.id) continue;
      const norm = normalizeProjectRecord(raw);
      this.projectsMap.set(norm.id, norm);
    }

    // 2. If backend is available, merge disk projects from `GET /api/projects`
    if (this.backendAvailable && typeof fetch === 'function') {
      try {
        const resp = await fetch(this._apiUrl('/api/projects'), {
          headers: { Accept: 'application/json' }
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data?.storageDir) {
            this.storageDir = data.storageDir.endsWith('/') ? data.storageDir : `${data.storageDir}/`;
          }
          if (data?.absPath) {
            this.backendAbsPath = data.absPath;
          }

          const remoteSummaries = Array.isArray(data?.projects) ? data.projects : [];
          for (const summary of remoteSummaries) {
            if (!summary?.id) continue;
            const local = this.projectsMap.get(summary.id);
            const remoteTime = Date.parse(summary.updatedAt || 0) || 0;
            const localTime = local ? (Date.parse(local.updatedAt || 0) || 0) : -1;

            if (!local || remoteTime >= localTime || !Array.isArray(local.files) || local.files.length === 0) {
              try {
                const detailResp = await fetch(
                  this._apiUrl(`/api/projects/${encodeURIComponent(summary.id)}`),
                  { headers: { Accept: 'application/json' } }
                );
                if (detailResp.ok) {
                  const detailData = await detailResp.json();
                  if (detailData?.project) {
                    const norm = normalizeProjectRecord(detailData.project);
                    this.projectsMap.set(norm.id, norm);
                    await this._putToBrowserStore(norm);
                  }
                }
              } catch {
                // Keep cached copy if single fetch fails
              }
            }
          }
        }
      } catch {
        // Non-fatal: continue with browser cache if backend temporarily unreachable
      }
    }

    this._initialized = true;
    return this.getStorageInfo();
  }

  getStorageInfo() {
    let mode = 'indexeddb';
    if (this.backendAvailable) {
      mode = 'disk';
    } else if (this.linkedDirHandle) {
      mode = 'linked-folder';
    }
    return {
      mode,
      storageDir: this.storageDir || 'projects/',
      projectCount: this.projectsMap.size,
      linkedDirName: this.linkedDirName || null,
      absPath: this.backendAbsPath || null
    };
  }

  // --------------------------------------------------------------------------
  // CRUD API
  // --------------------------------------------------------------------------

  listProjects() {
    return [...this.projectsMap.values()]
      .sort((a, b) => {
        const ta = Date.parse(a.updatedAt || 0) || 0;
        const tb = Date.parse(b.updatedAt || 0) || 0;
        if (tb !== ta) return tb - ta;
        return a.id.localeCompare(b.id);
      })
      .map((p) => cloneJson(p));
  }

  getProject(id) {
    if (!id) return null;
    const found = this.projectsMap.get(String(id));
    return found ? cloneJson(found) : null;
  }

  _generateUniqueId(baseCandidate) {
    const base = sanitizeProjectId(baseCandidate || 'basys3_project');
    if (!this.projectsMap.has(base)) return base;
    for (let i = 2; i < 10000; i += 1) {
      const suffix = `_${i}`;
      const candidate = `${base.slice(0, 64 - suffix.length)}${suffix}`;
      if (!this.projectsMap.has(candidate)) return candidate;
    }
    return `${base.slice(0, 50)}_${Date.now().toString(36)}`;
  }

  async createProject(spec = {}) {
    const requestedBase = spec.id || spec.name || spec.title || 'basys3_project';
    const uniqueId = this._generateUniqueId(requestedBase);
    const nowIso = new Date().toISOString();
    const safeName = sanitizeProjectName(spec.name || uniqueId, uniqueId);

    const resolvedBoard =
      !spec.part && (spec.boardId || spec.boardPart || spec.boardName || spec.board)
        ? getTargetBoardById(spec.boardId || spec.boardPart || spec.boardName || spec.board)
        : null;

    const project = normalizeProjectRecord(
      {
        ...spec,
        id: uniqueId,
        name: safeName,
        title: spec.title || safeName,
        part: spec.part || resolvedBoard?.part || DEFAULT_FPGA_PART,
        boardName: spec.boardName || spec.board || resolvedBoard?.boardName || '',
        boardPart: spec.boardPart || resolvedBoard?.boardPart || '',
        projectType: normalizeProjectType(spec.projectType),
        createdAt: spec.createdAt || nowIso,
        updatedAt: spec.updatedAt || nowIso,
        locationPath: `projects/${uniqueId}/${safeName}.xpr`
      },
      uniqueId
    );

    return this.saveProject(project);
  }

  async saveProject(projectInput) {
    const existing = projectInput?.id ? this.projectsMap.get(projectInput.id) : null;
    const nowIso = new Date().toISOString();
    const normalized = normalizeProjectRecord({
      ...projectInput,
      createdAt: projectInput?.createdAt || existing?.createdAt || nowIso,
      updatedAt: projectInput?.updatedAt || nowIso
    });

    this.projectsMap.set(normalized.id, normalized);
    await this._putToBrowserStore(normalized);

    // Mirror to backend disk storage if connected
    if (this.backendAvailable && typeof fetch === 'function') {
      try {
        const resp = await fetch(this._apiUrl(`/api/projects/${encodeURIComponent(normalized.id)}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(normalized)
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data?.project) {
            const serverNorm = normalizeProjectRecord(data.project);
            this.projectsMap.set(serverNorm.id, serverNorm);
            await this._putToBrowserStore(serverNorm);
          }
        }
      } catch {
        // Keep browser copy persisted even if disk sync temporarily fails
      }
    }

    // Mirror to linked local directory (Chrome/Edge File System Access API)
    if (this.linkedDirHandle) {
      await this._writeProjectToLinkedDir(normalized).catch(() => {});
      await this._writeManifestToLinkedDir().catch(() => {});
    }

    return cloneJson(this.projectsMap.get(normalized.id));
  }

  async renameProject(id, newName) {
    const existing = this.projectsMap.get(String(id));
    if (!existing) {
      throw new Error(`Project "${id}" not found.`);
    }
    const cleanNewName = sanitizeProjectName(newName, existing.name);
    const updated = {
      ...cloneJson(existing),
      name: cleanNewName,
      title: stripBom(String(newName || cleanNewName)).trim() || cleanNewName,
      locationPath: `projects/${existing.id}/${cleanNewName}.xpr`,
      updatedAt: new Date().toISOString()
    };
    return this.saveProject(updated);
  }

  async duplicateProject(id, newName) {
    const existing = this.projectsMap.get(String(id));
    if (!existing) {
      throw new Error(`Project "${id}" not found.`);
    }
    const baseName = stripBom(String(newName || `${existing.name}_copy`)).trim() || `${existing.name}_copy`;
    const cloned = cloneJson(existing);
    delete cloned.id;
    delete cloned.createdAt;
    delete cloned.updatedAt;
    delete cloned.locationPath;
    return this.createProject({
      ...cloned,
      name: sanitizeProjectName(baseName, `${existing.name}_copy`),
      title: baseName
    });
  }

  async deleteProject(id) {
    const key = String(id || '');
    this.projectsMap.delete(key);
    await this._deleteFromBrowserStore(key);

    if (this.backendAvailable && typeof fetch === 'function') {
      try {
        await fetch(this._apiUrl(`/api/projects/${encodeURIComponent(key)}`), {
          method: 'DELETE',
          headers: { Accept: 'application/json' }
        });
      } catch {
        // Ignore network failure on delete mirror
      }
    }

    if (this.linkedDirHandle) {
      try {
        await this.linkedDirHandle.removeEntry(key, { recursive: true });
      } catch {
        // Ignore if directory didn't exist
      }
      await this._writeManifestToLinkedDir().catch(() => {});
    }

    return { ok: true, id: key };
  }

  async importProjects(projectsList = [], { overwriteExisting = true } = {}) {
    const importedProjects = [];
    for (const raw of projectsList) {
      if (!raw || typeof raw !== 'object') continue;
      let targetId = sanitizeProjectId(raw.id || raw.name || raw.title || 'imported_project');
      if (!overwriteExisting && this.projectsMap.has(targetId)) {
        targetId = this._generateUniqueId(targetId);
      }
      const norm = normalizeProjectRecord({ ...raw, id: targetId }, targetId);
      this.projectsMap.set(norm.id, norm);
      await this._putToBrowserStore(norm);
      importedProjects.push(norm);
    }

    if (importedProjects.length > 0 && this.backendAvailable && typeof fetch === 'function') {
      try {
        await fetch(this._apiUrl('/api/projects/import-bundle'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ projects: importedProjects })
        });
      } catch {
        // Browser store still holds imported projects
      }
    }

    if (importedProjects.length > 0 && this.linkedDirHandle) {
      await this.syncToLinkedDirectory().catch(() => {});
    }

    return {
      ok: importedProjects.length > 0,
      importedProjects: importedProjects.map((p) => cloneJson(p)),
      count: importedProjects.length
    };
  }

  // --------------------------------------------------------------------------
  // File System Access API (Chrome/Edge Optional Local Folder Sync)
  // --------------------------------------------------------------------------

  async _writeProjectToLinkedDir(project) {
    if (!this.linkedDirHandle) return;
    const projDir = await this.linkedDirHandle.getDirectoryHandle(project.id, { create: true });
    const metaDoc = {
      ...buildProjectMetadataSummary(project),
      schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
      files: project.files.map((f) => ({ path: f.path, type: f.type }))
    };
    await writeTextToDirHandle(projDir, 'project.json', `${JSON.stringify(metaDoc, null, 2)}\n`);
    await writeTextToDirHandle(projDir, `${project.name}.xpr`, generateVivadoXprXml(project));
    for (const file of project.files) {
      await writeTextToDirHandle(projDir, file.path, file.content);
    }
  }

  async _writeManifestToLinkedDir() {
    if (!this.linkedDirHandle) return;
    const manifest = {
      schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
      storageDir: 'projects',
      updatedAt: new Date().toISOString(),
      projects: this.listProjects().map(buildProjectMetadataSummary)
    };
    await writeTextToDirHandle(
      this.linkedDirHandle,
      'workspace-manifest.json',
      `${JSON.stringify(manifest, null, 2)}\n`
    );
  }

  async linkLocalProjectsDirectory() {
    if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
      return {
        ok: false,
        supported: false,
        error: 'File System Access API is only supported in Chromium browsers (Chrome / Edge).'
      };
    }
    try {
      const handle = await window.showDirectoryPicker({
        id: 'webverilog-fpga-projects',
        mode: 'readwrite'
      });
      this.linkedDirHandle = handle;
      this.linkedDirName = handle.name || 'projects';

      // Import any existing projects already stored inside the linked folder
      let loadedFromDisk = 0;
      try {
        const existingEntries = await readDirHandleRecursively(handle);
        if (existingEntries.length > 0) {
          const parsed = parseVivadoProjectTree(existingEntries);
          for (const proj of parsed.projects) {
            if (!this.projectsMap.has(proj.id)) {
              this.projectsMap.set(proj.id, proj);
              await this._putToBrowserStore(proj);
              loadedFromDisk += 1;
            }
          }
        }
      } catch {
        // Non-fatal if folder is initially empty
      }

      const syncRes = await this.syncToLinkedDirectory();
      return {
        ok: true,
        supported: true,
        dirName: this.linkedDirName,
        loadedFromDisk,
        syncedCount: syncRes.syncedCount
      };
    } catch (err) {
      return {
        ok: false,
        supported: true,
        cancelled: err?.name === 'AbortError',
        error: err?.message || 'Directory link cancelled.'
      };
    }
  }

  async syncToLinkedDirectory() {
    if (!this.linkedDirHandle) {
      return { ok: false, syncedCount: 0, error: 'No local projects folder linked.' };
    }
    const projects = this.listProjects();
    for (const proj of projects) {
      await this._writeProjectToLinkedDir(proj);
    }
    await this._writeManifestToLinkedDir();
    return {
      ok: true,
      dirName: this.linkedDirName,
      syncedCount: projects.length
    };
  }

  // --------------------------------------------------------------------------
  // Portable ZIP Export & Universal Drag-and-Drop / Upload Import
  // --------------------------------------------------------------------------

  exportProjectZip(projectId) {
    const project = this.projectsMap.get(String(projectId));
    if (!project) {
      throw new Error(`Project "${projectId}" not found.`);
    }
    const safeName = sanitizeProjectName(project.name || project.id, project.id);
    const entries = [];

    entries.push({
      path: `${safeName}/${safeName}.xpr`,
      content: generateVivadoXprXml(project)
    });

    const projectJson = {
      ...buildProjectMetadataSummary(project),
      schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
      files: project.files.map((f) => ({ path: f.path, type: f.type }))
    };
    entries.push({
      path: `${safeName}/project.json`,
      content: `${JSON.stringify(projectJson, null, 2)}\n`
    });

    for (const file of project.files) {
      const organizedPath = ensureOrganizedZipPath(file.path, file.type);
      if (!organizedPath) continue;
      entries.push({
        path: `${safeName}/${organizedPath}`,
        content: file.content
      });
    }

    return {
      filename: `${safeName}.zip`,
      bytes: createZipBytes(entries)
    };
  }

  exportWorkspaceBackupZip() {
    const projects = this.listProjects();
    const manifest = {
      schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
      storageDir: 'projects',
      updatedAt: new Date().toISOString(),
      projects: projects.map(buildProjectMetadataSummary)
    };

    const entries = [
      {
        path: 'projects/workspace-manifest.json',
        content: `${JSON.stringify(manifest, null, 2)}\n`
      },
      {
        path: 'projects/README.txt',
        content: [
          'WEBverilog.FPGA - Portable Workspace Backup',
          'Drag and drop this ZIP archive or the extracted `projects/` folder',
          'onto the Vivado 2025.2 Web IDE Start Page to restore all projects.',
          ''
        ].join('\n')
      }
    ];

    for (const project of projects) {
      const safeName = sanitizeProjectName(project.name || project.id, project.id);
      const projMeta = {
        ...buildProjectMetadataSummary(project),
        schemaVersion: DEFAULT_WORKSPACE_SCHEMA_VERSION,
        files: project.files.map((f) => ({ path: f.path, type: f.type }))
      };
      entries.push({
        path: `projects/${project.id}/project.json`,
        content: `${JSON.stringify(projMeta, null, 2)}\n`
      });
      entries.push({
        path: `projects/${project.id}/${safeName}.xpr`,
        content: generateVivadoXprXml(project)
      });
      for (const file of project.files) {
        const organizedPath = ensureOrganizedZipPath(file.path, file.type);
        if (!organizedPath) continue;
        entries.push({
          path: `projects/${project.id}/${organizedPath}`,
          content: file.content
        });
      }
    }

    return {
      filename: 'WEBverilog-projects-backup.zip',
      bytes: createZipBytes(entries)
    };
  }

  parseVivadoProjectTree(fileEntries) {
    return parseVivadoProjectTree(fileEntries);
  }

  async _importRawFileObjects(rawFiles) {
    const treeEntries = [];
    let skippedCount = 0;

    for (const item of rawFiles) {
      const relPath = String(item.path || item.file?.webkitRelativePath || item.file?.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!relPath) {
        skippedCount += 1;
        continue;
      }

      if (relPath.toLowerCase().endsWith('.zip')) {
        try {
          const zipBytes = item.bytes ? toUint8Array(item.bytes) : await readFileAsBytes(item.file);
          const unpacked = await parseZipBytes(zipBytes);
          for (const entry of unpacked) {
            treeEntries.push({ path: entry.path, text: entry.text, bytes: entry.bytes });
          }
        } catch {
          skippedCount += 1;
        }
        continue;
      }

      if (isIgnoredEntryPath(relPath)) {
        skippedCount += 1;
        continue;
      }

      try {
        const text = typeof item.text === 'string'
          ? stripBom(item.text)
          : (typeof item.content === 'string'
            ? stripBom(item.content)
            : await readFileAsText(item.file));
        treeEntries.push({ path: relPath, text });
      } catch {
        skippedCount += 1;
      }
    }

    const parsed = parseVivadoProjectTree(treeEntries);
    const totalSkipped = skippedCount + parsed.skippedCount;

    if (parsed.projects.length === 0) {
      return {
        ok: false,
        importedProjects: [],
        skippedCount: totalSkipped,
        summary: 'No valid Vivado projects, ZIP backups, or Verilog/XDC source files were found.'
      };
    }

    const saveResult = await this.importProjects(parsed.projects, { overwriteExisting: true });
    const names = saveResult.importedProjects.map((p) => p.name).join(', ');
    const count = saveResult.importedProjects.length;
    return {
      ok: true,
      importedProjects: saveResult.importedProjects,
      skippedCount: totalSkipped,
      summary: `Restored ${count} project${count === 1 ? '' : 's'}: ${names}`
    };
  }

  async importFromDataTransfer(dataTransfer) {
    if (!dataTransfer) {
      return {
        ok: false,
        importedProjects: [],
        skippedCount: 0,
        summary: 'Empty drop payload.'
      };
    }

    const rawFiles = [];
    const items = dataTransfer.items ? [...dataTransfer.items] : [];
    const hasWebkitEntries = items.some((it) => typeof it.webkitGetAsEntry === 'function');

    if (hasWebkitEntries) {
      for (const item of items) {
        if (item.kind !== 'file') continue;
        const entry = item.webkitGetAsEntry();
        if (!entry) continue;
        if (entry.isFile) {
          const fileObj = await new Promise((resolve, reject) => entry.file(resolve, reject));
          rawFiles.push({ path: entry.name, file: fileObj });
        } else if (entry.isDirectory) {
          const nested = await readDirectoryEntryRecursively(entry, entry.name);
          rawFiles.push(...nested);
        }
      }
    } else if (dataTransfer.files) {
      for (const fileObj of [...dataTransfer.files]) {
        rawFiles.push({ path: fileObj.webkitRelativePath || fileObj.name, file: fileObj });
      }
    }

    return this._importRawFileObjects(rawFiles);
  }

  async importFromFileList(fileList) {
    if (!fileList) {
      return {
        ok: false,
        importedProjects: [],
        skippedCount: 0,
        summary: 'No files selected.'
      };
    }
    const rawFiles = [...fileList].map((fileObj) => ({
      path: fileObj.webkitRelativePath || fileObj.name,
      file: fileObj
    }));
    return this._importRawFileObjects(rawFiles);
  }
}

export default ProjectWorkspaceStore;
