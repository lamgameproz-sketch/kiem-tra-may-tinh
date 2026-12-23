// Menu chính tương tác: mũi tên / J K / số / Enter / Q.

import readline from 'node:readline';
import os from 'node:os';
import {
  c,
  drawFrame,
  terminalSize,
  truncate,
  wrapText,
} from './ui.js';
import { VERSION } from './version.js';

export const MENU_ITEMS = [
  {
    id: 'system',
    key: '1',
    title: 'Tổng quan hệ thống',
    desc: 'CPU, RAM, bo mạch chủ, hệ điều hành, ổ đĩa và thời gian bật máy.',
  },
  {
    id: 'keyboard',
    key: '2',
    title: 'Kiểm tra bàn phím',
    desc: 'Test phím thường và phím gaming (tự nhận diện bàn phím đang kết nối).',
  },
  {
    id: 'security',
    key: '3',
    title: 'Kiểm tra virus & bảo mật',
    desc: 'Windows Defender, lịch sử phát hiện, mục khởi động, file hosts, tường lửa.',
  },
  {
    id: 'logs',
    key: '4',
    title: 'Kiểm tra log máy tính',
    desc: 'Sự kiện Nghiêm trọng / Lỗi / Cảnh báo trong System & Application (7 ngày).',
  },
  {
    id: 'hardware',
    key: '5',
    title: 'Phần cứng, ổ đĩa & pin',
    desc: 'Sức khỏe ổ đĩa (SMART), dung lượng, thanh RAM, pin và tải CPU.',
  },
  {
    id: 'network',
    key: '6',
    title: 'Mạng & kết nối Internet',
    desc: 'IP, gateway, DNS, ping, TCP và chẩn đoán mất mạng.',
  },
  {
    id: 'report',
    key: '7',
    title: 'Xuất báo cáo tổng hợp',
    desc: 'Chạy tất cả mục kiểm tra và lưu báo cáo .txt (kèm xem trên màn hình).',
  },
  {
    id: 'background',
    key: '8',
    title: 'Chạy nền & tự khởi động',
    desc: 'Theo dõi máy ẩn trong nền, tự khởi động cùng Windows, xem trạng thái và bật/tắt.',
  },
  {
    id: 'about',
    key: '9',
    title: 'Hướng dẫn & thông tin',
    desc: 'Cách dùng, phím tắt và giới hạn của công cụ.',
  },
];

const TOUCH_MENU_ITEM = {
  id: 'touch',
  title: 'Kiểm tra màn hình cảm ứng',
  desc: 'Chạm 9 điểm cảm ứng — chỉ phản ứng với ngón tay, chuột không có tác dụng.',
};

/**
 * Danh sách mục menu cho một phiên làm việc.
 * Mục "Kiểm tra màn hình cảm ứng" chỉ được chèn vào khi phát hiện màn hình cảm ứng;
 * máy không có màn hình cảm ứng sẽ không thấy mục này.
 */
export function buildMenuItems({ touchscreen = null } = {}) {
  const base = MENU_ITEMS.slice();
  const items = touchscreen && touchscreen.detected
    ? [...base.slice(0, 2), { ...TOUCH_MENU_ITEM }, ...base.slice(2)]
    : base;
  return items.map((item, index) => ({ ...item, key: String(index + 1) }));
}

/**
 * Đổi phím số người dùng bấm thành chỉ số mục menu.
 * 1–9 chọn mục tương ứng; 0 chọn mục thứ 10 (khi menu có đủ 10 mục).
 * @returns {number|null}
 */
export function quickSelectIndex(name, sequence, count = 0) {
  const keyName = String(name || '').toLowerCase();
  const seq = typeof sequence === 'string' ? sequence : '';
  let digit = null;
  if (/^[0-9]$/.test(keyName)) digit = keyName;
  else if (/^[0-9]$/.test(seq)) digit = seq;
  if (digit === null) return null;
  const index = digit === '0' ? 9 : Number(digit) - 1;
  return index >= 0 && index < count ? index : null;
}

export function platformLabel(platform = process.platform) {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform;
}

/** Di chuyển lựa chọn (vòng tròn) và cuộn danh sách nếu cần. Hàm thuần. */
export function moveSelection(state, action, { count, visibleCount = count } = {}) {
  if (!count) return { index: 0, scroll: 0 };
  const visible = Math.max(1, Math.min(visibleCount || count, count));
  const current = Math.max(0, Math.min(count - 1, Number.isInteger(state.index) ? state.index : 0));
  let index = current;
  switch (action) {
    case 'up': index = (current - 1 + count) % count; break;
    case 'down': index = (current + 1) % count; break;
    case 'home': index = 0; break;
    case 'end': index = count - 1; break;
    case 'pageup': index = (current - visible + count) % count; break;
    case 'pagedown': index = (current + visible) % count; break;
    default: break;
  }
  let scroll = Number.isInteger(state.scroll) ? state.scroll : 0;
  const maxScroll = Math.max(0, count - visible);
  scroll = Math.max(0, Math.min(maxScroll, scroll));
  if (index < scroll) scroll = index;
  if (index >= scroll + visible) scroll = index - visible + 1;
  scroll = Math.max(0, Math.min(maxScroll, scroll));
  return { index, scroll };
}

function centerText(text, width) {
  const len = [...text].length;
  const pad = Math.max(0, width - len);
  const left = Math.floor(pad / 2);
  return `${' '.repeat(left)}${text}${' '.repeat(pad - left)}`;
}

function bannerLines(contentWidth) {
  const boxWidth = Math.max(40, Math.min(contentWidth, 72));
  const inner = boxWidth - 2;
  const titleText = 'KIỂM TRA MÁY TÍNH';
  const suffix = `  ·  kiem-tra v${VERSION}`;
  const useSuffix = inner >= titleText.length + suffix.length + 2;
  const titleLen = titleText.length + (useSuffix ? suffix.length : 0);
  const subtitlePlain = truncate('Chẩn đoán nhanh  ·  An toàn  ·  Hoạt động cục bộ', Math.max(8, inner - 2));
  const top = c.cyan(`╭${'─'.repeat(inner)}╮`);
  const bottom = c.cyan(`╰${'─'.repeat(inner)}╯`);

  const titlePad = Math.max(0, inner - titleLen);
  const titleLeft = Math.floor(titlePad / 2);
  const titleStyled = useSuffix
    ? `${c.boldWhite(titleText)}${c.gray(suffix)}`
    : c.boldWhite(titleText);
  const titleLine = `${c.cyan('│')}${' '.repeat(titleLeft)}${titleStyled}${' '.repeat(titlePad - titleLeft)}${c.cyan('│')}`;
  const subLine = `${c.cyan('│')}${c.gray(centerText(subtitlePlain, inner))}${c.cyan('│')}`;
  return [top, titleLine, subLine, bottom];
}

/**
 * Dựng các dòng của menu (chưa tính lề trái 2 cột của khung hình).
 */
export function buildMenuLines({ state, items = MENU_ITEMS, width = 76, rows = 24, meta = {} }) {
  const contentWidth = Math.max(40, width);
  const selected = items[state.index] || items[0];
  const descPrefix = '▸ ';
  const descMaxWidth = Math.max(20, contentWidth - 4);
  const descLines = wrapText(selected ? selected.desc : '', descMaxWidth, { maxLines: 2 });

  const fixed = 4 + 1 + 1 + 1 + descLines.length + 1;
  const visibleCount = Math.max(2, Math.min(items.length, Math.max(2, rows - fixed)));
  const localState = moveSelection(state, 'noop', { count: items.length, visibleCount });
  const { index, scroll } = localState;
  const visibleItems = items.slice(scroll, scroll + visibleCount);

  const lines = [];
  lines.push(...bannerLines(contentWidth));

  const hostname = meta.hostname || os.hostname();
  const username = meta.user || '';
  const osLabel = meta.platformLabel || platformLabel();
  const context = `Máy: ${hostname}${username ? `  ·  Người dùng: ${username}` : ''}  ·  ${osLabel}`;
  lines.push(c.gray(` ${truncate(context, contentWidth - 1)}`));
  lines.push('');

  visibleItems.forEach((item, offset) => {
    const realIndex = scroll + offset;
    const isSelected = realIndex === index;
    if (isSelected) {
      const line = `${c.boldCyan('❯')} ${c.boldCyan(`${item.key}.`)} ${c.bold(item.title)}`;
      lines.push(line);
    } else {
      lines.push(`  ${c.gray(`${item.key}.`)} ${item.title}`);
    }
  });

  if (items.length > visibleCount) {
    const from = scroll + 1;
    const to = Math.min(items.length, scroll + visibleCount);
    lines.push(c.gray(`  (${from}–${to}/${items.length} — dùng ↑/↓ để xem thêm)`));
  } else {
    lines.push('');
  }

  // Mô tả mục đang chọn
  descLines.forEach((part, idx) => {
    lines.push(c.gray(` ${idx === 0 ? descPrefix : '  '}${part}`));
  });

  const controls = `↑↓ hoặc J/K: di chuyển  ·  Enter: chọn  ·  1-${items.length}: chọn nhanh  ·  Q: thoát`;
  lines.push(c.gray(` ${truncate(controls, contentWidth - 1)}`));
  return lines;
}

/**
 * Chạy menu chính cho tới khi người dùng chọn một mục hoặc thoát.
 * @returns {Promise<{id:string, index:number}>}
 */
export function runMenu({ initialIndex = 0, meta = {}, items = MENU_ITEMS } = {}) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    if (!stdin.isTTY) {
      reject(new Error('Cần chạy trong terminal tương tác (TTY) để dùng menu.'));
      return;
    }

    readline.emitKeypressEvents(stdin);
    const wasRaw = Boolean(stdin.isRaw);
    stdin.setRawMode(true);
    stdin.resume();

    let state = { index: Math.max(0, Math.min(items.length - 1, initialIndex)), scroll: 0 };
    let finished = false;
    let resizeTimer = null;

    const sizeInfo = () => {
      const size = terminalSize(stdout);
      return { width: Math.max(40, size.cols - 4), rows: size.rows };
    };

    const currentVisibleCount = (width, rows) => {
      const selected = items[state.index] || items[0];
      const descLines = wrapText(selected.desc, Math.max(20, width - 4), { maxLines: 2 });
      const fixed = 4 + 1 + 1 + 1 + descLines.length + 1;
      return Math.max(2, Math.min(items.length, Math.max(2, rows - fixed)));
    };

    const render = () => {
      if (finished) return;
      const { width, rows } = sizeInfo();
      const visibleCount = currentVisibleCount(width, rows);
      state = moveSelection(state, 'noop', { count: items.length, visibleCount });
      const lines = buildMenuLines({ state, items, width, rows, meta });
      drawFrame(lines.map((line) => `  ${line}`));
    };

    const cleanup = () => {
      finished = true;
      if (resizeTimer) clearTimeout(resizeTimer);
      stdin.off('keypress', onKeypress);
      stdout.off('resize', onResize);
      try { stdin.setRawMode(wasRaw); } catch { /* bỏ qua */ }
      if (typeof stdin.pause === 'function') stdin.pause();
    };

    const finish = (index) => {
      if (finished) return;
      const id = index === null ? 'quit' : items[index].id;
      cleanup();
      resolve({ id, index: index === null ? state.index : index });
    };

    const onResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resizeTimer = null;
        render();
      }, 60);
    };

    const onKeypress = (sequence, key = {}) => {
      if (finished) return;
      const { width, rows } = sizeInfo();
      const visibleCount = currentVisibleCount(width, rows);

      if (key.ctrl && (key.name === 'c' || key.name === 'C')) {
        finish(null);
        return;
      }
      const name = String(key.name || '').toLowerCase();

      if (name === 'q' || name === 'escape') {
        finish(null);
        return;
      }
      if (name === 'return' || name === 'enter') {
        finish(state.index);
        return;
      }
      if (name === 'up' || name === 'k') {
        state = moveSelection(state, 'up', { count: items.length, visibleCount });
        render();
        return;
      }
      if (name === 'down' || name === 'j') {
        state = moveSelection(state, 'down', { count: items.length, visibleCount });
        render();
        return;
      }
      if (name === 'home') {
        state = moveSelection(state, 'home', { count: items.length, visibleCount });
        render();
        return;
      }
      if (name === 'end') {
        state = moveSelection(state, 'end', { count: items.length, visibleCount });
        render();
        return;
      }
      if (name === 'pageup') {
        state = moveSelection(state, 'pageup', { count: items.length, visibleCount });
        render();
        return;
      }
      if (name === 'pagedown') {
        state = moveSelection(state, 'pagedown', { count: items.length, visibleCount });
        render();
        return;
      }

      // Chọn nhanh bằng số 1..9 (và 0 cho mục thứ 10)
      const seq = typeof sequence === 'string' ? sequence : '';
      const quickIndex = quickSelectIndex(name, seq, items.length);
      if (quickIndex !== null) finish(quickIndex);
    };

    stdin.on('keypress', onKeypress);
    stdout.on('resize', onResize);
    render();
  });
}
