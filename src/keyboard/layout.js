// Bố cục bàn phím, ánh xạ mã phím (scan code/VK) và dựng màn hình kiểm tra bàn phím.
// Phần lớn logic ở đây là hàm thuần để dễ kiểm thử.

import {
  c,
  badge,
  padEnd,
  truncate,
  visibleLength,
  wrapText,
} from '../ui.js';

/** @typedef {{ id: string, label: string, w: number }} KeyDef */

/** @returns {KeyDef} */
function k(id, label, w = 2) {
  return { id, label, w };
}

/** Các hàng của khu vực chính (bố cục tiêu chuẩn + phím Fn). */
export const MAIN_ROWS = [
  [
    k('esc', 'Esc', 3),
    k('f1', 'F1'), k('f2', 'F2'), k('f3', 'F3'), k('f4', 'F4'),
    k('f5', 'F5'), k('f6', 'F6'), k('f7', 'F7'), k('f8', 'F8'),
    k('f9', 'F9'), k('f10', 'F10'), k('f11', 'F11'), k('f12', 'F12'),
  ],
  [
    k('1', '1'), k('2', '2'), k('3', '3'), k('4', '4'), k('5', '5'),
    k('6', '6'), k('7', '7'), k('8', '8'), k('9', '9'), k('0', '0'),
    k('minus', '-'), k('equal', '='), k('bksp', 'Bksp', 4),
  ],
  [
    k('tab', 'Tab', 3),
    k('q', 'Q'), k('w', 'W'), k('e', 'E'), k('r', 'R'), k('t', 'T'),
    k('y', 'Y'), k('u', 'U'), k('i', 'I'), k('o', 'O'), k('p', 'P'),
    k('lbracket', '['), k('rbracket', ']'), k('backslash', '\\'),
  ],
  [
    k('caps', 'Caps', 4),
    k('a', 'A'), k('s', 'S'), k('d', 'D'), k('f', 'F'), k('g', 'G'),
    k('h', 'H'), k('j', 'J'), k('k', 'K'), k('l', 'L'),
    k('semicolon', ';'), k('quote', "'"), k('enter', 'Enter', 5),
  ],
  [
    k('lshift', 'Shift', 5),
    k('z', 'Z'), k('x', 'X'), k('c', 'C'), k('v', 'V'), k('b', 'B'),
    k('n', 'N'), k('m', 'M'), k('comma', ','), k('period', '.'),
    k('slash', '/'), k('rshift', 'Shift', 5),
  ],
  [
    k('lctrl', 'Ctrl', 4), k('x:fn', 'Fn', 2), k('lwin', 'Win', 3),
    k('lalt', 'Alt', 3), k('space', 'Space', 10), k('ralt', 'Alt', 3),
    k('rwin', 'Win', 3), k('x:fn', 'Fn', 2), k('menu', 'Menu', 4),
    k('rctrl', 'Ctrl', 4),
  ],
];

/** Khu vực điều hướng (trái) + numpad (phải), mỗi khối rộng 23 cột. */
export const EXT_ROWS = [
  {
    nav: [k('prtsc', 'PrtSc', 5), k('scrlk', 'ScrLk', 5), k('pause', 'Pause', 5)],
    pad: [k('numlock', 'Num', 3), k('numdiv', '/', 3), k('nummul', '*', 3), k('numsub', '-', 3)],
  },
  {
    nav: [k('ins', 'Ins', 5), k('home', 'Home', 5), k('pgup', 'PgUp', 5)],
    pad: [k('num7', '7', 3), k('num8', '8', 3), k('num9', '9', 3), k('numadd', '+', 3)],
  },
  {
    nav: [k('del', 'Del', 5), k('end', 'End', 5), k('pgdn', 'PgDn', 5)],
    pad: [k('num4', '4', 3), k('num5', '5', 3), k('num6', '6', 3)],
  },
  {
    nav: [k('left', '←', 3), k('up', '↑', 3), k('down', '↓', 3), k('right', '→', 3)],
    pad: [k('num1', '1', 3), k('num2', '2', 3), k('num3', '3', 3), k('numenter', 'Ent', 3)],
  },
  {
    nav: [],
    pad: [k('num0', '0', 3), k('numdot', '.', 3)],
  },
];

const NAV_COL_WIDTH = 23;
const COL_GAP = '   ';

/**
 * Phím bổ sung chỉ hiển thị khi phát hiện bàn phím gaming.
 * id bắt đầu bằng "x:" = phím đặc biệt của hãng, không tính vào tiến độ.
 * Các phím media còn lại có thể bắt bằng VK chuẩn trên Windows.
 */
export const GAMING_VENDOR_ROW = [
  k('x:g1', 'G1'), k('x:g2', 'G2'), k('x:g3', 'G3'),
  k('x:g4', 'G4'), k('x:g5', 'G5'), k('x:g6', 'G6'),
  k('x:game', 'Game', 4), k('x:winlock', 'WinLk', 5),
  k('x:profile', 'Prof', 4), k('x:rgb', 'RGB', 3), k('x:power', 'Power', 5),
];

export const GAMING_MEDIA_ROW = [
  k('prev', 'Prev', 4), k('play', 'Play', 4), k('next', 'Next', 4), k('stop', 'Stop', 4),
  k('mute', 'Mute', 4), k('voldown', 'Vol-', 4), k('volup', 'Vol+', 4),
  k('calc', 'Calc', 4), k('mail', 'Mail', 4), k('web', 'Web', 4),
];

function allKeys() {
  const keys = [];
  for (const row of MAIN_ROWS) keys.push(...row);
  for (const row of EXT_ROWS) {
    keys.push(...row.nav, ...row.pad);
  }
  keys.push(...GAMING_VENDOR_ROW, ...GAMING_MEDIA_ROW);
  return keys;
}

const ALL_KEYS = allKeys();
const LABEL_BY_ID = new Map();
for (const key of ALL_KEYS) {
  if (!LABEL_BY_ID.has(key.id)) LABEL_BY_ID.set(key.id, key.label);
}

function uniqueTestable(keys, { excludeEsc = false } = {}) {
  const seen = new Set();
  for (const key of keys) {
    if (key.id.startsWith('x:')) continue;
    if (excludeEsc && key.id === 'esc') continue;
    seen.add(key.id);
  }
  return [...seen];
}

/** Các phím tiêu chuẩn có thể kiểm tra (không gồm Esc vì Esc dùng để thoát). */
export const STANDARD_TESTABLE_IDS = [
  ...uniqueTestable(MAIN_ROWS.flat(), { excludeEsc: true }),
  ...uniqueTestable(EXT_ROWS.flatMap((row) => [...row.nav, ...row.pad])),
];

/** Các phím media bổ sung khi có bàn phím gaming. */
export const GAMING_EXTRA_TESTABLE_IDS = uniqueTestable(GAMING_MEDIA_ROW);

export const STANDARD_KEY_COUNT = STANDARD_TESTABLE_IDS.length;
export const GAMING_EXTRA_KEY_COUNT = GAMING_EXTRA_TESTABLE_IDS.length;

export function keyLabel(id) {
  return LABEL_BY_ID.get(id) || id;
}

export function totalTestableKeys(detection) {
  return STANDARD_KEY_COUNT + (detection && detection.gaming ? GAMING_EXTRA_KEY_COUNT : 0);
}

// ---------------------------------------------------------------------------
// Ánh xạ sự kiện bàn phím Windows (low-level hook) -> id phím
// ---------------------------------------------------------------------------

const VK_SPECIAL = {
  0x1b: 'esc',
  0x13: 'pause',
  0x2c: 'prtsc',
  0x90: 'numlock',
  0x91: 'scrlk',
  0xa6: null, // Browser Back — không có trong sơ đồ
  0xad: 'mute',
  0xae: 'voldown',
  0xaf: 'volup',
  0xb0: 'next',
  0xb1: 'prev',
  0xb2: 'stop',
  0xb3: 'play',
  0xb4: 'mail',
  0xb7: 'calc',
  0xac: 'web',
};

const NON_EXT_SCAN = (() => {
  const map = {};
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  digits.forEach((d, i) => { map[0x02 + i] = d; });
  map[0x0c] = 'minus';
  map[0x0d] = 'equal';
  map[0x0e] = 'bksp';
  map[0x0f] = 'tab';
  'qwertyuiop'.split('').forEach((ch, i) => { map[0x10 + i] = ch; });
  map[0x1a] = 'lbracket';
  map[0x1b] = 'rbracket';
  map[0x1c] = 'enter';
  map[0x1d] = 'lctrl';
  'asdfghjkl'.split('').forEach((ch, i) => { map[0x1e + i] = ch; });
  map[0x27] = 'semicolon';
  map[0x28] = 'quote';
  map[0x29] = 'grave';
  map[0x2a] = 'lshift';
  map[0x2b] = 'backslash';
  'zxcvbnm'.split('').forEach((ch, i) => { map[0x2c + i] = ch; });
  map[0x33] = 'comma';
  map[0x34] = 'period';
  map[0x35] = 'slash';
  map[0x36] = 'rshift';
  map[0x37] = 'nummul';
  map[0x38] = 'lalt';
  map[0x39] = 'space';
  map[0x3a] = 'caps';
  for (let i = 0; i < 10; i += 1) map[0x3b + i] = `f${i + 1}`;
  map[0x45] = 'pause';
  map[0x46] = 'scrlk';
  map[0x47] = 'num7';
  map[0x48] = 'num8';
  map[0x49] = 'num9';
  map[0x4a] = 'numsub';
  map[0x4b] = 'num4';
  map[0x4c] = 'num5';
  map[0x4d] = 'num6';
  map[0x4e] = 'numadd';
  map[0x4f] = 'num1';
  map[0x50] = 'num2';
  map[0x51] = 'num3';
  map[0x52] = 'num0';
  map[0x53] = 'numdot';
  map[0x57] = 'f11';
  map[0x58] = 'f12';
  return map;
})();

const EXT_SCAN = {
  0x1c: 'numenter',
  0x1d: 'rctrl',
  0x35: 'numdiv',
  0x37: 'prtsc',
  0x38: 'ralt',
  0x45: 'numlock',
  0x47: 'home',
  0x48: 'up',
  0x49: 'pgup',
  0x4b: 'left',
  0x4d: 'right',
  0x4f: 'end',
  0x50: 'down',
  0x51: 'pgdn',
  0x52: 'ins',
  0x53: 'del',
  0x5b: 'lwin',
  0x5c: 'rwin',
  0x5d: 'menu',
};

/**
 * Ánh xạ sự kiện thô { vk, sc, ext } từ low-level keyboard hook.
 * Trả về id phím hoặc null.
 */
export function mapHookKey({ vk, sc, ext = 0 } = {}) {
  const v = Number(vk);
  if (Object.prototype.hasOwnProperty.call(VK_SPECIAL, v)) {
    return VK_SPECIAL[v];
  }
  const s = Number(sc);
  const extended = Boolean(Number(ext)) || s >= 0xe000;
  const base = s >= 0xe000 ? s - 0xe000 : s;
  if (extended) return EXT_SCAN[base] ?? null;
  return NON_EXT_SCAN[base] ?? null;
}

// ---------------------------------------------------------------------------
// Ánh xạ keypress của terminal (chế độ tương thích) -> id phím
// ---------------------------------------------------------------------------

const KEY_NAME_TO_ID = {
  escape: 'esc',
  backspace: 'bksp',
  tab: 'tab',
  return: 'enter',
  enter: 'enter',
  insert: 'ins',
  delete: 'del',
  home: 'home',
  end: 'end',
  pageup: 'pgup',
  pagedown: 'pgdn',
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  space: 'space',
  f1: 'f1', f2: 'f2', f3: 'f3', f4: 'f4', f5: 'f5', f6: 'f6',
  f7: 'f7', f8: 'f8', f9: 'f9', f10: 'f10', f11: 'f11', f12: 'f12',
};

const PLAIN_PUNCT = {
  '-': 'minus', '=': 'equal', '[': 'lbracket', ']': 'rbracket',
  '\\': 'backslash', ';': 'semicolon', "'": 'quote', '`': 'grave',
  ',': 'comma', '.': 'period', '/': 'slash', ' ': 'space',
};

const SHIFTED_PUNCT = {
  '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7',
  '*': '8', '(': '9', ')': '0', '_': 'minus', '+': 'equal',
  '{': 'lbracket', '}': 'rbracket', '|': 'backslash', ':': 'semicolon',
  '"': 'quote', '<': 'comma', '>': 'period', '?': 'slash', '~': 'grave',
};

function stripDiacritics(text) {
  return String(text).normalize('NFD').replace(/\p{Mark}/gu, '').normalize('NFC');
}

/**
 * Ánh xạ một sự kiện keypress của Node (chế độ raw) sang id phím.
 * Trả về { id, shift, ctrl, alt } hoặc null.
 */
export function mapKeypress(key = {}) {
  if (!key) return null;
  const name = typeof key.name === 'string' ? key.name : '';
  const lowerName = name.toLowerCase();
  const modifiers = { shift: Boolean(key.shift), ctrl: Boolean(key.ctrl), alt: Boolean(key.meta) };

  if (KEY_NAME_TO_ID[lowerName]) {
    return { id: KEY_NAME_TO_ID[lowerName], ...modifiers };
  }

  // Tổ hợp Ctrl/Alt: key.name thường là chữ cái hoặc ký tự gốc.
  if ((key.ctrl || key.meta) && /^[a-z0-9]$/i.test(name)) {
    return { id: lowerName, ...modifiers };
  }

  const seq = typeof key.sequence === 'string' ? key.sequence : '';
  if (!seq) return null;

  if (SHIFTED_PUNCT[seq]) return { id: SHIFTED_PUNCT[seq], ...modifiers };
  if (PLAIN_PUNCT[seq]) return { id: PLAIN_PUNCT[seq], ...modifiers };

  // Chuẩn hóa chữ có dấu (nếu bộ gõ tiếng Việt can thiệp) về chữ gốc.
  const normalized = stripDiacritics(seq);
  if (normalized.length === 1) {
    const ch = normalized.toLowerCase();
    if (/[a-z0-9]/.test(ch)) return { id: ch, ...modifiers };
    if (SHIFTED_PUNCT[normalized]) return { id: SHIFTED_PUNCT[normalized], ...modifiers };
    if (PLAIN_PUNCT[normalized]) return { id: PLAIN_PUNCT[normalized], ...modifiers };
  }
  if (/^[a-z0-9]$/i.test(name)) return { id: lowerName, ...modifiers };
  return null;
}

// ---------------------------------------------------------------------------
// Dựng giao diện bàn phím
// ---------------------------------------------------------------------------

function keycapText(key) {
  const width = key.w ?? 2;
  const labelWidth = visibleLength(key.label);
  const padding = Math.max(0, width - labelWidth);
  const left = Math.floor(padding / 2);
  const right = padding - left;
  return `[${' '.repeat(left)}${key.label}${' '.repeat(right)}]`;
}

function renderKey(key, state) {
  const outer = keycapText(key);
  if (key.id.startsWith('x:')) {
    return c.yellow(outer);
  }
  if (key.id === 'esc') {
    return c.gray(outer);
  }
  if (state.pressed && state.pressed.has(key.id)) {
    return c.bgGreenBlack(c.bold(outer));
  }
  if (state.tested && state.tested.has(key.id)) {
    return c.boldGreen(outer);
  }
  return c.gray(outer);
}

function renderRow(keys, state) {
  return keys.map((key) => renderKey(key, state)).join(' ');
}

function renderExtBlock(state) {
  return EXT_ROWS.map((row) => {
    const nav = renderRow(row.nav, state);
    const pad = renderRow(row.pad, state);
    if (!row.nav.length) {
      return `${' '.repeat(NAV_COL_WIDTH + COL_GAP.length)}${pad}`.trimEnd();
    }
    return `${padEnd(nav, NAV_COL_WIDTH)}${COL_GAP}${pad}`.trimEnd();
  });
}

function statusHintFor(hookMode) {
  if (hookMode) {
    return {
      controls: 'Esc: thoát  ·  Xanh lá = đã test  ·  Nền xanh = đang nhấn  ·  Giữ terminal ở trước',
      note: 'Vàng: phím riêng của hãng (không tính tiến độ). Fn/Nguồn thường do firmware xử lý.',
    };
  }
  return {
    controls: 'Esc: thoát  ·  Xanh lá = đã test  ·  Nền xanh = đang nhấn',
    note: 'Tương thích: numpad tính theo ký tự; phím riêng của hãng có thể không nhận được.',
  };
}

/**
 * Dựng toàn bộ màn hình kiểm tra bàn phím.
 * @param {{ tested: Set<string>, pressed?: Set<string>, lastId?: string|null, unknown?: {vk:number, sc:number}|null }} state
 * @param {{ width: number, rows: number, detection?: object, hookMode?: boolean }} options
 */
export function buildKeyboardLines(state, { width = 80, rows = 24, detection = {}, hookMode = false } = {}) {
  const gaming = Boolean(detection && detection.gaming);
  const tested = state.tested instanceof Set ? state.tested : new Set(state.tested || []);
  const pressed = state.pressed instanceof Set ? state.pressed : new Set(state.pressed || []);
  const safeState = { tested, pressed };
  const contentWidth = Math.max(40, Math.min(width, 110));
  const maxLines = Math.max(8, rows - 1);

  const title = c.boldCyan('KIỂM TRA BÀN PHÍM');
  if (width < 72) {
    return [
      title,
      '',
      c.yellow('Cửa sổ terminal quá hẹp để vẽ sơ đồ bàn phím (cần ít nhất 72 cột).'),
      c.gray('Hãy phóng to cửa sổ terminal rồi thử lại.'),
      '',
      c.gray('Esc: thoát'),
    ];
  }
  if (maxLines < 15) {
    return [
      title,
      '',
      c.yellow('Cửa sổ terminal quá thấp để hiển thị sơ đồ bàn phím (cần ít nhất 17 dòng).'),
      c.gray('Hãy kéo cao cửa sổ terminal rồi thử lại.'),
      '',
      c.gray('Esc: thoát'),
    ];
  }

  const allTestable = gaming
    ? [...STANDARD_TESTABLE_IDS, ...GAMING_EXTRA_TESTABLE_IDS]
    : STANDARD_TESTABLE_IDS;
  const testedCount = allTestable.filter((id) => tested.has(id)).length;
  const total = allTestable.length;
  const percent = total ? Math.round((testedCount / total) * 100) : 0;
  const complete = testedCount >= total;

  // Dòng trạng thái nhận diện bàn phím.
  const leadBadge = gaming ? badge('GAMING', 'accent') : badge('TIÊU CHUẨN', 'muted');
  const gamingDevice = gaming && Array.isArray(detection.gamingDevices) && detection.gamingDevices[0]
    ? detection.gamingDevices[0].name
    : null;
  const standardNames = Array.isArray(detection.standardDevices)
    ? detection.standardDevices.map((d) => (typeof d === 'string' ? d : d.name)).filter(Boolean)
    : [];
  let statusText;
  if (gaming) {
    const brand = detection.brand ? `${detection.brand} · ` : '';
    statusText = `${brand}${gamingDevice || 'Bàn phím gaming'} — ${total} phím có thể kiểm tra`;
  } else {
    statusText = `Không phát hiện bàn phím gaming — chỉ hiển thị bàn phím thường (${total} phím).`;
  }
  const badgeWidth = visibleLength(stripBadge(gaming ? 'GAMING' : 'TIÊU CHUẨN'));
  const statusLine = `${leadBadge} ${truncate(statusText, Math.max(10, contentWidth - badgeWidth - 1))}`;

  const deviceLine = (!gaming && standardNames.length)
    ? c.gray(truncate(`Thiết bị: ${[...new Set(standardNames)].join(', ')}`, contentWidth))
    : null;

  const head = [title, statusLine];

  const gamingBlock = [];
  if (gaming) {
    gamingBlock.push('');
    gamingBlock.push(renderRow(GAMING_VENDOR_ROW, safeState));
    gamingBlock.push(renderRow(GAMING_MEDIA_ROW, safeState));
  }

  const mainBlock = ['', ...MAIN_ROWS.map((row) => renderRow(row, safeState))];
  const extraLines = renderExtBlock(safeState);
  const extraBlock = ['', ...extraLines];
  const extraNotice = ['', c.gray(truncate('Mở rộng cửa sổ terminal để xem nhóm phím điều hướng và numpad.', contentWidth))];

  // Dòng tiến độ.
  let progressText = `Đã test ${testedCount}/${total} phím (${percent}%)`;
  if (complete) {
    progressText += '  ✓ Hoàn tất!';
  } else if (state.lastId) {
    progressText += `  ·  Vừa bấm: ${keyLabel(state.lastId)}`;
  }
  if (state.unknown) {
    const vk = `0x${Number(state.unknown.vk || 0).toString(16).toUpperCase().padStart(2, '0')}`;
    const sc = `0x${Number(state.unknown.sc || 0).toString(16).toUpperCase().padStart(2, '0')}`;
    progressText += `  ·  Tín hiệu lạ VK ${vk}/scan ${sc}`;
  }
  progressText = truncate(progressText, contentWidth);
  const progress = complete ? c.boldGreen(progressText) : c.bold(progressText);

  const hints = statusHintFor(hookMode);
  const footerFull = ['', progress, c.gray(truncate(hints.controls, contentWidth)), c.gray(truncate(hints.note, contentWidth))];

  const compose = ({ useDevice, useExtra, footer }) => [
    ...head,
    ...(useDevice && deviceLine ? [deviceLine] : []),
    ...gamingBlock,
    ...mainBlock,
    ...(useExtra ? extraBlock : extraNotice),
    ...footer,
  ];

  let lines = compose({ useDevice: true, useExtra: true, footer: footerFull });
  if (lines.length <= maxLines) return lines;

  lines = compose({ useDevice: true, useExtra: false, footer: footerFull });
  if (lines.length <= maxLines) return lines;

  const footerShort = ['', progress, c.gray(truncate(hints.controls, contentWidth))];
  lines = compose({ useDevice: false, useExtra: false, footer: footerShort });
  if (lines.length <= maxLines) return lines;

  // Trường hợp cửa sổ rất thấp: bỏ bớt phần trạng thái, chỉ giữ tiêu đề + sơ đồ chính + tiến độ + thoát.
  const minimal = [
    title,
    ...mainBlock.slice(1),
    '',
    progress,
    c.gray('Esc: thoát'),
  ];
  if (minimal.length <= maxLines) return minimal;

  return [
    title,
    '',
    c.yellow('Cửa sổ terminal quá thấp để hiển thị đầy đủ sơ đồ bàn phím.'),
    c.gray('Hãy kéo cao cửa sổ terminal rồi thử lại.'),
    '',
    c.gray('Esc: thoát'),
  ];
}

function stripBadge(text) {
  return ` ${text} `;
}

/** Tạo thông báo lỗi/khuyến cáo khi không thể chạy kiểm tra bàn phím. */
export function buildKeyboardMessageLines(title, message, hint = 'Nhấn Esc hoặc Enter để quay lại.') {
  const lines = [c.boldCyan(title), '', ...wrapText(message, 76).map((line) => c.yellow(line)), ''];
  if (hint) lines.push(c.gray(hint));
  return lines;
}
