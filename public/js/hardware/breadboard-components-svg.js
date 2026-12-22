/**
 * WEBverilog.FPGA — Zero-Lag Museum-Grade Realistic SVG Hardware Component Renderer
 * File: public/js/hardware/breadboard-components-svg.js
 * Patch v2025.9.0
 *
 * Pure ES Module (zero top-level DOM/window access — safe in headless Node ESM).
 * Zero SVG filter/blur primitives — uses crisp flat layered vector geometry and
 * solid offset shadows for rock-solid 60 FPS rendering in Chrome/Edge.
 *
 * Exports:
 *   - Shared 830-point breadboard geometry constants
 *   - VBB_COMPONENT_DIMS & VBB_COMPONENT_PIN_OFFSETS (exact headless pin geometry)
 *   - buildUnifiedBasys3BoardSvg
 *   - buildRealisticMax98357aSvg
 *   - buildRealisticInmp441Svg
 *   - buildRealisticLcd1602I2cSvg
 *   - buildRealisticSpeakerSvg
 *   - buildRealisticPsuSvg
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const MONO_FONT = 'ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace';
const SANS_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';

/* ============================================================================
 * 1. Shared Breadboard Geometry Constants
 * ========================================================================== */

export const VBB_BB_COL_PITCH = 12;      // 2.54mm column spacing in SVG units
export const VBB_BB_ROW_PITCH = 12;      // 2.54mm row spacing in SVG units
export const VBB_BB_RAVINE_GAP = 24;     // row 'e' (102) to row 'f' (126) = 24 units
export const VBB_BB_COL_START_X = 36;    // col 1 center x inside breadboard
export const VBB_BB_WIDTH = 816;         // 63 cols * 12 + 36*2 - 12 = 816
export const VBB_BB_HEIGHT = 224;
export const VBB_BB_ROWS_Y = Object.freeze({
  top_pos: 18,
  top_neg: 30,
  a: 54, b: 66, c: 78, d: 90, e: 102,
  f: 126, g: 138, h: 150, i: 162, j: 174,
  bot_pos: 194,
  bot_neg: 206,
});

/* ============================================================================
 * 2. Exact Component Dimensions & Headless Pin Offsets
 * ========================================================================== */

export const VBB_COMPONENT_DIMS = Object.freeze({
  basys3_board: Object.freeze({ width: 468, height: 296 }),
  max98357a:    Object.freeze({ width: 92,  height: 88  }),
  inmp441:      Object.freeze({ width: 46,  height: 42  }),
  lcd1602_i2c:  Object.freeze({ width: 270, height: 150 }),
  speaker_8ohm: Object.freeze({ width: 152, height: 112 }),
  psu_5v:       Object.freeze({ width: 184, height: 122 }),
});

function buildBasys3PinOffsets() {
  const map = {};
  // JA: upper-left edge, rotated 180 deg relative to JB/JC on real Basys 3 PCB:
  //   Row 0 (y=44, TOP):  JA12 (left/outer x=14), JA6 (right/inner x=29) [3V3]
  //   Row 1 (y=58):       JA11 (left/outer x=14), JA5 (right/inner x=29) [GND]
  //   Row 2 (y=72):       JA10 (left/outer x=14), JA4 (right/inner x=29)
  //   Row 3 (y=86):       JA9  (left/outer x=14), JA3 (right/inner x=29)
  //   Row 4 (y=100):      JA8  (left/outer x=14), JA2 (right/inner x=29)
  //   Row 5 (y=114, BOT): JA7  (left/outer x=14), JA1 (right/inner x=29) [Pin 1]
  const jaY = [44, 58, 72, 86, 100, 114];
  for (let p = 0; p < 6; p++) {
    const y = jaY[5 - p];
    map[`basys3_ja:JA${p + 1}`] = Object.freeze({ x: 29, y });
    map[`basys3_ja:JA${p + 7}`] = Object.freeze({ x: 14, y });
  }
  // JB: upper-right edge (2 cols x 6 rows, outer=1..6, inner=7..12)
  const jbY = [44, 58, 72, 86, 100, 114];
  for (let r = 0; r < 6; r++) {
    map[`basys3_jb:JB${r + 1}`] = Object.freeze({ x: 454, y: jbY[r] });
    map[`basys3_jb:JB${r + 7}`] = Object.freeze({ x: 439, y: jbY[r] });
  }
  // JC: lower-right edge (2 cols x 6 rows, outer=1..6, inner=7..12)
  const jcY = [132, 146, 160, 174, 188, 202];
  for (let r = 0; r < 6; r++) {
    map[`basys3_jc:JC${r + 1}`] = Object.freeze({ x: 454, y: jcY[r] });
    map[`basys3_jc:JC${r + 7}`] = Object.freeze({ x: 439, y: jcY[r] });
  }
  return Object.freeze(map);
}

export const VBB_COMPONENT_PIN_OFFSETS = Object.freeze({
  basys3_board: buildBasys3PinOffsets(),

  // Exact 18x19mm purple MAX98357A: bottom 7 header pins spaced by VBB_BB_COL_PITCH (12)
  max98357a: Object.freeze({
    'max98357a:LRC':   Object.freeze({ x: 10, y: 80 }),
    'max98357a:BCLK':  Object.freeze({ x: 22, y: 80 }),
    'max98357a:DIN':   Object.freeze({ x: 34, y: 80 }),
    'max98357a:GAIN':  Object.freeze({ x: 46, y: 80 }),
    'max98357a:SD':    Object.freeze({ x: 58, y: 80 }),
    'max98357a:GND':   Object.freeze({ x: 70, y: 80 }),
    'max98357a:VIN':   Object.freeze({ x: 82, y: 80 }),
    'max98357a:SPK_N': Object.freeze({ x: 34, y: 16 }),
    'max98357a:SPK_P': Object.freeze({ x: 58, y: 16 }),
  }),

  // Compact dual-row INMP441 straddling breadboard ravine (col pitch 12, row gap 24)
  inmp441: Object.freeze({
    'inmp441:SCK': Object.freeze({ x: 11, y: 9 }),
    'inmp441:WS':  Object.freeze({ x: 23, y: 9 }),
    'inmp441:LR':  Object.freeze({ x: 35, y: 9 }),
    'inmp441:VDD': Object.freeze({ x: 11, y: 33 }),
    'inmp441:GND': Object.freeze({ x: 23, y: 33 }),
    'inmp441:SD':  Object.freeze({ x: 35, y: 33 }),
  }),

  // Green LCD1602 + top black PCF8574 I2C backpack (4 horizontal header pins on left)
  lcd1602_i2c: Object.freeze({
    'lcd1602_i2c:GND': Object.freeze({ x: 26, y: 14 }),
    'lcd1602_i2c:VCC': Object.freeze({ x: 26, y: 24 }),
    'lcd1602_i2c:SDA': Object.freeze({ x: 26, y: 34 }),
    'lcd1602_i2c:SCL': Object.freeze({ x: 26, y: 44 }),
  }),

  // 8-Ohm 3W loudspeaker
  speaker_8ohm: Object.freeze({
    'speaker_8ohm:POS': Object.freeze({ x: 16, y: 42 }),
    'speaker_8ohm:NEG': Object.freeze({ x: 16, y: 74 }),
  }),

  // External 5V lab bench PSU
  psu_5v: Object.freeze({
    'psu_5v:V5':  Object.freeze({ x: 48,  y: 102 }),
    'psu_5v:GND': Object.freeze({ x: 136, y: 102 }),
  }),
});

/* ============================================================================
 * 3. Internal Pure SVG Helpers (Zero Top-Level DOM Access)
 * ========================================================================== */

function svgEl(tag, attrs = null, text = null) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) {
        el.setAttribute(k, String(v));
      }
    }
  }
  if (text !== null && text !== undefined) {
    el.textContent = String(text);
  }
  return el;
}

function clamp01(v) {
  if (!(v > 0)) return 0;
  return v >= 1 ? 1 : v;
}

function addMountingHole(parent, cx, cy, outerR = 6, holeR = 3.2, ringColor = '#d4af37') {
  parent.appendChild(svgEl('circle', {
    cx, cy, r: outerR,
    fill: ringColor,
    stroke: '#92400e',
    'stroke-width': 0.7,
    'pointer-events': 'none',
  }));
  parent.appendChild(svgEl('circle', {
    cx, cy, r: holeR,
    fill: '#0b1220',
    stroke: '#475569',
    'stroke-width': 0.6,
    'pointer-events': 'none',
  }));
}

function createPinSocket(parent, pinId, cx, cy, kind = 'io', r = 4.2, pinEls = null) {
  const palette = {
    gnd:   { fill: '#1e293b', stroke: '#64748b', core: '#020617' },
    v33:   { fill: '#7f1d1d', stroke: '#ef4444', core: '#020617' },
    v5:    { fill: '#7f1d1d', stroke: '#f87171', core: '#020617' },
    spk_p: { fill: '#991b1b', stroke: '#ef4444', core: '#0f172a' },
    spk_n: { fill: '#1e293b', stroke: '#94a3b8', core: '#020617' },
    io:    { fill: '#1e293b', stroke: '#eab308', core: '#020617' },
  };
  const style = palette[kind] || palette.io;

  const ring = svgEl('circle', {
    cx,
    cy,
    r,
    fill: style.fill,
    stroke: style.stroke,
    'stroke-width': r >= 5 ? 2 : 1.7,
    class: 'vbb-pin vbb-pin-ring vbb-pin-hit',
    'data-pin-id': pinId,
  });
  const core = svgEl('circle', {
    cx,
    cy,
    r: Math.max(1.4, r * 0.42),
    fill: style.core,
    'pointer-events': 'none',
  });
  parent.append(ring, core);
  if (pinEls) pinEls.set(pinId, ring);
  return ring;
}

// Slanted 7-segment polygon coordinates in local 56x84 coordinate space
const SEVEN_SEG_POLYGONS = Object.freeze([
  '16,8 43,8 46,11 41,15 18,15 14,11',   // a (0)
  '47,12 49,15 46,39 42,42 39,39 42,16', // b (1)
  '42,44 45,47 42,71 38,74 35,71 38,47', // c (2)
  '11,72 34,72 37,75 33,78 9,78 7,75',   // d (3)
  '10,44 14,47 11,71 7,74 5,71 8,47',    // e (4)
  '13,12 17,16 14,39 10,42 8,39 11,15',  // f (5)
  '15,40 38,40 41,43 37,46 14,46 11,43', // g (6)
]);

const BASYS3_PMOD_SPECS = Object.freeze([
  {
    key: 'JA',
    prefix: 'basys3_ja',
    side: 'left',
    rotated180: true,
    topY: 44,
    outerX: 14,
    innerX: 29,
    balls: ['J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3'],
  },
  {
    key: 'JB',
    prefix: 'basys3_jb',
    side: 'right',
    rotated180: false,
    topY: 44,
    outerX: 454,
    innerX: 439,
    balls: ['A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16'],
  },
  {
    key: 'JC',
    prefix: 'basys3_jc',
    side: 'right',
    rotated180: false,
    topY: 132,
    outerX: 454,
    innerX: 439,
    balls: ['K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18'],
  },
]);

const BASYS3_BUTTON_DEFS = Object.freeze([
  { role: 'btnU', label: 'BTNU', bit: 0, cx: 325, cy: 150 },
  { role: 'btnL', label: 'BTNL', bit: 1, cx: 299, cy: 174 },
  { role: 'btnC', label: 'BTNC', bit: 2, cx: 325, cy: 174 },
  { role: 'btnR', label: 'BTNR', bit: 3, cx: 351, cy: 174 },
  { role: 'btnD', label: 'BTND', bit: 4, cx: 325, cy: 198 },
]);

/* ============================================================================
 * 4. Full Interactive Digilent Basys 3 PCB Renderer
 * ========================================================================== */

/**
 * Renders the complete interactive Digilent Basys 3 PCB directly into the
 * breadboard SVG workbench with clickable Micro-USB J4 cable, 36 Pmod pins
 * (JA/JB/JC), 4-digit 7-segment display, 5 tactile pushbuttons, 16 SMD LEDs,
 * and 16 interactive slide switches.
 *
 * @param {SVGElement|null} parentLayer
 * @param {object} [opts]
 * @param {number} [opts.x=0]
 * @param {number} [opts.y=0]
 * @param {(bit: number) => void} [opts.onSwitchToggle]
 * @param {(role: string, pressed: boolean) => void} [opts.onButtonChange]
 * @param {() => void} [opts.onUsbToggle]
 * @param {() => void} [opts.onProgClick]
 */
export function buildUnifiedBasys3BoardSvg(parentLayer, opts = {}) {
  const {
    x = 0,
    y = 0,
    onSwitchToggle,
    onButtonChange,
    onUsbToggle,
    onProgClick,
  } = opts;

  const W = VBB_COMPONENT_DIMS.basys3_board.width;
  const H = VBB_COMPONENT_DIMS.basys3_board.height;
  const pinOffsets = VBB_COMPONENT_PIN_OFFSETS.basys3_board;
  const pmodLedEls = new Map();
  const pinEls = new Map();

  const group = svgEl('g', {
    class: 'vbb-basys3-board',
    'data-module-id': 'basys3_board',
    transform: `translate(${x}, ${y})`,
  });

  // Solid offset drop shadow (zero blur)
  group.appendChild(svgEl('rect', {
    x: 4, y: 5, width: W, height: H, rx: 10,
    fill: 'rgba(15,23,42,0.22)',
    'pointer-events': 'none',
  }));

  // Deep Digilent Blue PCB substrate
  group.appendChild(svgEl('rect', {
    x: 0, y: 0, width: W, height: H, rx: 9,
    fill: '#0b3562',
    stroke: '#07213e',
    'stroke-width': 2,
  }));
  // Subtle inner PCB trace bevel & silkscreen border
  group.appendChild(svgEl('rect', {
    x: 3, y: 3, width: W - 6, height: H - 6, rx: 7,
    fill: 'none',
    stroke: '#1d4ed8',
    'stroke-opacity': 0.35,
    'stroke-width': 1,
    'pointer-events': 'none',
  }));
  // Subtle copper bus trace artwork (decorative, zero overhead)
  const traceGroup = svgEl('g', {
    fill: 'none',
    stroke: '#134478',
    'stroke-width': 1.2,
    'pointer-events': 'none',
  });
  traceGroup.append(
    svgEl('path', { d: 'M 44 60 L 116 60 L 138 82 L 190 82' }),
    svgEl('path', { d: 'M 44 74 L 108 74 L 132 96 L 190 96' }),
    svgEl('path', { d: 'M 44 88 L 100 88 L 126 110 L 190 110' }),
    svgEl('path', { d: 'M 278 72 L 368 72 L 386 58 L 424 58' }),
    svgEl('path', { d: 'M 278 90 L 368 90 L 386 78 L 424 78' }),
    svgEl('path', { d: 'M 278 112 L 352 112 L 374 148 L 424 148' }),
    svgEl('path', { d: 'M 234 136 L 234 148 M 220 136 L 220 148 M 248 136 L 248 148' }),
    svgEl('path', { d: 'M 176 208 L 176 222 M 234 208 L 234 222 M 310 208 L 310 222' })
  );
  group.appendChild(traceGroup);

  // 4 Gold corner mounting holes
  addMountingHole(group, 14, 14, 6.2, 3.2);
  addMountingHole(group, W - 14, 14, 6.2, 3.2);
  addMountingHole(group, 14, H - 14, 6.2, 3.2);
  addMountingHole(group, W - 14, H - 14, 6.2, 3.2);

  /* ---- Top Edge: LD20 POWER, Micro-USB J4 + Cable, VGA, USB-A, PROG, LD19 DONE ---- */

  // LD20 POWER red SMD LED (top-left, next to USB)
  const pwrHalo = svgEl('circle', {
    cx: 32, cy: 14, r: 5.2,
    fill: '#ef4444', 'fill-opacity': 0,
    'pointer-events': 'none',
  });
  const pwrLed = svgEl('rect', {
    x: 29, y: 12, width: 6, height: 4, rx: 1,
    fill: '#450a0a', stroke: '#991b1b', 'stroke-width': 0.7,
    'pointer-events': 'none',
  });
  group.append(
    pwrHalo,
    pwrLed,
    svgEl('text', {
      x: 32, y: 26, 'text-anchor': 'middle', fill: '#cbd5e1',
      'font-size': 5.8, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, 'LD20 PWR')
  );

  // Interactive Micro-USB J4 Port & Pluggable Cable (NO power switch!)
  const usbGroup = svgEl('g', {
    class: 'vbb-basys3-usb',
    'data-basys3-action': 'toggle-usb',
    style: 'cursor:pointer',
  });
  // Metallic Micro-USB receptacle mounted flush on top PCB edge
  usbGroup.appendChild(svgEl('rect', {
    x: 56, y: -1, width: 32, height: 18, rx: 2,
    fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 1,
  }));
  usbGroup.appendChild(svgEl('rect', {
    x: 61, y: 1, width: 22, height: 6, rx: 1,
    fill: '#1e293b',
  }));
  usbGroup.appendChild(svgEl('rect', {
    x: 64, y: 3, width: 16, height: 2,
    fill: '#94a3b8',
  }));
  // Solder tabs on Micro-USB shell
  usbGroup.appendChild(svgEl('rect', { x: 54, y: 6, width: 3, height: 6, fill: '#e2e8f0' }));
  usbGroup.appendChild(svgEl('rect', { x: 87, y: 6, width: 3, height: 6, fill: '#e2e8f0' }));

  // Movable USB Plug & Cable Assembly (slides up when unplugged, seats cleanly when plugged)
  const usbCableGroup = svgEl('g', {
    transform: 'translate(0, -13)',
  });
  // Cable strain relief cord going up
  usbCableGroup.appendChild(svgEl('rect', {
    x: 68, y: -24, width: 8, height: 14, rx: 2,
    fill: '#1e293b', stroke: '#0f172a', 'stroke-width': 0.8,
  }));
  // Molded connector boot
  const usbPlugBody = svgEl('rect', {
    x: 60, y: -14, width: 24, height: 15, rx: 2.5,
    fill: '#334155', stroke: '#64748b', 'stroke-width': 1,
  });
  usbCableGroup.appendChild(usbPlugBody);
  // Metal micro-USB tip
  usbCableGroup.appendChild(svgEl('rect', {
    x: 65, y: 1, width: 14, height: 5, rx: 1,
    fill: '#e2e8f0', stroke: '#64748b', 'stroke-width': 0.6,
  }));
  // Subtle grip ribs on USB boot
  for (let ry = -10; ry <= -4; ry += 3) {
    usbCableGroup.appendChild(svgEl('line', {
      x1: 64, y1: ry, x2: 80, y2: ry,
      stroke: '#94a3b8', 'stroke-width': 0.9, 'stroke-opacity': 0.55,
    }));
  }
  // Tiny status badge on USB boot
  const usbBadge = svgEl('text', {
    x: 72, y: 26, 'text-anchor': 'middle',
    fill: '#fbbf24', 'font-size': 5.8, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'J4 USB · OFF');

  // Invisible generous click target over USB receptacle + cable
  usbGroup.appendChild(svgEl('rect', {
    x: 50, y: -32, width: 44, height: 62, rx: 4,
    fill: 'transparent',
  }));
  usbGroup.append(usbCableGroup, usbBadge);
  if (typeof onUsbToggle === 'function') {
    usbGroup.addEventListener('click', (e) => {
      e.stopPropagation();
      onUsbToggle();
    });
  }
  group.appendChild(usbGroup);

  // FTDI USB-JTAG Bridge IC (FT2232HQ) below Micro-USB
  group.appendChild(svgEl('rect', {
    x: 98, y: 12, width: 24, height: 22, rx: 2,
    fill: '#18181b', stroke: '#64748b', 'stroke-width': 0.8, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('text', {
    x: 110, y: 24, 'text-anchor': 'middle', fill: '#cbd5e1',
    'font-size': 5.2, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, 'FT2232'));

  // Blue 15-pin D-Sub VGA Port (top-center)
  const vgaG = svgEl('g', { 'pointer-events': 'none' });
  vgaG.appendChild(svgEl('rect', {
    x: 174, y: -2, width: 92, height: 24, rx: 2.5,
    fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 1.1,
  }));
  vgaG.appendChild(svgEl('rect', {
    x: 186, y: 2, width: 68, height: 17, rx: 2,
    fill: '#1d4ed8', stroke: '#1e3a8a', 'stroke-width': 1,
  }));
  // VGA hex jack screws
  vgaG.appendChild(svgEl('circle', { cx: 180, cy: 10, r: 3.2, fill: '#94a3b8', stroke: '#334155', 'stroke-width': 0.8 }));
  vgaG.appendChild(svgEl('circle', { cx: 260, cy: 10, r: 3.2, fill: '#94a3b8', stroke: '#334155', 'stroke-width': 0.8 }));
  // 15 VGA pin sockets (3 rows x 5 cols)
  for (let row = 0; row < 3; row++) {
    const py = 5.5 + row * 4.5;
    const xOff = row === 1 ? 3 : 0;
    for (let col = 0; col < 5; col++) {
      vgaG.appendChild(svgEl('circle', {
        cx: 196 + col * 11 + xOff, cy: py, r: 1.3, fill: '#020617',
      }));
    }
  }
  vgaG.appendChild(svgEl('text', {
    x: 220, y: 30, 'text-anchor': 'middle', fill: '#e2e8f0',
    'font-size': 6, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'VGA 12-BIT RGB'));
  group.appendChild(vgaG);

  // Silver USB-A Host Port (J2)
  const usbHostG = svgEl('g', { 'pointer-events': 'none' });
  usbHostG.appendChild(svgEl('rect', {
    x: 288, y: -2, width: 42, height: 24, rx: 2,
    fill: '#d1d5db', stroke: '#475569', 'stroke-width': 1,
  }));
  usbHostG.appendChild(svgEl('rect', {
    x: 294, y: 1, width: 30, height: 9, rx: 1,
    fill: '#1e293b',
  }));
  usbHostG.appendChild(svgEl('rect', {
    x: 297, y: 3, width: 24, height: 3.5,
    fill: '#f8fafc',
  }));
  usbHostG.appendChild(svgEl('text', {
    x: 309, y: 30, 'text-anchor': 'middle', fill: '#cbd5e1',
    'font-size': 5.8, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'J2 USB HOST'));
  group.appendChild(usbHostG);

  // Red PROG Button
  const progGroup = svgEl('g', {
    'data-basys3-action': 'prog',
    style: 'cursor:pointer',
  });
  progGroup.appendChild(svgEl('rect', {
    x: 350, y: 8, width: 16, height: 16, rx: 2.5,
    fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 0.9,
  }));
  progGroup.appendChild(svgEl('circle', {
    cx: 358, cy: 16, r: 4.6,
    fill: '#dc2626', stroke: '#7f1d1d', 'stroke-width': 0.8,
  }));
  progGroup.appendChild(svgEl('text', {
    x: 358, y: 32, 'text-anchor': 'middle', fill: '#e2e8f0',
    'font-size': 5.8, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'PROG'));
  if (typeof onProgClick === 'function') {
    progGroup.addEventListener('click', (e) => {
      e.stopPropagation();
      onProgClick();
    });
  }
  group.appendChild(progGroup);

  // LD19 DONE green SMD LED
  const doneHalo = svgEl('circle', {
    cx: 392, cy: 16, r: 5.5,
    fill: '#22c55e', 'fill-opacity': 0,
    'pointer-events': 'none',
  });
  const doneLed = svgEl('rect', {
    x: 389, y: 14, width: 6, height: 4, rx: 1,
    fill: '#052e16', stroke: '#166534', 'stroke-width': 0.7,
    'pointer-events': 'none',
  });
  group.append(
    doneHalo,
    doneLed,
    svgEl('text', {
      x: 392, y: 30, 'text-anchor': 'middle', fill: '#cbd5e1',
      'font-size': 5.8, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, 'LD19 DONE')
  );

  /* ---- Center Deck: DIGILENT BASYS 3 Silkscreen, Artix-7 BGA, 100MHz Crystal ---- */

  // Digilent & BASYS 3 white silkscreen
  const brandG = svgEl('g', { 'pointer-events': 'none' });
  brandG.appendChild(svgEl('rect', {
    x: 92, y: 56, width: 12, height: 12, rx: 2,
    fill: 'none', stroke: '#f8fafc', 'stroke-width': 1.4,
  }));
  brandG.appendChild(svgEl('path', {
    d: 'M 95 65 L 98 59 L 101 65',
    fill: 'none', stroke: '#38bdf8', 'stroke-width': 1.4, 'stroke-linecap': 'round',
  }));
  brandG.appendChild(svgEl('text', {
    x: 108, y: 65.5, fill: '#f8fafc',
    'font-size': 9.5, 'font-weight': 800, 'font-family': SANS_FONT, 'letter-spacing': '0.08em',
  }, 'DIGILENT'));
  brandG.appendChild(svgEl('text', {
    x: 92, y: 86, fill: '#ffffff',
    'font-size': 14.5, 'font-weight': 800, 'font-family': SANS_FONT, 'letter-spacing': '0.04em',
  }, 'BASYS 3'));
  brandG.appendChild(svgEl('text', {
    x: 92, y: 98, fill: '#93c5fd',
    'font-size': 6.5, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'REV C · ARTIX-7 FPGA'));
  group.appendChild(brandG);

  // Central Xilinx Artix-7 XC7A35T-1CPG236C BGA Package (88x88)
  const fpgaG = svgEl('g', { 'pointer-events': 'none' });
  // Green/teal BGA interposer substrate border
  fpgaG.appendChild(svgEl('rect', {
    x: 188, y: 46, width: 92, height: 92, rx: 3,
    fill: '#064e3b', stroke: '#34d399', 'stroke-opacity': 0.45, 'stroke-width': 1,
  }));
  // Perimeter micro BGA edge pins (crisp metallic dashes)
  for (let i = 0; i < 12; i++) {
    const offset = 196 + i * 7;
    fpgaG.appendChild(svgEl('rect', { x: offset, y: 44, width: 3, height: 2.5, fill: '#d4af37' }));
    fpgaG.appendChild(svgEl('rect', { x: offset, y: 137.5, width: 3, height: 2.5, fill: '#d4af37' }));
    const vOff = 54 + i * 7;
    fpgaG.appendChild(svgEl('rect', { x: 186, y: vOff, width: 2.5, height: 3, fill: '#d4af37' }));
    fpgaG.appendChild(svgEl('rect', { x: 279.5, y: vOff, width: 2.5, height: 3, fill: '#d4af37' }));
  }
  // Matte black epoxy package cap
  fpgaG.appendChild(svgEl('rect', {
    x: 194, y: 52, width: 80, height: 80, rx: 2,
    fill: '#14171f', stroke: '#334155', 'stroke-width': 1,
  }));
  // Pin-1 fiducial triangle & dot
  fpgaG.appendChild(svgEl('circle', { cx: 201, cy: 59, r: 2.1, fill: '#cbd5e1' }));
  fpgaG.appendChild(svgEl('text', {
    x: 234, y: 74, 'text-anchor': 'middle', fill: '#f8fafc',
    'font-size': 8.5, 'font-weight': 800, 'font-family': MONO_FONT, 'letter-spacing': '0.12em',
  }, 'XILINX'));
  fpgaG.appendChild(svgEl('text', {
    x: 234, y: 88, 'text-anchor': 'middle', fill: '#38bdf8',
    'font-size': 9.2, 'font-weight': 800, 'font-family': MONO_FONT, 'letter-spacing': '0.06em',
  }, 'ARTIX-7'));
  fpgaG.appendChild(svgEl('text', {
    x: 234, y: 102, 'text-anchor': 'middle', fill: '#e2e8f0',
    'font-size': 6.6, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'XC7A35T'));
  fpgaG.appendChild(svgEl('text', {
    x: 234, y: 112, 'text-anchor': 'middle', fill: '#94a3b8',
    'font-size': 5.6, 'font-family': MONO_FONT,
  }, '1CPG236C'));
  fpgaG.appendChild(svgEl('text', {
    x: 234, y: 123, 'text-anchor': 'middle', fill: '#64748b',
    'font-size': 5.2, 'font-family': MONO_FONT,
  }, '20.8K LUT · 90 DSP'));
  group.appendChild(fpgaG);

  // 100MHz W5 Crystal Oscillator Can + QSPI Flash IC (right of FPGA)
  const auxG = svgEl('g', { 'pointer-events': 'none' });
  auxG.appendChild(svgEl('rect', {
    x: 294, y: 54, width: 32, height: 18, rx: 3,
    fill: '#e2e8f0', stroke: '#64748b', 'stroke-width': 1,
  }));
  auxG.appendChild(svgEl('text', {
    x: 310, y: 63, 'text-anchor': 'middle', fill: '#0f172a',
    'font-size': 5.6, 'font-weight': 800, 'font-family': MONO_FONT,
  }, '100MHz'));
  auxG.appendChild(svgEl('text', {
    x: 310, y: 69.5, 'text-anchor': 'middle', fill: '#334155',
    'font-size': 5, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'CLK W5'));

  // QSPI Flash IC
  auxG.appendChild(svgEl('rect', {
    x: 296, y: 84, width: 28, height: 22, rx: 2,
    fill: '#18181b', stroke: '#64748b', 'stroke-width': 0.8,
  }));
  auxG.appendChild(svgEl('text', {
    x: 310, y: 94, 'text-anchor': 'middle', fill: '#cbd5e1',
    'font-size': 5.2, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'QSPI'));
  auxG.appendChild(svgEl('text', {
    x: 310, y: 101.5, 'text-anchor': 'middle', fill: '#94a3b8',
    'font-size': 4.8, 'font-family': MONO_FONT,
  }, '32Mb'));
  group.appendChild(auxG);

  /* ---- Left & Right Edge Pmod Headers: JA (upper-left), JXADC (deco), JB (upper-right), JC (lower-right) ---- */

  for (const spec of BASYS3_PMOD_SPECS) {
    const isLeft = spec.side === 'left';
    const isRot180 = Boolean(spec.rotated180);
    const boxX = isLeft ? 5 : 430;
    const boxY = spec.topY - 9;
    const boxW = 33;
    const boxH = 88;

    // Shrouded black 2x6 Pmod housing
    group.appendChild(svgEl('rect', {
      x: boxX, y: boxY, width: boxW, height: boxH, rx: 3,
      fill: '#0f172a', stroke: '#475569', 'stroke-width': 1,
      'pointer-events': 'none',
    }));

    // Pmod title silkscreen
    const titleX = isLeft ? 43 : 425;
    group.appendChild(svgEl('text', {
      x: titleX, y: boxY + 6,
      'text-anchor': isLeft ? 'start' : 'end',
      fill: '#f8fafc', 'font-size': 7.5, 'font-weight': 800, 'font-family': MONO_FONT,
      'pointer-events': 'none',
    }, spec.key));

    for (let r = 0; r < 6; r++) {
      const py = spec.topY + r * 14;
      // On JA (rotated 180 deg on real Basys 3 PCB):
      //   top-to-bottom rows map to logicalIdx 5..0 (3V3, GND, JA10/4, JA9/3, JA8/2, JA7/1)
      //   with 1..6 on RIGHT/INNER (x=29) and 7..12 on LEFT/OUTER (x=14).
      // On JB/JC (right edge): top-to-bottom rows map to logicalIdx 0..5
      //   with 1..6 on RIGHT/OUTER (x=454) and 7..12 on LEFT/INNER (x=439).
      const logicalIdx = isRot180 ? (5 - r) : r;
      const lowPinId = `${spec.prefix}:${spec.key}${logicalIdx + 1}`;
      const highPinId = `${spec.prefix}:${spec.key}${logicalIdx + 7}`;
      const lowPinX = isRot180 ? spec.innerX : spec.outerX;
      const highPinX = isRot180 ? spec.outerX : spec.innerX;
      const kind = logicalIdx === 4 ? 'gnd' : (logicalIdx === 5 ? 'v33' : 'io');

      createPinSocket(group, lowPinId, lowPinX, py, kind, 4.3, pinEls);
      createPinSocket(group, highPinId, highPinX, py, kind, 4.3, pinEls);

      // Live green logic status LEDs for I/O pins (logicalIdx 0..3 -> bits 0..3 & 4..7)
      if (logicalIdx < 4) {
        const ledXLow = isRot180 ? 50 : (isLeft ? 43 : 425);
        const ledXHigh = isRot180 ? 43 : (isLeft ? 50 : 418);

        const ledLow = svgEl('circle', {
          cx: ledXLow, cy: py, r: 2.1,
          fill: '#1e293b', stroke: '#0f172a', 'stroke-width': 0.6,
          'pointer-events': 'none',
        });
        const ledHigh = svgEl('circle', {
          cx: ledXHigh, cy: py, r: 2.1,
          fill: '#1e293b', stroke: '#0f172a', 'stroke-width': 0.6,
          'pointer-events': 'none',
        });
        group.append(ledLow, ledHigh);
        pmodLedEls.set(`${spec.key}:${logicalIdx}`, ledLow);
        pmodLedEls.set(`${spec.key}:${logicalIdx + 4}`, ledHigh);
      }

      // Pin row silkscreen label on inside of header
      // JA reads top-to-bottom: 3V3, GND, 10/4, 9/3, 8/2, 7/1 (left-col / right-col)
      // JB/JC read top-to-bottom: 1/7, 2/8, 3/9, 4/10, GND, 3V3
      const lblText = logicalIdx === 4
        ? 'GND'
        : (logicalIdx === 5
          ? '3V3'
          : (isRot180 ? `${logicalIdx + 7}/${logicalIdx + 1}` : `${logicalIdx + 1}/${logicalIdx + 7}`));
      const lblColor = logicalIdx === 4 ? '#94a3b8' : (logicalIdx === 5 ? '#fca5a5' : '#bae6fd');
      const lblX = isLeft ? 56 : 412;
      group.appendChild(svgEl('text', {
        x: lblX, y: py + 2.4,
        'text-anchor': isLeft ? 'start' : 'end',
        fill: lblColor, 'font-size': 5.8, 'font-weight': 700, 'font-family': MONO_FONT,
        'pointer-events': 'none',
      }, lblText));
    }

    // Crisp white pin-1 chevron + "1" silkscreen marker right below JA1 (bottom-right)
    if (isRot180) {
      const p1x = spec.innerX;
      const p1TopY = boxY + boxH + 1.2;
      group.appendChild(svgEl('polygon', {
        points: `${p1x},${p1TopY} ${p1x - 2.8},${p1TopY + 4.4} ${p1x + 2.8},${p1TopY + 4.4}`,
        fill: '#f8fafc',
        'pointer-events': 'none',
      }));
      group.appendChild(svgEl('text', {
        x: p1x + 4.6, y: p1TopY + 4.4,
        'text-anchor': 'start',
        fill: '#f8fafc', 'font-size': 5.4, 'font-weight': 800, 'font-family': MONO_FONT,
        'pointer-events': 'none',
      }, '1'));
    }
  }

  // Decorative JXADC 2x6 header on lower-left (matches real Basys 3 PCB layout)
  const jxG = svgEl('g', { 'pointer-events': 'none', opacity: 0.72 });
  jxG.appendChild(svgEl('rect', {
    x: 5, y: 132, width: 33, height: 74, rx: 3,
    fill: '#0f172a', stroke: '#334155', 'stroke-width': 1,
  }));
  for (let r = 0; r < 6; r++) {
    const py = 140 + r * 11.5;
    jxG.appendChild(svgEl('circle', { cx: 14, cy: py, r: 2.6, fill: '#020617', stroke: '#64748b', 'stroke-width': 1 }));
    jxG.appendChild(svgEl('circle', { cx: 29, cy: py, r: 2.6, fill: '#020617', stroke: '#64748b', 'stroke-width': 1 }));
  }
  jxG.appendChild(svgEl('text', {
    x: 42, y: 171, fill: '#94a3b8',
    'font-size': 6.2, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'JXADC'));
  group.appendChild(jxG);

  /* ---- Lower-Middle Deck: 4-Digit 7-Segment Display + 5 Tactile Pushbuttons ---- */

  // 4-Digit 7-Segment Display Module (left-center)
  const segBezelX = 86;
  const segBezelY = 148;
  const segBezelW = 166;
  const segBezelH = 58;

  group.appendChild(svgEl('rect', {
    x: segBezelX, y: segBezelY, width: segBezelW, height: segBezelH, rx: 4,
    fill: '#111827', stroke: '#334155', 'stroke-width': 1.2, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('rect', {
    x: segBezelX + 4, y: segBezelY + 4, width: segBezelW - 8, height: segBezelH - 8, rx: 2,
    fill: '#090d16', 'pointer-events': 'none',
  }));

  // 4 digits physical left-to-right = AN3 (d=3), AN2 (d=2), AN1 (d=1), AN0 (d=0)
  const segLitEls = [[], [], [], []];
  for (let pos = 0; pos < 4; pos++) {
    const d = 3 - pos;
    const dx = segBezelX + 10 + pos * 38;
    const dy = segBezelY + 6;
    const dGroup = svgEl('g', {
      transform: `translate(${dx}, ${dy}) scale(0.55)`,
      'pointer-events': 'none',
    });

    // Unlit ghost segments a..g + dp
    for (let s = 0; s < 7; s++) {
      dGroup.appendChild(svgEl('polygon', {
        points: SEVEN_SEG_POLYGONS[s],
        fill: '#2a1618',
      }));
    }
    dGroup.appendChild(svgEl('circle', {
      cx: 48, cy: 75, r: 4.1, fill: '#2a1618',
    }));

    // Lit red emitter overlays a..g + dp (zero blur — crisp bright red)
    for (let s = 0; s < 7; s++) {
      const lit = svgEl('polygon', {
        points: SEVEN_SEG_POLYGONS[s],
        fill: '#ff3b2f',
        'fill-opacity': 0,
      });
      dGroup.appendChild(lit);
      segLitEls[d][s] = lit;
    }
    const litDp = svgEl('circle', {
      cx: 48, cy: 75, r: 4.1,
      fill: '#ff3b2f',
      'fill-opacity': 0,
    });
    dGroup.appendChild(litDp);
    segLitEls[d][7] = litDp;

    group.appendChild(dGroup);
  }
  group.appendChild(svgEl('text', {
    x: segBezelX + segBezelW / 2, y: segBezelY - 4, 'text-anchor': 'middle',
    fill: '#cbd5e1', 'font-size': 5.8, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, 'AN3  AN2  AN1  AN0  (7-SEG)'));

  // 5 Tactile Pushbuttons Cross (BTNU, BTNL, BTNC, BTNR, BTND)
  const btnEls = new Map();
  for (const bdef of BASYS3_BUTTON_DEFS) {
    const bg = svgEl('g', {
      'data-basys3-btn': bdef.role,
      style: 'cursor:pointer',
    });
    // Metallic square switch housing
    bg.appendChild(svgEl('rect', {
      x: bdef.cx - 10, y: bdef.cy - 10, width: 20, height: 20, rx: 3,
      fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 1,
    }));
    // Corner solder crimps
    for (const [sx, sy] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) {
      bg.appendChild(svgEl('circle', { cx: bdef.cx + sx, cy: bdef.cy + sy, r: 1.2, fill: '#334155' }));
    }
    // Active press highlight ring
    const ring = svgEl('circle', {
      cx: bdef.cx, cy: bdef.cy, r: 7.4,
      fill: 'none', stroke: '#38bdf8', 'stroke-width': 1.6, 'stroke-opacity': 0,
    });
    // Round charcoal tactile plunger
    const cap = svgEl('circle', {
      cx: bdef.cx, cy: bdef.cy, r: 5.5,
      fill: '#1e293b', stroke: '#0f172a', 'stroke-width': 0.9,
    });
    bg.append(ring, cap);

    // Label placement around cross
    let lx = bdef.cx;
    let ly = bdef.cy + 16;
    if (bdef.role === 'btnU') ly = bdef.cy - 13;
    else if (bdef.role === 'btnL') { lx = bdef.cx - 16; ly = bdef.cy + 2; }
    else if (bdef.role === 'btnR') { lx = bdef.cx + 16; ly = bdef.cy + 2; }
    else if (bdef.role === 'btnC') { ly = bdef.cy + 14.5; }
    if (bdef.role !== 'btnC') {
      bg.appendChild(svgEl('text', {
        x: lx, y: ly, 'text-anchor': 'middle', fill: '#e2e8f0',
        'font-size': 5.4, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
      }, bdef.label));
    }

    if (typeof onButtonChange === 'function') {
      let localPressed = false;
      const press = (e) => {
        e.stopPropagation();
        e.preventDefault();
        try {
          bg.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore synthetic pointer events
        }
        if (!localPressed) {
          localPressed = true;
          onButtonChange(bdef.role, true);
        }
      };
      const release = (e) => {
        if (!localPressed) return;
        localPressed = false;
        try {
          if (e && e.pointerId !== undefined) bg.releasePointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
        onButtonChange(bdef.role, false);
      };
      bg.addEventListener('pointerdown', press);
      bg.addEventListener('pointerup', release);
      bg.addEventListener('pointercancel', release);
      bg.addEventListener('lostpointercapture', release);
    }

    group.appendChild(bg);
    btnEls.set(bdef.role, { ring, cap, bit: bdef.bit });
  }

  /* ---- Bottom Strip: 16 SMD LEDs (LD15..LD0) + 16 Interactive Slide Switches (SW15..SW0) ---- */

  const ledEls = new Array(16);
  const swEls = new Array(16);
  const swStartX = 43;
  const swPitch = 25.4;

  for (let col = 0; col < 16; col++) {
    const bit = 15 - col;
    const cx = Number((swStartX + col * swPitch).toFixed(2));

    // LD label
    group.appendChild(svgEl('text', {
      x: cx, y: 223, 'text-anchor': 'middle', fill: '#93c5fd',
      'font-size': 5.2, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, `L${bit}`));

    // SMD LED flat halo + lens
    const ledHalo = svgEl('rect', {
      x: cx - 6, y: 225.5, width: 12, height: 8, rx: 3,
      fill: '#22c55e', 'fill-opacity': 0,
      'pointer-events': 'none',
    });
    const ledBase = svgEl('rect', {
      x: cx - 4.2, y: 227, width: 8.4, height: 5, rx: 1,
      fill: '#0f291e', stroke: '#cbd5e1', 'stroke-width': 0.65,
      'pointer-events': 'none',
    });
    const ledCore = svgEl('rect', {
      x: cx - 3, y: 228, width: 6, height: 3, rx: 0.6,
      fill: '#4ade80', 'fill-opacity': 0,
      'pointer-events': 'none',
    });
    group.append(ledHalo, ledBase, ledCore);
    ledEls[bit] = { halo: ledHalo, core: ledCore };

    // Interactive Slide Switch (SW15..SW0)
    const swGroup = svgEl('g', {
      'data-basys3-sw': String(bit),
      style: 'cursor:pointer',
    });
    // Metallic outer frame
    swGroup.appendChild(svgEl('rect', {
      x: cx - 7, y: 240, width: 14, height: 34, rx: 2,
      fill: '#1e293b', stroke: '#94a3b8', 'stroke-width': 0.9,
    }));
    // Recessed dark track
    swGroup.appendChild(svgEl('rect', {
      x: cx - 4.5, y: 243, width: 9, height: 28, rx: 1,
      fill: '#090d16',
    }));
    // Subtle green ON bar at top of track
    const swIndicator = svgEl('rect', {
      x: cx - 3.5, y: 244, width: 7, height: 3, rx: 0.5,
      fill: '#22c55e', 'fill-opacity': 0.15,
    });
    // Movable slider thumb (down y=258 when OFF, up y=245 when ON)
    const swThumb = svgEl('rect', {
      x: cx - 4, y: 258, width: 8, height: 12, rx: 1.2,
      fill: '#cbd5e1', stroke: '#475569', 'stroke-width': 0.7,
    });
    const swGrip = svgEl('line', {
      x1: cx - 2.6, y1: 264, x2: cx + 2.6, y2: 264,
      stroke: '#475569', 'stroke-width': 1,
    });
    // Invisible comfortable click area
    swGroup.appendChild(svgEl('rect', {
      x: cx - 11, y: 236, width: 22, height: 42, fill: 'transparent',
    }));
    swGroup.append(swIndicator, swThumb, swGrip);

    if (typeof onSwitchToggle === 'function') {
      swGroup.addEventListener('click', (e) => {
        e.stopPropagation();
        onSwitchToggle(bit);
      });
    }

    group.appendChild(swGroup);
    swEls[bit] = { thumb: swThumb, grip: swGrip, indicator: swIndicator };

    // SW number silkscreen
    group.appendChild(svgEl('text', {
      x: cx, y: 285, 'text-anchor': 'middle', fill: '#e2e8f0',
      'font-size': 5.6, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, `SW${bit}`));
  }

  /* ---- Dirty-Checked State Updater (Zero Redundant SVG Writes) ---- */

  const prev = {
    usbConnected: null,
    powerOn: null,
    doneOn: null,
    swMask: -1,
    btnMask: -1,
    leds: new Float32Array(16).fill(-1),
    segs: new Float32Array(32).fill(-1),
    pmod: { JA: -1, JB: -1, JC: -1 },
  };

  function updateState(snapshot = null, hwState = null) {
    const hw = hwState || {};
    const usbConnected = hw.usbConnected !== undefined
      ? Boolean(hw.usbConnected)
      : (hw.powerOn !== undefined ? Boolean(hw.powerOn) : false);
    const powerOn = hw.powerOn !== undefined ? Boolean(hw.powerOn) : usbConnected;
    const doneOn = powerOn && Boolean(hw.bitfileLoaded || hw.done || hw.programmed);

    // 1. USB Cable plug position & label
    if (usbConnected !== prev.usbConnected) {
      prev.usbConnected = usbConnected;
      usbCableGroup.setAttribute('transform', usbConnected ? 'translate(0, 0)' : 'translate(0, -13)');
      usbPlugBody.setAttribute('stroke', usbConnected ? '#38bdf8' : '#64748b');
      usbBadge.textContent = usbConnected ? 'J4 USB · ON' : 'J4 USB · OFF';
      usbBadge.setAttribute('fill', usbConnected ? '#4ade80' : '#fbbf24');
    }

    // 2. LD20 POWER LED
    if (powerOn !== prev.powerOn) {
      prev.powerOn = powerOn;
      pwrLed.setAttribute('fill', powerOn ? '#ef4444' : '#450a0a');
      pwrHalo.setAttribute('fill-opacity', powerOn ? '0.38' : '0');
    }

    // 3. LD19 DONE LED
    if (doneOn !== prev.doneOn) {
      prev.doneOn = doneOn;
      doneLed.setAttribute('fill', doneOn ? '#22c55e' : '#052e16');
      doneHalo.setAttribute('fill-opacity', doneOn ? '0.42' : '0');
    }

    // 4. 16 Slide Switches (SW15..SW0)
    const swSource = hw.switchesWord ?? hw.swMask ?? snapshot?.swMask;
    if (typeof swSource === 'number') {
      const swMask = swSource & 0xffff;
      if (swMask !== prev.swMask) {
        const diff = prev.swMask === -1 ? 0xffff : (swMask ^ prev.swMask);
        prev.swMask = swMask;
        for (let i = 0; i < 16; i++) {
          if (!((diff >>> i) & 1)) continue;
          const isOn = Boolean((swMask >>> i) & 1);
          const el = swEls[i];
          el.thumb.setAttribute('y', isOn ? '245' : '258');
          el.thumb.setAttribute('fill', isOn ? '#f8fafc' : '#cbd5e1');
          el.grip.setAttribute('y1', isOn ? '251' : '264');
          el.grip.setAttribute('y2', isOn ? '251' : '264');
          el.indicator.setAttribute('fill-opacity', isOn ? '0.9' : '0.15');
        }
      }
    }

    // 5. 5 Tactile Pushbuttons
    let btnMask = 0;
    if (typeof hw.btnMask === 'number') {
      btnMask = hw.btnMask & 0x1f;
    } else if (hw.buttonActive || hw.buttons) {
      const bm = hw.buttonActive || hw.buttons;
      for (const bdef of BASYS3_BUTTON_DEFS) {
        if (bm[bdef.role]) btnMask |= (1 << bdef.bit);
      }
    } else if (typeof snapshot?.btnMask === 'number') {
      btnMask = snapshot.btnMask & 0x1f;
    }
    if (btnMask !== prev.btnMask) {
      const diff = prev.btnMask === -1 ? 0x1f : (btnMask ^ prev.btnMask);
      prev.btnMask = btnMask;
      for (const bdef of BASYS3_BUTTON_DEFS) {
        if (!((diff >>> bdef.bit) & 1)) continue;
        const pressed = Boolean((btnMask >>> bdef.bit) & 1);
        const entry = btnEls.get(bdef.role);
        if (!entry) continue;
        entry.ring.setAttribute('stroke-opacity', pressed ? '1' : '0');
        entry.cap.setAttribute('fill', pressed ? '#38bdf8' : '#1e293b');
      }
    }

    // 6. 16 SMD LEDs (LD15..LD0)
    const dutyArr = snapshot?.ledDuty;
    const ledMask = typeof snapshot?.ledMask === 'number' ? (snapshot.ledMask >>> 0) : 0;
    for (let i = 0; i < 16; i++) {
      const raw = powerOn ? (dutyArr ? clamp01(dutyArr[i]) : ((ledMask >>> i) & 1)) : 0;
      const q = Math.round(raw * 20) / 20;
      if (q === prev.leds[i]) continue;
      prev.leds[i] = q;
      const el = ledEls[i];
      el.core.setAttribute('fill-opacity', q.toFixed(2));
      el.halo.setAttribute('fill-opacity', (q * 0.36).toFixed(2));
    }

    // 7. 4-Digit 7-Segment Display (Active-Low Common-Anode)
    const sevenSeg = snapshot?.sevenSeg;
    for (let d = 0; d < 4; d++) {
      const digitArr = sevenSeg?.digits?.[d];
      const fallbackAnOn = powerOn && sevenSeg && typeof sevenSeg.rawAn === 'number'
        ? (((sevenSeg.rawAn >>> d) & 1) === 0)
        : false;
      for (let s = 0; s < 8; s++) {
        let raw = 0;
        if (powerOn) {
          if (digitArr) {
            raw = clamp01(digitArr[s]);
          } else if (fallbackAnOn && typeof sevenSeg?.rawSeg === 'number') {
            raw = (((sevenSeg.rawSeg >>> s) & 1) === 0) ? 1 : 0;
          }
        }
        const q = Math.round(raw * 20) / 20;
        const idx = d * 8 + s;
        if (q === prev.segs[idx]) continue;
        prev.segs[idx] = q;
        segLitEls[d][s].setAttribute('fill-opacity', q.toFixed(2));
      }
    }

    // 8. Pmod JA / JB / JC Live I/O Activity LEDs
    const pmod = snapshot?.pmod;
    for (const hdr of ['JA', 'JB', 'JC']) {
      const val = powerOn && pmod && typeof pmod[hdr] === 'number' ? (pmod[hdr] & 0xff) : 0;
      if (val === prev.pmod[hdr]) continue;
      prev.pmod[hdr] = val;
      for (let b = 0; b < 8; b++) {
        const led = pmodLedEls.get(`${hdr}:${b}`);
        if (!led) continue;
        const high = Boolean((val >>> b) & 1);
        led.setAttribute('fill', high ? '#22c55e' : '#1e293b');
      }
    }
  }

  if (parentLayer) {
    parentLayer.appendChild(group);
  }

  return {
    group,
    width: W,
    height: H,
    pinOffsets,
    pmodLedEls,
    pinEls,
    updateState,
  };
}

/* ============================================================================
 * 5. Realistic 18mm x 19mm Purple MAX98357A I2S Amplifier Renderer
 * ========================================================================== */

/**
 * Renders an authentic 18mm x 19mm purple MAX98357A I2S Class-D amplifier PCB
 * whose 7 bottom header pins align at exact VBB_BB_COL_PITCH (12 units).
 *
 * @param {SVGElement|null} parentLayer
 * @param {object} [opts]
 * @param {number} [opts.x=0]
 * @param {number} [opts.y=0]
 */
export function buildRealisticMax98357aSvg(parentLayer, opts = {}) {
  const { x = 0, y = 0 } = opts;
  const W = VBB_COMPONENT_DIMS.max98357a.width;
  const H = VBB_COMPONENT_DIMS.max98357a.height;
  const pinOffsets = VBB_COMPONENT_PIN_OFFSETS.max98357a;
  const pinEls = new Map();

  const group = svgEl('g', {
    class: 'vbb-draggable vbb-module',
    'data-module-id': 'max98357a',
    transform: `translate(${x}, ${y})`,
  });

  // Solid offset shadow (zero blur)
  group.appendChild(svgEl('rect', {
    x: 2, y: 2.5, width: W, height: H, rx: 6,
    fill: 'rgba(15,23,42,0.22)', 'pointer-events': 'none',
  }));

  // Chamfered iconic purple Adafruit/breakout PCB
  group.appendChild(svgEl('rect', {
    x: 0, y: 0, width: W, height: H, rx: 6,
    fill: '#6b21a8', stroke: '#3b0764', 'stroke-width': 1.4,
  }));
  // Top matte highlight band
  group.appendChild(svgEl('rect', {
    x: 2, y: 2, width: W - 4, height: H - 4, rx: 4.5,
    fill: 'none', stroke: '#a855f7', 'stroke-opacity': 0.4, 'stroke-width': 0.9,
    'pointer-events': 'none',
  }));

  // 2 Large silver corner mounting holes (top-left & top-right)
  addMountingHole(group, 10, 10, 5.2, 2.9, '#cbd5e1');
  addMountingHole(group, W - 10, 10, 5.2, 2.9, '#cbd5e1');

  // Top Speaker Terminal Block inside white silkscreen outline
  group.appendChild(svgEl('rect', {
    x: 20, y: 3, width: 52, height: 24, rx: 2,
    fill: 'none', stroke: '#f8fafc', 'stroke-opacity': 0.85, 'stroke-width': 0.8,
    'pointer-events': 'none',
  }));
  // Dark-blue/slate screw terminal body
  group.appendChild(svgEl('rect', {
    x: 23, y: 5, width: 46, height: 20, rx: 2,
    fill: '#1e3a8a', stroke: '#60a5fa', 'stroke-width': 0.8,
    'pointer-events': 'none',
  }));
  // Polarity silkscreen (- on left, + on right)
  group.appendChild(svgEl('text', {
    x: 24, y: 12, fill: '#f8fafc', 'font-size': 7, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '−'));
  group.appendChild(svgEl('text', {
    x: 68, y: 12, 'text-anchor': 'end', fill: '#fca5a5', 'font-size': 7, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '+'));

  // Speaker terminal clickable rings: SPK_N (34, 16), SPK_P (58, 16)
  createPinSocket(group, 'max98357a:SPK_N', 34, 16, 'spk_n', 4.6, pinEls);
  createPinSocket(group, 'max98357a:SPK_P', 58, 16, 'spk_p', 4.6, pinEls);
  // Decorative screw slots across terminal centers
  group.appendChild(svgEl('line', { x1: 31.5, y1: 13.5, x2: 36.5, y2: 18.5, stroke: '#cbd5e1', 'stroke-width': 1, 'pointer-events': 'none' }));
  group.appendChild(svgEl('line', { x1: 55.5, y1: 13.5, x2: 60.5, y2: 18.5, stroke: '#fecaca', 'stroke-width': 1, 'pointer-events': 'none' }));

  // SMD Passive Components (gold/beige ceramic caps & 105 resistor)
  const smdG = svgEl('g', { 'pointer-events': 'none' });
  // Left ceramic capacitors
  smdG.appendChild(svgEl('rect', { x: 10, y: 31, width: 10, height: 4.5, rx: 0.7, fill: '#d6a15c', stroke: '#e2e8f0', 'stroke-width': 0.8 }));
  smdG.appendChild(svgEl('rect', { x: 10, y: 39, width: 10, height: 4.5, rx: 0.7, fill: '#d6a15c', stroke: '#e2e8f0', 'stroke-width': 0.8 }));
  // Right 105 SMD resistor + cap
  smdG.appendChild(svgEl('rect', { x: 71, y: 31, width: 11, height: 5, rx: 0.7, fill: '#18181b', stroke: '#cbd5e1', 'stroke-width': 0.8 }));
  smdG.appendChild(svgEl('text', { x: 76.5, y: 35, 'text-anchor': 'middle', fill: '#f8fafc', 'font-size': 4, 'font-family': MONO_FONT }, '105'));
  smdG.appendChild(svgEl('rect', { x: 72, y: 40, width: 10, height: 4.5, rx: 0.7, fill: '#d6a15c', stroke: '#e2e8f0', 'stroke-width': 0.8 }));
  group.appendChild(smdG);

  // Central Black QFN-16 IC: MAX98357 / AKK BBH
  const icG = svgEl('g', { 'pointer-events': 'none' });
  // Silver QFN edge pads
  for (let i = 0; i < 4; i++) {
    const p = 38 + i * 5;
    icG.appendChild(svgEl('rect', { x: p, y: 29, width: 2.2, height: 2, fill: '#cbd5e1' }));
    icG.appendChild(svgEl('rect', { x: p, y: 52, width: 2.2, height: 2, fill: '#cbd5e1' }));
    const v = 33 + i * 5;
    icG.appendChild(svgEl('rect', { x: 32, y: v, width: 2, height: 2.2, fill: '#cbd5e1' }));
    icG.appendChild(svgEl('rect', { x: 58, y: v, width: 2, height: 2.2, fill: '#cbd5e1' }));
  }
  icG.appendChild(svgEl('rect', {
    x: 34, y: 30.5, width: 24, height: 22, rx: 1.5,
    fill: '#111827', stroke: '#475569', 'stroke-width': 0.8,
  }));
  icG.appendChild(svgEl('circle', { cx: 37, cy: 33.5, r: 1.1, fill: '#cbd5e1' }));
  icG.appendChild(svgEl('text', {
    x: 46, y: 40, 'text-anchor': 'middle', fill: '#e2e8f0',
    'font-size': 4.4, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'MAX98357'));
  icG.appendChild(svgEl('text', {
    x: 46, y: 46.5, 'text-anchor': 'middle', fill: '#94a3b8',
    'font-size': 4.1, 'font-family': MONO_FONT,
  }, 'AKK BBH'));
  group.appendChild(icG);

  // Status LED
  const statusDot = svgEl('circle', {
    cx: 81, cy: 23, r: 2.6,
    fill: '#64748b', stroke: '#1e1b4b', 'stroke-width': 0.8,
    'pointer-events': 'none',
  });
  group.appendChild(statusDot);

  // Crisp White Silkscreen Title
  group.appendChild(svgEl('text', {
    x: 46, y: 58.5, 'text-anchor': 'middle', fill: '#f8fafc',
    'font-size': 5.4, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, 'MAX 98357A I2S Amp'));

  // Slim Live PCM Oscilloscope Strip (compact, fits cleanly without breaking iconic square silhouette)
  group.appendChild(svgEl('rect', {
    x: 7, y: 60.5, width: 78, height: 9, rx: 2,
    fill: '#090d16', stroke: '#9333ea', 'stroke-width': 0.7, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('line', {
    x1: 9, y1: 65, x2: 83, y2: 65,
    stroke: '#1e293b', 'stroke-width': 0.6, 'stroke-dasharray': '2 2', 'pointer-events': 'none',
  }));
  const scopePolyline = svgEl('polyline', {
    points: '9,65 83,65',
    fill: 'none',
    stroke: '#38bdf8',
    'stroke-width': 1.2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'pointer-events': 'none',
  });
  group.appendChild(scopePolyline);

  // Bottom 7 Header Pins at exact 12-unit pitch: LRC, BCLK, DIN, GAIN, SD, GND, VIN
  const bottomPins = [
    { id: 'max98357a:LRC',  label: 'LRC',  x: 10, kind: 'io'  },
    { id: 'max98357a:BCLK', label: 'BCLK', x: 22, kind: 'io'  },
    { id: 'max98357a:DIN',  label: 'DIN',  x: 34, kind: 'io'  },
    { id: 'max98357a:GAIN', label: 'GAIN', x: 46, kind: 'io'  },
    { id: 'max98357a:SD',   label: 'SD',   x: 58, kind: 'io'  },
    { id: 'max98357a:GND',  label: 'GND',  x: 70, kind: 'gnd' },
    { id: 'max98357a:VIN',  label: 'Vin',  x: 82, kind: 'v5'  },
  ];

  for (let i = 0; i < bottomPins.length; i++) {
    const p = bottomPins[i];
    // Alternating micro-offset labels for zero overlap
    const labelY = (i % 2 === 0) ? 74.5 : 73.2;
    group.appendChild(svgEl('text', {
      x: p.x, y: labelY, 'text-anchor': 'middle',
      fill: p.kind === 'v5' ? '#fca5a5' : (p.kind === 'gnd' ? '#cbd5e1' : '#f8fafc'),
      'font-size': 4.2, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, p.label));
    createPinSocket(group, p.id, p.x, 80, p.kind, 3.8, pinEls);
  }

  if (parentLayer) {
    parentLayer.appendChild(group);
  }

  return {
    group,
    width: W,
    height: H,
    pinOffsets,
    anchorPin: 'max98357a:LRC',
    statusDot,
    scopePolyline,
    pinEls,
  };
}

/* ============================================================================
 * 6. Realistic Dual-Row 6-Pin INMP441 I2S MEMS Microphone Renderer
 * ========================================================================== */

/**
 * Renders a compact dual-row 6-pin INMP441 I2S MEMS microphone breakout
 * sized to straddle the breadboard ravine (col pitch 12, row gap 24).
 *
 * @param {SVGElement|null} parentLayer
 * @param {object} [opts]
 * @param {number} [opts.x=0]
 * @param {number} [opts.y=0]
 */
export function buildRealisticInmp441Svg(parentLayer, opts = {}) {
  const { x = 0, y = 0 } = opts;
  const W = VBB_COMPONENT_DIMS.inmp441.width;
  const H = VBB_COMPONENT_DIMS.inmp441.height;
  const pinOffsets = VBB_COMPONENT_PIN_OFFSETS.inmp441;
  const pinEls = new Map();

  const group = svgEl('g', {
    class: 'vbb-draggable vbb-module',
    'data-module-id': 'inmp441',
    transform: `translate(${x}, ${y})`,
  });

  // Solid offset shadow (zero blur)
  group.appendChild(svgEl('rect', {
    x: 1.5, y: 1.8, width: W, height: H, rx: 5,
    fill: 'rgba(15,23,42,0.22)', 'pointer-events': 'none',
  }));

  // Dark indigo/purple breakout PCB
  group.appendChild(svgEl('rect', {
    x: 0, y: 0, width: W, height: H, rx: 5,
    fill: '#3b1c6e', stroke: '#7c3aed', 'stroke-width': 1.1,
  }));
  group.appendChild(svgEl('rect', {
    x: 1.5, y: 1.5, width: W - 3, height: H - 3, rx: 4,
    fill: 'none', stroke: '#a855f7', 'stroke-opacity': 0.35, 'stroke-width': 0.7,
    'pointer-events': 'none',
  }));

  // Top row 3 pins (y=9, x=11,23,35): SCK, WS, LR
  const topPins = [
    { id: 'inmp441:SCK', label: 'SCK', x: 11, kind: 'io' },
    { id: 'inmp441:WS',  label: 'WS',  x: 23, kind: 'io' },
    { id: 'inmp441:LR',  label: 'LR',  x: 35, kind: 'io' },
  ];
  for (const p of topPins) {
    createPinSocket(group, p.id, p.x, 9, p.kind, 3.4, pinEls);
    group.appendChild(svgEl('text', {
      x: p.x, y: 4.5, 'text-anchor': 'middle', fill: '#e9d5ff',
      'font-size': 4, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, p.label));
  }

  // Bottom row 3 pins (y=33 = 9 + 24 ravine gap, x=11,23,35): VDD, GND, SD
  const botPins = [
    { id: 'inmp441:VDD', label: 'VDD', x: 11, kind: 'v33' },
    { id: 'inmp441:GND', label: 'GND', x: 23, kind: 'gnd' },
    { id: 'inmp441:SD',  label: 'SD',  x: 35, kind: 'io'  },
  ];
  for (const p of botPins) {
    createPinSocket(group, p.id, p.x, 33, p.kind, 3.4, pinEls);
    group.appendChild(svgEl('text', {
      x: p.x, y: 28.4, 'text-anchor': 'middle',
      fill: p.kind === 'v33' ? '#fca5a5' : (p.kind === 'gnd' ? '#cbd5e1' : '#e9d5ff'),
      'font-size': 3.9, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, p.label));
  }

  // Center circular brass/gold MEMS microphone diaphragm (cx=23, cy=21)
  const vuCircumference = 2 * Math.PI * 8.1;
  group.appendChild(svgEl('circle', {
    cx: 23, cy: 21, r: 8.1,
    fill: 'none', stroke: '#1e1b4b', 'stroke-width': 1.5, 'pointer-events': 'none',
  }));
  const vuRing = svgEl('circle', {
    cx: 23, cy: 21, r: 8.1,
    fill: 'none',
    stroke: '#22c55e',
    'stroke-width': 1.5,
    'stroke-dasharray': vuCircumference.toFixed(2),
    'stroke-dashoffset': vuCircumference.toFixed(2),
    transform: 'rotate(-90 23 21)',
    'pointer-events': 'none',
  });
  group.appendChild(vuRing);

  group.appendChild(svgEl('circle', {
    cx: 23, cy: 21, r: 6.4,
    fill: '#d97706', stroke: '#fde047', 'stroke-width': 0.9, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('circle', {
    cx: 23, cy: 21, r: 4.7,
    fill: '#eab308', stroke: '#92400e', 'stroke-width': 0.6, 'pointer-events': 'none',
  }));
  // Acoustic MEMS sound port hole
  group.appendChild(svgEl('circle', {
    cx: 23, cy: 21, r: 1.7,
    fill: '#1c1917', stroke: '#78350f', 'stroke-width': 0.5, 'pointer-events': 'none',
  }));

  // Left micro silkscreen & status LED on right
  group.appendChild(svgEl('text', {
    x: 6.5, y: 22, 'text-anchor': 'middle', fill: '#d8b4fe',
    'font-size': 3.8, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, 'MIC'));

  const statusDot = svgEl('circle', {
    cx: 39.5, cy: 21, r: 2.2,
    fill: '#64748b', stroke: '#0f172a', 'stroke-width': 0.6, 'pointer-events': 'none',
  });
  group.appendChild(statusDot);

  // Compact live VU bar track along bottom bezel edge (max width = 34)
  group.appendChild(svgEl('rect', {
    x: 6, y: 38.2, width: 34, height: 2.4, rx: 1,
    fill: '#0f172a', 'pointer-events': 'none',
  }));
  const vuBar = svgEl('rect', {
    x: 6, y: 38.2, width: 0, height: 2.4, rx: 1,
    fill: '#22c55e', 'data-max-width': '34', 'pointer-events': 'none',
  });
  group.appendChild(vuBar);

  let prevVuQ = -1;
  function updateVu(level01) {
    const lvl = clamp01(Number(level01) || 0);
    const q = Math.round(lvl * 34) / 34;
    if (q === prevVuQ) return;
    prevVuQ = q;
    const color = q > 0.8 ? '#ef4444' : (q > 0.5 ? '#f59e0b' : '#22c55e');
    vuBar.setAttribute('width', (q * 34).toFixed(1));
    vuBar.setAttribute('fill', color);
    vuRing.setAttribute('stroke-dashoffset', (vuCircumference * (1 - q)).toFixed(2));
    vuRing.setAttribute('stroke', color);
  }

  if (parentLayer) {
    parentLayer.appendChild(group);
  }

  return {
    group,
    width: W,
    height: H,
    pinOffsets,
    anchorPin: 'inmp441:SCK',
    statusDot,
    vuBar,
    vuRing,
    pinEls,
    updateVu,
  };
}

/* ============================================================================
 * 7. Realistic Green LCD1602 + Black PCF8574 I2C Backpack Renderer
 * ========================================================================== */

/**
 * Renders a realistic green LCD1602 character module topped with a matte-black
 * PCF8574 I2C backpack, 4 left-side horizontal header pins, clickable blue
 * contrast potentiometer, clickable right-side backlight jumper, 16 solder pads,
 * and an illuminated blue 16x2 LCD glass.
 *
 * @param {SVGElement|null} parentLayer
 * @param {object} [opts]
 * @param {number} [opts.x=0]
 * @param {number} [opts.y=0]
 * @param {() => void} [opts.onToggleBacklight]
 * @param {() => void} [opts.onCycleContrast]
 */
export function buildRealisticLcd1602I2cSvg(parentLayer, opts = {}) {
  const {
    x = 0,
    y = 0,
    onToggleBacklight,
    onCycleContrast,
  } = opts;

  const W = VBB_COMPONENT_DIMS.lcd1602_i2c.width;
  const H = VBB_COMPONENT_DIMS.lcd1602_i2c.height;
  const pinOffsets = VBB_COMPONENT_PIN_OFFSETS.lcd1602_i2c;
  const pinEls = new Map();

  const group = svgEl('g', {
    class: 'vbb-draggable vbb-module',
    'data-module-id': 'lcd1602_i2c',
    transform: `translate(${x}, ${y})`,
  });

  // Solid offset shadows for top backpack + bottom green LCD PCB (zero blur)
  group.appendChild(svgEl('rect', {
    x: 48, y: 6, width: 136, height: 48, rx: 4,
    fill: 'rgba(15,23,42,0.20)', 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('rect', {
    x: 20, y: 54, width: 242, height: 94, rx: 6,
    fill: 'rgba(15,23,42,0.22)', 'pointer-events': 'none',
  }));

  /* ---- Top Black PCF8574 I2C Backpack PCB ---- */

  // 4 horizontal male header pin shafts extending left from backpack
  const i2cPins = [
    { id: 'lcd1602_i2c:GND', label: 'GND', y: 14, kind: 'gnd' },
    { id: 'lcd1602_i2c:VCC', label: 'VCC', y: 24, kind: 'v33' },
    { id: 'lcd1602_i2c:SDA', label: 'SDA', y: 34, kind: 'io'  },
    { id: 'lcd1602_i2c:SCL', label: 'SCL', y: 44, kind: 'io'  },
  ];
  // Black plastic header base on left edge of backpack
  group.appendChild(svgEl('rect', {
    x: 41, y: 9, width: 6, height: 40, rx: 1,
    fill: '#09090b', stroke: '#3f3f46', 'stroke-width': 0.8, 'pointer-events': 'none',
  }));
  for (const p of i2cPins) {
    group.appendChild(svgEl('rect', {
      x: 26, y: p.y - 1.3, width: 16, height: 2.6, rx: 0.5,
      fill: '#cbd5e1', stroke: '#64748b', 'stroke-width': 0.5, 'pointer-events': 'none',
    }));
  }

  // Matte black backpack PCB body
  group.appendChild(svgEl('rect', {
    x: 46, y: 4, width: 136, height: 48, rx: 3.5,
    fill: '#18181b', stroke: '#3f3f46', 'stroke-width': 1.2,
  }));

  // Pin labels on backpack left margin + clickable pin sockets at x=26
  for (const p of i2cPins) {
    group.appendChild(svgEl('text', {
      x: 49, y: p.y + 2.1, fill: p.kind === 'v33' ? '#fca5a5' : (p.kind === 'gnd' ? '#cbd5e1' : '#e4e4e7'),
      'font-size': 5.2, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
    }, p.label));
    createPinSocket(group, p.id, 26, p.y, p.kind, 3.6, pinEls);
  }

  // Blue Square Contrast Potentiometer (trimpot) at (64, 18, 22, 22)
  const potGroup = svgEl('g', {
    'data-lcd-action': 'cycle-contrast',
    style: 'cursor:pointer',
  });
  potGroup.appendChild(svgEl('rect', {
    x: 64, y: 18, width: 22, height: 22, rx: 2,
    fill: '#2563eb', stroke: '#1d4ed8', 'stroke-width': 1,
  }));
  potGroup.appendChild(svgEl('rect', {
    x: 66, y: 20, width: 18, height: 18, rx: 1.5,
    fill: '#3b82f6', stroke: '#1e40af', 'stroke-width': 0.7,
  }));
  const potScrewGroup = svgEl('g', {
    transform: 'translate(75, 29) rotate(0)',
  });
  potScrewGroup.appendChild(svgEl('circle', {
    cx: 0, cy: 0, r: 6.2,
    fill: '#e2e8f0', stroke: '#64748b', 'stroke-width': 0.9,
  }));
  // Phillips cross slot
  potScrewGroup.appendChild(svgEl('rect', { x: -4.2, y: -1, width: 8.4, height: 2, rx: 0.4, fill: '#475569' }));
  potScrewGroup.appendChild(svgEl('rect', { x: -1, y: -4.2, width: 2, height: 8.4, rx: 0.4, fill: '#475569' }));
  potGroup.appendChild(potScrewGroup);
  if (typeof onCycleContrast === 'function') {
    potGroup.addEventListener('click', (e) => {
      e.stopPropagation();
      onCycleContrast();
    });
  }
  group.appendChild(potGroup);

  // 16-Pin Black SOIC IC (PCF8574T) with 8 silver legs on top & bottom
  const soicG = svgEl('g', { 'pointer-events': 'none' });
  for (let i = 0; i < 8; i++) {
    const lx = 98 + i * 4.4;
    soicG.appendChild(svgEl('rect', { x: lx, y: 12, width: 2, height: 3.5, fill: '#cbd5e1' }));
    soicG.appendChild(svgEl('rect', { x: lx, y: 31.5, width: 2, height: 3.5, fill: '#cbd5e1' }));
  }
  soicG.appendChild(svgEl('rect', {
    x: 95, y: 15, width: 38, height: 17, rx: 1.5,
    fill: '#09090b', stroke: '#52525b', 'stroke-width': 0.8,
  }));
  soicG.appendChild(svgEl('circle', { cx: 99, cy: 28, r: 1.3, fill: '#a1a1aa' }));
  soicG.appendChild(svgEl('text', {
    x: 114, y: 24.5, 'text-anchor': 'middle', fill: '#d4d4d8',
    'font-size': 5.2, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'PCF8574T'));
  group.appendChild(soicG);

  // A0 / A1 / A2 Address Solder Jumper Pads + SMD Pull-up Resistors
  const addrG = svgEl('g', { 'pointer-events': 'none' });
  for (let i = 0; i < 3; i++) {
    const ax = 140 + i * 11;
    addrG.appendChild(svgEl('text', {
      x: ax + 3.5, y: 12, 'text-anchor': 'middle', fill: '#a1a1aa',
      'font-size': 4.4, 'font-weight': 700, 'font-family': MONO_FONT,
    }, `A${i}`));
    addrG.appendChild(svgEl('rect', { x: ax, y: 14, width: 3.2, height: 4.5, rx: 0.6, fill: '#d4af37' }));
    addrG.appendChild(svgEl('rect', { x: ax + 4, y: 14, width: 3.2, height: 4.5, rx: 0.6, fill: '#d4af37' }));
  }
  // SMD Resistors
  addrG.appendChild(svgEl('rect', { x: 140, y: 24, width: 9, height: 4, rx: 0.6, fill: '#27272a', stroke: '#cbd5e1', 'stroke-width': 0.6 }));
  addrG.appendChild(svgEl('rect', { x: 153, y: 24, width: 9, height: 4, rx: 0.6, fill: '#27272a', stroke: '#cbd5e1', 'stroke-width': 0.6 }));
  addrG.appendChild(svgEl('text', {
    x: 151, y: 36, 'text-anchor': 'middle', fill: '#a1a1aa',
    'font-size': 4.8, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'I2C 0x27'));
  group.appendChild(addrG);

  // Backpack Status Power LED
  const statusDot = svgEl('circle', {
    cx: 173, cy: 36, r: 3,
    fill: '#64748b', stroke: '#09090b', 'stroke-width': 0.8, 'pointer-events': 'none',
  });
  group.appendChild(statusDot);

  // Right-Side Removable Black Backlight Jumper (clickable)
  const jumperHitGroup = svgEl('g', {
    'data-lcd-action': 'toggle-backlight',
    style: 'cursor:pointer',
  });
  // Two gold pins extending right from backpack
  jumperHitGroup.appendChild(svgEl('rect', { x: 182, y: 20, width: 10, height: 2.2, fill: '#eab308' }));
  jumperHitGroup.appendChild(svgEl('rect', { x: 182, y: 28, width: 10, height: 2.2, fill: '#eab308' }));
  const jumperGroup = svgEl('g', { transform: 'translate(0, 0)' });
  jumperGroup.appendChild(svgEl('rect', {
    x: 183, y: 18, width: 10, height: 14.5, rx: 1.5,
    fill: '#18181b', stroke: '#71717a', 'stroke-width': 0.9,
  }));
  jumperGroup.appendChild(svgEl('line', {
    x1: 189, y1: 20, x2: 189, y2: 30.5,
    stroke: '#52525b', 'stroke-width': 1,
  }));
  jumperHitGroup.appendChild(jumperGroup);
  jumperHitGroup.appendChild(svgEl('text', {
    x: 196, y: 27, fill: '#94a3b8',
    'font-size': 5, 'font-weight': 700, 'font-family': MONO_FONT,
  }, 'LED'));
  // Invisible click pad
  jumperHitGroup.appendChild(svgEl('rect', {
    x: 180, y: 14, width: 32, height: 24, fill: 'transparent',
  }));
  if (typeof onToggleBacklight === 'function') {
    jumperHitGroup.addEventListener('click', (e) => {
      e.stopPropagation();
      onToggleBacklight();
    });
  }
  group.appendChild(jumperHitGroup);

  /* ---- Bottom Green LCD1602 PCB Module ---- */

  group.appendChild(svgEl('rect', {
    x: 18, y: 52, width: 242, height: 94, rx: 6,
    fill: '#15803d', stroke: '#14532d', 'stroke-width': 1.6,
  }));
  group.appendChild(svgEl('rect', {
    x: 20, y: 54, width: 238, height: 90, rx: 4.5,
    fill: 'none', stroke: '#4ade80', 'stroke-opacity': 0.28, 'stroke-width': 0.9,
    'pointer-events': 'none',
  }));

  // 4 Corner Mounting Holes (silver/white rings)
  addMountingHole(group, 27, 61, 4.8, 2.5, '#e2e8f0');
  addMountingHole(group, 251, 61, 4.8, 2.5, '#e2e8f0');
  addMountingHole(group, 27, 137, 4.8, 2.5, '#e2e8f0');
  addMountingHole(group, 251, 137, 4.8, 2.5, '#e2e8f0');

  // 16 Silver Vertical Solder Pads connecting backpack down to LCD1602 PCB (y=50..55)
  for (let i = 0; i < 16; i++) {
    const px = 52 + i * 8;
    group.appendChild(svgEl('circle', {
      cx: px, cy: 52, r: 2.3,
      fill: '#e2e8f0', stroke: '#64748b', 'stroke-width': 0.6, 'pointer-events': 'none',
    }));
    group.appendChild(svgEl('circle', {
      cx: px, cy: 52, r: 0.9,
      fill: '#475569', 'pointer-events': 'none',
    }));
  }

  // PCB Silkscreen markings
  group.appendChild(svgEl('text', {
    x: 184, y: 60, fill: '#dcfce7',
    'font-size': 5.6, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '1602A · 3.3V I2C'));

  // Black stamped metal LCD bezel
  group.appendChild(svgEl('rect', {
    x: 34, y: 63, width: 210, height: 73, rx: 4,
    fill: '#111827', stroke: '#374151', 'stroke-width': 1.2, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('rect', {
    x: 39, y: 68, width: 200, height: 63, rx: 2.5,
    fill: '#0f172a', stroke: '#1f2937', 'stroke-width': 0.9, 'pointer-events': 'none',
  }));

  // Illuminated Blue 16x2 LCD Glass
  const backlightRect = svgEl('rect', {
    x: 44, y: 72, width: 190, height: 55, rx: 2,
    fill: '#0284c7', stroke: '#0369a1', 'stroke-width': 1.1, 'pointer-events': 'none',
  });
  const backlightSheen = svgEl('rect', {
    x: 46, y: 74, width: 186, height: 24, rx: 1,
    fill: '#38bdf8', 'fill-opacity': 0.16, 'pointer-events': 'none',
  });
  group.append(backlightRect, backlightSheen);

  // Subtle 16x2 character cell matrix grid
  const cellGrid = svgEl('g', {
    fill: '#0c4a6e', 'fill-opacity': 0.24, 'pointer-events': 'none',
  });
  for (let row = 0; row < 2; row++) {
    const cy = 77 + row * 24;
    for (let col = 0; col < 16; col++) {
      cellGrid.appendChild(svgEl('rect', {
        x: 49 + col * 11.2, y: cy, width: 9.6, height: 19, rx: 0.8,
      }));
    }
  }
  group.appendChild(cellGrid);

  // Live 16x2 Character Display Lines
  const row0Text = svgEl('text', {
    x: 50, y: 92,
    fill: '#f0f9ff',
    'font-size': 15.2,
    'font-weight': 700,
    'font-family': MONO_FONT,
    'letter-spacing': '0.12em',
    'xml:space': 'preserve',
    'pointer-events': 'none',
  }, '                ');

  const row1Text = svgEl('text', {
    x: 50, y: 116,
    fill: '#f0f9ff',
    'font-size': 15.2,
    'font-weight': 700,
    'font-family': MONO_FONT,
    'letter-spacing': '0.12em',
    'xml:space': 'preserve',
    'pointer-events': 'none',
  }, '                ');

  group.append(row0Text, row1Text);

  /* ---- Dirty-Checked LCD Visual Updater ---- */

  const prev = {
    line0: null,
    line1: null,
    backlightOn: null,
    contrast: null,
  };

  function updateLcdVisual(lines = null, backlightOn = true, contrast = 0.8) {
    const l0 = Array.isArray(lines) && typeof lines[0] === 'string'
      ? lines[0].slice(0, 16).padEnd(16, ' ')
      : '                ';
    const l1 = Array.isArray(lines) && typeof lines[1] === 'string'
      ? lines[1].slice(0, 16).padEnd(16, ' ')
      : '                ';

    if (l0 !== prev.line0) {
      prev.line0 = l0;
      row0Text.textContent = l0;
    }
    if (l1 !== prev.line1) {
      prev.line1 = l1;
      row1Text.textContent = l1;
    }

    const bl = Boolean(backlightOn);
    const blChanged = bl !== prev.backlightOn;
    if (blChanged) {
      prev.backlightOn = bl;
      backlightRect.setAttribute('fill', bl ? '#0284c7' : '#0c2438');
      backlightRect.setAttribute('stroke', bl ? '#0ea5e9' : '#1e293b');
      backlightSheen.setAttribute('fill-opacity', bl ? '0.18' : '0.03');
      jumperGroup.setAttribute('transform', bl ? 'translate(0, 0)' : 'translate(7, 0)');
      jumperGroup.setAttribute('opacity', bl ? '1' : '0.42');
    }

    const rawC = Number(contrast);
    const normC = Number.isFinite(rawC) ? (rawC > 1 ? clamp01(rawC / 100) : clamp01(rawC)) : 0.8;
    const qC = Math.round(normC * 20) / 20;
    if (qC !== prev.contrast || blChanged) {
      prev.contrast = qC;
      const deg = Math.round(-120 + qC * 240);
      potScrewGroup.setAttribute('transform', `translate(75, 29) rotate(${deg})`);
      const txtOpacity = bl ? (0.35 + qC * 0.65) : (0.14 + qC * 0.28);
      row0Text.setAttribute('fill-opacity', txtOpacity.toFixed(2));
      row1Text.setAttribute('fill-opacity', txtOpacity.toFixed(2));
    }
  }

  if (parentLayer) {
    parentLayer.appendChild(group);
  }

  return {
    group,
    width: W,
    height: H,
    pinOffsets,
    statusDot,
    backlightRect,
    row0Text,
    row1Text,
    jumperGroup,
    potScrewGroup,
    pinEls,
    updateLcdVisual,
  };
}

/* ============================================================================
 * 8. Realistic 8-Ohm 3W Loudspeaker Renderer
 * ========================================================================== */

/**
 * Renders a crisp flat-styled 8-Ohm 3W acoustic loudspeaker enclosure with
 * animated dust cap cone, 2 sound wave arcs, and +/- terminal posts.
 *
 * @param {SVGElement|null} parentLayer
 * @param {object} [opts]
 * @param {number} [opts.x=0]
 * @param {number} [opts.y=0]
 */
export function buildRealisticSpeakerSvg(parentLayer, opts = {}) {
  const { x = 0, y = 0 } = opts;
  const W = VBB_COMPONENT_DIMS.speaker_8ohm.width;
  const H = VBB_COMPONENT_DIMS.speaker_8ohm.height;
  const pinOffsets = VBB_COMPONENT_PIN_OFFSETS.speaker_8ohm;
  const pinEls = new Map();

  const group = svgEl('g', {
    class: 'vbb-draggable vbb-module',
    'data-module-id': 'speaker_8ohm',
    transform: `translate(${x}, ${y})`,
  });

  // Solid offset shadow (zero blur)
  group.appendChild(svgEl('rect', {
    x: 2.5, y: 3, width: W, height: H, rx: 10,
    fill: 'rgba(15,23,42,0.22)', 'pointer-events': 'none',
  }));

  // Dark matte speaker enclosure
  group.appendChild(svgEl('rect', {
    x: 0, y: 0, width: W, height: H, rx: 10,
    fill: '#1e293b', stroke: '#64748b', 'stroke-width': 1.4,
  }));
  group.appendChild(svgEl('rect', {
    x: 3, y: 3, width: W - 6, height: H - 6, rx: 8,
    fill: 'none', stroke: '#334155', 'stroke-width': 0.9, 'pointer-events': 'none',
  }));

  // Title & Status LED
  group.appendChild(svgEl('text', {
    x: 12, y: 15, fill: '#f8fafc',
    'font-size': 8.5, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '8Ω 3W SPEAKER'));

  const statusDot = svgEl('circle', {
    cx: W - 12, cy: 12, r: 3.8,
    fill: '#64748b', stroke: '#0f172a', 'stroke-width': 1, 'pointer-events': 'none',
  });
  group.appendChild(statusDot);

  // Speaker driver centered at (86, 60)
  const cx = 86;
  const cy = 60;
  group.appendChild(svgEl('circle', {
    cx, cy, r: 40,
    fill: '#0f172a', stroke: '#94a3b8', 'stroke-width': 2, 'pointer-events': 'none',
  }));
  // Rubber surround ring
  group.appendChild(svgEl('circle', {
    cx, cy, r: 34,
    fill: '#1e293b', stroke: '#475569', 'stroke-width': 1.4, 'pointer-events': 'none',
  }));
  // Metallic paper/poly cone
  group.appendChild(svgEl('circle', {
    cx, cy, r: 27,
    fill: '#334155', stroke: '#64748b', 'stroke-width': 1, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('circle', {
    cx, cy, r: 19,
    fill: 'none', stroke: '#475569', 'stroke-width': 0.8, 'pointer-events': 'none',
  }));

  // 4 driver frame screws
  for (const [sx, sy] of [[-29, -29], [29, -29], [-29, 29], [29, 29]]) {
    group.appendChild(svgEl('circle', {
      cx: cx + sx, cy: cy + sy, r: 2.1,
      fill: '#94a3b8', stroke: '#0f172a', 'stroke-width': 0.6, 'pointer-events': 'none',
    }));
  }

  // Animated Dust Cap Cone
  const coneInner = svgEl('g', {
    transform: `translate(${cx}, ${cy}) scale(1)`,
    'pointer-events': 'none',
  });
  coneInner.appendChild(svgEl('circle', {
    cx: 0, cy: 0, r: 12.5,
    fill: '#475569', stroke: '#cbd5e1', 'stroke-width': 1.2,
  }));
  coneInner.appendChild(svgEl('circle', {
    cx: -3.2, cy: -3.2, r: 3.6,
    fill: '#94a3b8', 'fill-opacity': 0.45,
  }));
  group.appendChild(coneInner);

  // 2 Animated Sound Wave Arcs
  const waveArcs = svgEl('g', {
    opacity: 0.14,
    fill: 'none',
    stroke: '#38bdf8',
    'stroke-width': 1.9,
    'stroke-linecap': 'round',
    'pointer-events': 'none',
  });
  waveArcs.appendChild(svgEl('path', { d: 'M 131 46 A 18 18 0 0 1 131 74' }));
  waveArcs.appendChild(svgEl('path', { d: 'M 139 38 A 28 28 0 0 1 139 82' }));
  group.appendChild(waveArcs);

  // Terminal posts: POS (+ red) at (16, 42), NEG (- black/white) at (16, 74)
  createPinSocket(group, 'speaker_8ohm:POS', 16, 42, 'spk_p', 5.2, pinEls);
  createPinSocket(group, 'speaker_8ohm:NEG', 16, 74, 'spk_n', 5.2, pinEls);

  group.appendChild(svgEl('text', {
    x: 26, y: 45, fill: '#fca5a5',
    'font-size': 9.5, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '+'));
  group.appendChild(svgEl('text', {
    x: 26, y: 77, fill: '#cbd5e1',
    'font-size': 9.5, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '−'));

  if (parentLayer) {
    parentLayer.appendChild(group);
  }

  return {
    group,
    width: W,
    height: H,
    pinOffsets,
    statusDot,
    coneInner,
    waveArcs,
    pinEls,
  };
}

/* ============================================================================
 * 9. Realistic External 5V Lab Bench PSU Renderer
 * ========================================================================== */

/**
 * Renders a compact benchtop 5V DC Lab Power Supply faceplate with live green
 * voltage readout, amber current readout, and red (+5V) / black (GND) banana
 * binding posts.
 *
 * @param {SVGElement|null} parentLayer
 * @param {object} [opts]
 * @param {number} [opts.x=0]
 * @param {number} [opts.y=0]
 */
export function buildRealisticPsuSvg(parentLayer, opts = {}) {
  const { x = 0, y = 0 } = opts;
  const W = VBB_COMPONENT_DIMS.psu_5v.width;
  const H = VBB_COMPONENT_DIMS.psu_5v.height;
  const pinOffsets = VBB_COMPONENT_PIN_OFFSETS.psu_5v;
  const pinEls = new Map();

  const group = svgEl('g', {
    class: 'vbb-draggable vbb-module',
    'data-module-id': 'psu_5v',
    transform: `translate(${x}, ${y})`,
  });

  // Solid offset shadow (zero blur)
  group.appendChild(svgEl('rect', {
    x: 2.5, y: 3, width: W, height: H, rx: 9,
    fill: 'rgba(15,23,42,0.22)', 'pointer-events': 'none',
  }));

  // Benchtop PSU enclosure faceplate
  group.appendChild(svgEl('rect', {
    x: 0, y: 0, width: W, height: H, rx: 9,
    fill: '#1e293b', stroke: '#64748b', 'stroke-width': 1.5,
  }));

  // Top header bezel strip
  group.appendChild(svgEl('rect', {
    x: 6, y: 6, width: W - 12, height: 18, rx: 4,
    fill: '#0f172a', stroke: '#334155', 'stroke-width': 0.9, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('text', {
    x: 13, y: 18, fill: '#f8fafc',
    'font-size': 8.2, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '5V LAB BENCH PSU'));

  const statusDot = svgEl('circle', {
    cx: W - 14, cy: 15, r: 3.6,
    fill: '#22c55e', stroke: '#052e16', 'stroke-width': 0.9, 'pointer-events': 'none',
  });
  group.appendChild(statusDot);

  // Recessed Digital Meter Display
  group.appendChild(svgEl('rect', {
    x: 10, y: 29, width: W - 20, height: 48, rx: 5,
    fill: '#05080f', stroke: '#334155', 'stroke-width': 1.2, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('text', {
    x: 18, y: 46, fill: '#22c55e',
    'font-size': 7.5, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, 'CV'));
  group.appendChild(svgEl('text', {
    x: 18, y: 69, fill: '#94a3b8',
    'font-size': 7.5, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, 'OUT'));

  const voltText = svgEl('text', {
    x: W - 18, y: 50, 'text-anchor': 'end', fill: '#4ade80',
    'font-size': 18, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '5.00 V');
  const currText = svgEl('text', {
    x: W - 18, y: 71, 'text-anchor': 'end', fill: '#fbbf24',
    'font-size': 13.5, 'font-weight': 700, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '0 mA');
  group.append(voltText, currText);

  // Lower Binding Post Deck
  group.appendChild(svgEl('rect', {
    x: 10, y: 83, width: W - 20, height: 32, rx: 5,
    fill: '#0f172a', stroke: '#334155', 'stroke-width': 0.9, 'pointer-events': 'none',
  }));

  // Insulated Banana Post Collars
  group.appendChild(svgEl('circle', {
    cx: 48, cy: 102, r: 9.5,
    fill: '#991b1b', stroke: '#ef4444', 'stroke-width': 1.2, 'pointer-events': 'none',
  }));
  group.appendChild(svgEl('circle', {
    cx: 136, cy: 102, r: 9.5,
    fill: '#1e293b', stroke: '#94a3b8', 'stroke-width': 1.2, 'pointer-events': 'none',
  }));

  // Clickable Banana Binding Posts: psu_5v:V5 (48, 102) & psu_5v:GND (136, 102)
  createPinSocket(group, 'psu_5v:V5', 48, 102, 'v5', 5.5, pinEls);
  createPinSocket(group, 'psu_5v:GND', 136, 102, 'gnd', 5.5, pinEls);

  group.appendChild(svgEl('text', {
    x: 48, y: 90.5, 'text-anchor': 'middle', fill: '#fca5a5',
    'font-size': 6.8, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, '+5V OUT'));
  group.appendChild(svgEl('text', {
    x: 136, y: 90.5, 'text-anchor': 'middle', fill: '#cbd5e1',
    'font-size': 6.8, 'font-weight': 800, 'font-family': MONO_FONT, 'pointer-events': 'none',
  }, 'GND (0V)'));

  if (parentLayer) {
    parentLayer.appendChild(group);
  }

  return {
    group,
    width: W,
    height: H,
    pinOffsets,
    statusDot,
    voltText,
    currText,
    pinEls,
  };
}
