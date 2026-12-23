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
import { getTouchscreenInfo } from './touch/detect.js';
import { runTouchTest, buildTouchResultLines, buildTouchUnavailableLines } from './touch/test.js';
import {
  getBackgroundStatus,
  getAutostartStatus,
  startBackground,
  stopBackground,
  installAutostart,
  uninstallAutostart,
  runBackgroundOnce,
  buildBackgroundStatusLines,
  buildBackgroundOnceLines,
} from './background.js';
import {
  collectFullReport,
  buildReportViewLines,
  saveReportFile,
  defaultReportFilename,
} from './checks/report.js';
import { runKeyboardTest } from './keyboard/hook.js';

export const FOOTER_DEFAULT = '↑↓ hoặc J/K: cuộn  ·  PgUp/PgDn  ·  Enter/Esc/Backspace: quay lại';
export const FOOTER_SECURITY = '↑↓: cuộn  ·  S: quét Defender  ·  R: tải lại  ·  Esc/Backspace: quay lại';

export function buildErrorLines(title, message, width = 92) {
  const w = Math.max(48, width);
  const lines = [
    c.boldCyan(title),
    c.gray('─'.repeat(Math.min(w, 100))),
    '',
    ...wrapText(`Không thể hoàn tất: ${message}`, w - 2).map((part) => c.red(part)),
    '',
    c.gray('Nhấn Enter, Esc hoặc Backspace để quay lại.'),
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

export async function openTouchView({ touchscreen = null } = {}) {
  const title = 'KIỂM TRA MÀN HÌNH CẢM ỨNG';
  let info = touchscreen;
  if (!info) {
    try {
      info = await runWithSpinner(() => getTouchscreenInfo(), {
        title,
        message: 'Đang nhận diện màn hình cảm ứng',
        hint: 'Kiểm tra phần cứng cảm ứng của máy…',
      });
    } catch (error) {
      await showErrorAndReturn(title, error);
      return;
    }
  }
  if (!info || !info.detected) {
    await runPager({
      getLines: (w) => buildTouchUnavailableLines(info, { width: w }),
      footer: FOOTER_DEFAULT,
    });
    return;
  }

  let result;
  try {
    result = await runWithSpinner(() => runTouchTest({ timeoutMs: 5 * 60 * 1000 }), {
      title,
      message: 'Đang mở trang kiểm tra cảm ứng trong trình duyệt',
      hint: 'Dùng ngón tay chạm 9 vòng tròn — chuột/bàn phím không có tác dụng. Hoàn tất hoặc đóng tab để quay lại…',
    });
  } catch (error) {
    await showErrorAndReturn(title, error);
    return;
  }
  await runPager({
    getLines: (w) => buildTouchResultLines(info, result, { width: w }),
    footer: FOOTER_DEFAULT,
  });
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
    ['kiem-tra touch', 'Kiểm tra màn hình cảm ứng (menu chỉ hiện khi máy có cảm ứng)'],
    ['kiem-tra virus [--scan]', 'Kiểm tra virus & bảo mật (--scan: quét nhanh Defender)'],
    ['kiem-tra logs [--days 7]', 'Xem log System + Application'],
    ['kiem-tra info | hardware | network', 'Xem nhanh từng nhóm thông tin'],
    ['kiem-tra report [--output file]', 'Tạo báo cáo tổng hợp và lưu file .txt'],
    ['kiem-tra background [tuỳ chọn]', 'Chạy nền ẩn: --status, --once, --start, --stop, --interval N'],
    ['kiem-tra autostart <lệnh>', 'Tự khởi động cùng Windows: install, uninstall, status'],
    ['kiem-tra <lệnh> --json', 'Xuất dữ liệu JSON (info, touch, virus, logs, hardware, network, report, background, autostart)'],
    ['kiem-tra --help', 'Xem toàn bộ tuỳ chọn'],
  ];
  for (const [cmd, desc] of usage) {
    lines.push(`  ${c.boldCyan(cmd.padEnd(34))} ${c.gray(desc)}`);
  }
  lines.push('');

  lines.push(c.bold('PHÍM TẮT'));
  wrap('Menu: ↑/↓ hoặc J/K di chuyển · Enter chọn · phím số chọn nhanh · Q hoặc Esc thoát.', '  ', c.gray);
  wrap('Màn hình xem: ↑/↓ hoặc J/K cuộn · PgUp/PgDn cuộn trang · Home/End đầu/cuối · Enter/Esc/Backspace quay lại menu.', '  ', c.gray);
  wrap('Kiểm tra bàn phím: Esc thoát · phím đã bấm chuyển xanh lá · phím đang giữ có nền xanh (Backspace là phím cần test).', '  ', c.gray);
  wrap('Chạy nền: B bật tự khởi động · T tắt · C chạy nền ngay · D dừng nền · K kiểm tra ngay · R tải lại.', '  ', c.gray);
  lines.push('');

  lines.push(c.bold('LƯU Ý QUAN TRỌNG'));
  wrap('Bàn phím: trên Windows, công cụ dùng low-level keyboard hook để bắt cả phím numpad, media, phím mở rộng và tạm chặn phím không cho gõ ra ngoài trong lúc test. Nhấn Esc để thoát.', '  • ', (s) => c.gray(s));
  wrap('Phím Fn, phím nguồn/Shutdown, G1–G6, RGB, Profile… thường do firmware hoặc phần mềm hãng xử lý nên có thể không gửi tín hiệu bàn phím chuẩn. Sơ đồ vẫn hiển thị các phím này khi nhận diện được bàn phím gaming, nhưng chúng không tính vào tiến độ.', '  • ', (s) => c.gray(s));
  wrap('Ctrl+Alt+Del do Windows xử lý, không thể chặn bằng hook. Hãy giữ cửa sổ terminal ở foreground khi test.', '  • ', (s) => c.gray(s));
  wrap('Kiểm tra virus là kiểm tra nhanh: trạng thái Windows Defender, lịch sử phát hiện, mục khởi động, file hosts, tường lửa và tùy chọn quét nhanh Defender. Không thay thế phần mềm diệt virus chuyên dụng.', '  • ', (s) => c.gray(s));
  wrap('Log máy tính lấy từ System + Application (7 ngày gần nhất, mức Nghiêm trọng/Lỗi/Cảnh báo). Log Security cần quyền Administrator nên không được đọc.', '  • ', (s) => c.gray(s));
  wrap('Màn hình cảm ứng: mục kiểm tra chỉ xuất hiện trong menu khi máy được nhận diện có màn hình cảm ứng. Trang kiểm tra mở cục bộ trên 127.0.0.1 và chỉ tính thao tác cảm ứng (ngón tay); chuột, bàn di chuột, bút và bàn phím không có tác dụng.', '  • ', (s) => c.gray(s));
  wrap('Chạy nền: tiến trình ẩn chỉ kiểm tra Defender, dung lượng ổ đĩa, pin và tải CPU, ghi trạng thái vào thư mục dữ liệu người dùng. Tự khởi động cùng Windows dùng HKCU Run (không cần quyền Administrator) và chỉ bật khi bạn chọn.', '  • ', (s) => c.gray(s));
  wrap('Mọi dữ liệu được xử lý cục bộ trên máy, không gửi lên Internet. Báo cáo chỉ được lưu khi bạn chọn xuất báo cáo.', '  • ', (s) => c.gray(s));
  return lines;
}

export async function openAboutView() {
  await runPager({
    getLines: (w) => buildAboutLines(w),
    footer: FOOTER_DEFAULT,
  });
}

export const FOOTER_BACKGROUND = 'B: bật tự khởi động  ·  T: tắt  ·  C: chạy nền  ·  D: dừng nền  ·  K: kiểm tra ngay  ·  R: tải lại  ·  Esc/Backspace: quay lại';

export async function openBackgroundView() {
  const title = 'CHẠY NỀN & TỰ KHỞI ĐỘNG';
  let notice = null; // { tone: 'ok'|'warn', text: string }

  for (;;) {
    let status;
    let autostart;
    try {
      status = await getBackgroundStatus();
      autostart = await getAutostartStatus({ dir: status.paths.dir });
    } catch (error) {
      await showErrorAndReturn(title, error);
      return;
    }

    const reason = await runPager({
      getLines: (w) => {
        const lines = [];
        if (notice) {
          const tone = notice.tone === 'ok' ? c.green : c.yellow;
          for (const part of wrapText(notice.text, w - 2, { maxLines: 4 })) lines.push(tone(part));
          lines.push('');
        }
        lines.push(...buildBackgroundStatusLines({ status, autostart, width: w }));
        return lines;
      },
      footer: FOOTER_BACKGROUND,
      onKey: (key) => {
        if (key.ctrl || key.meta) return undefined;
        const name = String(key.name || '').toLowerCase();
        if (name === 'b') return 'autostart-on';
        if (name === 't') return 'autostart-off';
        if (name === 'c') return 'start';
        if (name === 'd') return 'stop';
        if (name === 'k') return 'once';
        if (name === 'r') return 'reload';
        return undefined;
      },
    });

    if (reason === 'autostart-on') {
      try {
        const result = await runWithSpinner(() => installAutostart({ dir: status.paths.dir }), {
          title,
          message: 'Đang bật tự khởi động cùng Windows',
          hint: 'Ghi HKCU Run, tạo launcher ẩn và khởi động tiến trình nền…',
        });
        const background = result.background || {};
        notice = {
          tone: 'ok',
          text: background.started
            ? `Đã bật tự khởi động cùng Windows (HKCU Run: ${result.registryName}) và chạy nền ẩn (PID ${background.pid}, mỗi ${result.intervalMinutes} phút).`
            : background.alreadyRunning
              ? `Đã bật tự khởi động cùng Windows (HKCU Run: ${result.registryName}). Tiến trình nền đang chạy sẵn.`
              : `Đã bật tự khởi động cùng Windows nhưng chưa khởi động được nền ngay: ${background.error || 'lỗi không rõ'}.`,
        };
      } catch (error) {
        notice = { tone: 'warn', text: `Chưa bật được tự khởi động: ${errorMessage(error)}` };
      }
      continue;
    }

    if (reason === 'autostart-off') {
      try {
        const result = await runWithSpinner(() => uninstallAutostart({ dir: status.paths.dir }), {
          title,
          message: 'Đang tắt tự khởi động cùng Windows',
          hint: 'Xoá HKCU Run, launcher ẩn và dừng tiến trình nền…',
        });
        notice = {
          tone: 'ok',
          text: result.removedRegistry || result.launcherRemoved
            ? 'Đã tắt tự khởi động cùng Windows và dọn launcher.'
            : 'Tự khởi động vốn chưa được bật.',
        };
      } catch (error) {
        notice = { tone: 'warn', text: `Chưa tắt được tự khởi động: ${errorMessage(error)}` };
      }
      continue;
    }

    if (reason === 'start') {
      try {
        const result = await runWithSpinner(() => startBackground({ dir: status.paths.dir }), {
          title,
          message: 'Đang khởi động tiến trình nền ẩn',
          hint: 'Tách tiến trình riêng, không mở cửa sổ…',
        });
        notice = {
          tone: result.started || result.alreadyRunning ? 'ok' : 'warn',
          text: result.started
            ? `Đã khởi động tiến trình nền ẩn (PID ${result.pid}, kiểm tra mỗi ${result.intervalMinutes} phút).`
            : result.alreadyRunning
              ? 'Tiến trình nền đang chạy sẵn.'
              : `Chưa khởi động được tiến trình nền: ${result.error || 'lỗi không rõ'}`,
        };
      } catch (error) {
        notice = { tone: 'warn', text: `Chưa khởi động được tiến trình nền: ${errorMessage(error)}` };
      }
      continue;
    }

    if (reason === 'stop') {
      try {
        const result = await stopBackground({ dir: status.paths.dir });
        notice = result.error
          ? { tone: 'warn', text: `Chưa dừng được tiến trình nền: ${result.error}` }
          : { tone: 'ok', text: result.wasRunning ? 'Đã dừng tiến trình nền.' : 'Không có tiến trình nền nào đang chạy.' };
      } catch (error) {
        notice = { tone: 'warn', text: `Chưa dừng được tiến trình nền: ${errorMessage(error)}` };
      }
      continue;
    }

    if (reason === 'once') {
      let onceStatus;
      try {
        onceStatus = await runWithSpinner(() => runBackgroundOnce(), {
          title: 'KIỂM TRA NỀN — MỘT LẦN',
          message: 'Đang kiểm tra Defender, ổ đĩa, pin và tải CPU',
          hint: 'Chỉ đọc dữ liệu, không thay đổi cấu hình…',
        });
      } catch (error) {
        notice = { tone: 'warn', text: `Không chạy được kiểm tra nền: ${errorMessage(error)}` };
        continue;
      }
      await runPager({
        getLines: (w) => buildBackgroundOnceLines(onceStatus, { width: w }),
        footer: FOOTER_DEFAULT,
      });
      notice = { tone: 'ok', text: 'Đã hoàn tất kiểm tra nền một lần (không ảnh hưởng tiến trình nền).' };
      continue;
    }

    if (reason === 'reload') {
      notice = null;
      continue;
    }
    break;
  }
}

/** Điều phối mục được chọn trong menu. */
export async function runAction(id, context = {}) {
  switch (id) {
    case 'system': await openSystemView(); break;
    case 'keyboard': await openKeyboardView(); break;
    case 'touch': await openTouchView(context); break;
    case 'security': await openSecurityView(); break;
    case 'logs': await openLogsView(); break;
    case 'hardware': await openHardwareView(); break;
    case 'network': await openNetworkView(); break;
    case 'report': await openReportView(); break;
    case 'background': await openBackgroundView(); break;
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
