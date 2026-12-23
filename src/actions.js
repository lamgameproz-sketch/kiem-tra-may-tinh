// Các màn hình chức năng tương tác được gọi từ menu chính.

import os from 'node:os';
import path from 'node:path';
import {
  c,
  badge,
  wrapText,
  truncate,
  enterFullScreen,
  leaveFullScreen,
  stripAnsi,
} from './ui.js';
import {
  formatDate,
  errorMessage,
} from './util.js';
import { VERSION, REPOSITORY_URL } from './version.js';
import { runPager, runWithSpinner } from './pager.js';
import { getSystemInfo, buildSystemLines } from './checks/system.js';
import { getSecurityReport, renderSecurityLines, runDefenderQuickScan } from './checks/security.js';
import { getEventLogs, renderLogsLines } from './checks/logs.js';
import { getHardwareReport, renderHardwareLines } from './checks/hardware.js';
import { getNetworkReport, renderNetworkLines } from './checks/network.js';
import {
  collectFullReport,
  buildReportViewLines,
  saveReportFile,
  defaultReportFilename,
} from './checks/report.js';
import { runKeyboardTest } from './keyboard/hook.js';

export const FOOTER_DEFAULT = '↑↓ hoặc J/K: cuộn  ·  PgUp/PgDn  ·  Enter/Esc: quay lại';
const FOOTER_SECURITY = '↑↓: cuộn  ·  S: quét Defender  ·  R: tải lại  ·  Esc: quay lại';

export function buildErrorLines(title, message, width = 92) {
  const w = Math.max(48, width);
  const lines = [
    c.boldCyan(title),
    c.gray('─'.repeat(Math.min(w, 100))),
    '',
    ...wrapText(`Không thể hoàn tất: ${message}`, w - 2).map((part) => c.red(part)),
    '',
    c.gray('Nhấn Enter hoặc Esc để quay lại.'),
  ];
  return lines;
}

function showErrorAndReturn(title, error) {
  return runPager({
    getLines: (w) => buildErrorLines(title, errorMessage(error), w),
    footer: FOOTER_DEFAULT,
  });
}

async function loadIntoPager({ title, message, hint, load, render, footer = FOOTER_DEFAULT }) {
  let data;
  try {
    data = await runWithSpinner(() => load(), { title, message, hint });
  } catch (error) {
    await showErrorAndReturn(title, error);
    return null;
  }
  return runPager({
    getLines: (w) => render(data, w),
    footer,
  });
}

/** Chạy một màn hình dữ liệu: TTY -> toàn màn hình + pager; không TTY -> in văn bản. */
export async function runDataScreen({ title, message, hint, load, render, footer = FOOTER_DEFAULT }) {
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  if (!interactive) {
    const data = await load();
    for (const line of render(data, 100)) process.stdout.write(`${stripAnsi(line)}\n`);
    return 0;
  }
  enterFullScreen();
  try {
    let result = 0;
    try {
      const data = await runWithSpinner(() => load(), { title, message, hint });
      await runPager({ getLines: (w) => render(data, w), footer });
    } catch (error) {
      result = 1;
      await runPager({ getLines: (w) => buildErrorLines(title, errorMessage(error), w), footer: FOOTER_DEFAULT });
    }
    return result;
  } finally {
    leaveFullScreen();
  }
}

// ---------------------------------------------------------------------------
// Các màn hình từ menu
// ---------------------------------------------------------------------------

export async function openSystemView() {
  await loadIntoPager({
    title: 'TỔNG QUAN HỆ THỐNG',
    message: 'Đang thu thập thông tin hệ thống',
    hint: 'CPU, RAM, bo mạch chủ, hệ điều hành, ổ đĩa…',
    load: () => getSystemInfo(),
    render: (data, w) => buildSystemLines(data, w),
  });
}

export async function openKeyboardView(options = {}) {
  await runKeyboardTest(options);
}

export async function openSecurityView() {
  const title = 'KIỂM TRA VIRUS & BẢO MẬT';
  let report;
  try {
    report = await runWithSpinner(() => getSecurityReport(), {
      title,
      message: 'Đang kiểm tra Windows Defender, mục khởi động và file hosts',
      hint: 'Quá trình chỉ đọc, không thay đổi cấu hình máy…',
    });
  } catch (error) {
    await showErrorAndReturn(title, error);
    return;
  }

  let notice = null; // { tone: 'ok'|'warn', text: string }
  for (;;) {
    const reason = await runPager({
      getLines: (w) => {
        const lines = [];
        if (notice) {
          const tone = notice.tone === 'ok' ? c.green : c.yellow;
          for (const part of wrapText(notice.text, w - 2, { maxLines: 4 })) {
            lines.push(tone(part));
          }
          lines.push('');
        }
        lines.push(...renderSecurityLines(report, { width: w, interactive: true }));
        return lines;
      },
      footer: FOOTER_SECURITY,
      onKey: (key) => {
        if (key.ctrl || key.meta) return undefined;
        const name = String(key.name || '').toLowerCase();
        if (name === 's') return 'scan';
        if (name === 'r') return 'reload';
        return undefined;
      },
    });

    if (reason === 'scan') {
      const scan = await runWithSpinner(() => runDefenderQuickScan(), {
        title: 'QUÉT NHANH WINDOWS DEFENDER',
        message: 'Đang quét nhanh hệ thống (có thể mất vài phút)',
        hint: 'Vui lòng giữ cửa sổ terminal mở. Kết quả sẽ hiện ngay khi quét xong…',
      });
      if (!scan.ok) {
        notice = { tone: 'warn', text: `Chưa quét được bằng Windows Defender: ${scan.error} — bạn có thể thử chạy lại bằng quyền Administrator.` };
      } else {
        notice = { tone: 'ok', text: `Đã quét nhanh bằng Windows Defender lúc ${formatDate(new Date(), { seconds: true })}. Kết quả bên dưới đã được cập nhật.` };
        try {
          report = await runWithSpinner(() => getSecurityReport(), {
            title,
            message: 'Đang đọc kết quả sau khi quét',
            hint: 'Cập nhật trạng thái bảo mật…',
          });
        } catch (error) {
          notice = { tone: 'warn', text: `Đã quét xong nhưng chưa đọc lại được trạng thái: ${errorMessage(error)}` };
        }
      }
      continue;
    }

    if (reason === 'reload') {
      notice = null;
      try {
        report = await runWithSpinner(() => getSecurityReport(), {
          title,
          message: 'Đang đọc lại trạng thái bảo mật',
          hint: 'Windows Defender, mục khởi động, file hosts…',
        });
      } catch (error) {
        notice = { tone: 'warn', text: `Không đọc lại được trạng thái: ${errorMessage(error)}` };
      }
      continue;
    }

    break;
  }
}

export async function openLogsView({ days = 7 } = {}) {
  await loadIntoPager({
    title: 'KIỂM TRA LOG MÁY TÍNH',
    message: `Đang đọc log System + Application trong ${days} ngày gần nhất`,
    hint: 'Chỉ lấy sự kiện Nghiêm trọng / Lỗi / Cảnh báo…',
    load: () => getEventLogs({ days }),
    render: (data, w) => renderLogsLines(data, w),
  });
}

export async function openHardwareView() {
  await loadIntoPager({
    title: 'KIỂM TRA PHẦN CỨNG, Ổ ĐĨA & PIN',
    message: 'Đang đọc sức khỏe ổ đĩa, RAM, pin và tải CPU',
    hint: 'Có thể mất vài giây…',
    load: () => getHardwareReport(),
    render: (data, w) => renderHardwareLines(data, w),
  });
}

export async function openNetworkView() {
  await loadIntoPager({
    title: 'KIỂM TRA MẠNG & KẾT NỐI INTERNET',
    message: 'Đang kiểm tra bộ điều hợp, gateway, DNS, ping và TCP',
    hint: 'Có thể mất vài giây…',
    load: () => getNetworkReport(),
    render: (data, w) => renderNetworkLines(data, w),
  });
}

export async function openReportView() {
  const title = 'BÁO CÁO TỔNG HỢP';
  let result;
  try {
    result = await runWithSpinner(() => collectFullReport(), {
      title,
      message: 'Đang chạy tất cả nhóm kiểm tra',
      hint: 'Hệ thống, bàn phím, bảo mật, log, phần cứng, mạng… Có thể mất 15–40 giây.',
    });
  } catch (error) {
    await showErrorAndReturn(title, error);
    return;
  }

  const filename = defaultReportFilename(result.meta.hostname, new Date(result.generatedAt));
  let savedPath = null;
  let saveError = null;
  try {
    savedPath = await saveReportFile(result.text, path.join(process.cwd(), filename), result.meta.hostname);
  } catch (firstError) {
    try {
      savedPath = await saveReportFile(result.text, path.join(os.homedir(), 'Documents', filename), result.meta.hostname);
    } catch (secondError) {
      saveError = errorMessage(secondError || firstError);
    }
  }

  await runPager({
    getLines: (w) => buildReportViewLines(result, { width: w, savedPath, saveError }),
    footer: FOOTER_DEFAULT,
  });
}

export function buildAboutLines(width = 92) {
  const w = Math.max(48, width);
  const lines = [];
  const wrap = (text, indent = '  ', style = (s) => s) => {
    for (const part of wrapText(text, Math.max(20, w - indent.length))) lines.push(style(`${indent}${part}`));
  };

  lines.push(c.boldCyan('HƯỚNG DẪN & THÔNG TIN'));
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(`  ${c.bold('kiem-tra')} v${VERSION}  ·  Gói npm: ${c.cyan('kiem-tra-may-tinh')}  ·  Giấy phép MIT`);
  if (REPOSITORY_URL) lines.push(`  GitHub: ${c.cyan(truncate(REPOSITORY_URL.replace(/\.git$/, ''), w - 12))}`);
  lines.push('');

  lines.push(c.bold('CÁCH DÙNG NHANH'));
  const usage = [
    ['kiem-tra', 'Mở menu tương tác (mặc định)'],
    ['kiem-tra keyboard', 'Vào thẳng phần kiểm tra bàn phím'],
    ['kiem-tra virus [--scan]', 'Kiểm tra virus & bảo mật (--scan: quét nhanh Defender)'],
    ['kiem-tra logs [--days 7]', 'Xem log System + Application'],
    ['kiem-tra info | hardware | network', 'Xem nhanh từng nhóm thông tin'],
    ['kiem-tra report [--output file]', 'Tạo báo cáo tổng hợp và lưu file .txt'],
    ['kiem-tra <lệnh> --json', 'Xuất dữ liệu JSON (info, virus, logs, hardware, network, report)'],
    ['kiem-tra --help', 'Xem toàn bộ tuỳ chọn'],
  ];
  for (const [cmd, desc] of usage) {
    lines.push(`  ${c.boldCyan(cmd.padEnd(34))} ${c.gray(desc)}`);
  }
  lines.push('');

  lines.push(c.bold('PHÍM TẮT'));
  wrap('Menu: ↑/↓ hoặc J/K di chuyển · Enter chọn · phím số 1–8 chọn nhanh · Q hoặc Esc thoát.', '  ', c.gray);
  wrap('Màn hình xem: ↑/↓ hoặc J/K cuộn · PgUp/PgDn cuộn trang · Home/End đầu/cuối · Enter/Esc quay lại.', '  ', c.gray);
  wrap('Kiểm tra bàn phím: Esc thoát · phím đã bấm chuyển xanh lá · phím đang giữ có nền xanh.', '  ', c.gray);
  lines.push('');

  lines.push(c.bold('LƯU Ý QUAN TRỌNG'));
  wrap('Bàn phím: trên Windows, công cụ dùng low-level keyboard hook để bắt cả phím numpad, media, phím mở rộng và tạm chặn phím không cho gõ ra ngoài trong lúc test. Nhấn Esc để thoát.', '  • ', (s) => c.gray(s));
  wrap('Phím Fn, phím nguồn/Shutdown, G1–G6, RGB, Profile… thường do firmware hoặc phần mềm hãng xử lý nên có thể không gửi tín hiệu bàn phím chuẩn. Sơ đồ vẫn hiển thị các phím này khi nhận diện được bàn phím gaming, nhưng chúng không tính vào tiến độ.', '  • ', (s) => c.gray(s));
  wrap('Ctrl+Alt+Del do Windows xử lý, không thể chặn bằng hook. Hãy giữ cửa sổ terminal ở foreground khi test.', '  • ', (s) => c.gray(s));
  wrap('Kiểm tra virus là kiểm tra nhanh: trạng thái Windows Defender, lịch sử phát hiện, mục khởi động, file hosts, tường lửa và tùy chọn quét nhanh Defender. Không thay thế phần mềm diệt virus chuyên dụng.', '  • ', (s) => c.gray(s));
  wrap('Log máy tính lấy từ System + Application (7 ngày gần nhất, mức Nghiêm trọng/Lỗi/Cảnh báo). Log Security cần quyền Administrator nên không được đọc.', '  • ', (s) => c.gray(s));
  wrap('Mọi dữ liệu được xử lý cục bộ trên máy, không gửi lên Internet. Báo cáo chỉ được lưu khi bạn chọn xuất báo cáo.', '  • ', (s) => c.gray(s));
  return lines;
}

export async function openAboutView() {
  await runPager({
    getLines: (w) => buildAboutLines(w),
    footer: FOOTER_DEFAULT,
  });
}

/** Điều phối mục được chọn trong menu. */
export async function runAction(id) {
  switch (id) {
    case 'system': await openSystemView(); break;
    case 'keyboard': await openKeyboardView(); break;
    case 'security': await openSecurityView(); break;
    case 'logs': await openLogsView(); break;
    case 'hardware': await openHardwareView(); break;
    case 'network': await openNetworkView(); break;
    case 'report': await openReportView(); break;
    case 'about': await openAboutView(); break;
    default: break;
  }
}

/** Phím tắt mô tả trạng thái bảo mật ngắn (dùng cho phần tổng kết). */
export function securityVerdictBadge(verdict) {
  const map = {
    clean: ['ỔN ĐỊNH', 'ok'],
    attention: ['CẦN CHÚ Ý', 'warn'],
    danger: ['NGUY HIỂM', 'danger'],
    unknown: ['CHƯA RÕ', 'muted'],
  };
  const [text, tone] = map[verdict] || map.unknown;
  return badge(text, tone);
}
