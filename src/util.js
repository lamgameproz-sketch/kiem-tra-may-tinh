// Tiện ích dùng chung: chạy lệnh, gọi PowerShell, định dạng ngày/giờ/dung lượng.

import { execFile } from 'node:child_process';
import { stripAnsi, truncate, visibleLength } from './ui.js';

const MAX_BUFFER = 16 * 1024 * 1024;

/**
 * Chạy một lệnh không qua shell. Không bao giờ reject; trả về
 * { ok, code, stdout, stderr, error }.
 */
export function runCommand(file, args = [], options = {}) {
  const { timeout = 15000, maxBuffer = MAX_BUFFER, cwd, env, input } = options;
  return new Promise((resolve) => {
    let child;
    try {
      child = execFile(
        file,
        args,
        { timeout, maxBuffer, cwd, env, windowsHide: true, encoding: 'utf8' },
        (error, stdout, stderr) => {
          resolve({
            ok: !error,
            code: error && typeof error.code === 'number' ? error.code : (error ? 1 : 0),
            stdout: stdout ?? '',
            stderr: stderr ?? '',
            error: error ?? null,
          });
        },
      );
    } catch (error) {
      resolve({ ok: false, code: 1, stdout: '', stderr: '', error });
      return;
    }
    if (input !== undefined && child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(String(input));
    }
  });
}

function cleanErrorText(text) {
  return String(text ?? '')
    .replace(/#< CLIXML\r?\n?/g, '')
    .replace(/<Objs[\s\S]*$/m, '')
    .replace(/_x000D__x000A_/g, ' ')
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickErrorMessage(result, fallback) {
  const stderr = cleanErrorText(result.stderr);
  if (stderr) return truncate(stderr, 400);
  const stdout = cleanErrorText(result.stdout);
  if (stdout) return truncate(stdout, 400);
  if (result.error) {
    if (result.error.killed || result.error.code === 'ETIMEDOUT') return 'Lệnh chạy quá thời gian chờ.';
    if (result.error.code === 'ENOENT') return 'Không tìm thấy chương trình cần chạy.';
    return truncate(cleanErrorText(result.error.message), 400);
  }
  return fallback;
}

const PS_PRELUDE = [
  "$ErrorActionPreference = 'Stop';",
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
  '$OutputEncoding = [System.Text.Encoding]::UTF8;',
  "$ProgressPreference = 'SilentlyContinue';",
].join(' ');

/** Chạy script Windows PowerShell 5.1, trả về stdout. Ném lỗi kèm thông báo gọn. */
export async function runPowerShell(script, options = {}) {
  if (process.platform !== 'win32') {
    throw new Error('PowerShell chỉ khả dụng trên Windows.');
  }
  const { timeout = 20000 } = options;
  const fullScript = `${PS_PRELUDE}\n${script}`;
  const result = await runCommand(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', fullScript],
    { timeout },
  );
  if (!result.ok) {
    throw new Error(pickErrorMessage(result, 'PowerShell chạy thất bại.'));
  }
  return result.stdout;
}

/** Chạy script PowerShell trả về JSON (script tự gọi ConvertTo-Json). */
export async function runPowerShellJson(script, options = {}) {
  const output = (await runPowerShell(script, options)).replace(/^\uFEFF/, '').trim();
  if (!output) return null;
  // Phòng trường hợp có cảnh báo lẫn trước JSON: lấy từ dấu { hoặc [ đầu tiên.
  const start = output.search(/[[{]/);
  if (start < 0) throw new Error('PowerShell không trả về dữ liệu JSON hợp lệ.');
  const jsonText = output.slice(start).trim();
  try {
    return JSON.parse(jsonText);
  } catch {
    throw new Error(`Không đọc được dữ liệu JSON từ PowerShell: ${truncate(jsonText, 160)}`);
  }
}

/** Đổi giá trị ngày kiểu PowerShell (/Date(ms)/ hoặc ISO) thành Date. */
export function parsePsDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = String(value);
  const ms = /\/Date\((-?\d+)(?:[+-]\d+)?\)\//.exec(s);
  if (ms) {
    const d = new Date(Number(ms[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (/^-?\d{12,}$/.test(s)) {
    const d = new Date(Number(s));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  // Chuỗi số ngắn (vd "0") không phải mốc thời gian — tránh Date tự đoán.
  if (/^-?\d+$/.test(s)) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDate(value, { seconds = false, year = true } = {}) {
  const d = value instanceof Date ? value : new Date(value);
  if (!d || Number.isNaN(d.getTime())) return '—';
  const datePart = year
    ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`
    : `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
  const timePart = `${pad2(d.getHours())}:${pad2(d.getMinutes())}${seconds ? `:${pad2(d.getSeconds())}` : ''}`;
  return `${datePart} ${timePart}`;
}

export function formatRelative(value, now = Date.now()) {
  const d = value instanceof Date ? value : new Date(value);
  if (!d || Number.isNaN(d.getTime())) return 'không rõ';
  const diffSec = Math.round((now - d.getTime()) / 1000);
  if (diffSec < 0) {
    const future = Math.abs(diffSec);
    if (future < 60) return 'trong ít phút tới';
    if (future < 3600) return `sau ${Math.round(future / 60)} phút`;
    if (future < 86400) return `sau ${Math.round(future / 3600)} giờ`;
    return `sau ${Math.round(future / 86400)} ngày`;
  }
  if (diffSec < 45) return 'vừa xong';
  if (diffSec < 3600) return `${Math.max(1, Math.round(diffSec / 60))} phút trước`;
  if (diffSec < 86400) return `${Math.round(diffSec / 3600)} giờ trước`;
  if (diffSec < 86400 * 30) return `${Math.round(diffSec / 86400)} ngày trước`;
  return formatDate(d, { year: true });
}

export function formatNumber(value, maxDigits = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  try {
    return n.toLocaleString('vi-VN', { maximumFractionDigits: maxDigits });
  } catch {
    return String(Number(n.toFixed(maxDigits)));
  }
}

export function formatBytes(bytes, { decimals } = {}) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  if (n < 1024) return `${Math.round(n)} B`;
  let value = n;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const digits = decimals ?? (value >= 100 ? 0 : value >= 10 ? 1 : 2);
  return `${formatNumber(value, digits)} ${units[idx]}`;
}

export function formatPercent(part, total, digits = 0) {
  const p = Number(part);
  const t = Number(total);
  if (!Number.isFinite(p) || !Number.isFinite(t) || t <= 0) return '—';
  return `${formatNumber((p / t) * 100, digits)}%`;
}

export function formatDuration(totalSeconds) {
  let sec = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (sec < 60) return `${sec} giây`;
  const days = Math.floor(sec / 86400);
  sec %= 86400;
  const hours = Math.floor(sec / 3600);
  sec %= 3600;
  const minutes = Math.floor(sec / 60);
  const parts = [];
  if (days) parts.push(`${days} ngày`);
  if (hours) parts.push(`${hours} giờ`);
  if (minutes) parts.push(`${minutes} phút`);
  if (!parts.length) parts.push(`${Math.floor(sec)} giây`);
  return parts.join(' ');
}

/** Giới hạn chuỗi theo độ rộng hiển thị, giữ nguyên chuỗi đã tô màu nếu ngắn. */
export function fitLine(text, width) {
  const s = String(text ?? '');
  if (visibleLength(s) <= width) return s;
  return truncate(stripAnsi(s), width);
}

export function firstLine(text, max = 240) {
  return truncate(String(text ?? '').replace(/\s+/g, ' ').trim(), max);
}

export function errorMessage(error) {
  return firstLine(error && error.message ? error.message : String(error), 300);
}
