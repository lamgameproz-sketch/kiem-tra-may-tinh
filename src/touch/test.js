// Trang kiểm tra màn hình cảm ứng chạy cục bộ trong trình duyệt.
// Chỉ phục vụ trên 127.0.0.1, trang chỉ phản ứng với con trỏ cảm ứng (pointerType === 'touch'),
// bỏ qua hoàn toàn chuột/bút/bàn phím.

import http from 'node:http';
import fs from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { c, wrapText } from '../ui.js';
import { describeTouchscreen } from './detect.js';

export const TOUCH_TEST_PAGE_PATH = fileURLToPath(new URL('./touch-test.html', import.meta.url));
const TOUCH_TOTAL = 9;
const MAX_BODY = 64 * 1024;

function clampInt(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** Chuẩn hoá kết quả do trang gửi về (hàm thuần). */
export function normalizeTouchResult(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const total = clampInt(source.total, 1, 100, TOUCH_TOTAL);
  const touched = clampInt(source.touched, 0, total, 0);
  const status = ['done', 'cancelled', 'timeout'].includes(source.status) ? source.status : 'cancelled';
  const passed = status === 'done' && source.passed === true && touched >= total;
  const reasonRaw = String(source.reason || '').trim().slice(0, 60);
  return {
    status: passed ? 'done' : status,
    passed,
    total,
    touched,
    durationMs: clampInt(source.durationMs, 0, 24 * 60 * 60 * 1000, 0),
    touchStarts: clampInt(source.touchStarts, 0, 100000, 0),
    mouseIgnored: clampInt(source.mouseIgnored, 0, 100000, 0),
    nonTouchIgnored: clampInt(source.nonTouchIgnored, 0, 100000, 0),
    reason: passed ? '' : (status === 'timeout' ? 'timeout' : (reasonRaw || (status === 'done' ? 'incomplete' : 'cancelled'))),
  };
}

/**
 * Tạo HTTP server cục bộ phục vụ trang test cảm ứng và chờ kết quả.
 * @param {{ timeoutMs?: number }} options
 */
export async function createTouchTestServer({ timeoutMs = 5 * 60 * 1000 } = {}) {
  let html;
  try {
    html = await fs.readFile(TOUCH_TEST_PAGE_PATH, 'utf8');
  } catch (error) {
    throw new Error(`Không đọc được trang kiểm tra cảm ứng: ${error.message}`);
  }

  let resolveResult;
  let settled = false;
  let timer = null;
  const result = new Promise((resolve) => { resolveResult = resolve; });
  const settle = (value) => {
    if (settled) return;
    settled = true;
    if (timer) clearTimeout(timer);
    resolveResult(normalizeTouchResult(value));
  };
  timer = setTimeout(() => {
    settle({ status: 'timeout', passed: false, total: TOUCH_TOTAL, touched: 0, reason: 'timeout' });
  }, Math.max(1000, timeoutMs));

  const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && (urlPath === '/' || urlPath === '/index.html')) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      });
      res.end(html);
      return;
    }
    if (req.method === 'GET' && urlPath === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === 'POST' && urlPath === '/api/result') {
      let body = '';
      let tooLarge = false;
      req.setEncoding('utf8');
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > MAX_BODY) {
          tooLarge = true;
          req.destroy();
        }
      });
      req.on('end', () => {
        if (tooLarge) return;
        let parsed = null;
        try { parsed = JSON.parse(body); } catch { /* dữ liệu hỏng: coi như huỷ */ }
        if (parsed && !settled) settle(parsed);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Không tìm thấy.');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  let closed = false;
  const close = () => {
    if (closed) return Promise.resolve();
    closed = true;
    if (timer) clearTimeout(timer);
    return new Promise((resolve) => {
      try { server.close(() => resolve()); } catch { resolve(); }
      // Đóng các kết nối keep-alive để tiến trình không bị giữ.
      if (typeof server.closeAllConnections === 'function') {
        setTimeout(() => { try { server.closeAllConnections(); } catch { /* bỏ qua */ } }, 50);
      }
    });
  };

  return { url: `http://127.0.0.1:${port}/`, port, result, close };
}

/** Mở URL bằng trình duyệt mặc định. Không chặn tiến trình. */
export function openBrowser(url) {
  return new Promise((resolve) => {
    let command;
    let args;
    if (process.platform === 'win32') {
      command = 'cmd.exe';
      args = ['/d', '/c', 'start', '', url];
    } else if (process.platform === 'darwin') {
      command = 'open';
      args = [url];
    } else {
      command = 'xdg-open';
      args = [url];
    }
    let settled = false;
    const done = (ok, error = null) => {
      if (settled) return;
      settled = true;
      resolve({ ok, error });
    };
    let child;
    try {
      child = spawn(command, args, { stdio: 'ignore', windowsHide: true, detached: process.platform !== 'win32' });
    } catch (error) {
      done(false, error);
      return;
    }
    child.once('error', (error) => done(false, error));
    child.once('spawn', () => {
      // cmd start tự kết thúc rất nhanh; không cần chờ.
      done(true);
    });
    try { child.unref(); } catch { /* bỏ qua */ }
    setTimeout(() => done(false, new Error('Hết thời gian mở trình duyệt.')), 5000).unref?.();
  });
}

/**
 * Mở trang test cảm ứng trong trình duyệt và chờ tới khi người dùng hoàn tất / huỷ / đóng tab.
 * @returns {Promise<object>} kết quả đã chuẩn hoá kèm url
 */
export async function runTouchTest({ timeoutMs = 5 * 60 * 1000, open = openBrowser } = {}) {
  const server = await createTouchTestServer({ timeoutMs });
  try {
    const opened = await open(server.url);
    if (!opened || !opened.ok) {
      const detail = opened && opened.error ? String(opened.error.message || opened.error) : 'không rõ lỗi';
      throw new Error(`Không mở được trình duyệt tự động (${detail}). Bạn có thể tự mở: ${server.url}`);
    }
    const result = await server.result;
    return { ...result, url: server.url };
  } finally {
    await server.close();
  }
}

function formatSeconds(ms) {
  const seconds = Number(ms) / 1000;
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 giây';
  return `${seconds.toFixed(1).replace('.', ',')} giây`;
}

/** Dựng nội dung kết quả kiểm tra cảm ứng để hiển thị trong pager / terminal. */
export function buildTouchResultLines(detection, result, { width = 92 } = {}) {
  const w = Math.max(48, width);
  const r = normalizeTouchResult(result);
  const lines = [];
  lines.push(c.boldCyan('KIỂM TRA MÀN HÌNH CẢM ỨNG'));
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(`  ${c.gray(describeTouchscreen(detection))}`);
  lines.push('');

  if (r.passed) {
    for (const part of wrapText(`✓ Đạt: đã nhận đủ ${r.touched}/${r.total} điểm chạm bằng cảm ứng. Màn hình cảm ứng phản hồi bình thường.`, w - 2)) {
      lines.push(c.green(part));
    }
  } else if (r.status === 'timeout') {
    for (const part of wrapText('⏱ Hết thời gian chờ kết quả từ trình duyệt (chưa hoàn tất bài kiểm tra).', w - 2)) {
      lines.push(c.yellow(part));
    }
  } else if (r.status === 'done') {
    for (const part of wrapText(`✗ Chưa đạt: mới nhận ${r.touched}/${r.total} điểm cảm ứng. Hãy thử lại và chạm đủ các vòng tròn.`, w - 2)) {
      lines.push(c.red(part));
    }
  } else {
    const why = r.reason === 'closed'
      ? 'Trình duyệt đã đóng trước khi hoàn tất.'
      : 'Bài kiểm tra đã bị huỷ trước khi hoàn tất.';
    for (const part of wrapText(`■ Chưa hoàn tất: đã chạm ${r.touched}/${r.total} điểm. ${why}`, w - 2)) {
      lines.push(c.yellow(part));
    }
  }

  lines.push('');
  lines.push(`  ${c.gray('Điểm cảm ứng:')} ${r.touched}/${r.total}  ${c.gray('·')}  ${c.gray('Thời gian:')} ${formatSeconds(r.durationMs)}`);
  const ignored = r.mouseIgnored + r.nonTouchIgnored;
  lines.push(`  ${c.gray('Thao tác chuột / không phải cảm ứng bị bỏ qua:')} ${ignored}`);
  lines.push('');
  for (const part of wrapText('Lưu ý: trang kiểm tra chỉ phản ứng với cảm ứng (pointerType = touch). Chuột, bàn di chuột, bút và bàn phím không được tính — đó là chủ đích của bài test này.', w - 2)) {
    lines.push(c.gray(`  ${part}`));
  }
  return lines;
}

/** Nội dung khi máy không có màn hình cảm ứng hoặc không kiểm tra được. */
export function buildTouchUnavailableLines(detection, { width = 92 } = {}) {
  const w = Math.max(48, width);
  const info = detection || {};
  const lines = [];
  lines.push(c.boldCyan('KIỂM TRA MÀN HÌNH CẢM ỨNG'));
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  if (!info.available && info.error) {
    for (const part of wrapText(`Không kiểm tra được phần cứng màn hình cảm ứng: ${info.error}`, w - 2)) lines.push(c.yellow(part));
  } else {
    for (const part of wrapText('Không phát hiện màn hình cảm ứng trên máy này.', w - 2)) lines.push(c.yellow(part));
  }
  lines.push('');
  for (const part of wrapText('Mục "Kiểm tra màn hình cảm ứng" chỉ xuất hiện trong menu khi hệ thống nhận diện được màn hình cảm ứng (cảm ứng đa điểm / digitizer cảm ứng).', w - 2)) {
    lines.push(c.gray(part));
  }
  lines.push('');
  lines.push(c.gray('Nhấn Enter, Esc hoặc Backspace để quay lại.'));
  return lines;
}
