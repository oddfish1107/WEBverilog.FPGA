/**
 * VoiceBridge 2026 Live EN <-> VI Translator & Hardware Bridge Engine
 *
 * Pure ES Module compatible with both Browser and Node.js (zero DOM requirement
 * for translation, Vietnamese ASCII normalization, LCD1602 formatting, and PCM
 * cadence synthesis; browser Web Speech API used lazily when available).
 */

/* ==========================================================================
 * 1. Authentic HD44780 LCD1602 Vietnamese -> Printable ASCII Normalization
 * ========================================================================== */

const VIET_CHAR_MAP = {
  'đ': 'd', 'Đ': 'D',
  'à': 'a', 'á': 'a', 'ả': 'a', 'ã': 'a', 'ạ': 'a',
  'ă': 'a', 'ằ': 'a', 'ắ': 'a', 'ẳ': 'a', 'ẵ': 'a', 'ặ': 'a',
  'â': 'a', 'ầ': 'a', 'ấ': 'a', 'ẩ': 'a', 'ẫ': 'a', 'ậ': 'a',
  'À': 'A', 'Á': 'A', 'Ả': 'A', 'Ã': 'A', 'Ạ': 'A',
  'Ă': 'A', 'Ằ': 'A', 'Ắ': 'A', 'Ẳ': 'A', 'Ẵ': 'A', 'Ặ': 'A',
  'Â': 'A', 'Ầ': 'A', 'Ấ': 'A', 'Ẩ': 'A', 'Ẫ': 'A', 'Ậ': 'A',
  'è': 'e', 'é': 'e', 'ẻ': 'e', 'ẽ': 'e', 'ẹ': 'e',
  'ê': 'e', 'ề': 'e', 'ế': 'e', 'ể': 'e', 'ễ': 'e', 'ệ': 'e',
  'È': 'E', 'É': 'E', 'Ẻ': 'E', 'Ẽ': 'E', 'Ẹ': 'E',
  'Ê': 'E', 'Ề': 'E', 'Ế': 'E', 'Ể': 'E', 'Ễ': 'E', 'Ệ': 'E',
  'ì': 'i', 'í': 'i', 'ỉ': 'i', 'ĩ': 'i', 'ị': 'i',
  'Ì': 'I', 'Í': 'I', 'Ỉ': 'I', 'Ĩ': 'I', 'Ị': 'I',
  'ò': 'o', 'ó': 'o', 'ỏ': 'o', 'õ': 'o', 'ọ': 'o',
  'ô': 'o', 'ồ': 'o', 'ố': 'o', 'ổ': 'o', 'ỗ': 'o', 'ộ': 'o',
  'ơ': 'o', 'ờ': 'o', 'ớ': 'o', 'ở': 'o', 'ỡ': 'o', 'ợ': 'o',
  'Ò': 'O', 'Ó': 'O', 'Ỏ': 'O', 'Õ': 'O', 'Ọ': 'O',
  'Ô': 'O', 'Ồ': 'O', 'Ố': 'O', 'Ổ': 'O', 'Ỗ': 'O', 'Ộ': 'O',
  'Ơ': 'O', 'Ờ': 'O', 'Ớ': 'O', 'Ở': 'O', 'Ỡ': 'O', 'Ợ': 'O',
  'ù': 'u', 'ú': 'u', 'ủ': 'u', 'ũ': 'u', 'ụ': 'u',
  'ư': 'u', 'ừ': 'u', 'ứ': 'u', 'ử': 'u', 'ữ': 'u', 'ự': 'u',
  'Ù': 'U', 'Ú': 'U', 'Ủ': 'U', 'Ũ': 'U', 'Ụ': 'U',
  'Ư': 'U', 'Ừ': 'U', 'Ứ': 'U', 'Ử': 'U', 'Ữ': 'U', 'Ự': 'U',
  'ỳ': 'y', 'ý': 'y', 'ỷ': 'y', 'ỹ': 'y', 'ỵ': 'y',
  'Ỳ': 'Y', 'Ý': 'Y', 'Ỷ': 'Y', 'Ỹ': 'Y', 'Ỵ': 'Y',
  '“': '"', '”': '"', '‘': "'", '’': "'", '–': '-', '—': '-', '…': '...',
};

/**
 * Strips Vietnamese diacritics and non-ASCII characters so strings render
 * cleanly on a standard HD44780 LCD1602 ROM (printable ASCII 0x20..0x7E).
 *
 * @param {string} input
 * @returns {string}
 */
export function stripVietnameseAccents(input) {
  const raw = String(input ?? '');
  let mapped = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    mapped += VIET_CHAR_MAP[ch] ?? ch;
  }
  const normalized = mapped.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let ascii = '';
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      ascii += normalized[i];
    } else if (code === 0x0a || code === 0x0d || code === 0x09) {
      ascii += ' ';
    }
  }
  return ascii.replace(/\s+/g, ' ').trim();
}

/**
 * Formats a translated sentence cleanly onto the two 16-character rows of an
 * HD44780 LCD1602 display.
 *
 * - If the ASCII translation fits in <= 16 chars:
 *     Row 0: `[EN->VI] <short>` or direction header (`EN->VI:`) + source preview
 *     Row 1: translated text (centered/left-aligned)
 * - If the ASCII translation is 17..32+ chars:
 *     Smart word-wraps across Row 0 (16 chars) and Row 1 (16 chars) so maximum
 *     translated meaning is readable on the 16x2 display.
 *
 * @param {string} translatedText
 * @param {'en-vi'|'vi-en'} [dir='en-vi']
 * @param {string} [sourceText='']
 * @returns {[string, string]}
 */
export function formatTranslationForLcd1602(translatedText, dir = 'en-vi', sourceText = '') {
  const cleanTrans = stripVietnameseAccents(translatedText);
  const cleanSrc = stripVietnameseAccents(sourceText);
  const tag = dir === 'vi-en' ? 'VI>EN:' : 'EN>VI:';

  if (!cleanTrans) {
    return [
      'VoiceBridge 2026'.padEnd(16, ' '),
      `${tag} Ready`.slice(0, 16).padEnd(16, ' '),
    ];
  }

  if (cleanTrans.length <= 16) {
    const header = cleanSrc
      ? `${tag} ${cleanSrc}`.slice(0, 16)
      : `${tag} Translated`;
    return [
      header.slice(0, 16).padEnd(16, ' '),
      cleanTrans.slice(0, 16).padEnd(16, ' '),
    ];
  }

  // Word-wrap translated text across 2 lines (32 visible characters)
  const words = cleanTrans.split(' ');
  let line0 = '';
  let line1 = '';
  let onSecond = false;
  for (const w of words) {
    if (!onSecond) {
      const candidate = line0 ? `${line0} ${w}` : w;
      if (candidate.length <= 16) {
        line0 = candidate;
      } else if (!line0) {
        line0 = w.slice(0, 16);
        line1 = w.slice(16, 32);
        onSecond = true;
      } else {
        onSecond = true;
        line1 = w.slice(0, 16);
      }
    } else {
      const candidate = line1 ? `${line1} ${w}` : w;
      if (candidate.length <= 16) {
        line1 = candidate;
      } else {
        break;
      }
    }
  }
  return [
    line0.slice(0, 16).padEnd(16, ' '),
    line1.slice(0, 16).padEnd(16, ' '),
  ];
}

/* ==========================================================================
 * 2. Offline EN <-> VI Phrase & Vocabulary Fallback Dictionary
 * ========================================================================== */

const PHRASE_PAIRS = [
  ['hello', 'Xin chào'],
  ['hi', 'Chào bạn'],
  ['hello world', 'Xin chào thế giới'],
  ['hello how are you', 'Xin chào, bạn khỏe không?'],
  ['how are you', 'Bạn khỏe không?'],
  ['i am fine thank you', 'Tôi khỏe, cảm ơn bạn'],
  ['i am fine', 'Tôi khỏe'],
  ['good morning', 'Chào buổi sáng'],
  ['good afternoon', 'Chào buổi chiều'],
  ['good evening', 'Chào buổi tối'],
  ['good night', 'Chúc ngủ ngon'],
  ['goodbye', 'Tạm biệt'],
  ['bye', 'Tạm biệt'],
  ['see you later', 'Hẹn gặp lại sau'],
  ['thank you', 'Cảm ơn bạn'],
  ['thank you very much', 'Cảm ơn bạn rất nhiều'],
  ['thanks', 'Cảm ơn'],
  ['you are welcome', 'Không có gì'],
  ['sorry', 'Xin lỗi'],
  ['excuse me', 'Xin lỗi cho tôi hỏi'],
  ['please', 'Làm ơn'],
  ['yes', 'Vâng'],
  ['no', 'Không'],
  ['ok', 'Được rồi'],
  ['what is your name', 'Bạn tên là gì?'],
  ['my name is', 'Tên tôi là'],
  ['nice to meet you', 'Rất vui được gặp bạn'],
  ['where are you from', 'Bạn đến từ đâu?'],
  ['i am from vietnam', 'Tôi đến từ Việt Nam'],
  ['i speak english', 'Tôi nói tiếng Anh'],
  ['i speak vietnamese', 'Tôi nói tiếng Việt'],
  ['do you speak english', 'Bạn có nói tiếng Anh không?'],
  ['i do not understand', 'Tôi không hiểu'],
  ['please speak slowly', 'Xin hãy nói chậm lại'],
  ['can you help me', 'Bạn có thể giúp tôi không?'],
  ['i need help', 'Tôi cần giúp đỡ'],
  ['help me', 'Giúp tôi với'],
  ['call an ambulance', 'Hãy gọi xe cấp cứu'],
  ['where is the hospital', 'Bệnh viện ở đâu?'],
  ['where is the bathroom', 'Nhà vệ sinh ở đâu?'],
  ['where is the airport', 'Sân bay ở đâu?'],
  ['where is the hotel', 'Khách sạn ở đâu?'],
  ['how much is this', 'Cái này bao nhiêu tiền?'],
  ['i am hungry', 'Tôi đói bụng'],
  ['i am thirsty', 'Tôi khát nước'],
  ['water please', 'Cho tôi xin nước'],
  ['delicious', 'Rất ngon'],
  ['what time is it', 'Bây giờ là mấy giờ?'],
  ['today is a good day', 'Hôm nay là một ngày đẹp trời'],
  ['i love vietnam', 'Tôi yêu Việt Nam'],
  ['welcome to vietnam', 'Chào mừng đến với Việt Nam'],
  ['welcome to voicebridge', 'Chào mừng đến với VoiceBridge'],
  ['welcome to voicebridge 2026', 'Chào mừng đến với VoiceBridge 2026'],
  ['voicebridge chip challenge', 'Cuộc thi thiết kế chip VoiceBridge'],
  ['testing microphone', 'Đang kiểm tra micro'],
  ['testing audio system', 'Đang kiểm tra hệ thống âm thanh'],
  ['testing one two three', 'Kiểm tra một hai ba'],
  ['hello from basys 3', 'Xin chào từ bo mạch Basys 3'],
  ['fpga audio translation ready', 'Hệ thống dịch âm thanh FPGA đã sẵn sàng'],
  ['speech translation complete', 'Đã dịch giọng nói hoàn tất'],
  ['turn on the light', 'Hãy bật đèn lên'],
  ['turn off the light', 'Hãy tắt đèn đi'],
  ['how are you doing', 'Dạo này bạn thế nào?'],
  ['how are you doing today', 'Hôm nay bạn khỏe không?'],
  ['how is it going', 'Mọi việc thế nào rồi?'],
  ['nice to meet you too', 'Tôi cũng rất vui được gặp bạn'],
  ['pleased to meet you', 'Rất hân hạnh được gặp bạn'],
  ['have a nice day', 'Chúc bạn một ngày tốt lành'],
  ['have a great day', 'Chúc bạn một ngày tuyệt vời'],
  ['see you tomorrow', 'Hẹn gặp lại bạn ngày mai'],
  ['take care', 'Giữ gìn sức khỏe nhé'],
  ['good luck', 'Chúc may mắn nhé'],
  ['congratulations', 'Xin chúc mừng bạn'],
  ['can you repeat that', 'Bạn có thể nhắc lại được không?'],
  ['could you speak slower please', 'Bạn làm ơn nói chậm hơn một chút được không?'],
  ['what does this mean', 'Cái này có nghĩa là gì?'],
  ['i understand', 'Tôi hiểu rồi'],
  ['i see', 'À, tôi hiểu rồi'],
  ['no problem', 'Không sao đâu'],
  ['of course', 'Tất nhiên rồi'],
  ['just a moment', 'Vui lòng đợi một chút'],
  ['wait a minute', 'Đợi một lát nhé'],
  ['let me check', 'Để tôi kiểm tra nhé'],
  ['everything is working well', 'Mọi thứ đang hoạt động rất tốt'],
  ['the sound is very clear', 'Âm thanh nghe rất rõ và tự nhiên'],
];

const EN_TO_VI_WORDS = {
  hello: 'xin chào', hi: 'chào', world: 'thế giới',
  i: 'tôi', me: 'tôi', my: 'của tôi', we: 'chúng tôi',
  you: 'bạn', your: 'của bạn', he: 'anh ấy', she: 'cô ấy', they: 'họ',
  am: 'là', is: 'là', are: 'là', was: 'đã là', were: 'đã là',
  good: 'tốt', bad: 'xấu', morning: 'buổi sáng', afternoon: 'buổi chiều',
  evening: 'buổi tối', night: 'buổi tối', today: 'hôm nay', tomorrow: 'ngày mai',
  thank: 'cảm ơn', thanks: 'cảm ơn', very: 'rất', much: 'nhiều',
  please: 'làm ơn', sorry: 'xin lỗi', yes: 'có', no: 'không', not: 'không',
  help: 'giúp đỡ', need: 'cần', want: 'muốn', like: 'thích', love: 'yêu',
  speak: 'nói', listen: 'nghe', hear: 'nghe thấy', translate: 'dịch',
  english: 'tiếng Anh', vietnamese: 'tiếng Việt', language: 'ngôn ngữ',
  voice: 'giọng nói', audio: 'âm thanh', sound: 'âm thanh',
  microphone: 'micro', mic: 'micro', speaker: 'loa', screen: 'màn hình',
  test: 'kiểm tra', testing: 'đang kiểm tra', ready: 'sẵn sàng',
  start: 'bắt đầu', stop: 'dừng lại', open: 'mở', close: 'đóng',
  where: 'ở đâu', what: 'cái gì', who: 'ai', when: 'khi nào', why: 'tại sao', how: 'như thế nào',
  hospital: 'bệnh viện', hotel: 'khách sạn', airport: 'sân bay', school: 'trường học',
  university: 'đại học', student: 'sinh viên', teacher: 'giáo viên', friend: 'bạn bè',
  water: 'nước', food: 'thức ăn', coffee: 'cà phê', tea: 'trà',
  one: 'một', two: 'hai', three: 'ba', four: 'bốn', five: 'năm',
  six: 'sáu', seven: 'bảy', eight: 'tám', nine: 'chín', ten: 'mười',
  system: 'hệ thống', chip: 'chip', board: 'bo mạch', hardware: 'phần cứng',
  welcome: 'chào mừng', to: 'đến', from: 'từ', in: 'trong', on: 'trên',
  and: 'và', or: 'hoặc', with: 'với', for: 'cho', the: '', a: 'một', an: 'một',
  this: 'này', that: 'đó', here: 'ở đây', there: 'ở kia',
  name: 'tên', time: 'thời gian', day: 'ngày', fine: 'khỏe', great: 'tuyệt vời',
};

const VI_TO_EN_WORDS = {
  'xin chao': 'hello', 'chao': 'hello', 'the gioi': 'world',
  'cam on': 'thank you', 'xin loi': 'sorry', 'tam biet': 'goodbye',
  'toi': 'I', 'ban': 'you', 'chung toi': 'we', 'la': 'am',
  'khoe': 'fine', 'khong': 'not', 'co': 'yes', 'vang': 'yes',
  'giup': 'help', 'can': 'need', 'muon': 'want', 'yeu': 'love', 'thich': 'like',
  'noi': 'speak', 'nghe': 'listen', 'dich': 'translate',
  'tieng anh': 'English', 'tieng viet': 'Vietnamese',
  'giong noi': 'voice', 'am thanh': 'audio', 'loa': 'speaker', 'micro': 'microphone',
  'kiem tra': 'test', 'san sang': 'ready', 'bat dau': 'start', 'dung': 'stop',
  'benh vien': 'hospital', 'khach san': 'hotel', 'san bay': 'airport',
  'nuoc': 'water', 'thuc an': 'food', 'ca phe': 'coffee',
  'o dau': 'where', 'ten': 'name', 'hom nay': 'today', 'ngay mai': 'tomorrow',
  'mot': 'one', 'hai': 'two', 'ba': 'three', 'bon': 'four', 'nam': 'five',
  'chao mung': 'welcome', 'viet nam': 'Vietnam', 'he thong': 'system',
};

function normalizeLookupKey(str) {
  return stripVietnameseAccents(str)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const EN_VI_PHRASE_MAP = new Map();
const VI_EN_PHRASE_MAP = new Map();
for (const [en, vi] of PHRASE_PAIRS) {
  EN_VI_PHRASE_MAP.set(normalizeLookupKey(en), vi);
  VI_EN_PHRASE_MAP.set(normalizeLookupKey(vi), en.charAt(0).toUpperCase() + en.slice(1));
}

/**
 * Deterministic 0ms offline EN <-> VI translator fallback.
 *
 * @param {string} text
 * @param {'en'|'vi'} [sourceLang='en']
 * @param {'vi'|'en'} [targetLang='vi']
 * @returns {string}
 */
export function translateOfflineFallback(text, sourceLang = 'en', targetLang = 'vi') {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return '';
  if (sourceLang === targetLang) return trimmed;

  const key = normalizeLookupKey(trimmed);
  if (sourceLang === 'en' && targetLang === 'vi') {
    if (EN_VI_PHRASE_MAP.has(key)) return EN_VI_PHRASE_MAP.get(key);
    // Try longest prefix phrase match (e.g. "my name is Nam" -> "Tên tôi là Nam")
    for (const [enKey, viVal] of EN_VI_PHRASE_MAP.entries()) {
      if (enKey.length >= 6 && key.startsWith(`${enKey} `)) {
        const rest = trimmed.slice(enKey.length).trim();
        return `${viVal} ${rest}`.trim();
      }
    }
    const tokens = trimmed.split(/\s+/);
    const out = [];
    for (const tok of tokens) {
      const m = tok.match(/^([^A-Za-z0-9]*)([A-Za-z0-9'-]+)([^A-Za-z0-9]*)$/);
      if (!m) {
        out.push(tok);
        continue;
      }
      const [, lead, core, trail] = m;
      const lower = core.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(EN_TO_VI_WORDS, lower)) {
        const mapped = EN_TO_VI_WORDS[lower];
        if (mapped) out.push(`${lead}${mapped}${trail}`);
      } else {
        out.push(tok);
      }
    }
    const joined = out.join(' ').replace(/\s+/g, ' ').trim();
    return joined ? joined.charAt(0).toUpperCase() + joined.slice(1) : trimmed;
  }

  if (sourceLang === 'vi' && targetLang === 'en') {
    if (VI_EN_PHRASE_MAP.has(key)) return VI_EN_PHRASE_MAP.get(key);
    for (const [viKey, enVal] of VI_EN_PHRASE_MAP.entries()) {
      if (viKey.length >= 6 && key.startsWith(`${viKey} `)) {
        const restAscii = stripVietnameseAccents(trimmed).slice(viKey.length).trim();
        return `${enVal} ${restAscii}`.trim();
      }
    }
    // Greedy 2-word then 1-word lookup on accent-stripped Vietnamese
    const words = key.split(' ').filter(Boolean);
    const out = [];
    for (let i = 0; i < words.length; i++) {
      const bi = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : '';
      if (bi && Object.prototype.hasOwnProperty.call(VI_TO_EN_WORDS, bi)) {
        out.push(VI_TO_EN_WORDS[bi]);
        i++;
      } else if (Object.prototype.hasOwnProperty.call(VI_TO_EN_WORDS, words[i])) {
        out.push(VI_TO_EN_WORDS[words[i]]);
      } else {
        out.push(words[i]);
      }
    }
    const joined = out.join(' ').replace(/\s+/g, ' ').trim();
    return joined ? joined.charAt(0).toUpperCase() + joined.slice(1) : trimmed;
  }

  return trimmed;
}

/* ==========================================================================
 * 3. Online & Hybrid Natural Translation (Backend GTX -> Google GTX -> MyMemory -> Offline)
 * ========================================================================== */

function decodeHtmlEntities(input) {
  const raw = String(input ?? '');
  if (!raw.includes('&')) return raw;
  return raw
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

function polishNaturalVietnameseText(text) {
  let out = decodeHtmlEntities(text).replace(/\s+/g, ' ').trim();
  if (!out) return '';
  // Fix stiff literal copula artifacts ("Tôi là khỏe" -> "Tôi khỏe", "Bạn là khỏe" -> "Bạn khỏe")
  out = out
    .replace(/\b(tôi|bạn|anh ấy|cô ấy|chúng tôi|họ)\s+là\s+(khỏe|đói|khát|vui|buồn|mệt|sẵn sàng|tốt|ổn)\b/gi, '$1 $2')
    .replace(/\s+([,.!?;:])/g, '$1');
  return out.charAt(0).toUpperCase() + out.slice(1);
}

async function fetchJsonWithTimeout(url, timeoutMs = 3500) {
  if (typeof fetch !== 'function') return null;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: ctrl?.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractGoogleGtxText(gData) {
  if (!Array.isArray(gData) || !Array.isArray(gData[0])) return '';
  let out = '';
  for (const seg of gData[0]) {
    if (Array.isArray(seg) && typeof seg[0] === 'string') {
      out += seg[0];
    }
  }
  return out.trim();
}

/**
 * Translates text between English and Vietnamese with natural phrasing.
 * Tries local `/api/translate` (Google Neural GTX), direct browser Google GTX,
 * cleaned MyMemory, then built-in offline EN <-> VI dictionary so it never fails.
 *
 * @param {string} text
 * @param {{ sourceLang?: 'en'|'vi', targetLang?: 'vi'|'en', allowOnline?: boolean, timeoutMs?: number }} [options]
 * @returns {Promise<{
 *   sourceText: string,
 *   translatedText: string,
 *   lcdAscii: string,
 *   lcdLines: [string, string],
 *   provider: 'google-gtx'|'mymemory'|'offline-dict',
 *   sourceLang: 'en'|'vi',
 *   targetLang: 'vi'|'en',
 *   dir: 'en-vi'|'vi-en'
 * }>}
 */
export async function translateText(text, options = {}) {
  const sourceLang = options.sourceLang === 'vi' ? 'vi' : 'en';
  const targetLang = options.targetLang === 'en' ? 'en' : (sourceLang === 'vi' ? 'en' : 'vi');
  const dir = sourceLang === 'vi' ? 'vi-en' : 'en-vi';
  const allowOnline = options.allowOnline !== false;
  const timeoutMs = Number.isFinite(options.timeoutMs) ? Math.max(500, options.timeoutMs) : 3500;

  const sourceText = String(text ?? '').trim();
  if (!sourceText) {
    return {
      sourceText: '',
      translatedText: '',
      lcdAscii: '',
      lcdLines: formatTranslationForLcd1602('', dir, ''),
      provider: 'offline-dict',
      sourceLang,
      targetLang,
      dir,
    };
  }

  let translatedText = '';
  let provider = 'offline-dict';

  if (allowOnline) {
    // Provider 1a: Same-origin backend `/api/translate` (zero-CORS Google Neural GTX)
    if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
      const apiUrl =
        `/api/translate?sl=${encodeURIComponent(sourceLang)}` +
        `&tl=${encodeURIComponent(targetLang)}` +
        `&q=${encodeURIComponent(sourceText)}`;
      const apiData = await fetchJsonWithTimeout(apiUrl, Math.min(2500, timeoutMs));
      if (apiData?.ok && typeof apiData.translatedText === 'string' && apiData.translatedText.trim()) {
        translatedText = apiData.translatedText.trim();
        provider = 'google-gtx';
      }
    }

    // Provider 1b: Direct browser Google Neural GTX endpoint (works on GitHub Pages & Chrome)
    if (!translatedText) {
      const gUrl =
        `https://translate.googleapis.com/translate_a/single?client=gtx` +
        `&sl=${encodeURIComponent(sourceLang)}&tl=${encodeURIComponent(targetLang)}` +
        `&dt=t&q=${encodeURIComponent(sourceText)}`;
      const gData = await fetchJsonWithTimeout(gUrl, Math.min(2800, timeoutMs));
      const gCandidate = extractGoogleGtxText(gData);
      if (gCandidate) {
        translatedText = gCandidate;
        provider = 'google-gtx';
      }
    }

    // Provider 2: MyMemory public CORS-enabled API (with HTML entity decoding & quality guard)
    if (!translatedText) {
      const mUrl =
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(sourceText)}` +
        `&langpair=${encodeURIComponent(`${sourceLang}|${targetLang}`)}`;
      const mData = await fetchJsonWithTimeout(mUrl, timeoutMs);
      const candidate = decodeHtmlEntities(mData?.responseData?.translatedText || '').trim();
      if (
        candidate &&
        !/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE|PLEASE SELECT TWO/i.test(candidate)
      ) {
        translatedText = candidate;
        provider = 'mymemory';
      }
    }
  }

  if (!translatedText) {
    translatedText = translateOfflineFallback(sourceText, sourceLang, targetLang);
    provider = 'offline-dict';
  }

  if (targetLang === 'vi' && provider !== 'offline-dict') {
    translatedText = polishNaturalVietnameseText(translatedText);
  } else {
    translatedText = decodeHtmlEntities(translatedText).trim();
  }

  const lcdAscii = stripVietnameseAccents(translatedText);
  const lcdLines = formatTranslationForLcd1602(translatedText, dir, sourceText);

  return {
    sourceText,
    translatedText,
    lcdAscii,
    lcdLines,
    provider,
    sourceLang,
    targetLang,
    dir,
  };
}

/* ==========================================================================
 * 4. Speech-Cadence PCM Generator (Drives Basys 3 VU LEDs & Scope Visually)
 * ========================================================================== */

/**
 * Generates a natural syllable-modulated PCM burst (`Float32Array`, `-1..+1`)
 * proportional to translated phrase length so the FPGA VU LEDs, 5V PSU ammeter,
 * and 8-Ohm speaker oscilloscope react visibly even on typed text translations.
 *
 * @param {number} [durationSec=0.7]
 * @param {number} [sampleRate=48000]
 * @returns {Float32Array}
 */
export function synthesizeVoiceCadencePcm(durationSec = 0.7, sampleRate = 48000) {
  const dur = Math.max(0.25, Math.min(2.5, Number(durationSec) || 0.7));
  const sr = Math.max(8000, Math.min(48000, Math.round(Number(sampleRate) || 48000)));
  const len = Math.floor(dur * sr);
  const out = new Float32Array(len);
  const twoPi = Math.PI * 2;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const fadeIn = Math.min(1, t / 0.03);
    const fadeOut = Math.min(1, (dur - t) / 0.05);
    const syllable = 0.45 + 0.55 * Math.pow(Math.abs(Math.sin(twoPi * 2.7 * t + 0.3)), 0.7);
    const f0 = 185 + 35 * Math.sin(twoPi * 2.1 * t);
    const sig =
      0.56 * Math.sin(twoPi * f0 * t) +
      0.28 * Math.sin(twoPi * (f0 * 2.02) * t + 0.4) +
      0.16 * Math.sin(twoPi * (f0 * 3.01) * t + 1.0);
    out[i] = Math.max(-0.92, Math.min(0.92, sig * syllable * fadeIn * fadeOut * 0.78));
  }
  return out;
}

/* ==========================================================================
 * 5. Browser Speech-to-Text (Web Speech API) & Text-to-Speech Controller
 * ========================================================================== */

export const QUICK_VOICEBRIDGE_PHRASES = [
  { label: 'Hello, how are you?', text: 'Hello, how are you?', dir: 'en-vi' },
  { label: 'Welcome to VoiceBridge', text: 'Welcome to VoiceBridge 2026', dir: 'en-vi' },
  { label: 'Where is the hospital?', text: 'Where is the hospital?', dir: 'en-vi' },
  { label: 'Thank you very much', text: 'Thank you very much', dir: 'en-vi' },
  { label: 'Xin chào, tôi cần giúp đỡ', text: 'Xin chào, tôi cần giúp đỡ', dir: 'vi-en' },
];

/**
 * Splits text into natural breath/clause chunks (<= maxLen chars) so Neural TTS
 * speaks long Vietnamese sentences smoothly with natural prosody & pauses.
 */
export function splitTtsNaturalChunks(text, maxLen = 175) {
  const clean = decodeHtmlEntities(String(text ?? '')).replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  const sentences = clean.split(/(?<=[.!?…;:])\s+/);
  let cur = '';

  const pushClausePieces = (piece) => {
    const clauses = piece.split(/(?<=[,–—])\s+/);
    for (const cl of clauses) {
      if (!cl) continue;
      const cand = cur ? `${cur} ${cl}` : cl;
      if (cand.length <= maxLen) {
        cur = cand;
      } else {
        if (cur) {
          chunks.push(cur);
          cur = '';
        }
        if (cl.length <= maxLen) {
          cur = cl;
        } else {
          const words = cl.split(' ');
          for (const w of words) {
            const wc = cur ? `${cur} ${w}` : w;
            if (wc.length <= maxLen) {
              cur = wc;
            } else {
              if (cur) chunks.push(cur);
              cur = w.slice(0, maxLen);
            }
          }
        }
      }
    }
  };

  for (const s of sentences) {
    if (!s) continue;
    const cand = cur ? `${cur} ${s}` : s;
    if (cand.length <= maxLen) {
      cur = cand;
    } else {
      if (cur) {
        chunks.push(cur);
        cur = '';
      }
      pushClausePieces(s);
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

/**
 * Scores a browser `SpeechSynthesisVoice` for naturalness in `targetLang` ('vi' | 'en').
 * Returns `-1` if the voice does NOT match `targetLang` (preventing English SAPI5
 * voices like Microsoft David from reading Vietnamese text with a robotic English accent).
 */
function scoreBrowserVoice(voice, targetLang = 'vi') {
  if (!voice) return -1;
  const lang = String(voice.lang || '').toLowerCase().replace(/_/g, '-');
  const name = String(voice.name || '').toLowerCase();
  const wantPrefix = targetLang === 'vi' ? 'vi' : 'en';
  const matchesLang =
    lang === (targetLang === 'vi' ? 'vi-vn' : 'en-us') ||
    lang.startsWith(`${wantPrefix}-`) ||
    lang === wantPrefix ||
    (targetLang === 'vi' && (name.includes('vietnam') || name.includes('tiếng việt') || name.includes('hoaimy') || name.includes('namminh')));

  if (!matchesLang) return -1;

  let score = 20;
  if (lang === (targetLang === 'vi' ? 'vi-vn' : 'en-us')) score += 10;
  // Prefer neural / online natural voices (Microsoft HoaiMy/NamMinh Online Natural, Google Tiếng Việt)
  if (/natural|neural|online|wavenet/i.test(name)) score += 90;
  if (/hoaimy|namminh/i.test(name)) score += 50;
  if (/google/i.test(name)) score += 65;
  if (/aria|jenny|guy|sonia|samantha/i.test(name)) score += 45;
  if (voice.localService === false) score += 25;
  return score;
}

export class VoiceBridgeSpeechController {
  constructor({ onInterim, onFinal, onStateChange, onError } = {}) {
    this._onInterim = typeof onInterim === 'function' ? onInterim : null;
    this._onFinal = typeof onFinal === 'function' ? onFinal : null;
    this._onStateChange = typeof onStateChange === 'function' ? onStateChange : null;
    this._onError = typeof onError === 'function' ? onError : null;
    this._rec = null;
    this._listening = false;
    this._lang = 'en-US';
    this._speakSeq = 0;
    this._activeAudioEl = null;
    this._activeBufferSrc = null;
    this._ttsAudioCtx = null;

    if (typeof window !== 'undefined') {
      if (window.speechSynthesis) {
        try {
          window.speechSynthesis.getVoices?.();
        } catch {
          // Warm up voice list asynchronously
        }
      }
      const unlockOnce = () => {
        this.unlockAudio();
        window.removeEventListener('pointerdown', unlockOnce, true);
        window.removeEventListener('keydown', unlockOnce, true);
      };
      window.addEventListener('pointerdown', unlockOnce, true);
      window.addEventListener('keydown', unlockOnce, true);
    }
  }

  static isRecognitionSupported() {
    if (typeof window === 'undefined') return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  static isTtsSupported() {
    if (typeof window === 'undefined') return false;
    return Boolean(
      typeof window.Audio === 'function' ||
      window.AudioContext ||
      window.webkitAudioContext ||
      (window.speechSynthesis && window.SpeechSynthesisUtterance)
    );
  }

  get listening() {
    return this._listening;
  }

  unlockAudio() {
    const ctx = this._ensureTtsAudioCtx();
    if (ctx && ctx.state === 'suspended') {
      try {
        ctx.resume?.().catch(() => {});
        const silent = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Ignore autoplay pre-warm error
      }
    }
  }

  startListening(lang = 'en-US') {
    if (!VoiceBridgeSpeechController.isRecognitionSupported()) {
      this._onError?.('Browser does not support Web Speech Recognition (use Chrome/Edge or type text below).');
      return false;
    }
    this.unlockAudio();
    this.stopListening();
    const RecCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new RecCtor();
    this._lang = lang;
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this._listening = true;
      this._onStateChange?.(true);
    };

    rec.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res?.[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interim += transcript;
        }
      }
      if (interim.trim()) {
        this._onInterim?.(interim.trim());
      }
      if (finalChunk.trim()) {
        this._onFinal?.(finalChunk.trim());
      }
    };

    rec.onerror = (ev) => {
      const code = ev?.error || 'speech_error';
      if (code === 'no-speech' || code === 'aborted') return;
      this._onError?.(`Speech Recognition error: ${code}`);
    };

    rec.onend = () => {
      const wasActive = this._listening;
      this._listening = false;
      this._rec = null;
      if (wasActive) {
        this._onStateChange?.(false);
      }
    };

    this._rec = rec;
    try {
      rec.start();
      return true;
    } catch (err) {
      this._rec = null;
      this._listening = false;
      this._onError?.(err?.message || 'Unable to start microphone speech recognition.');
      return false;
    }
  }

  stopListening() {
    if (this._rec) {
      const rec = this._rec;
      this._rec = null;
      this._listening = false;
      try {
        rec.onend = null;
        rec.stop();
      } catch {
        // Ignore stop race
      }
      this._onStateChange?.(false);
    }
  }

  stopSpeaking() {
    this._speakSeq += 1;
    if (this._activeBufferSrc) {
      try {
        this._activeBufferSrc.onended = null;
        this._activeBufferSrc.stop();
        this._activeBufferSrc.disconnect();
      } catch {
        // Ignore
      }
      this._activeBufferSrc = null;
    }
    if (this._activeAudioEl) {
      try {
        this._activeAudioEl.onended = null;
        this._activeAudioEl.onerror = null;
        this._activeAudioEl.pause();
        this._activeAudioEl.removeAttribute('src');
      } catch {
        // Ignore
      }
      this._activeAudioEl = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  _pickBestBrowserVoice(targetLang = 'vi') {
    if (typeof window === 'undefined' || !window.speechSynthesis) return { voice: null, score: -1 };
    const voices = window.speechSynthesis.getVoices?.() || [];
    let bestVoice = null;
    let bestScore = -1;
    for (const v of voices) {
      const sc = scoreBrowserVoice(v, targetLang);
      if (sc > bestScore) {
        bestScore = sc;
        bestVoice = v;
      }
    }
    return { voice: bestVoice, score: bestScore };
  }

  _ensureTtsAudioCtx() {
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    if (!this._ttsAudioCtx || this._ttsAudioCtx.state === 'closed') {
      this._ttsAudioCtx = new Ctor();
    }
    if (this._ttsAudioCtx.state === 'suspended') {
      this._ttsAudioCtx.resume?.().catch(() => {});
    }
    return this._ttsAudioCtx;
  }

  async _tryPlayBackendNeuralTts(cleanText, targetLang, vol, playbackRate, seq, callbacks) {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
    if (!window.location || !/^https?:$/i.test(window.location.protocol)) return false;

    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
    try {
      const url = `/api/tts?tl=${encodeURIComponent(targetLang)}&q=${encodeURIComponent(cleanText)}`;
      const res = await fetch(url, { method: 'GET', signal: ctrl?.signal });
      if (!res.ok || seq !== this._speakSeq) return false;
      const ctype = String(res.headers.get('content-type') || '').toLowerCase();
      if (!ctype.includes('audio')) return false;
      const buf = await res.arrayBuffer();
      if (!buf || buf.byteLength < 256 || seq !== this._speakSeq) return false;

      const ctx = this._ensureTtsAudioCtx();
      if (ctx) {
        if (ctx.state === 'suspended') {
          await Promise.race([
            Promise.resolve(ctx.resume?.()).catch(() => {}),
            new Promise((r) => setTimeout(r, 350)),
          ]);
        }
        const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
        if (seq !== this._speakSeq) return true;
        const pcm = audioBuffer.getChannelData(0);
        const durationMs = Math.round((audioBuffer.duration / playbackRate) * 1000);
        callbacks.onStart?.(durationMs);
        callbacks.onPcmDecoded?.(new Float32Array(pcm), audioBuffer.sampleRate, durationMs);

        if (ctx.state === 'running') {
          const gain = ctx.createGain();
          gain.gain.value = vol;
          gain.connect(ctx.destination);

          const src = ctx.createBufferSource();
          src.buffer = audioBuffer;
          src.playbackRate.value = playbackRate;
          src.connect(gain);
          this._activeBufferSrc = src;

          await new Promise((resolve) => {
            src.onended = () => {
              if (this._activeBufferSrc === src) this._activeBufferSrc = null;
              try {
                src.disconnect();
                gain.disconnect();
              } catch {
                // Ignore
              }
              resolve();
            };
            src.start(0);
          });
          if (seq === this._speakSeq) callbacks.onEnd?.();
          return true;
        }
      }

      // Fallback if AudioContext remained suspended: play fetched MP3 bytes via Blob HTMLAudioElement
      if (typeof window.Audio === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const blobUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
        const playedBlob = await new Promise((resolve) => {
          try {
            const audio = new window.Audio();
            audio.volume = vol;
            audio.playbackRate = playbackRate;
            audio.src = blobUrl;
            this._activeAudioEl = audio;
            const cleanup = () => {
              if (this._activeAudioEl === audio) this._activeAudioEl = null;
              try {
                URL.revokeObjectURL(blobUrl);
              } catch {
                // Ignore
              }
            };
            audio.onended = () => {
              cleanup();
              resolve(true);
            };
            audio.onerror = () => {
              cleanup();
              resolve(false);
            };
            const p = audio.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => {
                cleanup();
                resolve(false);
              });
            }
          } catch {
            try {
              URL.revokeObjectURL(blobUrl);
            } catch {
              // Ignore
            }
            resolve(false);
          }
        });
        if (playedBlob) {
          if (seq === this._speakSeq) callbacks.onEnd?.();
          return true;
        }
      }
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
    return false;
  }

  async _tryPlayClientNeuralTtsChunks(chunks, targetLang, vol, playbackRate, seq, callbacks) {
    if (typeof window === 'undefined' || typeof window.Audio !== 'function') return false;
    if (!chunks.length) return false;

    // Ensure document omits Referer header on HTMLMediaElement requests (required on static GitHub Pages)
    if (typeof document !== 'undefined' && document.head) {
      let refMeta = document.head.querySelector('meta[name="referrer"]');
      if (!refMeta) {
        refMeta = document.createElement('meta');
        refMeta.name = 'referrer';
        document.head.appendChild(refMeta);
      }
      if (refMeta.content !== 'no-referrer') {
        refMeta.content = 'no-referrer';
      }
    }

    const tl = targetLang === 'vi' ? 'vi' : 'en';
    const estTotalMs = Math.max(900, Math.round(chunks.join(' ').length * 72));
    let started = false;

    for (let idx = 0; idx < chunks.length; idx++) {
      if (seq !== this._speakSeq) return true;
      const chunk = chunks[idx];
      const url =
        `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8` +
        `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}`;

      const ok = await new Promise((resolve) => {
        try {
          const audio = new window.Audio();
          audio.referrerPolicy = 'no-referrer';
          audio.preload = 'auto';
          audio.volume = vol;
          audio.playbackRate = playbackRate;
          audio.src = url;
          this._activeAudioEl = audio;

          audio.onloadedmetadata = () => {
            if (!started && seq === this._speakSeq) {
              started = true;
              const durMs = Number.isFinite(audio.duration) && audio.duration > 0
                ? Math.round((audio.duration * chunks.length * 1000) / playbackRate)
                : estTotalMs;
              callbacks.onStart?.(durMs);
            }
          };
          audio.onended = () => {
            if (this._activeAudioEl === audio) this._activeAudioEl = null;
            resolve(true);
          };
          audio.onerror = () => {
            if (this._activeAudioEl === audio) this._activeAudioEl = null;
            resolve(false);
          };
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise
              .then(() => {
                if (!started && seq === this._speakSeq) {
                  started = true;
                  callbacks.onStart?.(estTotalMs);
                }
              })
              .catch(() => {
                if (this._activeAudioEl === audio) this._activeAudioEl = null;
                resolve(false);
              });
          }
        } catch {
          resolve(false);
        }
      });

      if (!ok) return false;
    }

    if (seq === this._speakSeq) callbacks.onEnd?.();
    return true;
  }

  _speakWithBrowserSynthesis(cleanText, targetLang, voice, vol, rate, seq, callbacks) {
    if (typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      return false;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new window.SpeechSynthesisUtterance(cleanText);
      utter.lang = targetLang === 'vi' ? 'vi-VN' : 'en-US';
      utter.volume = vol;
      utter.rate = rate;
      if (voice) utter.voice = voice;
      const estMs = Math.max(800, Math.round(cleanText.length * 70));
      utter.onstart = () => {
        if (seq === this._speakSeq) callbacks.onStart?.(estMs);
      };
      utter.onend = () => {
        if (seq === this._speakSeq) callbacks.onEnd?.();
      };
      utter.onerror = () => {
        if (seq === this._speakSeq) callbacks.onEnd?.();
      };
      callbacks.onStart?.(estMs);
      synth.speak(utter);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Speaks translated text with natural Vietnamese (`vi-VN`) or English (`en-US`) prosody.
   *
   * Priority for Vietnamese (`targetLang === 'vi'`):
   *  1. High-naturalness native browser Neural voice (e.g. `Microsoft HoaiMy Online (Natural)`) if installed
   *  2. Same-origin `/api/tts` Neural Vietnamese MP3 decoded via Web Audio API (zero robotic SAPI5 accent + real PCM waveform)
   *  3. Direct client-side Google Neural Vietnamese TTS (`referrerPolicy="no-referrer"`, works on static GitHub Pages)
   *  4. Matching-language local `vi-VN` voice (NEVER falls back to English `Microsoft David` reading Vietnamese!)
   *
   * @param {string} text
   * @param {'vi'|'en'} [targetLang='vi']
   * @param {{
   *   volume?: number,
   *   rate?: number,
   *   onStart?: (durationMs: number) => void,
   *   onEnd?: () => void,
   *   onPcmDecoded?: (pcm: Float32Array, sampleRate: number, durationMs: number) => void
   * }} [opts]
   * @returns {boolean}
   */
  speak(text, targetLang = 'vi', opts = {}) {
    if (!VoiceBridgeSpeechController.isTtsSupported()) return false;
    const clean = decodeHtmlEntities(String(text ?? '')).replace(/\s+/g, ' ').trim();
    if (!clean) return false;

    const lang = targetLang === 'en' ? 'en' : 'vi';
    const vol = Math.max(0, Math.min(1, Number.isFinite(Number(opts.volume)) ? Number(opts.volume) : 0.9));
    // Slightly gentler speaking rate (0.98) for Vietnamese gives clearer 6-tone articulation
    const defaultRate = lang === 'vi' ? 0.98 : 1.0;
    const rate = Math.max(0.65, Math.min(1.45, Number.isFinite(Number(opts.rate)) ? Number(opts.rate) : defaultRate));
    const callbacks = {
      onStart: typeof opts.onStart === 'function' ? opts.onStart : null,
      onEnd: typeof opts.onEnd === 'function' ? opts.onEnd : null,
      onPcmDecoded: typeof opts.onPcmDecoded === 'function' ? opts.onPcmDecoded : null,
    };

    this.stopSpeaking();
    const seq = this._speakSeq;
    const { voice: bestVoice, score: bestScore } = this._pickBestBrowserVoice(lang);

    // If user's browser already exposes a genuine Neural/Natural voice for this language (score >= 95),
    // or for English when offline, we still prefer `/api/tts` when available for Vietnamese so real voice PCM drives VU LEDs.
    (async () => {
      // 1. Try local backend Neural TTS first (decodes real voice PCM + natural Vietnamese Neural voice)
      const playedBackend = await this._tryPlayBackendNeuralTts(clean, lang, vol, rate, seq, callbacks);
      if (playedBackend || seq !== this._speakSeq) return;

      // 2. If browser has a true Neural/Online Natural voice (e.g., Edge HoaiMy Online Natural, score >= 95), use it
      if (bestVoice && bestScore >= 95) {
        if (this._speakWithBrowserSynthesis(clean, lang, bestVoice, vol, rate, seq, callbacks)) return;
      }

      // 3. Pure client-side Neural TTS stream (works directly on GitHub Pages & Windows Chrome with 0 vi-VN SAPI voices!)
      const chunks = splitTtsNaturalChunks(clean, 175);
      const playedClientNeural = await this._tryPlayClientNeuralTtsChunks(chunks, lang, vol, rate, seq, callbacks);
      if (playedClientNeural || seq !== this._speakSeq) return;

      // 4. Offline fallback: ONLY use browser speechSynthesis if a matching-language voice exists (bestScore > 0)
      if (bestVoice && bestScore > 0) {
        this._speakWithBrowserSynthesis(clean, lang, bestVoice, vol, rate, seq, callbacks);
      } else {
        callbacks.onEnd?.();
      }
    })();

    return true;
  }

  destroy() {
    this.stopListening();
    this.stopSpeaking();
    if (this._ttsAudioCtx) {
      try {
        this._ttsAudioCtx.close?.();
      } catch {
        // Ignore
      }
      this._ttsAudioCtx = null;
    }
  }
}

/* ==========================================================================
 * 6. Real VoiceBridge 2 Mbaud Binary UART Protocol (matches fpga_link.py)
 * ========================================================================== */

export const VB_UART_BAUD = 2_000_000;
export const VB_CMD_FLUSH = 0x7F;
export const VB_CMD_LCD = 0x7E;
export const VB_CMD_STATUS = 0x7C;
export const VB_CMD_LATENCY = 0x7B;
export const VB_CREDIT_BYTE = 0x4B;

/**
 * Encodes `0x7E` + 32 printable ASCII bytes (0x20..0x7D) for `uart_rx_demux.v`.
 */
export function encodeVoiceBridgeLcdCommand(line0 = '', line1 = '') {
  const l0 = stripVietnameseAccents(line0).slice(0, 16).padEnd(16, ' ');
  const l1 = stripVietnameseAccents(line1).slice(0, 16).padEnd(16, ' ');
  const out = new Uint8Array(33);
  out[0] = VB_CMD_LCD;
  const text = l0 + l1;
  for (let i = 0; i < 32; i++) {
    const code = text.charCodeAt(i);
    out[i + 1] = (code >= 0x20 && code <= 0x7D) ? code : 0x20;
  }
  return out;
}

/**
 * Encodes `0x7C` + status byte `{dirEn2Vi, vadActive, state[2:0]}`.
 * state: 0=Idle, 1=Listening (rEC), 2=Translating (trAn), 3=Playing (PLAy), 4=Error (Err)
 */
export function encodeVoiceBridgeStatusCommand(state = 0, vadActive = false, dirEn2Vi = false) {
  const b = (Number(state) & 0x07) | (vadActive ? 0x08 : 0) | (dirEn2Vi ? 0x10 : 0);
  return new Uint8Array([VB_CMD_STATUS, b & 0x7F]);
}

/**
 * Encodes `0x7B` + sec + centiseconds for `seven_seg_ctrl.v` latency display.
 */
export function encodeVoiceBridgeLatencyCommand(seconds = 0) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s <= 0) {
    return new Uint8Array([VB_CMD_LATENCY, 0, 0]);
  }
  const totalCs = Math.min(Math.round(s * 100), 9999);
  const sec = Math.min(Math.floor(totalCs / 100), 99);
  const csec = totalCs % 100;
  return new Uint8Array([VB_CMD_LATENCY, sec & 0x7F, csec & 0x7F]);
}

/**
 * Encodes `0x7F 0x7F` audio FIFO flush command.
 */
export function encodeVoiceBridgeFlushCommand() {
  return new Uint8Array([VB_CMD_FLUSH, VB_CMD_FLUSH]);
}

/**
 * Packs normalized Float32 PCM samples (-1..+1) into self-syncing 3-byte UART frames
 * `[1 s20..s14] [0 s13..s7] [0 s6..s0]` matching `fpga_link.py:pack_audio_samples`.
 */
export function encodeVoiceBridgeAudioFrames(floatSamples, volume = 0.45) {
  if (!floatSamples || !floatSamples.length) return new Uint8Array(0);
  const vol = Math.max(0, Math.min(1, Number(volume) || 0.45));
  const out = new Uint8Array(floatSamples.length * 3);
  for (let i = 0; i < floatSamples.length; i++) {
    const raw = Math.round(floatSamples[i] * 32767 * vol);
    const s16 = Math.max(-32768, Math.min(32767, raw));
    const v = (s16 << 5) & 0x1FFFFF;
    const base = i * 3;
    out[base] = 0x80 | ((v >>> 14) & 0x7F);
    out[base + 1] = (v >>> 7) & 0x7F;
    out[base + 2] = v & 0x7F;
  }
  return out;
}

/**
 * Stateful parser for FPGA -> Host 2 Mbaud UART stream (`audio_uart_streamer.v`).
 */
export class VoiceBridgeUartRxParser {
  constructor() {
    this.reset();
  }

  reset() {
    this.st = 0;
    this.b0 = 0;
    this.b1 = 0;
    this.credits = 0;
    this.telemetry = {
      btnU: false,
      btnD: false,
      btnL: false,
      btnR: false,
      sw1Vad: false,
      sw2En2Vi: false,
      lcdOk: false,
      lcdAddr3f: false,
      sw3Nr: true,
      micOverflow: false,
    };
  }

  feed(bytes) {
    let creditsAdded = 0;
    let micSamples = 0;
    let telemetryChanged = false;
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i] & 0xFF;
      if (b & 0x80) {
        this.b0 = b & 0x7F;
        this.st = 1;
      } else if (this.st === 1) {
        this.b1 = b;
        this.st = 2;
      } else if (this.st === 2) {
        micSamples++;
        this.st = 0;
      } else if (b === VB_CREDIT_BYTE) {
        creditsAdded++;
        this.credits++;
      } else if ((b & 0xC0) === 0x00) {
        const v = b & 0x3F;
        this.telemetry.btnU = Boolean(v & 0x01);
        this.telemetry.btnD = Boolean(v & 0x02);
        this.telemetry.btnL = Boolean(v & 0x04);
        this.telemetry.btnR = Boolean(v & 0x08);
        this.telemetry.sw1Vad = Boolean(v & 0x10);
        this.telemetry.sw2En2Vi = Boolean(v & 0x20);
        telemetryChanged = true;
      } else if ((b & 0xF0) === 0x60) {
        const v = b & 0x0F;
        this.telemetry.lcdOk = Boolean(v & 0x01);
        this.telemetry.lcdAddr3f = Boolean(v & 0x02);
        this.telemetry.sw3Nr = Boolean(v & 0x04);
        this.telemetry.micOverflow = Boolean(v & 0x08);
        telemetryChanged = true;
      }
    }
    return { creditsAdded, micSamples, telemetryChanged, telemetry: { ...this.telemetry } };
  }
}
