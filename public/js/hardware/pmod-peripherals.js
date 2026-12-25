/**
 * WEBverilog.FPGA — Virtual Digilent Pmod Expansion Rack (Patch v2025.6.0)
 * Tailor-made for Digilent Basys 3 (xc7a35tcpg236-1) & VoiceBridge Chip Challenge 2026.
 *
 * Modules:
 *  1. Pmod LCD1602 (3.3V I2C — PCF8574 @ 0x27 / 0x3F, HD44780 4-bit protocol decoder)
 *  2. VoiceBridge I2S Audio Kit (INMP441 I2S Mic + MAX98357 I2S Amp / 8Ω Speaker)
 *  3. Pmod KYPD (4x4 Active-Low Hexadecimal Matrix Keypad)
 *  4. Pmod OLEDrgb (96x64 16-bit RGB565 SPI Display — SSD1331 decoder)
 *
 * Works cleanly in both Browser DOM and headless Node.js ESM (zero top-level DOM access).
 */

const VPMOD_STYLES_ID = 'vpmod-styles';
const HEADER_OPTIONS = ['JA', 'JB', 'JC', 'JXADC', 'Off'];

const HEADER_PIN_LABELS = {
  JA: ['J1', 'L2', 'J2', 'G2', 'H1', 'K2', 'H2', 'G3'],
  JB: ['A14', 'A16', 'B15', 'B16', 'A15', 'A17', 'C15', 'C16'],
  JC: ['K17', 'M18', 'N17', 'P18', 'L17', 'M19', 'P17', 'R18'],
  JXADC: ['J3', 'L3', 'M2', 'N2', 'K3', 'M3', 'M1', 'N1'],
};

const KYPD_KEYS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['0', 'F', 'E', 'D'],
];

// Minimal 5x7 pixel font for OLEDrgb test pattern (uppercase, digits, space)
const MINI_FONT_5X7 = {
  ' ': [0x00, 0x00, 0x00, 0x00, 0x00],
  '0': [0x3e, 0x51, 0x49, 0x45, 0x3e],
  '2': [0x42, 0x61, 0x51, 0x49, 0x46],
  '4': [0x18, 0x14, 0x12, 0x7f, 0x10],
  '6': [0x3c, 0x4a, 0x49, 0x49, 0x30],
  '9': [0x06, 0x49, 0x49, 0x29, 0x1e],
  'B': [0x7f, 0x49, 0x49, 0x49, 0x36],
  'D': [0x7f, 0x41, 0x41, 0x22, 0x1c],
  'E': [0x7f, 0x49, 0x49, 0x49, 0x41],
  'G': [0x3e, 0x41, 0x49, 0x49, 0x7a],
  'L': [0x7f, 0x40, 0x40, 0x40, 0x40],
  'O': [0x3e, 0x41, 0x41, 0x41, 0x3e],
  'R': [0x7f, 0x09, 0x19, 0x29, 0x46],
  'V': [0x1f, 0x20, 0x40, 0x20, 0x1f],
  'X': [0x63, 0x14, 0x08, 0x14, 0x63],
};

function ensureVpmodStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById(VPMOD_STYLES_ID)) return;

  const style = document.createElement('style');
  style.id = VPMOD_STYLES_ID;
  style.textContent = `
    .vpmod-rack {
      --vp-bg: #f8f9fb;
      --vp-card-bg: #ffffff;
      --vp-head-bg: #edf0f5;
      --vp-sub-bg: #f3f5f8;
      --vp-border: #cfd5df;
      --vp-border-soft: #e2e6ee;
      --vp-text: #18202c;
      --vp-muted: #5b677a;
      --vp-accent: #1d6fd8;
      --vp-accent-soft: rgba(29, 111, 216, 0.12);
      --vp-btn-bg: #ffffff;
      --vp-btn-hover: #eef4fc;
      --vp-btn-border: #c5cddb;
      --vp-tag-bg: #e8eef8;
      --vp-tag-text: #1d4ed8;
      --vp-ok: #15803d;
      --vp-ok-bg: rgba(22, 163, 74, 0.12);
      --vp-warn: #b45309;
      --vp-warn-bg: rgba(217, 119, 6, 0.14);
      --vp-key-bg: #eef1f6;
      --vp-key-hover: #dce6f5;
      --vp-key-active: #1d6fd8;
      --vp-key-text: #1e293b;
      --vp-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
      font-family: var(--viv-font-sans, 'Segoe UI', system-ui, -apple-system, sans-serif);
      font-size: 12px;
      color: var(--vp-text);
      background: var(--vp-bg);
      border: 1px solid var(--vp-border);
      border-radius: 7px;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    :root[data-theme="dark"] .vpmod-rack,
    body[data-theme="dark"] .vpmod-rack,
    #vivado-app[data-theme="dark"] .vpmod-rack,
    body.dark-theme .vpmod-rack,
    [data-theme="dark"] .vpmod-rack {
      --vp-bg: #13171f;
      --vp-card-bg: #1a202b;
      --vp-head-bg: #222a38;
      --vp-sub-bg: #161b24;
      --vp-border: #2e384b;
      --vp-border-soft: #252e3f;
      --vp-text: #e2e8f0;
      --vp-muted: #94a3b8;
      --vp-accent: #3b82f6;
      --vp-accent-soft: rgba(59, 130, 246, 0.2);
      --vp-btn-bg: #232c3c;
      --vp-btn-hover: #2d384c;
      --vp-btn-border: #3a475f;
      --vp-tag-bg: #202b3d;
      --vp-tag-text: #93c5fd;
      --vp-ok: #34d399;
      --vp-ok-bg: rgba(16, 185, 129, 0.16);
      --vp-warn: #fbbf24;
      --vp-warn-bg: rgba(245, 158, 11, 0.16);
      --vp-key-bg: #222a38;
      --vp-key-hover: #2d394e;
      --vp-key-active: #2563eb;
      --vp-key-text: #e2e8f0;
      --vp-shadow: 0 3px 10px rgba(0, 0, 0, 0.35);
    }

    .vpmod-rack-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px;
      padding: 4px 6px;
      border-bottom: 1px solid var(--vp-border-soft);
    }
    .vpmod-rack-title {
      font-weight: 700;
      font-size: 12.5px;
      color: var(--vp-text);
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .vpmod-pill {
      font-family: var(--viv-font-mono, 'JetBrains Mono', Consolas, monospace);
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 999px;
      background: var(--vp-tag-bg);
      color: var(--vp-tag-text);
      border: 1px solid var(--vp-border);
    }
    .vpmod-pill.is-ok {
      background: var(--vp-ok-bg);
      color: var(--vp-ok);
      border-color: transparent;
    }
    .vpmod-pill.is-warn {
      background: var(--vp-warn-bg);
      color: var(--vp-warn);
      border-color: transparent;
    }

    .vpmod-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
      gap: 8px;
    }

    .vpmod-card {
      background: var(--vp-card-bg);
      border: 1px solid var(--vp-border);
      border-radius: 6px;
      box-shadow: var(--vp-shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transition: opacity 0.15s ease;
    }
    .vpmod-card.is-off {
      opacity: 0.72;
    }

    .vpmod-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
      padding: 6px 8px;
      background: var(--vp-head-bg);
      border-bottom: 1px solid var(--vp-border);
    }
    .vpmod-card-title {
      font-weight: 600;
      font-size: 11.5px;
      color: var(--vp-text);
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .vpmod-head-controls {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .vpmod-select, .vpmod-btn {
      background: var(--vp-btn-bg);
      color: var(--vp-text);
      border: 1px solid var(--vp-btn-border);
      border-radius: 4px;
      font-size: 10.5px;
      padding: 2px 6px;
      line-height: 1.35;
      font-family: inherit;
    }
    .vpmod-btn {
      cursor: pointer;
      user-select: none;
      transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
    }
    .vpmod-btn:hover {
      background: var(--vp-btn-hover);
      border-color: var(--vp-accent);
    }
    .vpmod-btn.is-active {
      background: var(--vp-accent);
      border-color: var(--vp-accent);
      color: #ffffff;
    }

    .vpmod-card-body {
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      flex: 1;
    }
    .vpmod-pinout-bar {
      font-family: var(--viv-font-mono, 'JetBrains Mono', Consolas, monospace);
      font-size: 10px;
      color: var(--vp-muted);
      background: var(--vp-sub-bg);
      border: 1px solid var(--vp-border-soft);
      border-radius: 4px;
      padding: 3px 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }

    /* ---- Module 1: Pmod LCD1602 (Photorealistic 16x2 HD44780 Bezel) ---- */
    .vpmod-lcd-pcb {
      background: linear-gradient(145deg, #1b5e3a 0%, #104027 100%);
      border: 2px solid #0d2e1c;
      border-radius: 6px;
      padding: 8px;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 2px 6px rgba(0, 0, 0, 0.28);
      position: relative;
    }
    .vpmod-lcd-pcb.theme-blue {
      background: linear-gradient(145deg, #163a66 0%, #0f2745 100%);
      border-color: #091a30;
    }
    .vpmod-lcd-bezel {
      background: #14171c;
      border: 2px solid #2d3440;
      border-radius: 4px;
      padding: 6px;
      box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.75);
    }
    .vpmod-lcd-glass {
      background: linear-gradient(180deg, #a3d94e 0%, #8ec73c 100%);
      border: 1px solid #597c24;
      border-radius: 2px;
      padding: 6px 5px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.25), 0 0 12px rgba(155, 224, 62, 0.32);
      transition: filter 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
    }
    .vpmod-lcd-pcb.theme-blue .vpmod-lcd-glass {
      background: linear-gradient(180deg, #1b6fe8 0%, #1256bd 100%);
      border-color: #0b3a85;
      box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.35), 0 0 14px rgba(37, 130, 255, 0.35);
    }
    .vpmod-lcd-glass.is-dim {
      filter: brightness(0.45) saturate(0.5);
      box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.5);
    }
    .vpmod-lcd-row {
      display: grid;
      grid-template-columns: repeat(16, 1fr);
      gap: 2px;
    }
    .vpmod-lcd-cell {
      height: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: var(--viv-font-mono, 'JetBrains Mono', Consolas, 'Courier New', monospace);
      font-size: 14px;
      font-weight: 700;
      line-height: 1;
      color: #16260d;
      background: rgba(0, 0, 0, 0.065);
      border-radius: 1px;
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.18);
      user-select: text;
    }
    .vpmod-lcd-pcb.theme-blue .vpmod-lcd-cell {
      color: #eef6ff;
      background: rgba(255, 255, 255, 0.08);
      text-shadow: 0 0 5px rgba(224, 242, 254, 0.65);
    }
    .vpmod-lcd-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }

    /* ---- Module 2: VoiceBridge I2S Audio Kit ---- */
    .vpmod-audio-section {
      background: var(--vp-sub-bg);
      border: 1px solid var(--vp-border-soft);
      border-radius: 5px;
      padding: 6px 7px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .vpmod-audio-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }
    .vpmod-vu-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .vpmod-vu-track {
      flex: 1;
      height: 10px;
      background: #10151f;
      border: 1px solid var(--vp-border);
      border-radius: 999px;
      overflow: hidden;
      position: relative;
    }
    .vpmod-vu-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #22c55e 0%, #eab308 72%, #ef4444 100%);
      transition: width 0.06s linear;
    }
    .vpmod-mono-val {
      font-family: var(--viv-font-mono, 'JetBrains Mono', Consolas, monospace);
      font-size: 10.5px;
      color: var(--vp-text);
      min-width: 58px;
      text-align: right;
    }
    .vpmod-scope-canvas {
      width: 100%;
      height: 54px;
      display: block;
      background: #0a1018;
      border: 1px solid #243145;
      border-radius: 4px;
    }
    .vpmod-vol-slider {
      width: 78px;
      accent-color: var(--vp-accent);
      cursor: pointer;
    }
    .vpmod-audio-status {
      font-size: 10px;
      color: var(--vp-muted);
      font-family: var(--viv-font-mono, 'JetBrains Mono', Consolas, monospace);
    }

    /* ---- Module 3: Pmod KYPD 4x4 Keypad ---- */
    .vpmod-kypd-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 5px;
      max-width: 230px;
      margin: 0 auto;
      width: 100%;
    }
    .vpmod-kypd-key {
      height: 30px;
      border-radius: 5px;
      border: 1px solid var(--vp-btn-border);
      background: var(--vp-key-bg);
      color: var(--vp-key-text);
      font-family: var(--viv-font-mono, 'JetBrains Mono', Consolas, monospace);
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      user-select: none;
      transition: transform 0.06s ease, background 0.08s ease, color 0.08s ease;
    }
    .vpmod-kypd-key:hover {
      background: var(--vp-key-hover);
      border-color: var(--vp-accent);
    }
    .vpmod-kypd-key.is-pressed {
      background: var(--vp-key-active);
      border-color: var(--vp-key-active);
      color: #ffffff;
      transform: translateY(1px);
    }

    /* ---- Module 4: Pmod OLEDrgb 96x64 SPI ---- */
    .vpmod-oled-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .vpmod-oled-bezel {
      background: #090c12;
      border: 2px solid #2c3648;
      border-radius: 5px;
      padding: 5px;
      box-shadow: inset 0 0 10px rgba(0, 0, 0, 0.85);
    }
    .vpmod-oled-canvas {
      display: block;
      width: 192px;
      height: 128px;
      background: #000000;
      image-rendering: pixelated;
      image-rendering: crisp-edges;
    }
  `;
  document.head.appendChild(style);
}

/* ========================================================================== *
 * 1. VirtualLcd1602I2c — Real Bit-Level I2C + PCF8574 + HD44780 4-bit Core   *
 * ========================================================================== */

export class VirtualLcd1602I2c {
  /**
   * @param {{ addresses?: number[] }} [options]
   */
  constructor({ addresses = [0x27, 0x3f] } = {}) {
    this.validAddresses = new Set(addresses.map((a) => a & 0x7f));
    this.reset();
  }

  /**
   * Full hardware + I2C state reset.
   */
  reset() {
    // 2 rows x 40 columns HD44780 DDRAM (visible window is columns 0..15)
    this._ddram = [
      new Array(40).fill(' '),
      new Array(40).fill(' '),
    ];
    this.cursorRow = 0;
    this.cursorCol = 0;
    this._entryIncrement = true;
    this.displayOn = true;
    this.cursorOn = false;
    this.blinkOn = false;
    this.backlight = true;

    // I2C physical bus edge tracker (idle pull-ups HIGH)
    this.prevScl = 1;
    this.prevSda = 1;
    this.i2cState = 'IDLE'; // 'IDLE' | 'ADDR' | 'ADDR_ACK' | 'DATA' | 'DATA_ACK' | 'IGNORE'
    this.bitCount = 0;
    this.shiftByte = 0;
    this.targetAddr = 0;
    this.rwBit = 0;
    this.addressed = false;
    this.lastAddress = null;
    this.sdaAckLow = false;
    this._ackRisingSeen = false;

    // PCF8574 -> HD44780 4-bit strobe latch state
    this._prevE = 0;
    this._latchedNibble = 0;
    this._latchedRs = 0;
    this._latchedRw = 0;
    this._expectLowNibble = false;
    this._highNibble = 0;
    this._highNibbleRs = 0;

    this.frameCount = 0;
    this.commandCount = 0;
    this.dataCount = 0;
  }

  /**
   * Clears DDRAM and returns cursor to (0, 0) while preserving I2C line state.
   */
  clear() {
    this._ddram[0].fill(' ');
    this._ddram[1].fill(' ');
    this.cursorRow = 0;
    this.cursorCol = 0;
  }

  /**
   * Feeds a single bit-level sample of I2C (SCL, SDA) lines.
   * Detects START, STOP, 7-bit address (0x27 / 0x3F) + R/W, and PCF8574 bytes.
   *
   * @param {number|boolean} scl
   * @param {number|boolean} sda
   * @returns {boolean} true if a PCF8574 byte completed on this sample
   */
  feedI2cPins(scl, sda) {
    const s = scl ? 1 : 0;
    const d = sda ? 1 : 0;
    let byteCompleted = false;

    // 1. START / Repeated START: SCL stays HIGH while SDA falls 1 -> 0
    if (this.prevScl === 1 && s === 1 && this.prevSda === 1 && d === 0 && !this.sdaAckLow) {
      this.i2cState = 'ADDR';
      this.bitCount = 0;
      this.shiftByte = 0;
      this.addressed = false;
      this.sdaAckLow = false;
      this._ackRisingSeen = false;
    }
    // 2. STOP: SCL stays HIGH while SDA rises 0 -> 1
    else if (this.prevScl === 1 && s === 1 && this.prevSda === 0 && d === 1 && !this.sdaAckLow) {
      this.i2cState = 'IDLE';
      this.bitCount = 0;
      this.addressed = false;
      this.sdaAckLow = false;
      this._ackRisingSeen = false;
    }
    // 3. SCL Rising Edge: sample SDA
    else if (this.prevScl === 0 && s === 1) {
      if (this.i2cState === 'ADDR') {
        this.shiftByte = ((this.shiftByte << 1) | d) & 0xff;
        this.bitCount++;
        if (this.bitCount === 8) {
          this.targetAddr = (this.shiftByte >>> 1) & 0x7f;
          this.rwBit = this.shiftByte & 1;
          this.addressed = this.validAddresses.has(this.targetAddr) && this.rwBit === 0;
          if (this.addressed) {
            this.lastAddress = this.targetAddr;
          }
          this.i2cState = 'ADDR_ACK';
          this.bitCount = 0;
          this._ackRisingSeen = false;
        }
      } else if (this.i2cState === 'ADDR_ACK') {
        // 9th clock pulse rising edge (master samples our ACK)
        this._ackRisingSeen = true;
        this.bitCount = 0;
        this.shiftByte = 0;
      } else if (this.i2cState === 'DATA') {
        this.shiftByte = ((this.shiftByte << 1) | d) & 0xff;
        this.bitCount++;
        if (this.bitCount === 8) {
          this._ingestPcf8574Byte(this.shiftByte);
          byteCompleted = true;
          this.i2cState = 'DATA_ACK';
          this.bitCount = 0;
          this._ackRisingSeen = false;
        }
      } else if (this.i2cState === 'DATA_ACK') {
        // 9th clock pulse rising edge (master samples our ACK)
        this._ackRisingSeen = true;
        this.bitCount = 0;
        this.shiftByte = 0;
      }
    }
    // 4. SCL Falling Edge: drive/release open-drain ACK on SDA (strictly while SCL is LOW)
    else if (this.prevScl === 1 && s === 0) {
      if (this.i2cState === 'ADDR_ACK') {
        if (!this._ackRisingSeen) {
          this.sdaAckLow = Boolean(this.addressed);
        } else {
          this.sdaAckLow = false;
          this._ackRisingSeen = false;
          this.i2cState = this.addressed ? 'DATA' : 'IGNORE';
        }
      } else if (this.i2cState === 'DATA_ACK') {
        if (!this._ackRisingSeen) {
          this.sdaAckLow = Boolean(this.addressed);
        } else {
          this.sdaAckLow = false;
          this._ackRisingSeen = false;
          this.i2cState = 'DATA';
        }
      } else {
        this.sdaAckLow = false;
      }
    }

    this.prevScl = s;
    this.prevSda = d;
    return byteCompleted;
  }

  /**
   * Decodes one 8-bit PCF8574 I/O expander byte mapped to HD44780 4-bit pins:
   *   bit7..4 = D7..D4
   *   bit3    = Backlight
   *   bit2    = E (Enable strobe, latches on falling edge 1 -> 0)
   *   bit1    = RW (0 = write)
   *   bit0    = RS (0 = command, 1 = data)
   *
   * @param {number} byteVal
   */
  _ingestPcf8574Byte(byteVal) {
    const b = byteVal & 0xff;
    this.frameCount++;

    const nibble = (b >>> 4) & 0x0f;
    const bl = (b >>> 3) & 1;
    const eBit = (b >>> 2) & 1;
    const rwBit = (b >>> 1) & 1;
    const rsBit = b & 1;

    this.backlight = bl === 1;

    if (eBit === 1) {
      // Capture setup lines while Enable is HIGH
      this._latchedNibble = nibble;
      this._latchedRw = rwBit;
      this._latchedRs = rsBit;
    } else if (this._prevE === 1 && eBit === 0) {
      // Commit nibble on Enable falling edge (1 -> 0)
      if (this._latchedRw === 0) {
        this._commitHd44780Nibble(this._latchedNibble, this._latchedRs);
      }
    }

    this._prevE = eBit;
  }

  _commitHd44780Nibble(nibble, rs) {
    if (!this._expectLowNibble) {
      this._highNibble = nibble & 0x0f;
      this._highNibbleRs = rs ? 1 : 0;
      this._expectLowNibble = true;
      return;
    }

    // If RS changed mid-byte (e.g., after an odd single-nibble init wake), resync on new high nibble
    if ((rs ? 1 : 0) !== this._highNibbleRs) {
      this._highNibble = nibble & 0x0f;
      this._highNibbleRs = rs ? 1 : 0;
      this._expectLowNibble = true;
      return;
    }

    const fullByte = ((this._highNibble << 4) | (nibble & 0x0f)) & 0xff;
    this._expectLowNibble = false;
    this.writeByte(fullByte, this._highNibbleRs === 1);
  }

  /**
   * Executes one full 8-bit HD44780 command (`isData=false`) or character write (`isData=true`).
   *
   * @param {number} byteVal
   * @param {boolean} isData
   */
  writeByte(byteVal, isData = true) {
    const val = byteVal & 0xff;
    if (!isData) {
      this.commandCount++;
      if (val === 0x01) {
        // Clear Display
        this.clear();
      } else if (val === 0x02 || val === 0x03) {
        // Return Home
        this.cursorRow = 0;
        this.cursorCol = 0;
      } else if ((val & 0xfc) === 0x04) {
        // Entry Mode Set: bit1 = I/D (1=increment, 0=decrement)
        this._entryIncrement = Boolean(val & 0x02);
      } else if ((val & 0xf8) === 0x08) {
        // Display On/Off Control
        this.displayOn = Boolean(val & 0x04);
        this.cursorOn = Boolean(val & 0x02);
        this.blinkOn = Boolean(val & 0x01);
      } else if ((val & 0xf0) === 0x10) {
        // Cursor / Display Shift (move cursor when S/C bit 3 == 0)
        if ((val & 0x08) === 0) {
          const right = Boolean(val & 0x04);
          this.cursorCol = Math.max(0, Math.min(39, this.cursorCol + (right ? 1 : -1)));
        }
      } else if ((val & 0x80) === 0x80) {
        // Set DDRAM Address: 0x80..0x8F -> Row 0, 0xC0..0xCF -> Row 1
        const addr = val & 0x7f;
        if (addr >= 0x40) {
          this.cursorRow = 1;
          this.cursorCol = Math.max(0, Math.min(39, addr - 0x40));
        } else {
          this.cursorRow = 0;
          this.cursorCol = Math.max(0, Math.min(39, addr));
        }
      }
      return;
    }

    // Data Write (RS = 1): printable ASCII 0x20..0x7E
    this.dataCount++;
    const ch = (val >= 0x20 && val <= 0x7e) ? String.fromCharCode(val) : ' ';
    if (this.cursorRow >= 0 && this.cursorRow < 2 && this.cursorCol >= 0 && this.cursorCol < 40) {
      this._ddram[this.cursorRow][this.cursorCol] = ch;
    }
    if (this._entryIncrement) {
      this.cursorCol = (this.cursorCol + 1) % 40;
    } else {
      this.cursorCol = (this.cursorCol + 39) % 40;
    }
  }

  /**
   * Directly writes a 16-character ASCII string to row 0 or row 1.
   *
   * @param {number} row - 0 or 1
   * @param {string} text
   */
  writeAsciiLine(row, text = '') {
    const r = row ? 1 : 0;
    const str = String(text ?? '').slice(0, 16).padEnd(16, ' ');
    for (let i = 0; i < 16; i++) {
      const code = str.charCodeAt(i);
      this._ddram[r][i] = (code >= 0x20 && code <= 0x7e) ? str[i] : ' ';
    }
    this.displayOn = true;
  }

  /**
   * Helper to set both 16-character LCD rows directly.
   */
  setDemoText(line0 = '', line1 = '') {
    this.writeAsciiLine(0, line0);
    this.writeAsciiLine(1, line1);
  }

  /**
   * Returns the visible 16x2 screen as `[line0_16chars, line1_16chars]`.
   * @returns {[string, string]}
   */
  getLines() {
    if (!this.displayOn) {
      return ['                ', '                '];
    }
    return [
      this._ddram[0].slice(0, 16).join(''),
      this._ddram[1].slice(0, 16).join(''),
    ];
  }

  getState() {
    return {
      lines: this.getLines(),
      backlight: this.backlight,
      displayOn: this.displayOn,
      cursorRow: this.cursorRow,
      cursorCol: this.cursorCol,
      frameCount: this.frameCount,
      commandCount: this.commandCount,
      dataCount: this.dataCount,
      lastAddress: this.lastAddress,
    };
  }
}

/* ========================================================================== *
 * 2. VirtualOledRgbSpi — 96x64 16-bit RGB565 SPI Display (SSD1331)           *
 * ========================================================================== */

class VirtualOledRgbSpi {
  constructor() {
    this.width = 96;
    this.height = 64;
    this.rgba = new Uint8ClampedArray(this.width * this.height * 4);
    this.reset();
  }

  reset() {
    this.rgba.fill(0);
    for (let i = 3; i < this.rgba.length; i += 4) this.rgba[i] = 255;

    this._prevSclk = 0;
    this._bitCount = 0;
    this._shiftByte = 0;
    this.spiBytes = 0;

    this._colStart = 0;
    this._colEnd = 95;
    this._rowStart = 0;
    this._rowEnd = 63;
    this._curX = 0;
    this._curY = 0;

    this._pendingCmd = null;
    this._cmdArgs = [];
    this._cmdExpectedArgs = 0;

    this._hasHiByte = false;
    this._pixelHiByte = 0;
    this.dirty = true;
  }

  /**
   * Feeds one Pmod mask for Digilent Pmod OLEDrgb:
   *   bit0 = CS (active-low), bit1 = MOSI, bit3 = SCLK, bit4 = D/C (0=cmd, 1=data), bit5 = RES (active-low)
   */
  feedPins(cs, mosi, sclk, dc = 1, res = 1) {
    if (res === 0) {
      this._bitCount = 0;
      this._pendingCmd = null;
      this._hasHiByte = false;
      this._prevSclk = sclk ? 1 : 0;
      return;
    }

    const s = sclk ? 1 : 0;
    if (cs === 0 && this._prevSclk === 0 && s === 1) {
      this._shiftByte = ((this._shiftByte << 1) | (mosi ? 1 : 0)) & 0xff;
      this._bitCount++;
      if (this._bitCount === 8) {
        this._ingestByte(this._shiftByte, dc ? 1 : 0);
        this._bitCount = 0;
        this._shiftByte = 0;
      }
    } else if (cs === 1) {
      this._bitCount = 0;
    }
    this._prevSclk = s;
  }

  _ingestByte(byteVal, dc) {
    this.spiBytes++;
    if (dc === 0) {
      if (this._pendingCmd !== null) {
        this._cmdArgs.push(byteVal);
        if (this._cmdArgs.length >= this._cmdExpectedArgs) {
          this._execCommand(this._pendingCmd, this._cmdArgs);
          this._pendingCmd = null;
          this._cmdArgs = [];
          this._cmdExpectedArgs = 0;
        }
        return;
      }

      if (byteVal === 0x15 || byteVal === 0x75) {
        this._pendingCmd = byteVal;
        this._cmdArgs = [];
        this._cmdExpectedArgs = 2;
      } else if (byteVal === 0x25) {
        // Clear Window: x1, y1, x2, y2
        this._pendingCmd = byteVal;
        this._cmdArgs = [];
        this._cmdExpectedArgs = 4;
      }
      return;
    }

    // Data byte: pair into 16-bit RGB565 pixel
    if (!this._hasHiByte) {
      this._pixelHiByte = byteVal;
      this._hasHiByte = true;
    } else {
      const rgb565 = (this._pixelHiByte << 8) | byteVal;
      this._hasHiByte = false;
      const r = ((rgb565 >>> 11) & 0x1f) * 255 / 31;
      const g = ((rgb565 >>> 5) & 0x3f) * 255 / 63;
      const b = (rgb565 & 0x1f) * 255 / 31;
      this.setPixel(this._curX, this._curY, Math.round(r), Math.round(g), Math.round(b));
      this._curX++;
      if (this._curX > this._colEnd) {
        this._curX = this._colStart;
        this._curY++;
        if (this._curY > this._rowEnd) {
          this._curY = this._rowStart;
        }
      }
    }
  }

  _execCommand(cmd, args) {
    if (cmd === 0x15) {
      this._colStart = Math.max(0, Math.min(95, args[0]));
      this._colEnd = Math.max(this._colStart, Math.min(95, args[1]));
      this._curX = this._colStart;
    } else if (cmd === 0x75) {
      this._rowStart = Math.max(0, Math.min(63, args[0]));
      this._rowEnd = Math.max(this._rowStart, Math.min(63, args[1]));
      this._curY = this._rowStart;
    } else if (cmd === 0x25) {
      const x1 = Math.max(0, Math.min(95, args[0]));
      const y1 = Math.max(0, Math.min(63, args[1]));
      const x2 = Math.max(x1, Math.min(95, args[2]));
      const y2 = Math.max(y1, Math.min(63, args[3]));
      for (let y = y1; y <= y2; y++) {
        for (let x = x1; x <= x2; x++) {
          this.setPixel(x, y, 0, 0, 0);
        }
      }
    }
  }

  setPixel(x, y, r, g, b) {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    const idx = (y * this.width + x) * 4;
    this.rgba[idx] = r & 0xff;
    this.rgba[idx + 1] = g & 0xff;
    this.rgba[idx + 2] = b & 0xff;
    this.rgba[idx + 3] = 255;
    this.dirty = true;
  }

  drawTestPattern() {
    // Top 42px: 8 vibrant OLED color bars
    const bars = [
      [255, 255, 255],
      [250, 204, 21],
      [34, 211, 238],
      [74, 222, 128],
      [232, 121, 249],
      [248, 113, 113],
      [59, 130, 246],
      [15, 23, 42],
    ];
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < this.width; x++) {
        const bar = bars[Math.min(7, Math.floor((x * 8) / this.width))];
        this.setPixel(x, y, bar[0], bar[1], bar[2]);
      }
    }
    // Bottom 24px: dark banner + crisp pixel text "OLEDRGB 96X64"
    for (let y = 40; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const border = y === 40 || y === 63 || x === 0 || x === 95;
        this.setPixel(x, y, border ? 56 : 9, border ? 189 : 14, border ? 248 : 24);
      }
    }
    this._drawMiniText('OLEDRGB 96X64', 9, 48, 224, 242, 254);
    this.dirty = true;
  }

  _drawMiniText(text, startX, startY, r, g, b) {
    let cx = startX;
    for (const ch of text.toUpperCase()) {
      const glyph = MINI_FONT_5X7[ch] || MINI_FONT_5X7[' '];
      for (let col = 0; col < 5; col++) {
        const colBits = glyph[col];
        for (let row = 0; row < 7; row++) {
          if ((colBits >>> row) & 1) {
            this.setPixel(cx + col, startY + row, r, g, b);
          }
        }
      }
      cx += 6;
    }
  }
}

/* ========================================================================== *
 * 3. VirtualPmodRack — Plug-and-Play Basys 3 / VoiceBridge Pmod Suite        *
 * ========================================================================== */

export class VirtualPmodRack {
  /**
   * @param {HTMLElement|null} mountEl
   * @param {{
   *   onSetPmodInputBit?: (header: string, bitIndex: number, val: number) => void,
   *   onAudioActivity?: (activity: { micLevel: number, spkLevel: number }) => void,
   * }} [options]
   */
  constructor(mountEl = null, { onSetPmodInputBit = null, onAudioActivity = null } = {}) {
    this.mountEl = mountEl;
    this.onSetPmodInputBit = typeof onSetPmodInputBit === 'function' ? onSetPmodInputBit : null;
    this.onAudioActivity = typeof onAudioActivity === 'function' ? onAudioActivity : null;

    // Header assignments matching VoiceBridge Chip Challenge 2026 defaults
    this.assignments = {
      lcd: 'JB',     // JB[0]=SCL, JB[1]=SDA (PCF8574 @ 0x27)
      audio: 'JA',   // JA[0]=SCK, JA[1]=WS, JA[2]=MIC_SD, JA[3]=AMP_DIN
      kypd: 'JC',    // JC[0..3]=Cols, JC[4..7]=Rows (active-low)
      oled: 'Off',   // Selectable JA/JB/JC/JXADC
    };

    // Sub-device engines
    this.lcd = new VirtualLcd1602I2c();
    this.oled = new VirtualOledRgbSpi();
    this._lcdTheme = 'green'; // 'green' | 'blue'
    this._lastRenderedLcdKey = '';

    // Audio / I2S state (INMP441 Mic + MAX98357 Amp)
    this._micMode = 'test'; // 'test' | 'live'
    this._micPhase = 0;
    this._micEnvTime = 0;
    this._micSample16 = 0;
    this._micLevel = 0;
    this._micShiftWord = 0;
    this._micShiftBitIdx = 0;
    this._prevI2sSck = 0;
    this._prevI2sWs = 0;
    this._lastDrivenMicBit = -1;

    this._micStream = null;
    this._micAudioCtx = null;
    this._micAnalyser = null;
    this._micTimeDomain = null;
    this._micStatusText = 'Test Signal: 440 Hz + Voice Burst (VAD ready)';

    this._spkMuted = true;
    this._spkVolume = 0.45;
    this._spkLevel = 0;
    this._spkShiftReg = 0;
    this._spkBitCount = 0;
    this._spkPrevDin = 0;
    this._spkDinToggleCount = 0;
    this._spkWaveBuf = new Float32Array(128);
    this._spkWaveCursor = 0;
    this._spkAudioCtx = null;
    this._spkGainNode = null;
    this._spkPlayBuffer = new Float32Array(512);
    this._spkPlayIdx = 0;
    this._spkNextPlayTime = 0;
    this._lastScopeDrawMs = 0;

    // Keypad state (Pmod KYPD)
    this._kypdPressed = null; // { row, col, label } | null
    this._kypdLatchMode = false;
    this._kypdLastLabel = '--';
    this._lastKypdMask = -1;

    this._dom = null;
    if (mountEl && typeof document !== 'undefined') {
      ensureVpmodStyles();
      this._buildDom(mountEl);
      this._syncLcdDom(true);
      this._syncOledDom(true);
      this._drawAudioScope();
    }
  }

  /* ------------------------------------------------------------------------ *
   * Public API Contract                                                      *
   * ------------------------------------------------------------------------ */

  /**
   * Ingests a simulator frame snapshot and drives all plugged-in virtual Pmods.
   * Reads `snapshot.pmod.{JA, JB, JC, JXADC}` (and optional `snapshot.pmodTransitions`).
   *
   * @param {object} snapshot
   */
  ingestSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    const pmod = snapshot.pmod || {};
    const transitionsMap = snapshot.pmodTransitions || null;

    // 1. Pmod LCD1602 (I2C)
    const lcdHdr = this.assignments.lcd;
    if (lcdHdr && lcdHdr !== 'Off') {
      const tr = transitionsMap?.[lcdHdr];
      if (Array.isArray(tr) && tr.length > 0) {
        for (let i = 0; i < tr.length; i++) {
          const item = tr[i];
          const mask = Array.isArray(item) ? (item[1] & 0xff) : (typeof item === 'number' ? (item & 0xff) : ((item?.mask ?? 0) & 0xff));
          this.lcd.feedI2cPins((mask >>> 0) & 1, (mask >>> 1) & 1);
        }
      } else {
        const mask = this._readHeaderMask(pmod, lcdHdr);
        this.lcd.feedI2cPins((mask >>> 0) & 1, (mask >>> 1) & 1);
      }
      this._syncLcdDom(false);
    }

    // 2. VoiceBridge I2S Audio Kit (INMP441 Mic + MAX98357 Amp)
    const audioHdr = this.assignments.audio;
    if (audioHdr && audioHdr !== 'Off') {
      const tr = transitionsMap?.[audioHdr];
      if (Array.isArray(tr) && tr.length > 0) {
        for (let i = 0; i < tr.length; i++) {
          const item = tr[i];
          const mask = Array.isArray(item) ? (item[1] & 0xff) : (typeof item === 'number' ? (item & 0xff) : ((item?.mask ?? 0) & 0xff));
          this._processAudioStep(audioHdr, mask, i === tr.length - 1);
        }
      } else {
        const mask = this._readHeaderMask(pmod, audioHdr);
        this._processAudioStep(audioHdr, mask, true);
      }
      this._syncAudioDom();
    } else {
      this._micLevel = 0;
      this._spkLevel = 0;
    }

    if (this.onAudioActivity) {
      this.onAudioActivity({
        micLevel: this._micLevel,
        spkLevel: this._spkLevel,
      });
    }

    // 3. Pmod KYPD (4x4 Matrix Keypad)
    const kypdHdr = this.assignments.kypd;
    if (kypdHdr && kypdHdr !== 'Off') {
      const mask = this._readHeaderMask(pmod, kypdHdr);
      this._driveKeypadHeader(kypdHdr, mask);
    }

    // 4. Pmod OLEDrgb (96x64 SPI Display)
    const oledHdr = this.assignments.oled;
    if (oledHdr && oledHdr !== 'Off') {
      const tr = transitionsMap?.[oledHdr];
      if (Array.isArray(tr) && tr.length > 0) {
        for (let i = 0; i < tr.length; i++) {
          const item = tr[i];
          const mask = Array.isArray(item) ? (item[1] & 0xff) : (typeof item === 'number' ? (item & 0xff) : ((item?.mask ?? 0) & 0xff));
          this.oled.feedPins(
            (mask >>> 0) & 1,
            (mask >>> 1) & 1,
            (mask >>> 3) & 1,
            (mask >>> 4) & 1,
            ((mask >>> 5) & 1) || 1
          );
        }
      } else {
        const mask = this._readHeaderMask(pmod, oledHdr);
        this.oled.feedPins(
          (mask >>> 0) & 1,
          (mask >>> 1) & 1,
          (mask >>> 3) & 1,
          (mask >>> 4) & 1,
          1
        );
      }
      this._syncOledDom(false);
    }
  }

  /**
   * Returns current 16x2 LCD lines `[line0_16chars, line1_16chars]`.
   * @returns {[string, string]}
   */
  getLcdLines() {
    return this.lcd.getLines();
  }

  /**
   * Sets LCD demo text directly for testing or previewing LCD rendering.
   * @param {string} line0
   * @param {string} line1
   */
  setLcdDemoText(line0, line1) {
    this.lcd.setDemoText(line0, line1);
    this._syncLcdDom(true);
  }

  /**
   * Cleans up timers, Web Audio streams, and mounted DOM.
   */
  destroy() {
    this._stopLiveMic();
    if (this._spkAudioCtx) {
      try {
        this._spkAudioCtx.close();
      } catch {
        // Ignore close errors
      }
      this._spkAudioCtx = null;
      this._spkGainNode = null;
    }
    if (this.mountEl) {
      this.mountEl.innerHTML = '';
    }
    this._dom = null;
  }

  /* ------------------------------------------------------------------------ *
   * Internal Helpers                                                         *
   * ------------------------------------------------------------------------ */

  _readHeaderMask(pmod, hdr) {
    const raw = pmod[hdr] !== undefined ? pmod[hdr] : pmod[hdr.toLowerCase()];
    if (typeof raw === 'number') return raw & 0xff;
    if (Array.isArray(raw) || ArrayBuffer.isView(raw)) {
      let mask = 0;
      for (let b = 0; b < 8 && b < raw.length; b++) {
        if (raw[b]) mask |= (1 << b);
      }
      return mask;
    }
    return 0;
  }

  _buildHeaderSelect(moduleKey, onChange) {
    const sel = document.createElement('select');
    sel.className = 'vpmod-select';
    sel.title = 'Assign Basys 3 Pmod Header';
    for (const optVal of HEADER_OPTIONS) {
      const opt = document.createElement('option');
      opt.value = optVal;
      opt.textContent = optVal === 'Off' ? 'Off' : `Pmod ${optVal}`;
      if (optVal === this.assignments[moduleKey]) opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', () => {
      this.assignments[moduleKey] = sel.value;
      onChange(sel.value);
    });
    return sel;
  }

  /* ------------------------------------------------------------------------ *
   * DOM Construction                                                         *
   * ------------------------------------------------------------------------ */

  _buildDom(mountEl) {
    mountEl.innerHTML = '';

    const rack = document.createElement('div');
    rack.className = 'vpmod-rack';

    const banner = document.createElement('div');
    banner.className = 'vpmod-rack-banner';

    const title = document.createElement('div');
    title.className = 'vpmod-rack-title';
    title.textContent = 'Virtual Digilent Pmod Expansion Rack';

    const badge = document.createElement('span');
    badge.className = 'vpmod-pill is-ok';
    badge.textContent = 'VoiceBridge 2026 Ready • Basys 3';

    banner.append(title, badge);

    const grid = document.createElement('div');
    grid.className = 'vpmod-grid';

    const lcdRefs = this._buildLcdCard();
    const audioRefs = this._buildAudioCard();
    const kypdRefs = this._buildKypdCard();
    const oledRefs = this._buildOledCard();

    grid.append(lcdRefs.card, audioRefs.card, kypdRefs.card, oledRefs.card);
    rack.append(banner, grid);
    mountEl.appendChild(rack);

    this._dom = {
      rack,
      lcd: lcdRefs,
      audio: audioRefs,
      kypd: kypdRefs,
      oled: oledRefs,
    };
  }

  _buildLcdCard() {
    const card = document.createElement('div');
    card.className = 'vpmod-card';

    const head = document.createElement('div');
    head.className = 'vpmod-card-head';

    const title = document.createElement('span');
    title.className = 'vpmod-card-title';
    title.textContent = 'Pmod LCD1602 (3.3V I2C)';

    const controls = document.createElement('div');
    controls.className = 'vpmod-head-controls';

    const frameBadge = document.createElement('span');
    frameBadge.className = 'vpmod-pill';
    frameBadge.textContent = 'I2C: 0';

    const sel = this._buildHeaderSelect('lcd', (hdr) => {
      card.classList.toggle('is-off', hdr === 'Off');
      pinoutText.textContent = this._formatLcdPinout(hdr);
    });

    controls.append(frameBadge, sel);
    head.append(title, controls);

    const body = document.createElement('div');
    body.className = 'vpmod-card-body';

    const pinoutBar = document.createElement('div');
    pinoutBar.className = 'vpmod-pinout-bar';
    const pinoutText = document.createElement('span');
    pinoutText.textContent = this._formatLcdPinout(this.assignments.lcd);
    pinoutBar.appendChild(pinoutText);

    const pcb = document.createElement('div');
    pcb.className = 'vpmod-lcd-pcb';

    const bezel = document.createElement('div');
    bezel.className = 'vpmod-lcd-bezel';

    const glass = document.createElement('div');
    glass.className = 'vpmod-lcd-glass';

    const cells = [[], []];
    for (let r = 0; r < 2; r++) {
      const rowEl = document.createElement('div');
      rowEl.className = 'vpmod-lcd-row';
      for (let c = 0; c < 16; c++) {
        const cell = document.createElement('span');
        cell.className = 'vpmod-lcd-cell';
        cell.textContent = '\u00A0';
        rowEl.appendChild(cell);
        cells[r].push(cell);
      }
      glass.appendChild(rowEl);
    }

    bezel.appendChild(glass);
    pcb.appendChild(bezel);

    const actions = document.createElement('div');
    actions.className = 'vpmod-lcd-actions';

    const leftBtns = document.createElement('div');
    leftBtns.className = 'vpmod-head-controls';

    const btnSelfTest = document.createElement('button');
    btnSelfTest.type = 'button';
    btnSelfTest.className = 'vpmod-btn';
    btnSelfTest.textContent = 'Self-Test';
    btnSelfTest.title = 'Preview VoiceBridge 2026 banner on LCD1602';
    btnSelfTest.addEventListener('click', () => {
      this.setLcdDemoText('VoiceBridge 2026', 'Basys3 I2C Ready');
    });

    const btnClear = document.createElement('button');
    btnClear.type = 'button';
    btnClear.className = 'vpmod-btn';
    btnClear.textContent = 'Clear';
    btnClear.addEventListener('click', () => {
      this.lcd.clear();
      this._syncLcdDom(true);
    });

    const btnBacklightTheme = document.createElement('button');
    btnBacklightTheme.type = 'button';
    btnBacklightTheme.className = 'vpmod-btn';
    btnBacklightTheme.textContent = 'Blue LCD';
    btnBacklightTheme.title = 'Switch LCD backlight tint between Green and Blue';
    btnBacklightTheme.addEventListener('click', () => {
      this._lcdTheme = this._lcdTheme === 'green' ? 'blue' : 'green';
      pcb.classList.toggle('theme-blue', this._lcdTheme === 'blue');
      btnBacklightTheme.textContent = this._lcdTheme === 'blue' ? 'Green LCD' : 'Blue LCD';
    });

    leftBtns.append(btnSelfTest, btnClear, btnBacklightTheme);

    const addrTag = document.createElement('span');
    addrTag.className = 'vpmod-audio-status';
    addrTag.textContent = 'HD44780 4-bit';

    actions.append(leftBtns, addrTag);
    body.append(pinoutBar, pcb, actions);
    card.append(head, body);

    return { card, frameBadge, glass, cells, addrTag, pinoutText };
  }

  _formatLcdPinout(hdr) {
    if (hdr === 'Off') return 'PCF8574 0x27 | Unplugged';
    const pins = HEADER_PIN_LABELS[hdr] || [];
    return `PCF8574 0x27 | ${hdr}1=SCL (${pins[0] || ''}), ${hdr}2=SDA (${pins[1] || ''})`;
  }

  _syncLcdDom(force = false) {
    if (!this._dom?.lcd) return;
    const lines = this.lcd.getLines();
    const bl = this.lcd.backlight ? 1 : 0;
    const key = `${lines[0]}|${lines[1]}|${bl}|${this.lcd.frameCount}`;
    if (!force && key === this._lastRenderedLcdKey) return;
    this._lastRenderedLcdKey = key;

    const { cells, glass, frameBadge, addrTag } = this._dom.lcd;
    for (let r = 0; r < 2; r++) {
      const line = lines[r];
      for (let c = 0; c < 16; c++) {
        const ch = line[c] || ' ';
        cells[r][c].textContent = ch === ' ' ? '\u00A0' : ch;
      }
    }
    glass.classList.toggle('is-dim', !this.lcd.backlight);
    frameBadge.textContent = `I2C: ${this.lcd.frameCount}`;
    if (this.lcd.lastAddress !== null) {
      addrTag.textContent = `ADDR 0x${this.lcd.lastAddress.toString(16).toUpperCase()}`;
    }
  }

  /* ------------------------------------------------------------------------ *
   * Module 2: VoiceBridge I2S Audio Kit (INMP441 Mic + MAX98357 Amp)         *
   * ------------------------------------------------------------------------ */

  _buildAudioCard() {
    const card = document.createElement('div');
    card.className = 'vpmod-card';

    const head = document.createElement('div');
    head.className = 'vpmod-card-head';

    const title = document.createElement('span');
    title.className = 'vpmod-card-title';
    title.textContent = 'VoiceBridge I2S Audio Kit';

    const controls = document.createElement('div');
    controls.className = 'vpmod-head-controls';

    const sel = this._buildHeaderSelect('audio', (hdr) => {
      card.classList.toggle('is-off', hdr === 'Off');
      pinoutText.textContent = this._formatAudioPinout(hdr);
    });

    controls.appendChild(sel);
    head.append(title, controls);

    const body = document.createElement('div');
    body.className = 'vpmod-card-body';

    const pinoutBar = document.createElement('div');
    pinoutBar.className = 'vpmod-pinout-bar';
    const pinoutText = document.createElement('span');
    pinoutText.textContent = this._formatAudioPinout(this.assignments.audio);
    pinoutBar.appendChild(pinoutText);

    // ---- INMP441 Microphone Section ----
    const micSec = document.createElement('div');
    micSec.className = 'vpmod-audio-section';

    const micHead = document.createElement('div');
    micHead.className = 'vpmod-audio-row';

    const micLabel = document.createElement('strong');
    micLabel.style.fontSize = '11px';
    micLabel.textContent = 'INMP441 I2S Mic';

    const micBtnGroup = document.createElement('div');
    micBtnGroup.className = 'vpmod-head-controls';

    const btnTestSig = document.createElement('button');
    btnTestSig.type = 'button';
    btnTestSig.className = 'vpmod-btn is-active';
    btnTestSig.textContent = 'Test Signal';
    btnTestSig.title = '440 Hz + Voice Burst synthetic I2S microphone signal';

    const btnLiveMic = document.createElement('button');
    btnLiveMic.type = 'button';
    btnLiveMic.className = 'vpmod-btn';
    btnLiveMic.textContent = 'Live Browser Mic';
    btnLiveMic.title = 'Capture real microphone via Web Audio API';

    btnTestSig.addEventListener('click', () => {
      this._micMode = 'test';
      this._stopLiveMic();
      btnTestSig.classList.add('is-active');
      btnLiveMic.classList.remove('is-active');
      this._micStatusText = 'Test Signal: 440 Hz + Voice Burst (VAD ready)';
      micStatus.textContent = this._micStatusText;
    });

    btnLiveMic.addEventListener('click', async () => {
      if (this._micMode === 'live') return;
      const ok = await this._startLiveMic();
      if (ok) {
        this._micMode = 'live';
        btnLiveMic.classList.add('is-active');
        btnTestSig.classList.remove('is-active');
      } else {
        this._micMode = 'test';
        btnTestSig.classList.add('is-active');
        btnLiveMic.classList.remove('is-active');
      }
      micStatus.textContent = this._micStatusText;
    });

    micBtnGroup.append(btnTestSig, btnLiveMic);
    micHead.append(micLabel, micBtnGroup);

    const vuWrap = document.createElement('div');
    vuWrap.className = 'vpmod-vu-wrap';

    const vuTrack = document.createElement('div');
    vuTrack.className = 'vpmod-vu-track';
    const vuFill = document.createElement('div');
    vuFill.className = 'vpmod-vu-fill';
    vuTrack.appendChild(vuFill);

    const dbReadout = document.createElement('span');
    dbReadout.className = 'vpmod-mono-val';
    dbReadout.textContent = '-60 dB';

    const pcmReadout = document.createElement('span');
    pcmReadout.className = 'vpmod-mono-val';
    pcmReadout.textContent = '0x0000';

    vuWrap.append(vuTrack, dbReadout, pcmReadout);

    const micStatus = document.createElement('div');
    micStatus.className = 'vpmod-audio-status';
    micStatus.textContent = this._micStatusText;

    micSec.append(micHead, vuWrap, micStatus);

    // ---- MAX98357 Amplifier + Speaker Section ----
    const spkSec = document.createElement('div');
    spkSec.className = 'vpmod-audio-section';

    const spkHead = document.createElement('div');
    spkHead.className = 'vpmod-audio-row';

    const spkLabel = document.createElement('strong');
    spkLabel.style.fontSize = '11px';
    spkLabel.textContent = 'MAX98357 Amp + 8Ω Spk';

    const spkControls = document.createElement('div');
    spkControls.className = 'vpmod-head-controls';

    const btnMute = document.createElement('button');
    btnMute.type = 'button';
    btnMute.className = 'vpmod-btn';
    btnMute.textContent = 'Unmute';
    btnMute.title = 'Enable/mute Web Audio speaker playback';
    btnMute.addEventListener('click', () => {
      this._spkMuted = !this._spkMuted;
      btnMute.classList.toggle('is-active', !this._spkMuted);
      btnMute.textContent = this._spkMuted ? 'Unmute' : 'Sound ON';
      if (!this._spkMuted) {
        this._ensureSpeakerAudioCtx();
      } else if (this._spkGainNode) {
        this._spkGainNode.gain.value = 0;
      }
    });

    const volSlider = document.createElement('input');
    volSlider.type = 'range';
    volSlider.min = '0';
    volSlider.max = '100';
    volSlider.value = String(Math.round(this._spkVolume * 100));
    volSlider.className = 'vpmod-vol-slider';
    volSlider.title = 'Speaker Volume (0–100%)';

    const volText = document.createElement('span');
    volText.className = 'vpmod-audio-status';
    volText.textContent = `${Math.round(this._spkVolume * 100)}%`;

    volSlider.addEventListener('input', () => {
      this._spkVolume = Number(volSlider.value) / 100;
      volText.textContent = `${volSlider.value}%`;
      if (this._spkGainNode && !this._spkMuted) {
        this._spkGainNode.gain.value = this._spkVolume;
      }
    });

    spkControls.append(btnMute, volSlider, volText);
    spkHead.append(spkLabel, spkControls);

    const scopeCanvas = document.createElement('canvas');
    scopeCanvas.className = 'vpmod-scope-canvas';
    scopeCanvas.width = 260;
    scopeCanvas.height = 54;
    const scopeCtx = typeof scopeCanvas.getContext === 'function'
      ? scopeCanvas.getContext('2d')
      : null;

    spkSec.append(spkHead, scopeCanvas);

    body.append(pinoutBar, micSec, spkSec);
    card.append(head, body);

    return {
      card,
      pinoutText,
      vuFill,
      dbReadout,
      pcmReadout,
      micStatus,
      scopeCanvas,
      scopeCtx,
    };
  }

  _formatAudioPinout(hdr) {
    if (hdr === 'Off') return 'I2S Audio | Unplugged';
    return `${hdr}[0]=SCK • ${hdr}[1]=WS • ${hdr}[2]=MIC_SD • ${hdr}[3]=AMP_DIN`;
  }

  async _startLiveMic() {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this._micStatusText = 'Browser Mic unavailable — using Test Signal';
      return false;
    }

    const AudioCtx = typeof window !== 'undefined'
      ? (window.AudioContext || window.webkitAudioContext)
      : null;
    if (!AudioCtx) {
      this._micStatusText = 'Web Audio API unavailable — using Test Signal';
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      this._micStream = stream;
      this._micAudioCtx = ctx;
      this._micAnalyser = analyser;
      this._micTimeDomain = new Float32Array(analyser.fftSize);
      this._micStatusText = 'Live Browser Mic active (Web Audio API)';
      return true;
    } catch (err) {
      this._micStatusText = `Mic permission denied (${err?.name || 'blocked'}) — Test Signal active`;
      this._stopLiveMic();
      return false;
    }
  }

  _stopLiveMic() {
    if (this._micStream) {
      for (const track of this._micStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this._micStream = null;
    }
    if (this._micAudioCtx) {
      try {
        this._micAudioCtx.close();
      } catch {
        // Ignore
      }
      this._micAudioCtx = null;
    }
    this._micAnalyser = null;
    this._micTimeDomain = null;
  }

  _ensureSpeakerAudioCtx() {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this._spkAudioCtx) {
      this._spkAudioCtx = new AudioCtx();
      this._spkGainNode = this._spkAudioCtx.createGain();
      this._spkGainNode.gain.value = this._spkMuted ? 0 : this._spkVolume;
      this._spkGainNode.connect(this._spkAudioCtx.destination);
      this._spkNextPlayTime = this._spkAudioCtx.currentTime;
    }
    if (this._spkAudioCtx.state === 'suspended') {
      this._spkAudioCtx.resume().catch(() => {});
    }
    if (this._spkGainNode) {
      this._spkGainNode.gain.value = this._spkMuted ? 0 : this._spkVolume;
    }
  }

  _sampleMicPcm16() {
    if (this._micMode === 'live' && this._micAnalyser && this._micTimeDomain) {
      this._micAnalyser.getFloatTimeDomainData(this._micTimeDomain);
      let sumSq = 0;
      const len = this._micTimeDomain.length;
      for (let i = 0; i < len; i++) {
        const s = this._micTimeDomain[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / len);
      this._micLevel = Math.min(1, rms * 3.5);
      const latest = Math.max(-1, Math.min(1, this._micTimeDomain[len - 1] || 0));
      this._micSample16 = Math.round(latest * 32767);
      return this._micSample16;
    }

    // Synthetic 440 Hz + Speech-Like Voice Burst envelope (ideal for testing VAD & I2S RX!)
    this._micEnvTime += 1 / 60;
    const cyclePos = this._micEnvTime % 2.4;
    let envelope = 0.03; // quiet noise floor during pauses
    if (cyclePos < 0.55) {
      envelope = 0.82 * Math.sin((cyclePos / 0.55) * Math.PI);
    } else if (cyclePos >= 0.72 && cyclePos < 1.35) {
      const local = (cyclePos - 0.72) / 0.63;
      envelope = 0.92 * Math.sin(local * Math.PI) * (0.75 + 0.25 * Math.sin(local * Math.PI * 5));
    } else if (cyclePos >= 1.50 && cyclePos < 1.85) {
      envelope = 0.65 * Math.sin(((cyclePos - 1.50) / 0.35) * Math.PI);
    }

    this._micPhase += (2 * Math.PI * 440) / 16000;
    if (this._micPhase > Math.PI * 200) this._micPhase -= Math.PI * 200;

    // Fundamental 440 Hz + warm 2nd/3rd voice harmonics
    const carrier =
      0.68 * Math.sin(this._micPhase) +
      0.22 * Math.sin(this._micPhase * 2.0) +
      0.10 * Math.sin(this._micPhase * 3.0);
    const val = Math.max(-1, Math.min(1, carrier * envelope));

    this._micLevel = Math.min(1, envelope);
    this._micSample16 = Math.round(val * 32767);
    return this._micSample16;
  }

  _processAudioStep(header, mask, advanceFrameSample) {
    const sck = (mask >>> 0) & 1;
    const ws = (mask >>> 1) & 1;
    const ampDin = (mask >>> 3) & 1;

    if (advanceFrameSample) {
      this._sampleMicPcm16();
    }

    // ---- INMP441 I2S TX (Mic -> FPGA JA[2] MIC_SD) ----
    if (ws !== this._prevI2sWs) {
      // New L/R word select frame: load current 16-bit PCM word (MSB first)
      this._micShiftWord = this._micSample16 & 0xffff;
      this._micShiftBitIdx = 0;
    }

    let micBit = 0;
    if (this._prevI2sSck === 1 && sck === 0) {
      // Standard I2S updates SD on SCK falling edge
      const shiftPos = 15 - (this._micShiftBitIdx & 0x0f);
      micBit = (this._micShiftWord >>> shiftPos) & 1;
      this._micShiftBitIdx = (this._micShiftBitIdx + 1) & 0x1f;
    } else if (advanceFrameSample) {
      // Ensure MIC_SD carries live data even in coarse snapshot polling
      const shiftPos = 15 - (this._micShiftBitIdx & 0x0f);
      micBit = (this._micShiftWord >>> shiftPos) & 1;
      this._micShiftBitIdx = (this._micShiftBitIdx + 1) & 0x0f;
    } else {
      micBit = this._lastDrivenMicBit >= 0 ? this._lastDrivenMicBit : 0;
    }

    if (this.onSetPmodInputBit && micBit !== this._lastDrivenMicBit) {
      this._lastDrivenMicBit = micBit;
      this.onSetPmodInputBit(header, 2, micBit);
    }

    // ---- MAX98357 I2S RX (FPGA JA[3] AMP_DIN -> Speaker) ----
    if (ampDin !== this._spkPrevDin) {
      this._spkDinToggleCount++;
      this._spkPrevDin = ampDin;
    }

    if (this._prevI2sSck === 0 && sck === 1) {
      this._spkShiftReg = ((this._spkShiftReg << 1) | ampDin) & 0xffff;
      this._spkBitCount++;
      if (this._spkBitCount >= 16) {
        const signed = (this._spkShiftReg << 16) >> 16;
        const norm = signed / 32768;
        this._pushSpeakerSample(norm);
        this._spkBitCount = 0;
        this._spkShiftReg = 0;
      }
    } else if (advanceFrameSample) {
      // Also support direct PWM / bit-banged audio activity on AMP_DIN without high-speed SCK
      if (this._spkDinToggleCount > 0) {
        const energy = Math.min(1, this._spkDinToggleCount / 4);
        const signed = ampDin ? energy * 0.7 : -energy * 0.7;
        this._pushSpeakerSample(signed);
        this._spkDinToggleCount = 0;
      } else {
        this._pushSpeakerSample(0);
      }
    }

    this._prevI2sSck = sck;
    this._prevI2sWs = ws;
  }

  _pushSpeakerSample(normVal) {
    const clamped = Math.max(-1, Math.min(1, normVal));
    this._spkWaveBuf[this._spkWaveCursor] = clamped;
    this._spkWaveCursor = (this._spkWaveCursor + 1) % this._spkWaveBuf.length;

    const absVal = Math.abs(clamped);
    this._spkLevel = absVal > this._spkLevel
      ? absVal
      : this._spkLevel * 0.90;

    if (!this._spkMuted && this._spkAudioCtx && this._spkGainNode) {
      this._spkPlayBuffer[this._spkPlayIdx++] = clamped;
      if (this._spkPlayIdx >= this._spkPlayBuffer.length) {
        this._flushSpeakerAudioChunk();
      }
    }
  }

  _flushSpeakerAudioChunk() {
    this._spkPlayIdx = 0;
    if (!this._spkAudioCtx || !this._spkGainNode || this._spkMuted) return;
    if (this._spkAudioCtx.state !== 'running') return;

    // Skip scheduling pure silence to keep audio graph idle
    let peak = 0;
    for (let i = 0; i < this._spkPlayBuffer.length; i++) {
      const a = Math.abs(this._spkPlayBuffer[i]);
      if (a > peak) peak = a;
    }
    if (peak < 0.002) return;

    try {
      const sampleRate = 16000;
      const buf = this._spkAudioCtx.createBuffer(1, this._spkPlayBuffer.length, sampleRate);
      buf.getChannelData(0).set(this._spkPlayBuffer);
      const src = this._spkAudioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(this._spkGainNode);
      const now = this._spkAudioCtx.currentTime;
      if (this._spkNextPlayTime < now) this._spkNextPlayTime = now;
      src.start(this._spkNextPlayTime);
      this._spkNextPlayTime += buf.duration;
    } catch {
      // Ignore Web Audio scheduling errors in restricted contexts
    }
  }

  _syncAudioDom() {
    if (!this._dom?.audio) return;
    const { vuFill, dbReadout, pcmReadout } = this._dom.audio;

    const pct = Math.round(this._micLevel * 100);
    vuFill.style.width = `${pct}%`;

    const db = this._micLevel > 0.001
      ? Math.max(-60, Math.round(20 * Math.log10(this._micLevel)))
      : -60;
    dbReadout.textContent = `${db} dB`;

    const hex16 = (this._micSample16 & 0xffff).toString(16).toUpperCase().padStart(4, '0');
    pcmReadout.textContent = `0x${hex16}`;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastScopeDrawMs >= 33) {
      this._lastScopeDrawMs = now;
      this._drawAudioScope();
    }
  }

  _drawAudioScope() {
    const ctx = this._dom?.audio?.scopeCtx;
    const canvas = this._dom?.audio?.scopeCanvas;
    if (!ctx || !canvas) return;

    const w = canvas.width;
    const h = canvas.height;
    const midY = h / 2;

    ctx.fillStyle = '#0a1018';
    ctx.fillRect(0, 0, w, h);

    // Subtle graticule centerline
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    // Decoded MAX98357 speaker trace
    const len = this._spkWaveBuf.length;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < len; i++) {
      const idx = (this._spkWaveCursor + i) % len;
      const x = (i / (len - 1)) * w;
      const y = midY - this._spkWaveBuf[idx] * (h * 0.42);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  /* ------------------------------------------------------------------------ *
   * Module 3: Pmod KYPD (4x4 Matrix Keypad)                                  *
   * ------------------------------------------------------------------------ */

  _buildKypdCard() {
    const card = document.createElement('div');
    card.className = 'vpmod-card';

    const head = document.createElement('div');
    head.className = 'vpmod-card-head';

    const title = document.createElement('span');
    title.className = 'vpmod-card-title';
    title.textContent = 'Pmod KYPD (4×4 Keypad)';

    const controls = document.createElement('div');
    controls.className = 'vpmod-head-controls';

    const keyBadge = document.createElement('span');
    keyBadge.className = 'vpmod-pill';
    keyBadge.textContent = 'Key: --';

    const btnLatch = document.createElement('button');
    btnLatch.type = 'button';
    btnLatch.className = 'vpmod-btn';
    btnLatch.textContent = 'Latch';
    btnLatch.title = 'Toggle key latch (hold key pressed while stepping simulation)';
    btnLatch.addEventListener('click', () => {
      this._kypdLatchMode = !this._kypdLatchMode;
      btnLatch.classList.toggle('is-active', this._kypdLatchMode);
      if (!this._kypdLatchMode && this._kypdPressed) {
        this._setPressedKey(null);
      }
    });

    const sel = this._buildHeaderSelect('kypd', (hdr) => {
      card.classList.toggle('is-off', hdr === 'Off');
      pinoutText.textContent = this._formatKypdPinout(hdr);
      this._lastKypdMask = -1;
    });

    controls.append(keyBadge, btnLatch, sel);
    head.append(title, controls);

    const body = document.createElement('div');
    body.className = 'vpmod-card-body';

    const pinoutBar = document.createElement('div');
    pinoutBar.className = 'vpmod-pinout-bar';
    const pinoutText = document.createElement('span');
    pinoutText.textContent = this._formatKypdPinout(this.assignments.kypd);
    pinoutBar.appendChild(pinoutText);

    const grid = document.createElement('div');
    grid.className = 'vpmod-kypd-grid';

    const keyButtons = new Map();
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const label = KYPD_KEYS[row][col];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'vpmod-kypd-key';
        btn.textContent = label;
        btn.title = `Key ${label} — Row ${row} (bit ${4 + row}), Col ${col} (bit ${col}), active-low`;

        const press = (ev) => {
          ev.preventDefault();
          if (this._kypdLatchMode) {
            const same = this._kypdPressed && this._kypdPressed.label === label;
            this._setPressedKey(same ? null : { row, col, label });
          } else {
            this._setPressedKey({ row, col, label });
          }
        };
        const release = () => {
          if (!this._kypdLatchMode && this._kypdPressed?.label === label) {
            this._setPressedKey(null);
          }
        };

        btn.addEventListener('pointerdown', press);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointerleave', release);
        btn.addEventListener('pointercancel', release);

        keyButtons.set(label, btn);
        grid.appendChild(btn);
      }
    }

    body.append(pinoutBar, grid);
    card.append(head, body);

    return { card, keyBadge, pinoutText, keyButtons };
  }

  _formatKypdPinout(hdr) {
    if (hdr === 'Off') return 'Active-Low Matrix | Unplugged';
    return `${hdr}[3:0]=COL[3:0] • ${hdr}[7:4]=ROW[3:0] (Active-Low)`;
  }

  _setPressedKey(keyInfo) {
    this._kypdPressed = keyInfo;
    if (keyInfo) {
      this._kypdLastLabel = keyInfo.label;
    }

    if (this._dom?.kypd) {
      for (const [label, btn] of this._dom.kypd.keyButtons.entries()) {
        btn.classList.toggle('is-pressed', Boolean(keyInfo && keyInfo.label === label));
      }
      this._dom.kypd.keyBadge.textContent = keyInfo
        ? `Key: ${keyInfo.label} (HOLD)`
        : `Key: ${this._kypdLastLabel}`;
    }

    const hdr = this.assignments.kypd;
    if (hdr && hdr !== 'Off') {
      this._lastKypdMask = -1;
      this._driveKeypadHeader(hdr, 0x0f);
    }
  }

  _driveKeypadHeader(header, currentMask) {
    if (!this.onSetPmodInputBit) return;

    const colMask = currentMask & 0x0f;
    const isScanning = colMask !== 0x00 && colMask !== 0x0f;

    // Active-low rows (bits 4..7 default HIGH = 1, pulled LOW = 0 when matching key pressed)
    let rowOut = 0x0f;
    let colOut = 0x0f;

    if (this._kypdPressed) {
      const { row, col } = this._kypdPressed;
      if (isScanning) {
        // Pull row low only when the FPGA's column scan selects this key's column (active-low)
        if (((colMask >>> col) & 1) === 0) {
          rowOut &= ~(1 << row);
        }
      } else {
        // Direct read fallback: pull both the pressed row and col active-low
        rowOut &= ~(1 << row);
        colOut &= ~(1 << col);
      }
    }

    const combined = ((rowOut & 0x0f) << 4) | (colOut & 0x0f);
    if (combined === this._lastKypdMask) return;
    this._lastKypdMask = combined;

    for (let b = 0; b < 4; b++) {
      this.onSetPmodInputBit(header, b, (colOut >>> b) & 1);
      this.onSetPmodInputBit(header, 4 + b, (rowOut >>> b) & 1);
    }
  }

  /* ------------------------------------------------------------------------ *
   * Module 4: Pmod OLEDrgb (96x64 SPI Display)                               *
   * ------------------------------------------------------------------------ */

  _buildOledCard() {
    const card = document.createElement('div');
    card.className = `vpmod-card${this.assignments.oled === 'Off' ? ' is-off' : ''}`;

    const head = document.createElement('div');
    head.className = 'vpmod-card-head';

    const title = document.createElement('span');
    title.className = 'vpmod-card-title';
    title.textContent = 'Pmod OLEDrgb (96×64 SPI)';

    const controls = document.createElement('div');
    controls.className = 'vpmod-head-controls';

    const spiBadge = document.createElement('span');
    spiBadge.className = 'vpmod-pill';
    spiBadge.textContent = 'SPI: 0 B';

    const sel = this._buildHeaderSelect('oled', (hdr) => {
      card.classList.toggle('is-off', hdr === 'Off');
      pinoutText.textContent = this._formatOledPinout(hdr);
    });

    controls.append(spiBadge, sel);
    head.append(title, controls);

    const body = document.createElement('div');
    body.className = 'vpmod-card-body';

    const pinoutBar = document.createElement('div');
    pinoutBar.className = 'vpmod-pinout-bar';
    const pinoutText = document.createElement('span');
    pinoutText.textContent = this._formatOledPinout(this.assignments.oled);
    pinoutBar.appendChild(pinoutText);

    const wrap = document.createElement('div');
    wrap.className = 'vpmod-oled-wrap';

    const bezel = document.createElement('div');
    bezel.className = 'vpmod-oled-bezel';

    const canvas = document.createElement('canvas');
    canvas.className = 'vpmod-oled-canvas';
    canvas.width = 96;
    canvas.height = 64;
    const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    let imgData = null;
    if (ctx && typeof ctx.createImageData === 'function') {
      try {
        imgData = new ImageData(this.oled.rgba, 96, 64);
      } catch {
        imgData = ctx.createImageData(96, 64);
      }
    }

    bezel.appendChild(canvas);

    const btnRow = document.createElement('div');
    btnRow.className = 'vpmod-head-controls';

    const btnPattern = document.createElement('button');
    btnPattern.type = 'button';
    btnPattern.className = 'vpmod-btn';
    btnPattern.textContent = 'Test Pattern';
    btnPattern.addEventListener('click', () => {
      this.oled.drawTestPattern();
      this._syncOledDom(true);
    });

    const btnClear = document.createElement('button');
    btnClear.type = 'button';
    btnClear.className = 'vpmod-btn';
    btnClear.textContent = 'Clear';
    btnClear.addEventListener('click', () => {
      this.oled.reset();
      this._syncOledDom(true);
    });

    btnRow.append(btnPattern, btnClear);
    wrap.append(bezel, btnRow);

    body.append(pinoutBar, wrap);
    card.append(head, body);

    return { card, spiBadge, pinoutText, canvas, ctx, imgData };
  }

  _formatOledPinout(hdr) {
    if (hdr === 'Off') return 'SSD1331 RGB565 | Unplugged';
    return `${hdr}[0]=CS • ${hdr}[1]=MOSI • ${hdr}[3]=SCLK • ${hdr}[4]=D/C`;
  }

  _syncOledDom(force = false) {
    const oledDom = this._dom?.oled;
    if (!oledDom) return;
    if (!force && !this.oled.dirty) return;
    this.oled.dirty = false;

    oledDom.spiBadge.textContent = `SPI: ${this.oled.spiBytes} B`;
    if (oledDom.ctx && oledDom.imgData) {
      if (oledDom.imgData.data !== this.oled.rgba) {
        oledDom.imgData.data.set(this.oled.rgba);
      }
      oledDom.ctx.putImageData(oledDom.imgData, 0, 0);
    }
  }
}
