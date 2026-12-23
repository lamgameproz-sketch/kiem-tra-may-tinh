// Trình xem nội dung có cuộn (pager) và màn hình chờ (spinner) cho giao diện terminal.

import readline from 'node:readline';
import {
  c,
  drawFrame,
  terminalSize,
  alignSides,
  truncate,
  visibleLength,
} from './ui.js';
import { formatNumber } from './util.js';

/** Hiển thị màn hình chờ trong lúc chạy tác vụ bất đồng bộ. */
export async function runWithSpinner(task, { title = '', message = 'Đang xử lý', hint = 'Vui lòng chờ trong giây lát…' } = {}) {
  let frame = 0;
  const draw = () => {
    const dots = '.'.repeat((frame % 4) + 1).padEnd(4, ' ');
    const lines = [c.boldCyan(title), '', c.cyan(`${message}${dots}`), '', c.gray(hint)];
    drawFrame(lines.map((line) => `  ${line}`));
    frame += 1;
  };
  draw();
  const timer = setInterval(draw, 170);
  try {
    return await task();
  } finally {
    clearInterval(timer);
  }
}

/**
 * Chạy trình xem có cuộn.
 * @param {object} options
 * @param {(width:number)=>string[]} options.getLines
 * @param {string|((state:object)=>string)} [options.footer]
 * @param {(key:object, ctx:object)=>string|void} [options.onKey] Trả 'exit' để thoát, hoặc chuỗi lý do khác (vd 'scan') để thoát kèm lý do.
 * @returns {Promise<string>} lý do thoát ('exit' hoặc giá trị onKey trả về)
 */
/**
 * Các phím mặc định để đóng trình xem và quay lại menu.
 * Backspace (phím xoá chữ) cũng được tính như Esc/Enter.
 */
export function isPagerBackKey(key = {}, sequence = '') {
  const name = String((key && key.name) || '').toLowerCase();
  return (
    name === 'escape' ||
    name === 'return' ||
    name === 'enter' ||
    name === 'q' ||
    name === 'backspace' ||
    sequence === '\x7f' ||
    sequence === '\b'
  );
}

export function runPager({ getLines, footer = '↑/↓ Cuộn  ·  PgUp/PgDn  ·  Home/End  ·  Enter/Esc/Backspace Quay lại', onKey = null }) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;

    if (!stdin.isTTY) {
      reject(new Error('Cần chạy trong terminal tương tác (TTY) để xem nội dung cuộn.'));
      return;
    }

    readline.emitKeypressEvents(stdin);
    const wasRaw = Boolean(stdin.isRaw);
    try {
      stdin.setRawMode(true);
    } catch (error) {
      reject(error);
      return;
    }
    stdin.resume();

    let scroll = 0;
    let finished = false;
    let resizeTimer = null;

    const state = () => {
      const size = terminalSize(stdout);
      const contentWidth = Math.max(40, size.cols - 4);
      const visibleRows = Math.max(4, size.rows - 1);
      return { size, contentWidth, visibleRows };
    };

    const render = () => {
      if (finished) return;
      const { contentWidth, visibleRows } = state();
      let lines;
      try {
        lines = getLines(contentWidth);
      } catch (error) {
        lines = [c.red(`Không dựng được nội dung: ${error.message || error}`)];
      }
      if (!Array.isArray(lines)) lines = [String(lines ?? '')];
      if (!lines.length) lines = [c.gray('Không có nội dung.')];

      const maxScroll = Math.max(0, lines.length - visibleRows);
      if (scroll > maxScroll) scroll = maxScroll;
      if (scroll < 0) scroll = 0;

      const visible = lines.slice(scroll, scroll + visibleRows);
      const footerText = typeof footer === 'function' ? footer({ scroll, maxScroll, visibleRows, total: lines.length }) : footer;
      const controls = c.gray(footerText || 'Enter/Esc/Backspace Quay lại');
      let footerLine;
      if (lines.length > visibleRows) {
        const info = c.gray(`Dòng ${formatNumber(scroll + 1, 0)}–${formatNumber(Math.min(lines.length, scroll + visible.length), 0)}/${formatNumber(lines.length, 0)}`);
        const controlsRoom = Math.max(10, contentWidth - visibleLength(info) - 3);
        const controlsCut = truncate(footerText || '', controlsRoom);
        footerLine = alignSides(info, c.gray(controlsCut), contentWidth);
        if (visibleLength(info) + visibleLength(controlsCut) + 3 > contentWidth) {
          // Không đủ chỗ cho cả hai: ưu tiên hướng dẫn.
          footerLine = truncate(footerText || '', contentWidth);
        }
      } else {
        footerLine = controls;
      }

      const frame = visible.map((line) => `  ${line}`);
      frame.push(`  ${footerLine}`);
      drawFrame(frame);
    };

    const cleanup = () => {
      finished = true;
      if (resizeTimer) clearTimeout(resizeTimer);
      stdin.off('keypress', onKeypress);
      stdout.off('resize', onResize);
      try { stdin.setRawMode(wasRaw); } catch { /* bỏ qua */ }
      if (typeof stdin.pause === 'function') stdin.pause();
    };

    const finish = (reason) => {
      if (finished) return;
      cleanup();
      resolve(reason);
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
      if (key.ctrl && (key.name === 'c' || key.name === 'C')) {
        finish('exit');
        return;
      }

      if (typeof onKey === 'function') {
        let action;
        try {
          action = onKey(key, { render, getState: state });
        } catch (error) {
          // Bỏ qua lỗi xử lý phím để không kẹt màn hình.
          action = undefined;
        }
        if (action === 'handled') return;
        if (typeof action === 'string') {
          finish(action);
          return;
        }
      }

      const { visibleRows } = state();
      const name = String(key.name || '').toLowerCase();
      const page = Math.max(1, visibleRows - 2);
      const isShiftG = name === 'g' && (key.shift || sequence === 'G');

      if (isPagerBackKey(key, sequence)) {
        finish('exit');
        return;
      }
      if (name === 'up' || name === 'k') {
        scroll -= 1;
      } else if (name === 'down' || name === 'j') {
        scroll += 1;
      } else if (name === 'pageup' || name === 'b') {
        scroll -= page;
      } else if (name === 'pagedown' || name === ' ' || name === 'f') {
        scroll += page;
      } else if (name === 'home' || (name === 'g' && !isShiftG)) {
        scroll = 0;
      } else if (name === 'end' || isShiftG) {
        scroll = Number.MAX_SAFE_INTEGER;
      } else {
        return;
      }
      render();
    };

    stdin.on('keypress', onKeypress);
    stdout.on('resize', onResize);
    render();
  });
}
