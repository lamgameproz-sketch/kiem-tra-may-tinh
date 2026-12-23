// Tiện ích hiển thị terminal: màu ANSI, cắt/wrap chữ, định dạng độ rộng.
// Không phụ thuộc thư viện ngoài để gói cài đặt nhanh và nhẹ.

const ANSI_RE = /\x1B(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1B\\))/g;

let colorEnabled = Boolean(process.stdout && process.stdout.isTTY)
  && !process.env.NO_COLOR
  && process.env.TERM !== 'dumb';

export function setColorEnabled(value) {
  colorEnabled = Boolean(value);
}

export function colorsEnabled() {
  return colorEnabled;
}

export function stripAnsi(text) {
  return String(text ?? '').replace(ANSI_RE, '');
}

export function paint(text, ...codes) {
  const s = String(text ?? '');
  if (!colorEnabled || codes.length === 0) return s;
  return `\x1b[${codes.join(';')}m${s}\x1b[0m`;
}

export const c = {
  bold: (s) => paint(s, 1),
  dim: (s) => paint(s, 2),
  red: (s) => paint(s, 31),
  green: (s) => paint(s, 32),
  yellow: (s) => paint(s, 33),
  blue: (s) => paint(s, 34),
  magenta: (s) => paint(s, 35),
  cyan: (s) => paint(s, 36),
  white: (s) => paint(s, 37),
  gray: (s) => paint(s, 90),
  brightRed: (s) => paint(s, 91),
  brightGreen: (s) => paint(s, 92),
  brightYellow: (s) => paint(s, 93),
  brightBlue: (s) => paint(s, 94),
  brightMagenta: (s) => paint(s, 95),
  brightCyan: (s) => paint(s, 96),
  boldRed: (s) => paint(s, 1, 31),
  boldGreen: (s) => paint(s, 1, 32),
  boldYellow: (s) => paint(s, 1, 33),
  boldCyan: (s) => paint(s, 1, 36),
  boldWhite: (s) => paint(s, 1, 37),
  boldGray: (s) => paint(s, 1, 90),
  bgGreenBlack: (s) => paint(s, 30, 42),
  bgCyanBlack: (s) => paint(s, 30, 46),
  bgRedWhite: (s) => paint(s, 1, 37, 41),
  bgYellowBlack: (s) => paint(s, 30, 43),
  bgGrayBlack: (s) => paint(s, 30, 47),
};

function isWideCodePoint(cp) {
  return (cp >= 0x1100 && cp <= 0x115f)
    || (cp >= 0x2e80 && cp <= 0xa4cf)
    || (cp >= 0xac00 && cp <= 0xd7a3)
    || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0xfe30 && cp <= 0xfe4f)
    || (cp >= 0xff00 && cp <= 0xff60)
    || (cp >= 0xffe0 && cp <= 0xffe6)
    || (cp >= 0x1f300 && cp <= 0x1faff);
}

/** Độ rộng hiển thị (bỏ mã màu, tính ký tự rộng/emoji là 2, dấu tổ hợp là 0). */
export function visibleLength(text) {
  const plain = stripAnsi(text).normalize('NFC');
  let width = 0;
  for (const ch of plain) {
    if (/\p{Mark}/u.test(ch)) continue;
    const cp = ch.codePointAt(0);
    width += isWideCodePoint(cp) ? 2 : 1;
  }
  return width;
}

/** Cắt chuỗi thuần (không ANSI) theo độ rộng hiển thị, thêm dấu … nếu quá dài. */
export function truncate(text, maxWidth) {
  const plain = stripAnsi(text).normalize('NFC');
  if (maxWidth <= 0) return '';
  if (visibleLength(plain) <= maxWidth) return plain;
  if (maxWidth === 1) return '…';
  let out = '';
  let width = 0;
  for (const ch of plain) {
    const w = /\p{Mark}/u.test(ch) ? 0 : (isWideCodePoint(ch.codePointAt(0)) ? 2 : 1);
    if (width + w > maxWidth - 1) break;
    out += ch;
    width += w;
  }
  return `${out.trimEnd()}…`;
}

export function padEnd(text, width) {
  const s = String(text ?? '');
  const diff = width - visibleLength(s);
  return diff > 0 ? s + ' '.repeat(diff) : s;
}

export function padStart(text, width) {
  const s = String(text ?? '');
  const diff = width - visibleLength(s);
  return diff > 0 ? ' '.repeat(diff) + s : s;
}

/** Canh trái + phải trên cùng một dòng (chấp nhận chuỗi có màu). */
export function alignSides(left, right, width) {
  const gap = Math.max(1, width - visibleLength(left) - visibleLength(right));
  return `${left}${' '.repeat(gap)}${right}`;
}

/** Gộp khoảng trắng và wrap văn bản thuần thành các dòng tối đa `width` ký tự. */
export function wrapText(text, width, { maxLines = Infinity } = {}) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const maxWidth = Math.max(8, Math.floor(width));
  const lines = [];
  let current = '';
  const pushCurrent = () => {
    if (current) {
      lines.push(current);
      current = '';
    }
  };
  for (const rawWord of clean.split(' ')) {
    let word = rawWord;
    // Từ quá dài (URL, đường dẫn) thì cắt thành nhiều mảnh.
    while (visibleLength(word) > maxWidth) {
      pushCurrent();
      let piece = '';
      let w = 0;
      for (const ch of word) {
        const cw = isWideCodePoint(ch.codePointAt(0)) ? 2 : 1;
        if (w + cw > maxWidth) break;
        piece += ch;
        w += cw;
      }
      if (!piece) piece = word.slice(0, maxWidth);
      lines.push(piece);
      word = word.slice(piece.length);
      if (lines.length >= maxLines) return lines;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (visibleLength(candidate) <= maxWidth) {
      current = candidate;
    } else {
      pushCurrent();
      current = word;
    }
    if (lines.length >= maxLines) break;
  }
  if (lines.length < maxLines) pushCurrent();
  return lines.slice(0, maxLines);
}

export function indentLines(lines, prefix = '  ') {
  return lines.map((line) => (line ? `${prefix}${line}` : ''));
}

export function badge(text, tone = 'info') {
  const label = ` ${text} `;
  switch (tone) {
    case 'ok': return c.bgGreenBlack(c.bold(label));
    case 'warn': return c.bgYellowBlack(c.bold(label));
    case 'danger': return c.bgRedWhite(label);
    case 'muted': return c.bgGrayBlack(label);
    case 'accent': return c.bgCyanBlack(c.bold(label));
    default: return c.boldCyan(label);
  }
}

export function horizontalRule(width, ch = '─') {
  return c.gray(ch.repeat(Math.max(10, Math.min(width, 120))));
}

export function clearScreen() {
  process.stdout.write('\x1b[2J\x1b[H');
}

export function enterFullScreen() {
  // Màn hình thay thế (alternate screen) + ẩn con trỏ.
  process.stdout.write('\x1b[?1049h\x1b[?25l\x1b[2J\x1b[H');
}

export function leaveFullScreen() {
  process.stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l');
}

export function hideCursor() {
  process.stdout.write('\x1b[?25l');
}

export function showCursor() {
  process.stdout.write('\x1b[?25h');
}

/** Vẽ khung hình từ mảng dòng, không nhấp nháy toàn màn hình. */
export function drawFrame(lines) {
  process.stdout.write(`\x1b[H${lines.map((line) => `${line}\x1b[K`).join('\r\n')}\x1b[J`);
}

export function terminalSize(stream = process.stdout) {
  const cols = stream && stream.columns ? stream.columns : 80;
  const rows = stream && stream.rows ? stream.rows : 24;
  return {
    cols: Math.max(20, Number(cols) || 80),
    rows: Math.max(8, Number(rows) || 24),
  };
}
