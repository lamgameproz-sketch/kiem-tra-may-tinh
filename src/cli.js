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
import { runMenu, platformLabel } from './menu.js';
import { runPager } from './pager.js';
import {
  FOOTER_DEFAULT,
  buildErrorLines,
  buildAboutLines,
  runAction,
  runDataScreen,
  openSecurityView,
  openKeyboardView,
} from './actions.js';
import { getSystemInfo, buildSystemLines } from './checks/system.js';
import { getSecurityReport, renderSecurityLines, runDefenderQuickScan } from './checks/security.js';
import { getEventLogs, renderLogsLines } from './checks/logs.js';
import { getHardwareReport, renderHardwareLines } from './checks/hardware.js';
import { getNetworkReport, renderNetworkLines } from './checks/network.js';
import {
  collectFullReport,
  saveReportFile,
  defaultReportFilename,
  reportSummaryLines,
} from './checks/report.js';

export const ALIASES = {
  menu: 'menu',
  info: 'info', system: 'info', sys: 'info',
  keyboard: 'keyboard', key: 'keyboard', keys: 'keyboard', 'ban-phim': 'keyboard',
  virus: 'virus', security: 'virus', 'bao-mat': 'virus',
  logs: 'logs', log: 'logs',
  hardware: 'hardware',
  network: 'network', net: 'network',
  report: 'report',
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
  lines.push(c.gray('Chẩn đoán nhanh máy tính bằng tiếng Việt: bàn phím, virus, log, phần cứng, mạng.'));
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
    ['virus, security', 'Kiểm tra virus & bảo mật'],
    ['logs', 'Log System + Application (mặc định 7 ngày)'],
    ['hardware', 'Sức khỏe ổ đĩa, dung lượng, RAM, pin, tải CPU'],
    ['network', 'Bộ điều hợp, IP, gateway, DNS, ping, TCP'],
    ['report', 'Báo cáo tổng hợp, lưu file .txt'],
    ['about', 'Hướng dẫn & thông tin'],
  ];
  for (const [name, desc] of commands) lines.push(`  ${c.boldCyan(name.padEnd(20))} ${desc}`);
  lines.push('');
  lines.push(h('TUỲ CHỌN CHUNG'));
  const common = [
    ['--json', 'Xuất JSON (info, virus, logs, hardware, network, report)'],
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
  ];
  for (const [name, desc] of extra) lines.push(`  ${c.bold(name.padEnd(20))} ${desc}`);
  lines.push('');
  lines.push(h('VÍ DỤ'));
  for (const ex of [
    'kiem-tra',
    'kiem-tra keyboard',
    'kiem-tra virus --scan',
    'kiem-tra logs --days 3 --no-color',
    'kiem-tra info --json > thong-tin.json',
    'kiem-tra report --output "C:\\Users\\me\\Desktop\\bao-cao.txt"',
  ]) lines.push(`  ${c.gray('$')} ${ex}`);
  lines.push('');
  lines.push(h('GHI CHÚ'));
  lines.push(c.gray('  • Menu, kiểm tra bàn phím và trình xem cuộn cần cửa sổ terminal tương tác (TTY).'));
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
  if (opts.json) {
    const jsonCommands = ['info', 'virus', 'logs', 'hardware', 'network', 'report'];
    if (!jsonCommands.includes(command)) errors.push(`Lệnh ${command} không hỗ trợ --json.`);
  }
  if (command === 'report') {
    if (opts.json && (opts.output !== null || opts.stdout)) errors.push('Không kết hợp --json với --output hoặc --stdout.');
    if (opts.stdout && opts.output !== null) errors.push('Không kết hợp --stdout với --output.');
  }
  return errors;
}

async function launchInteractive() {
  enterFullScreen();
  let exitCode = 0;
  try {
    let meta = { platformLabel: platformLabel() };
    try {
      meta = { hostname: os.hostname(), user: os.userInfo().username, platformLabel: platformLabel() };
    } catch { /* bỏ qua */ }
    let lastIndex = 0;
    for (;;) {
      const choice = await runMenu({ initialIndex: lastIndex, meta });
      if (choice.id === 'quit') break;
      lastIndex = choice.index;
      try {
        await runAction(choice.id);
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
    const hasSpecific = opts.json || opts.scan || opts.daysSet || opts.output !== null || opts.stdout || opts.compat;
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
