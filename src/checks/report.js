// Tạo báo cáo tổng hợp (văn bản thuần, lưu được ra file) từ tất cả các nhóm kiểm tra.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { stripAnsi, c, wrapText } from '../ui.js';
import { formatDate, formatBytes, errorMessage, pad2 } from '../util.js';
import { VERSION } from '../version.js';
import { getSystemInfo, buildSystemLines } from './system.js';
import { getSecurityReport, renderSecurityLines } from './security.js';
import { getEventLogs, renderLogsLines } from './logs.js';
import { getHardwareReport, renderHardwareLines } from './hardware.js';
import { getNetworkReport, renderNetworkLines } from './network.js';
import { detectKeyboards } from '../keyboard/detect.js';
import { STANDARD_KEY_COUNT, GAMING_EXTRA_KEY_COUNT } from '../keyboard/layout.js';

const REPORT_WIDTH = 96;

function buildKeyboardReportLines(detection) {
  const lines = [];
  lines.push(c.boldCyan('BÀN PHÍM'));
  lines.push(c.gray('─'.repeat(Math.min(REPORT_WIDTH, 100))));
  if (detection.gaming) {
    const names = (detection.gamingDevices || []).map((d) => d.name).filter(Boolean);
    lines.push(`Phát hiện bàn phím gaming / mở rộng: ${[detection.brand, ...names].filter(Boolean).join(' · ') || 'Có'}`);
    lines.push(`Bố cục kiểm tra: ${STANDARD_KEY_COUNT} phím tiêu chuẩn + ${GAMING_EXTRA_KEY_COUNT} phím media/phụ trợ.`);
  } else {
    lines.push('Không phát hiện bàn phím gaming — bố cục kiểm tra dùng bàn phím tiêu chuẩn.');
    lines.push(`Số phím tiêu chuẩn có thể kiểm tra: ${STANDARD_KEY_COUNT}.`);
  }
  const standardNames = (detection.standardDevices || []).map((d) => d.name).filter(Boolean);
  if (standardNames.length) {
    lines.push(`Thiết bị bàn phím thường: ${[...new Set(standardNames)].join(', ')}`);
  }
  if (detection.error) lines.push(`Ghi chú nhận diện: ${detection.error}`);
  if (detection.note) lines.push(`Ghi chú: ${detection.note}`);
  lines.push('Lưu ý: nhận diện theo tên thiết bị và USB vendor ID. Các phím riêng của hãng (G1–G6, Game, WinLock, RGB, Nguồn...) có thể không gửi tín hiệu bàn phím chuẩn.');
  return lines;
}

function errorLines(title, error) {
  return [
    c.boldCyan(title),
    c.gray('─'.repeat(Math.min(REPORT_WIDTH, 100))),
    c.yellow(`Không hoàn tất: ${errorMessage(error)}`),
  ];
}

function normalizeBlankLines(lines) {
  const out = [];
  for (const line of lines) {
    const plain = stripAnsi(line).replace(/\s+$/, '');
    if (!plain && out.length && !out[out.length - 1]) continue;
    out.push(plain);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/**
 * Chạy các tác vụ có giới hạn số luồng song song. Nếu một tác vụ lỗi (ví dụ
 * PowerShell quá tải tạm thời trên máy yếu) thì thử lại một lần trước khi bỏ cuộc.
 * Trả về mảng cùng định dạng với Promise.allSettled để xử lý như cũ.
 */
async function settleWithRetry(tasks, concurrency) {
  const results = new Array(tasks.length);
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < tasks.length) {
      const index = nextIndex;
      nextIndex += 1;
      let outcome = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          outcome = { status: 'fulfilled', value: await tasks[index]() };
          break;
        } catch (reason) {
          outcome = { status: 'rejected', reason };
          if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 600));
        }
      }
      results[index] = outcome;
    }
  };
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, worker);
  await Promise.all(workers);
  return results;
}

const REPORT_TASK_CONCURRENCY = 2;
const REPORT_TASK_TIMEOUT = 45000;

/**
 * Thu thập tất cả nhóm kiểm tra (chạy song song có giới hạn, tự thử lại khi lỗi
 * tạm thời) và tạo báo cáo văn bản. Mỗi nhóm lỗi độc lập sẽ được ghi chú vào
 * báo cáo thay vì làm hỏng toàn bộ.
 */
export async function collectFullReport() {
  const generatedAt = new Date().toISOString();
  const [systemR, keyboardR, securityR, logsR, hardwareR, networkR] = await settleWithRetry([
    () => getSystemInfo({ timeout: REPORT_TASK_TIMEOUT }),
    () => detectKeyboards(),
    () => getSecurityReport({ timeout: REPORT_TASK_TIMEOUT }),
    () => getEventLogs({ days: 7, maxEvents: 60, timeout: REPORT_TASK_TIMEOUT }),
    () => getHardwareReport({ timeout: REPORT_TASK_TIMEOUT }),
    () => getNetworkReport({ timeout: REPORT_TASK_TIMEOUT }),
  ], REPORT_TASK_CONCURRENCY);

  const sections = [];
  const data = {};

  if (systemR.status === 'fulfilled') {
    data.system = systemR.value;
    sections.push({ key: 'system', title: 'Tổng quan hệ thống', lines: buildSystemLines(systemR.value, REPORT_WIDTH) });
  } else {
    sections.push({ key: 'system', title: 'Tổng quan hệ thống', lines: errorLines('TỔNG QUAN HỆ THỐNG', systemR.reason), error: errorMessage(systemR.reason) });
  }

  if (keyboardR.status === 'fulfilled') {
    data.keyboard = keyboardR.value;
    sections.push({ key: 'keyboard', title: 'Bàn phím', lines: buildKeyboardReportLines(keyboardR.value) });
  } else {
    sections.push({ key: 'keyboard', title: 'Bàn phím', lines: errorLines('BÀN PHÍM', keyboardR.reason), error: errorMessage(keyboardR.reason) });
  }

  if (securityR.status === 'fulfilled') {
    data.security = securityR.value;
    sections.push({ key: 'security', title: 'Virus & bảo mật', lines: renderSecurityLines(securityR.value, { width: REPORT_WIDTH, interactive: false }) });
  } else {
    sections.push({ key: 'security', title: 'Virus & bảo mật', lines: errorLines('KIỂM TRA VIRUS & BẢO MẬT', securityR.reason), error: errorMessage(securityR.reason) });
  }

  if (logsR.status === 'fulfilled') {
    data.logs = logsR.value;
    sections.push({ key: 'logs', title: 'Log máy tính', lines: renderLogsLines(logsR.value, { width: REPORT_WIDTH }) });
  } else {
    sections.push({ key: 'logs', title: 'Log máy tính', lines: errorLines('KIỂM TRA LOG MÁY TÍNH', logsR.reason), error: errorMessage(logsR.reason) });
  }

  if (hardwareR.status === 'fulfilled') {
    data.hardware = hardwareR.value;
    sections.push({ key: 'hardware', title: 'Phần cứng, ổ đĩa & pin', lines: renderHardwareLines(hardwareR.value, { width: REPORT_WIDTH }) });
  } else {
    sections.push({ key: 'hardware', title: 'Phần cứng, ổ đĩa & pin', lines: errorLines('KIỂM TRA PHẦN CỨNG, Ổ ĐĨA & PIN', hardwareR.reason), error: errorMessage(hardwareR.reason) });
  }

  if (networkR.status === 'fulfilled') {
    data.network = networkR.value;
    sections.push({ key: 'network', title: 'Mạng & Internet', lines: renderNetworkLines(networkR.value, { width: REPORT_WIDTH }) });
  } else {
    sections.push({ key: 'network', title: 'Mạng & Internet', lines: errorLines('KIỂM TRA MẠNG & KẾT NỐI INTERNET', networkR.reason), error: errorMessage(networkR.reason) });
  }

  let username = '';
  try { username = os.userInfo().username; } catch { /* bỏ qua */ }
  const meta = {
    generatedAt,
    hostname: os.hostname(),
    user: username,
    version: VERSION,
    platform: process.platform,
  };

  const totalWidth = 96;
  const textLines = [];
  textLines.push('='.repeat(totalWidth));
  textLines.push('BÁO CÁO KIỂM TRA MÁY TÍNH'.padStart(Math.floor((totalWidth + 24) / 2)));
  textLines.push('='.repeat(totalWidth));
  textLines.push(`Thời điểm : ${formatDate(generatedAt, { seconds: true })}`);
  textLines.push(`Máy tính  : ${meta.hostname}${meta.user ? `  ·  Người dùng: ${meta.user}` : ''}`);
  textLines.push(`Công cụ   : kiem-tra v${meta.version}`);
  textLines.push(`Ghi chú   : Báo cáo chỉ đọc, không thay đổi cấu hình máy.`);
  textLines.push('');

  sections.forEach((section, idx) => {
    textLines.push('');
    textLines.push(`[${idx + 1}/${sections.length}] ${section.title.toUpperCase()}`);
    textLines.push('='.repeat(totalWidth));
    textLines.push(...normalizeBlankLines(section.lines));
  });

  textLines.push('');
  textLines.push('='.repeat(totalWidth));
  textLines.push('HẾT BÁO CÁO');
  textLines.push('');

  const text = `${textLines.join('\r\n')}\r\n`;
  return { text, data, meta, sections, generatedAt, hostname: meta.hostname };
}

/** Dòng tiêu đề ngắn gọn hiển thị khi xem báo cáo trên màn hình. */
export function buildReportHeaderLines(result, width = 92) {
  const w = Math.max(48, width);
  return [
    `${c.boldCyan('BÁO CÁO TỔNG HỢP')}  ${c.gray(`·  ${formatDate(result.generatedAt, { seconds: true })}`)}`,
    c.gray('─'.repeat(Math.min(w, 100))),
    `Máy: ${c.bold(result.meta.hostname)}${result.meta.user ? `  ·  Người dùng: ${result.meta.user}` : ''}  ·  ${c.gray(`kiem-tra v${result.meta.version}`)}`,
    '',
  ];
}

export function defaultReportFilename(hostname = os.hostname(), date = new Date()) {
  const safeHost = String(hostname || 'may-tinh')
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'may-tinh';
  const stamp = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
  return `bao-cao-kiem-tra-${safeHost}-${stamp}.txt`;
}

/** Lưu báo cáo ra file văn bản UTF-8 (có BOM để Notepad cũ hiển thị đúng tiếng Việt). */
export async function saveReportFile(text, outputPath = null, fallbackHostname = os.hostname()) {
  const target = path.resolve(outputPath || defaultReportFilename(fallbackHostname));
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, `\uFEFF${text}`, 'utf8');
  return target;
}

/**
 * Dựng nội dung xem báo cáo tổng hợp trên màn hình (có màu, tự khớp chiều rộng).
 * Dùng lại dữ liệu đã thu thập để không phải chạy kiểm tra lần hai.
 */
export function buildReportViewLines(result, { width = 92, savedPath = null, saveError = null } = {}) {
  const w = Math.max(48, width);
  const lines = [];
  lines.push(`${c.boldCyan('BÁO CÁO TỔNG HỢP')}  ${c.gray(`·  ${formatDate(result.generatedAt, { seconds: true })}`)}`);
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(`Máy: ${c.bold(result.meta.hostname)}${result.meta.user ? `  ·  Người dùng: ${result.meta.user}` : ''}  ·  ${c.gray(`kiem-tra v${result.meta.version}`)}`);
  if (savedPath) {
    const prefix = `${c.green('✓')} Đã lưu báo cáo: `;
    const parts = wrapText(savedPath, Math.max(20, w - 18), { maxLines: 4 });
    parts.forEach((part, idx) => lines.push(idx === 0 ? `${prefix}${c.cyan(part)}` : `${' '.repeat(18)}${c.cyan(part)}`));
  }
  if (saveError) {
    for (const part of wrapText(`Không lưu được báo cáo ra file: ${saveError}`, w - 2)) {
      lines.push(c.yellow(`⚠ ${part}`));
    }
  }
  lines.push(c.gray('Nội dung bên dưới được tổng hợp từ tất cả nhóm kiểm tra; bản lưu file ở định dạng văn bản thuần.'));

  const sections = result.sections || [];
  for (const section of sections) {
    lines.push('');
    lines.push(c.gray('═'.repeat(Math.min(w, 100))));
    if (section.error) {
      lines.push(c.boldCyan(section.title.toUpperCase()));
      for (const part of wrapText(`Không hoàn tất: ${section.error}`, w - 2)) {
        lines.push(c.yellow(part));
      }
      continue;
    }
    const data = result.data || {};
    try {
      switch (section.key) {
        case 'system': lines.push(...buildSystemLines(data.system, w)); break;
        case 'keyboard': lines.push(...buildKeyboardReportLines(data.keyboard)); break;
        case 'security': lines.push(...renderSecurityLines(data.security, { width: w, interactive: false })); break;
        case 'logs': lines.push(...renderLogsLines(data.logs, { width: w })); break;
        case 'hardware': lines.push(...renderHardwareLines(data.hardware, { width: w })); break;
        case 'network': lines.push(...renderNetworkLines(data.network, { width: w })); break;
        default: lines.push(...(section.lines || []).map(stripAnsi));
      }
    } catch (error) {
      lines.push(c.yellow(`Không dựng được phần ${section.title}: ${errorMessage(error)}`));
    }
  }
  return lines;
}

/** Tóm tắt ngắn để hiển thị sau khi lưu báo cáo. */
export function reportSummaryLines(result, savedPath) {
  const lines = [];
  const badSections = result.sections.filter((s) => s.error);
  const sec = result.data.security;
  const logs = result.data.logs;
  const net = result.data.network;
  lines.push(`${c.green('✓')} Đã tạo báo cáo tổng hợp (${result.sections.length} nhóm kiểm tra).`);
  if (savedPath) lines.push(`  ${c.cyan('Đã lưu:')} ${savedPath}`);
  if (sec && sec.verdict) {
    const verdictText = { clean: 'Ổn định', attention: 'Cần chú ý', danger: 'Nguy hiểm', unknown: 'Chưa đủ thông tin' }[sec.verdict] || sec.verdict;
    lines.push(`  ${c.cyan('Bảo mật:')} ${verdictText}`);
  }
  if (logs && logs.counts) {
    lines.push(`  ${c.cyan('Log 7 ngày:')} ${logs.counts.total} sự kiện (${logs.counts.critical} nghiêm trọng, ${logs.counts.error} lỗi, ${logs.counts.warning} cảnh báo)`);
  }
  if (net && net.verdict) {
    const netText = { online: 'Đang online', limited: 'Kết nối hạn chế', offline: 'Mất kết nối' }[net.verdict] || net.verdict;
    lines.push(`  ${c.cyan('Mạng:')} ${netText}`);
  }
  if (result.data.system && result.data.system.memory) {
    const mem = result.data.system.memory;
    lines.push(`  ${c.cyan('RAM:')} ${formatBytes(mem.used)} / ${formatBytes(mem.total)} đã dùng`);
  }
  if (badSections.length) {
    lines.push(c.yellow(`  ${badSections.length} nhóm không hoàn tất: ${badSections.map((s) => s.title).join(' · ')}.`));
  }
  return lines;
}
