import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { setColorEnabled, stripAnsi } from '../src/ui.js';
import { VERSION, CLI_NAME, PACKAGE_NAME } from '../src/version.js';
import {
  MENU_ITEMS,
  moveSelection,
  buildMenuLines,
  buildMenuItems,
  quickSelectIndex,
  platformLabel,
} from '../src/menu.js';
import {
  ALIASES,
  parseArgs,
  buildHelpLines,
} from '../src/cli.js';
import { buildAboutLines } from '../src/actions.js';

setColorEnabled(false);

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BIN = fileURLToPath(new URL('../bin/kiem-tra.js', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// ---------------------------------------------------------------------------
// Metadata gói
// ---------------------------------------------------------------------------

test('package.json: tên gói, bin kiem-tra, ESM và engine Node >= 18', () => {
  assert.equal(pkg.name, 'kiem-tra-may-tinh');
  assert.equal(PACKAGE_NAME, 'kiem-tra-may-tinh');
  assert.equal(pkg.bin['kiem-tra'], 'bin/kiem-tra.js');
  assert.equal(CLI_NAME, 'kiem-tra');
  assert.equal(pkg.type, 'module');
  assert.equal(VERSION, pkg.version);
  assert.match(pkg.engines.node, />=\s*18/);
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.main, undefined);
});

test('install.ps1 thuần ASCII, không BOM để `irm ... | iex` chạy được trên PowerShell 5.1 và 7', () => {
  const bytes = readFileSync(new URL('../install.ps1', import.meta.url));
  assert.notDeepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'không được có UTF-8 BOM');
  assert.ok(
    !Array.from(bytes).some((b) => b > 127),
    'chỉ dùng ký tự ASCII để Windows PowerShell 5.1 đọc đúng khi chạy -File',
  );
  const text = bytes.toString('ascii');
  assert.match(text, /install\.ps1 \| iex/);
  assert.match(text, /npm install -g \$tarball/);
  assert.match(text, /-Local/);
  assert.match(text, /throw/);
  assert.doesNotMatch(text, /^\s*exit\s+1\b/m, 'không dùng exit để tránh đóng cửa sổ PowerShell khi chạy qua iex');
});

// ---------------------------------------------------------------------------
// parseArgs & alias
// ---------------------------------------------------------------------------

test('parseArgs: mặc định và các lệnh alias', () => {
  const empty = parseArgs([]);
  assert.equal(empty.opts.command, null);
  assert.equal(empty.opts.days, 7);
  assert.equal(empty.opts.json, false);
  assert.equal(empty.opts.color, null);
  assert.deepEqual(empty.errors, []);

  assert.equal(ALIASES.info, 'info');
  assert.equal(ALIASES.system, 'info');
  assert.equal(ALIASES.sys, 'info');
  assert.equal(ALIASES.security, 'virus');
  assert.equal(ALIASES.net, 'network');
  assert.equal(ALIASES['ban-phim'], 'keyboard');
  assert.equal(ALIASES.touch, 'touch');
  assert.equal(ALIASES['cam-ung'], 'touch');
  assert.equal(ALIASES.bg, 'background');
  assert.equal(ALIASES['chay-nen'], 'background');
  assert.equal(ALIASES.autostart, 'autostart');
  assert.equal(ALIASES['tu-khoi-dong'], 'autostart');
  assert.equal(ALIASES.help, 'help');
  assert.equal(ALIASES.version, 'version');

  for (const cmd of ['info', 'virus', 'logs', 'hardware', 'network', 'report', 'keyboard', 'touch', 'background', 'autostart', 'about', 'menu']) {
    assert.equal(parseArgs([cmd]).opts.command, cmd);
  }
});

test('parseArgs: tuỳ chọn nền, tự khởi động và lệnh con autostart', () => {
  const start = parseArgs(['background', '--start', '--interval', '30']);
  assert.equal(start.opts.command, 'background');
  assert.equal(start.opts.backgroundAction, 'start');
  assert.equal(start.opts.interval, 30);
  assert.equal(start.opts.intervalSet, true);
  assert.deepEqual(start.errors, []);

  const once = parseArgs(['bg', '--once', '--json']);
  assert.equal(once.opts.backgroundAction, 'once');
  assert.equal(once.opts.json, true);
  assert.deepEqual(once.errors, []);

  const auto = parseArgs(['autostart', 'install', '--interval=60', '--json']);
  assert.equal(auto.opts.command, 'autostart');
  assert.equal(auto.opts.subcommand, 'install');
  assert.equal(auto.opts.interval, 60);
  assert.equal(auto.opts.json, true);
  assert.deepEqual(auto.errors, []);

  const status = parseArgs(['autostart']);
  assert.equal(status.opts.command, 'autostart');
  assert.equal(status.opts.subcommand, null);
  assert.equal(status.opts.interval, 15);
  assert.deepEqual(status.errors, []);

  const conflict = parseArgs(['background', '--once', '--start']);
  assert.ok(conflict.errors.some((e) => /Chỉ chọn một/.test(e)));
  const badInterval = parseArgs(['background', '--start', '--interval', '0']);
  assert.ok(badInterval.errors.some((e) => /--interval/.test(e)));
  const missingInterval = parseArgs(['background', '--start', '--interval']);
  assert.ok(missingInterval.errors.some((e) => /--interval/.test(e)));
});

test('parseArgs: tuỳ chọn có giá trị và cờ', () => {
  const a = parseArgs(['logs', '--days', '3', '--no-color', '--no-pager']);
  assert.equal(a.opts.command, 'logs');
  assert.equal(a.opts.days, 3);
  assert.equal(a.opts.daysSet, true);
  assert.equal(a.opts.color, false);
  assert.equal(a.opts.noPager, true);
  assert.deepEqual(a.errors, []);

  const b = parseArgs(['logs', '--days=14']);
  assert.equal(b.opts.days, 14);
  assert.deepEqual(b.errors, []);

  const c = parseArgs(['report', '--output', 'bao cao.txt', '--json']);
  assert.equal(c.opts.output, 'bao cao.txt');
  assert.equal(c.opts.json, true);
  assert.deepEqual(c.errors, []);

  const d = parseArgs(['report', '--output=out.txt', '--stdout']);
  assert.equal(d.opts.output, 'out.txt');
  assert.equal(d.opts.stdout, true);

  const e = parseArgs(['virus', '--scan', '--color']);
  assert.equal(e.opts.scan, true);
  assert.equal(e.opts.color, true);

  const f = parseArgs(['keyboard', '--compat']);
  assert.equal(f.opts.compat, true);

  assert.equal(parseArgs(['-h']).opts.help, true);
  assert.equal(parseArgs(['--help']).opts.help, true);
  assert.equal(parseArgs(['-v']).opts.version, true);
  assert.equal(parseArgs(['--version']).opts.version, true);
});

test('parseArgs: báo lỗi với giá trị thiếu hoặc không hợp lệ', () => {
  const cases = [
    [['logs', '--days', '0'], /--days/],
    [['logs', '--days', '91'], /--days/],
    [['logs', '--days', 'abc'], /--days/],
    [['logs', '--days'], /--days/],
    [['logs', '--days='], /--days/],
    [['report', '--output'], /--output/],
    [['report', '-o', '--json'], /--output|--json/],
    [['info', '--bogus'], /không hợp lệ/],
    [['info', 'extra'], /không hợp lệ/],
  ];
  for (const [argv, expected] of cases) {
    const result = parseArgs(argv);
    assert.ok(result.errors.length > 0, `phải báo lỗi: ${argv.join(' ')}`);
    assert.match(result.errors[0], expected);
  }
});

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------

test('MENU_ITEMS có đủ 9 mục và mô tả tiếng Việt', () => {
  assert.equal(MENU_ITEMS.length, 9);
  assert.deepEqual(MENU_ITEMS.map((i) => i.key), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.deepEqual(
    MENU_ITEMS.map((i) => i.id),
    ['system', 'keyboard', 'security', 'logs', 'hardware', 'network', 'report', 'background', 'about'],
  );
  for (const item of MENU_ITEMS) {
    assert.ok(item.title.length > 3);
    assert.ok(item.desc.length > 10);
  }
  assert.equal(platformLabel('win32'), 'Windows');
  assert.equal(platformLabel('linux'), 'Linux');
  assert.equal(platformLabel('darwin'), 'macOS');
  assert.equal(platformLabel('freebsd'), 'freebsd');
});

test('buildMenuItems ẩn mục cảm ứng khi máy không có màn hình cảm ứng và chèn vào khi có', () => {
  const without = buildMenuItems();
  assert.equal(without.length, 9);
  assert.ok(!without.some((i) => i.id === 'touch'));
  assert.deepEqual(without.map((i) => i.key), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);

  const notTouch = buildMenuItems({ touchscreen: { detected: false } });
  assert.equal(notTouch.length, 9);
  assert.ok(!notTouch.some((i) => i.id === 'touch'));

  const withTouch = buildMenuItems({ touchscreen: { detected: true } });
  assert.equal(withTouch.length, 10);
  assert.deepEqual(withTouch.map((i) => i.id), [
    'system', 'keyboard', 'touch', 'security', 'logs', 'hardware', 'network', 'report', 'background', 'about',
  ]);
  assert.deepEqual(withTouch.map((i) => i.key), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.equal(withTouch[2].title, 'Kiểm tra màn hình cảm ứng');
  assert.match(withTouch[2].desc, /chỉ phản ứng với ngón tay/i);
});

test('quickSelectIndex ánh xạ phím số, 0 cho mục 10 và bỏ qua phím khác', () => {
  assert.equal(quickSelectIndex('1', '1', 9), 0);
  assert.equal(quickSelectIndex('9', '9', 9), 8);
  assert.equal(quickSelectIndex('0', '0', 9), null);
  assert.equal(quickSelectIndex('0', '0', 10), 9);
  assert.equal(quickSelectIndex('', '3', 9), 2);
  assert.equal(quickSelectIndex('5', '5', 4), null);
  assert.equal(quickSelectIndex('a', 'a', 9), null);
  assert.equal(quickSelectIndex('down', '', 9), null);
});

test('moveSelection di chuyển vòng tròn, nhảy đầu/cuối, trang và tự cuộn', () => {
  const meta = { count: 8, visibleCount: 4 };
  assert.deepEqual(moveSelection({ index: 0, scroll: 0 }, 'up', meta), { index: 7, scroll: 4 });
  assert.deepEqual(moveSelection({ index: 7, scroll: 4 }, 'down', meta), { index: 0, scroll: 0 });
  assert.deepEqual(moveSelection({ index: 2, scroll: 0 }, 'down', meta), { index: 3, scroll: 0 });
  assert.deepEqual(moveSelection({ index: 3, scroll: 0 }, 'down', meta), { index: 4, scroll: 1 });
  // Đi lên trong vùng đã cuộn: vẫn giữ nguyên cửa sổ cuộn hiện tại.
  assert.deepEqual(moveSelection({ index: 4, scroll: 1 }, 'up', meta), { index: 3, scroll: 1 });
  assert.deepEqual(moveSelection({ index: 1, scroll: 1 }, 'up', meta), { index: 0, scroll: 0 });
  assert.deepEqual(moveSelection({ index: 5, scroll: 3 }, 'end', meta), { index: 7, scroll: 4 });
  assert.deepEqual(moveSelection({ index: 5, scroll: 3 }, 'home', meta), { index: 0, scroll: 0 });
  assert.deepEqual(moveSelection({ index: 0, scroll: 0 }, 'pageup', meta), { index: 4, scroll: 1 });
  assert.deepEqual(moveSelection({ index: 6, scroll: 3 }, 'pagedown', meta), { index: 2, scroll: 2 });
  // noop kéo scroll theo index hiện tại
  assert.deepEqual(moveSelection({ index: 6, scroll: 0 }, 'noop', meta), { index: 6, scroll: 3 });
  // dữ liệu bất thường được chuẩn hóa
  assert.deepEqual(moveSelection({ index: 99, scroll: -5 }, 'noop', meta), { index: 7, scroll: 4 });
  assert.deepEqual(moveSelection({ index: 0, scroll: 0 }, 'down', { count: 0 }), { index: 0, scroll: 0 });
});

test('buildMenuLines hiển thị tiêu đề, ngữ cảnh, mục đang chọn và mô tả', () => {
  const meta = { hostname: 'PC-TEST', user: 'an', platformLabel: 'Windows' };
  const text = stripAnsi(buildMenuLines({ state: { index: 0, scroll: 0 }, width: 76, rows: 24, meta }).join('\n'));
  assert.match(text, /KIỂM TRA MÁY TÍNH/);
  assert.match(text, /kiem-tra v/);
  assert.match(text, /Máy: PC-TEST\s+·\s+Người dùng: an\s+·\s+Windows/);
  for (const item of MENU_ITEMS) assert.ok(text.includes(item.title), `thiếu mục ${item.title}`);
  assert.match(text, /❯ 1\. Tổng quan hệ thống/);
  assert.match(text, /▸ CPU, RAM, bo mạch chủ/);
  assert.match(text, /1-9: chọn nhanh/);
  assert.doesNotMatch(text, /dùng ↑\/↓ để xem thêm/);

  const second = stripAnsi(buildMenuLines({ state: { index: 1, scroll: 0 }, width: 76, rows: 24, meta }).join('\n'));
  assert.match(second, /❯ 2\. Kiểm tra bàn phím/);
  assert.match(second, /▸ Test phím thường và phím gaming/);
  assert.doesNotMatch(second, /❯ 1\./);

  const last = stripAnsi(buildMenuLines({ state: { index: 8, scroll: 8 }, width: 76, rows: 24, meta }).join('\n'));
  assert.match(last, /❯ 9\. Hướng dẫn & thông tin/);
  assert.match(last, /▸ Cách dùng, phím tắt/);
});

test('buildMenuLines cuộn khi cửa sổ thấp để mục đang chọn luôn hiển thị', () => {
  const meta = { hostname: 'PC-TEST', user: 'an', platformLabel: 'Windows' };
  const lines = buildMenuLines({ state: { index: 8, scroll: 0 }, width: 76, rows: 15, meta });
  const text = stripAnsi(lines.join('\n'));
  assert.match(text, /❯ 9\. Hướng dẫn & thông tin/);
  assert.match(text, /dùng ↑\/↓ để xem thêm/);
  assert.match(text, /4–9\/9/);
  assert.ok(!text.includes('1. Tổng quan hệ thống'));
  assert.match(text, /▸ Cách dùng, phím tắt/);
  assert.ok(lines.length <= 15, `menu vượt quá số dòng: ${lines.length}`);
});

// ---------------------------------------------------------------------------
// Trợ giúp, giới thiệu
// ---------------------------------------------------------------------------

test('buildHelpLines và buildAboutLines chứa hướng dẫn cần thiết', () => {
  const help = stripAnsi(buildHelpLines().join('\n'));
  assert.match(help, /CÁCH DÙNG/);
  assert.match(help, /CÁC LỆNH/);
  assert.match(help, /keyboard/);
  assert.match(help, /virus, security/);
  assert.match(help, /logs/);
  assert.match(help, /--json/);
  assert.match(help, /--days/);
  assert.match(help, /--scan/);
  assert.match(help, /--output/);
  assert.match(help, /--compat/);
  assert.match(help, /--interval/);
  assert.match(help, /autostart/);
  assert.match(help, /touch/);
  assert.match(help, /Backspace/);

  const about = stripAnsi(buildAboutLines(100).join('\n'));
  assert.match(about, /HƯỚNG DẪN & THÔNG TIN/);
  assert.match(about, /kiem-tra keyboard/);
  assert.match(about, /kiem-tra background/);
  assert.match(about, /kiem-tra autostart/);
  assert.match(about, /Enter\/Esc\/Backspace/);
  assert.match(about, /quay lại menu/);
  assert.match(about, /LƯU Ý QUAN TRỌNG/);
  assert.match(about, /không gửi lên Internet/);
  assert.match(about, /Ctrl\+Alt\+Del/);
});

// ---------------------------------------------------------------------------
// Tích hợp CLI (tiến trình con)
// ---------------------------------------------------------------------------

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
    env: { ...process.env, ...(options.env || {}) },
  });
}

test('CLI: --version in đúng phiên bản', () => {
  const res = runCli(['--version']);
  assert.equal(res.status, 0);
  assert.equal(res.stdout.trim(), `kiem-tra ${VERSION}`);
});

test('CLI: --help và không có TTY in trợ giúp', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /CÁC LỆNH/);
  assert.match(help.stdout, /kiem-tra report/);

  const noTty = runCli([]);
  assert.equal(noTty.status, 0);
  assert.match(noTty.stdout, /CÁCH DÙNG/);
});

test('CLI: lỗi tham số trả mã thoát 2', () => {
  const badCases = [
    ['--bogus'], ['filexyz'], ['logs', '--days', '0'], ['virus', '--output', 'x.txt'], ['info', '--scan'],
    ['report', '--json', '--stdout'], ['background', '--once', '--start'], ['background', '--interval', '0'],
    ['background', '--status', '--interval', '5'], ['background', '--run', '--json'],
    ['info', 'extra1', 'extra2'], ['info', '--interval', '5'], ['autostart', 'bogus'],
    ['autostart', 'status', '--interval', '5'], ['autostart', 'status', 'extra'], ['background', '--start', 'extra'],
  ];
  for (const args of badCases) {
    const res = runCli(args);
    assert.equal(res.status, 2, `mã thoát sai cho: ${args.join(' ')}`);
    assert.match(res.stderr, /Lỗi:/);
    assert.match(res.stderr, /kiem-tra --help/);
  }
});

test('CLI: background/autostart --status --json đọc đúng thư mục KIEM_TRA_HOME', () => {
  const home = mkdtempSync(join(tmpdir(), 'kiem-tra-bg-cli-'));
  try {
    const env = { KIEM_TRA_HOME: home };
    const res = runCli(['background', '--status', '--json'], { env });
    assert.equal(res.status, 0, res.stderr);
    const data = JSON.parse(res.stdout);
    assert.equal(data.status.running, false);
    assert.equal(data.status.pid, null);
    assert.equal(data.status.last, null);
    assert.equal(data.status.paths.dir, home);
    assert.equal(data.autostart.supported, process.platform === 'win32');
    assert.equal(typeof data.autostart.enabled, 'boolean');

    const auto = runCli(['autostart', 'status', '--json'], { env });
    assert.equal(auto.status, 0, auto.stderr);
    const autoData = JSON.parse(auto.stdout);
    assert.equal(autoData.status.paths.dir, home);
    assert.equal(autoData.autostart.launcherPath, join(home, 'launcher.vbs'));

    const stop = runCli(['background', '--stop', '--json'], { env });
    assert.equal(stop.status, 0, stop.stderr);
    const stopData = JSON.parse(stop.stdout);
    assert.equal(stopData.wasRunning, false);
    assert.equal(stopData.stopped, false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('CLI: keyboard cần TTY và trả mã thoát 1 khi không có terminal', () => {
  const res = runCli(['keyboard']);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /TTY/);
});
