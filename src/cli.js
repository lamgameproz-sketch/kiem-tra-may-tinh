// Điểm vào CLI: phân tích tham số, menu tương tác và các lệnh in trực tiếp / JSON.

import os from 'node:os';
import {
  c,
  setColorEnabled,
  enterFullScreen,
  leaveFullScreen,
  showCursor,
} from './ui.js';
import { errorMessage, formatDate } from './util.js';
import { VERSION, REPOSITORY_URL } from './version.js';
import { runMenu, platformLabel, buildMenuItems } from './menu.js';
import { runPager, runWithSpinner } from './pager.js';
import {
  FOOTER_DEFAULT,
  buildErrorLines,
  buildAboutLines,
  runAction,
  runDataScreen,
  openSecurityView,
  openKeyboardView,
  openTouchView,
} from './actions.js';
import { getSystemInfo, buildSystemLines } from './checks/system.js';
import { getSecurityReport, renderSecurityLines, runDefenderQuickScan } from './checks/security.js';
import { getEventLogs, renderLogsLines } from './checks/logs.js';
import { getHardwareReport, renderHardwareLines } from './checks/hardware.js';
import { getNetworkReport, renderNetworkLines } from './checks/network.js';
import { getTouchscreenInfo, describeTouchscreen } from './touch/detect.js';
import {
  collectFullReport,
  saveReportFile,
  defaultReportFilename,
  reportSummaryLines,
} from './checks/report.js';
import {
  BACKGROUND_DEFAULT_INTERVAL,
  BACKGROUND_MIN_INTERVAL,
  BACKGROUND_MAX_INTERVAL,
  getBackgroundDir,
  getBackgroundStatus,
  getAutostartStatus,
  startBackground,
  stopBackground,
  installAutostart,
  uninstallAutostart,
  runBackgroundDaemon,
  runBackgroundOnce,
  buildBackgroundStatusLines,
  buildBackgroundOnceLines,
  buildBackgroundStartLines,
  buildBackgroundStopLines,
  buildAutostartResultLines,
} from './background.js';

export const ALIASES = {
  menu: 'menu',
  info: 'info', system: 'info', sys: 'info',
  keyboard: 'keyboard', key: 'keyboard', keys: 'keyboard', 'ban-phim': 'keyboard',
  touch: 'touch', touchscreen: 'touch', 'cam-ung': 'touch', 'man-hinh-cam-ung': 'touch',
  virus: 'virus', security: 'virus', 'bao-mat': 'virus',
  logs: 'logs', log: 'logs',
  hardware: 'hardware',
  network: 'network', net: 'network',
  report: 'report',
  background: 'background', bg: 'background', 'chay-nen': 'background',
  autostart: 'autostart', 'tu-khoi-dong': 'autostart',
  about: 'about',
  help: 'help',
  version: 'version',
};

export function parseArgs(argv) {
  const opts = {
    command: null,
    json: false,
    color: null,
    noPager: false,
    scan: false,
    days: 7,
    daysSet: false,
    output: null,
    stdout: false,
    compat: false,
    help: false,
    version: false,
    interval: BACKGROUND_DEFAULT_INTERVAL,
    intervalSet: false,
    backgroundAction: null,
    subcommand: null,
  };
  const errors = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      if (i + 1 < argv.length) errors.push(`Đối số không hợp lệ: ${argv[i + 1]}`);
      break;
    }
    if (arg === '--help' || arg === '-h') { opts.help = true; continue; }
    if (arg === '--version' || arg === '-v') { opts.version = true; continue; }
    if (arg === '--json') { opts.json = true; continue; }
    if (arg === '--no-color') { opts.color = false; continue; }
    if (arg === '--color') { opts.color = true; continue; }
    if (arg === '--no-pager') { opts.noPager = true; continue; }
    if (arg === '--scan') { opts.scan = true; continue; }
    if (arg === '--compat') { opts.compat = true; continue; }
    if (arg === '--stdout') { opts.stdout = true; continue; }
    if (arg === '--status' || arg === '--once' || arg === '--start' || arg === '--stop' || arg === '--run') {
      const action = arg.slice(2);
      if (opts.backgroundAction && opts.backgroundAction !== action) {
        errors.push('Chỉ chọn một trong các tuỳ chọn --status, --once, --start, --stop, --run.');
      } else {
        opts.backgroundAction = action;
      }
      continue;
    }

    if (arg === '--interval' || arg.startsWith('--interval=')) {
      let value;
      if (arg.startsWith('--interval=')) value = arg.slice('--interval='.length);
      else {
        value = argv[i + 1];
        i += 1;
      }
      if (value === undefined) {
        errors.push('Thiếu giá trị cho --interval (phút, 1-1440).');
      } else if (!/^\d+$/.test(value) || Number(value) < BACKGROUND_MIN_INTERVAL || Number(value) > BACKGROUND_MAX_INTERVAL) {
        errors.push(`--interval phải là số nguyên từ ${BACKGROUND_MIN_INTERVAL} đến ${BACKGROUND_MAX_INTERVAL} (phút).`);
      } else {
        opts.interval = Number(value);
        opts.intervalSet = true;
      }
      continue;
    }

    if (arg === '--days' || arg.startsWith('--days=')) {
      let value;
      if (arg.startsWith('--days=')) value = arg.slice('--days='.length);
      else {
        value = argv[i + 1];
        i += 1;
      }
      if (value === undefined) {
        errors.push('Thiếu giá trị cho --days (ví dụ: --days 7).');
      } else if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 90) {
        errors.push('--days phải là số nguyên từ 1 đến 90.');
      } else {
        opts.days = Number(value);
        opts.daysSet = true;
      }
      continue;
    }

    if (arg === '--output' || arg === '-o' || arg.startsWith('--output=')) {
      let value;
      if (arg.startsWith('--output=')) value = arg.slice('--output='.length);
      else {
        value = argv[i + 1];
        i += 1;
      }
      if (value === undefined || !String(value).trim() || String(value).startsWith('-')) {
        errors.push('Thiếu đường dẫn cho --output (ví dụ: --output bao-cao.txt).');
      } else {
        opts.output = value;
      }
      continue;
    }

    if (arg.startsWith('-')) {
      errors.push(`Tuỳ chọn không hợp lệ: ${arg}`);
      continue;
    }
    if (!opts.command) opts.command = arg;
    else if (!opts.subcommand && ALIASES[opts.command] === 'autostart') opts.subcommand = arg;
    else errors.push(`Đối số không hợp lệ: ${arg}`);
  }

  return { opts, errors };
}

function initializeColor(argv) {
  const noColor = argv.includes('--no-color');
  const forceColor = argv.includes('--color');
  if (noColor) setColorEnabled(false);
  else if (forceColor) setColorEnabled(true);
  else {
    setColorEnabled(Boolean(process.stdout.isTTY) && !process.env.NO_COLOR && process.env.TERM !== 'dumb');
  }
}

function printLines(lines) {
  process.stdout.write(`${lines.join('\n')}\n`);
}

function writeJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function printError(message) {
  process.stderr.write(`${c.boldRed('Lỗi:')} ${message}\n`);
}

export function buildHelpLines() {
  const h = (s) => c.boldCyan(s);
  const cmd = (s) => `  ${c.boldWhite(s.padEnd(34))} ${c.gray('')}`;
  const lines = [];
  lines.push(`${c.boldCyan('KIỂM TRA MÁY TÍNH')}  ${c.gray(`·  kiem-tra v${VERSION}`)}`);
  lines.push(c.gray('Chẩn đoán nhanh máy tính bằng tiếng Việt: bàn phím, cảm ứng, virus, log, phần cứng, mạng, chạy nền.'));
  if (REPOSITORY_URL) lines.push(c.gray(`GitHub: ${REPOSITORY_URL}`));
  lines.push('');
  lines.push(h('CÁCH DÙNG'));
  lines.push(`  ${c.bold('kiem-tra')}                       ${c.gray('Mở menu tương tác (mặc định)')}`);
  lines.push(`  ${c.bold('kiem-tra')} <lệnh> [tuỳ chọn]     ${c.gray('Chạy trực tiếp một chức năng')}`);
  lines.push('');
  lines.push(h('CÁC LỆNH'));
  const commands = [
    ['menu', 'Mở menu tương tác'],
    ['info, system', 'Tổng quan hệ thống (CPU, RAM, OS, ổ đĩa, uptime)'],
    ['keyboard', 'Kiểm tra bàn phím (cần terminal tương tác)'],
    ['touch', 'Kiểm tra màn hình cảm ứng (menu chỉ hiện khi máy có cảm ứng)'],
    ['virus, security', 'Kiểm tra virus & bảo mật'],
    ['logs', 'Log System + Application (mặc định 7 ngày)'],
    ['hardware', 'Sức khỏe ổ đĩa, dung lượng, RAM, pin, tải CPU'],
    ['network', 'Bộ điều hợp, IP, gateway, DNS, ping, TCP'],
    ['report', 'Báo cáo tổng hợp, lưu file .txt'],
    ['background', 'Xem/tắt/bật tiến trình nền ẩn và kiểm tra nền một lần'],
    ['autostart <lệnh>', 'Tự khởi động cùng Windows: install | uninstall | status'],
    ['about', 'Hướng dẫn & thông tin'],
  ];
  for (const [name, desc] of commands) lines.push(`  ${c.boldCyan(name.padEnd(20))} ${desc}`);
  lines.push('');
  lines.push(h('TUỲ CHỌN CHUNG'));
  const common = [
    ['--json', 'Xuất JSON (info, touch, virus, logs, hardware, network, report, background, autostart)'],
    ['--no-color / --color', 'Tắt / bật màu (mặc định tự nhận biết terminal)'],
    ['--no-pager', 'In trực tiếp ra màn hình, không mở trình xem cuộn'],
    ['-h, --help', 'Hiển thị trợ giúp này'],
    ['-v, --version', 'Hiển thị phiên bản'],
  ];
  for (const [name, desc] of common) lines.push(`  ${c.bold(name.padEnd(20))} ${desc}`);
  lines.push('');
  lines.push(h('TUỲ CHỌN RIÊNG'));
  const extra = [
    ['keyboard --compat', 'Dùng chế độ đọc phím terminal (nếu hook Windows bị chặn)'],
    ['virus --scan', 'Quét nhanh bằng Windows Defender (có thể mất vài phút)'],
    ['logs --days <1-90>', 'Số ngày lấy log (mặc định 7)'],
    ['report --output <file>', 'Lưu báo cáo vào đường dẫn chỉ định'],
    ['report --stdout', 'In toàn bộ báo cáo ra màn hình, không lưu file'],
    ['background --status', 'Xem trạng thái tiến trình nền và tự khởi động (mặc định)'],
    ['background --once', 'Kiểm tra nền một lần rồi in kết quả'],
    ['background --start', 'Khởi động tiến trình nền ẩn (không cần tự khởi động)'],
    ['background --stop', 'Dừng tiến trình nền đang chạy'],
    ['background --run', 'Vòng lặp nền ẩn (dùng nội bộ bởi --start / launcher)'],
    [`background --interval <${BACKGROUND_MIN_INTERVAL}-${BACKGROUND_MAX_INTERVAL}>`, 'Chu kỳ kiểm tra nền tính bằng phút (mặc định 15)'],
    ['autostart install [--interval N]', 'Bật tự khởi động cùng Windows (HKCU Run) và chạy nền'],
    ['autostart uninstall', 'Tắt tự khởi động cùng Windows và dừng tiến trình nền'],
    ['autostart status', 'Xem trạng thái tự khởi động (giống background --status)'],
  ];
  for (const [name, desc] of extra) lines.push(`  ${c.bold(name.padEnd(30))} ${desc}`);
  lines.push('');
  lines.push(h('VÍ DỤ'));
  for (const ex of [
    'kiem-tra',
    'kiem-tra keyboard',
    'kiem-tra touch',
    'kiem-tra virus --scan',
    'kiem-tra logs --days 3 --no-color',
    'kiem-tra info --json > thong-tin.json',
    'kiem-tra report --output "C:\\Users\\me\\Desktop\\bao-cao.txt"',
    'kiem-tra background --once',
    'kiem-tra autostart install --interval 15',
  ]) lines.push(`  ${c.gray('$')} ${ex}`);
  lines.push('');
  lines.push(h('GHI CHÚ'));
  lines.push(c.gray('  • Menu, kiểm tra bàn phím/cảm ứng và trình xem cuộn cần cửa sổ terminal tương tác (TTY).'));
  lines.push(c.gray('  • Trong màn hình xem, nhấn Enter/Esc/Backspace để quay lại menu; ở menu nhấn Q/Esc để thoát.'));
  lines.push(c.gray('  • Mục "Kiểm tra màn hình cảm ứng" chỉ hiện trong menu khi máy được nhận diện có màn hình cảm ứng;'));
  lines.push(c.gray('    trang kiểm tra mở cục bộ và chỉ tính thao tác cảm ứng, không nhận chuột/bàn phím.'));
  lines.push(c.gray('  • Tiến trình nền ẩn chỉ đọc Defender, dung lượng ổ đĩa, pin, tải CPU và không gửi dữ liệu đi đâu.'));
  lines.push(c.gray('  • Kiểm tra virus là kiểm tra nhanh (Defender + dấu hiệu khởi động/hosts), không thay thế'));
  lines.push(c.gray('    phần mềm diệt virus chuyên dụng.'));
  lines.push(c.gray('  • Dữ liệu được xử lý cục bộ trên máy, không gửi lên Internet.'));
  return lines;
}

function validateOptions(command, opts) {
  const errors = [];
  if (opts.scan && command !== 'virus') errors.push('Tuỳ chọn --scan chỉ dùng cho lệnh virus.');
  if (opts.daysSet && command !== 'logs') errors.push('Tuỳ chọn --days chỉ dùng cho lệnh logs.');
  if ((opts.output !== null || opts.stdout) && command !== 'report') errors.push('Tuỳ chọn --output/--stdout chỉ dùng cho lệnh report.');
  if (opts.compat && command !== 'keyboard') errors.push('Tuỳ chọn --compat chỉ dùng cho lệnh keyboard.');

  if (opts.backgroundAction && command !== 'background') {
    errors.push('Các tuỳ chọn --status/--once/--start/--stop/--run chỉ dùng cho lệnh background.');
  }
  if (command === 'background' && opts.subcommand) {
    errors.push(`Đối số không hợp lệ cho lệnh background: ${opts.subcommand}.`);
  }
  if (command === 'background' && opts.json && opts.backgroundAction === 'run') {
    errors.push('Không dùng --json với background --run.');
  }
  if (command !== 'background' && command !== 'autostart' && opts.intervalSet) {
    errors.push('Tuỳ chọn --interval chỉ dùng cho lệnh background hoặc autostart install.');
  }
  if (command === 'background' && opts.intervalSet) {
    const action = opts.backgroundAction || 'status';
    if (action !== 'run' && action !== 'start') {
      errors.push('--interval chỉ dùng với background --start hoặc background --run.');
    }
  }

  if (command === 'autostart') {
    const sub = opts.subcommand || 'status';
    if (!['install', 'uninstall', 'status'].includes(sub)) {
      errors.push(`Lệnh con không hợp lệ cho autostart: ${opts.subcommand}. Dùng install, uninstall hoặc status.`);
    } else if (opts.intervalSet && sub !== 'install') {
      errors.push('--interval chỉ dùng với autostart install.');
    }
  } else if (command && opts.subcommand) {
    errors.push(`Đối số không hợp lệ: ${opts.subcommand}`);
  }

  if (opts.json) {
    const jsonCommands = ['info', 'touch', 'virus', 'logs', 'hardware', 'network', 'report', 'background', 'autostart'];
    if (!jsonCommands.includes(command)) errors.push(`Lệnh ${command} không hỗ trợ --json.`);
  }
  if (command === 'report') {
    if (opts.json && (opts.output !== null || opts.stdout)) errors.push('Không kết hợp --json với --output hoặc --stdout.');
    if (opts.stdout && opts.output !== null) errors.push('Không kết hợp --stdout với --output.');
  }
  return errors;
}

async function detectTouchscreenForMenu() {
  try {
    return await runWithSpinner(() => getTouchscreenInfo(), {
      title: 'KIỂM TRA MÁY TÍNH',
      message: 'Đang nhận diện màn hình cảm ứng',
      hint: 'Mục kiểm tra cảm ứng chỉ hiện trong menu nếu máy có màn hình cảm ứng…',
    });
  } catch {
    return null;
  }
}

async function launchInteractive() {
  enterFullScreen();
  let exitCode = 0;
  try {
    let meta = { platformLabel: platformLabel() };
    try {
      meta = { hostname: os.hostname(), user: os.userInfo().username, platformLabel: platformLabel() };
    } catch { /* bỏ qua */ }
    const touchscreen = await detectTouchscreenForMenu();
    const items = buildMenuItems({ touchscreen });
    let lastIndex = 0;
    for (;;) {
      const choice = await runMenu({ initialIndex: lastIndex, meta, items });
      if (choice.id === 'quit') break;
      lastIndex = choice.index;
      try {
        await runAction(choice.id, { touchscreen });
      } catch (error) {
        await runPager({
          getLines: (w) => buildErrorLines('LỖI', errorMessage(error), w),
          footer: FOOTER_DEFAULT,
        });
      }
    }
  } catch (error) {
    printError(errorMessage(error));
    exitCode = 1;
  } finally {
    leaveFullScreen();
    showCursor();
  }
  return exitCode;
}

async function handleKeyboard(opts) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    printError('Lệnh keyboard cần chạy trong terminal tương tác (TTY).');
    return 1;
  }
  enterFullScreen();
  try {
    await openKeyboardView({ forceCompat: opts.compat });
  } finally {
    leaveFullScreen();
    showCursor();
  }
  return 0;
}

async function handleTouch(opts) {
  if (opts.json) {
    writeJson(await getTouchscreenInfo());
    return 0;
  }
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  if (!interactive) {
    const info = await getTouchscreenInfo();
    const lines = [
      c.boldCyan('KIỂM TRA MÀN HÌNH CẢM ỨNG'),
      c.gray('─'.repeat(60)),
      `  ${describeTouchscreen(info)}`,
    ];
    if (info.detected) {
      lines.push(c.gray('  Cần chạy trong terminal tương tác (TTY) để mở trang kiểm tra cảm ứng trong trình duyệt.'));
    } else {
      lines.push(c.gray('  Mục "Kiểm tra màn hình cảm ứng" sẽ không hiện trong menu trên máy này.'));
    }
    printLines(lines);
    return 0;
  }
  enterFullScreen();
  try {
    await openTouchView();
  } finally {
    leaveFullScreen();
    showCursor();
  }
  return 0;
}

async function handleBackground(opts) {
  const action = opts.backgroundAction || 'status';

  if (action === 'run') {
    // Vòng lặp nền ẩn, thường được gọi bởi --start hoặc launcher.vbs.
    await runBackgroundDaemon({ intervalMinutes: opts.interval, dir: getBackgroundDir() });
    return 0;
  }

  if (action === 'once') {
    const status = await runBackgroundOnce();
    if (opts.json) {
      writeJson(status);
      return 0;
    }
    printLines(buildBackgroundOnceLines(status, { width: 100 }));
    return 0;
  }

  if (action === 'start') {
    const result = await startBackground({ intervalMinutes: opts.interval });
    if (opts.json) {
      writeJson(result);
      return result.started || result.alreadyRunning ? 0 : 1;
    }
    printLines(buildBackgroundStartLines(result, { width: 100 }));
    return result.started || result.alreadyRunning ? 0 : 1;
  }

  if (action === 'stop') {
    const result = await stopBackground();
    if (opts.json) {
      writeJson(result);
      return result.error ? 1 : 0;
    }
    printLines(buildBackgroundStopLines(result, { width: 100 }));
    return result.error ? 1 : 0;
  }

  const status = await getBackgroundStatus();
  const autostart = await getAutostartStatus({ dir: status.paths.dir });
  if (opts.json) {
    writeJson({ status, autostart });
    return 0;
  }
  const render = (w) => buildBackgroundStatusLines({ status, autostart, width: w });
  const interactive = process.stdin.isTTY && process.stdout.isTTY && !opts.noPager;
  if (interactive) {
    enterFullScreen();
    try {
      await runPager({ getLines: render, footer: FOOTER_DEFAULT });
    } finally {
      leaveFullScreen();
      showCursor();
    }
  } else {
    printLines(render(100));
  }
  return 0;
}

async function handleAutostart(opts) {
  const sub = opts.subcommand || 'status';
  if (sub === 'status') {
    return handleBackground({ ...opts, backgroundAction: 'status' });
  }
  if (sub === 'install') {
    const result = await installAutostart({ intervalMinutes: opts.interval });
    if (opts.json) {
      writeJson(result);
      return 0;
    }
    printLines(buildAutostartResultLines('install', result, { width: 100 }));
    return 0;
  }
  const result = await uninstallAutostart();
  if (opts.json) {
    writeJson(result);
    return 0;
  }
  printLines(buildAutostartResultLines('uninstall', result, { width: 100 }));
  return 0;
}

async function handleAbout(opts) {
  const interactive = process.stdin.isTTY && process.stdout.isTTY && !opts.noPager;
  if (interactive) {
    enterFullScreen();
    try {
      await runPager({ getLines: (w) => buildAboutLines(w), footer: FOOTER_DEFAULT });
    } finally {
      leaveFullScreen();
      showCursor();
    }
    return 0;
  }
  printLines(buildAboutLines(100));
  return 0;
}

async function handleLogs(opts) {
  const load = () => getEventLogs({ days: opts.days });
  if (opts.json) {
    writeJson(await load());
    return 0;
  }
  const interactive = process.stdin.isTTY && process.stdout.isTTY && !opts.noPager;
  if (interactive) {
    return runDataScreen({
      title: 'KIỂM TRA LOG MÁY TÍNH',
      message: `Đang đọc log System + Application trong ${opts.days} ngày gần nhất`,
      hint: 'Chỉ lấy sự kiện Nghiêm trọng / Lỗi / Cảnh báo…',
      load,
      render: (data, w) => renderLogsLines(data, w),
    });
  }
  printLines(renderLogsLines(await load(), 100));
  return 0;
}

async function handleSimpleData(kind, opts) {
  const configs = {
    info: {
      title: 'TỔNG QUAN HỆ THỐNG',
      message: 'Đang thu thập thông tin hệ thống',
      hint: 'CPU, RAM, bo mạch chủ, hệ điều hành, ổ đĩa…',
      load: () => getSystemInfo(),
      render: (data, w) => buildSystemLines(data, w),
    },
    hardware: {
      title: 'KIỂM TRA PHẦN CỨNG, Ổ ĐĨA & PIN',
      message: 'Đang kiểm tra ổ đĩa, RAM, pin và tải CPU',
      hint: 'Có thể mất vài giây…',
      load: () => getHardwareReport(),
      render: (data, w) => renderHardwareLines(data, w),
    },
    network: {
      title: 'KIỂM TRA MẠNG & KẾT NỐI INTERNET',
      message: 'Đang kiểm tra bộ điều hợp, gateway, DNS, ping và TCP',
      hint: 'Có thể mất vài giây…',
      load: () => getNetworkReport(),
      render: (data, w) => renderNetworkLines(data, w),
    },
  };
  const config = configs[kind];
  if (opts.json) {
    writeJson(await config.load());
    return 0;
  }
  const interactive = process.stdin.isTTY && process.stdout.isTTY && !opts.noPager;
  if (interactive) return runDataScreen(config);
  printLines(config.render(await config.load(), 100));
  return 0;
}

async function handleVirus(opts) {
  const title = 'KIỂM TRA VIRUS & BẢO MẬT';
  const interactive = process.stdin.isTTY && process.stdout.isTTY && !opts.noPager;
  if (interactive && !opts.scan && !opts.json) {
    enterFullScreen();
    try {
      await openSecurityView();
    } finally {
      leaveFullScreen();
      showCursor();
    }
    return 0;
  }

  let scanResult = null;
  if (opts.scan) {
    if (!opts.json) process.stderr.write('Đang quét nhanh bằng Windows Defender… (có thể mất vài phút)\n');
    scanResult = await runDefenderQuickScan();
  }
  let report;
  try {
    report = await getSecurityReport();
  } catch (error) {
    if (opts.json) {
      writeJson({ error: errorMessage(error), scanResult });
    } else {
      printError(errorMessage(error));
    }
    return 1;
  }

  const scanFailed = Boolean(scanResult && !scanResult.ok);
  if (opts.json) {
    writeJson({ ...report, scanResult });
    return scanFailed ? 1 : 0;
  }

  const lines = [];
  if (scanResult) {
    if (scanResult.ok) {
      lines.push(c.green(`✓ Đã quét nhanh bằng Windows Defender lúc ${formatDate(new Date(), { seconds: true })}.`));
    } else {
      lines.push(c.red(`✗ Chưa quét được bằng Windows Defender: ${scanResult.error}`));
      lines.push(c.gray('  Gợi ý: thử chạy lại bằng quyền Administrator, hoặc mở Windows Security để quét thủ công.'));
    }
    lines.push('');
  }
  lines.push(...renderSecurityLines(report, { width: 100, interactive: false }));
  printLines(lines);
  return scanFailed ? 1 : 0;
}

async function handleReport(opts) {
  const showProgress = Boolean(process.stderr.isTTY) && !opts.json;
  if (showProgress) process.stderr.write(`${c.gray('Đang chạy tất cả nhóm kiểm tra…')}\n`);
  let result;
  try {
    result = await collectFullReport();
  } catch (error) {
    printError(errorMessage(error));
    return 1;
  } finally {
    if (showProgress) process.stderr.write('\x1b[1A\x1b[2K\r');
  }

  if (opts.json) {
    writeJson({ meta: result.meta, data: result.data });
    return 0;
  }

  if (opts.stdout) {
    process.stdout.write(result.text);
    return 0;
  }

  const filename = defaultReportFilename(result.meta.hostname, new Date(result.generatedAt));
  let savedPath = null;
  try {
    if (opts.output !== null) {
      savedPath = await saveReportFile(result.text, opts.output, result.meta.hostname);
    } else {
      try {
        savedPath = await saveReportFile(result.text, pathJoin(process.cwd(), filename), result.meta.hostname);
      } catch (firstError) {
        savedPath = await saveReportFile(result.text, pathJoin(os.homedir(), 'Documents', filename), result.meta.hostname);
      }
    }
  } catch (error) {
    printError(`Không lưu được báo cáo: ${errorMessage(error)}`);
    return 1;
  }

  printLines(reportSummaryLines(result, savedPath));
  return 0;
}

// Tránh import path chỉ để nối đường dẫn đơn giản trong thông báo.
function pathJoin(base, name) {
  if (!base) return name;
  const sep = base.includes('\\') ? '\\' : '/';
  return base.endsWith(sep) || base.endsWith('/') ? `${base}${name}` : `${base}${sep}${name}`;
}

/**
 * Hàm chính. Trả về mã thoát (0 thành công, 1 lỗi thực thi, 2 lỗi tham số).
 * @param {string[]} argv
 */
export async function main(argv = process.argv.slice(2)) {
  initializeColor(argv);
  const { opts, errors } = parseArgs(argv);
  const rawCommand = opts.command;
  const command = rawCommand ? (ALIASES[rawCommand] || null) : null;

  if (opts.help || command === 'help') {
    printLines(buildHelpLines());
    return 0;
  }
  if (opts.version || command === 'version') {
    process.stdout.write(`kiem-tra ${VERSION}\n`);
    return 0;
  }

  if (errors.length) {
    for (const err of errors) printError(err);
    process.stderr.write('Dùng "kiem-tra --help" để xem hướng dẫn.\n');
    return 2;
  }
  if (rawCommand && !command) {
    printError(`Lệnh không hợp lệ: ${rawCommand}. Dùng "kiem-tra --help" để xem danh sách lệnh.`);
    return 2;
  }

  if (!command) {
    const hasSpecific = opts.json || opts.scan || opts.daysSet || opts.output !== null || opts.stdout || opts.compat
      || opts.intervalSet || Boolean(opts.backgroundAction);
    if (hasSpecific) {
      printError('Cần chỉ định lệnh đi kèm tuỳ chọn này. Dùng "kiem-tra --help" để xem hướng dẫn.');
      return 2;
    }
    if (!(process.stdin.isTTY && process.stdout.isTTY)) {
      // Không có terminal tương tác: hiển thị trợ giúp thay vì treo chờ nhập.
      printLines(buildHelpLines());
      return 0;
    }
    return launchInteractive();
  }

  const optionErrors = validateOptions(command, opts);
  if (optionErrors.length) {
    for (const err of optionErrors) printError(err);
    process.stderr.write('Dùng "kiem-tra --help" để xem hướng dẫn.\n');
    return 2;
  }

  try {
    switch (command) {
      case 'menu': {
        if (!(process.stdin.isTTY && process.stdout.isTTY)) {
          printError('Lệnh menu cần chạy trong terminal tương tác (TTY).');
          return 1;
        }
        return await launchInteractive();
      }
      case 'info':
      case 'hardware':
      case 'network':
        return await handleSimpleData(command, opts);
      case 'logs':
        return await handleLogs(opts);
      case 'virus':
        return await handleVirus(opts);
      case 'keyboard':
        return await handleKeyboard(opts);
      case 'touch':
        return await handleTouch(opts);
      case 'background':
        return await handleBackground(opts);
      case 'autostart':
        return await handleAutostart(opts);
      case 'report':
        return await handleReport(opts);
      case 'about':
        return await handleAbout(opts);
      default:
        printError(`Lệnh không hỗ trợ: ${command}`);
        return 2;
    }
  } catch (error) {
    printError(errorMessage(error));
    return 1;
  }
}
