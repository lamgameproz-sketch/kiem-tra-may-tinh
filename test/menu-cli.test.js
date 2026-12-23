import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { setColorEnabled, stripAnsi } from '../src/ui.js';
import { VERSION, CLI_NAME, PACKAGE_NAME } from '../src/version.js';
import {
  MENU_ITEMS,
  moveSelection,
  buildMenuLines,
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
  assert.equal(ALIASES.help, 'help');
  assert.equal(ALIASES.version, 'version');

  for (const cmd of ['info', 'virus', 'logs', 'hardware', 'network', 'report', 'keyboard', 'about', 'menu']) {
    assert.equal(parseArgs([cmd]).opts.command, cmd);
  }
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

test('MENU_ITEMS có đủ 8 mục và mô tả tiếng Việt', () => {
  assert.equal(MENU_ITEMS.length, 8);
  assert.deepEqual(MENU_ITEMS.map((i) => i.key), ['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.deepEqual(
    MENU_ITEMS.map((i) => i.id),
    ['system', 'keyboard', 'security', 'logs', 'hardware', 'network', 'report', 'about'],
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
  assert.match(text, /1-8: chọn nhanh/);
  assert.doesNotMatch(text, /dùng ↑\/↓ để xem thêm/);

  const second = stripAnsi(buildMenuLines({ state: { index: 1, scroll: 0 }, width: 76, rows: 24, meta }).join('\n'));
  assert.match(second, /❯ 2\. Kiểm tra bàn phím/);
  assert.match(second, /▸ Test phím thường và phím gaming/);
  assert.doesNotMatch(second, /❯ 1\./);

  const last = stripAnsi(buildMenuLines({ state: { index: 7, scroll: 7 }, width: 76, rows: 24, meta }).join('\n'));
  assert.match(last, /❯ 8\. Hướng dẫn & thông tin/);
  assert.match(last, /▸ Cách dùng, phím tắt/);
});

test('buildMenuLines cuộn khi cửa sổ thấp để mục đang chọn luôn hiển thị', () => {
  const meta = { hostname: 'PC-TEST', user: 'an', platformLabel: 'Windows' };
  const lines = buildMenuLines({ state: { index: 7, scroll: 0 }, width: 76, rows: 15, meta });
  const text = stripAnsi(lines.join('\n'));
  assert.match(text, /❯ 8\. Hướng dẫn & thông tin/);
  assert.match(text, /dùng ↑\/↓ để xem thêm/);
  assert.match(text, /3–8\/8/);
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

  const about = stripAnsi(buildAboutLines(100).join('\n'));
  assert.match(about, /HƯỚNG DẪN & THÔNG TIN/);
  assert.match(about, /kiem-tra keyboard/);
  assert.match(about, /LƯU Ý QUAN TRỌNG/);
  assert.match(about, /không gửi lên Internet/);
  assert.match(about, /Ctrl\+Alt\+Del/);
});

// ---------------------------------------------------------------------------
// Tích hợp CLI (tiến trình con)
// ---------------------------------------------------------------------------

function runCli(args) {
  return spawnSync(process.execPath, [BIN, ...args], { cwd: ROOT, encoding: 'utf8', timeout: 15000 });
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
  for (const args of [['--bogus'], ['filexyz'], ['logs', '--days', '0'], ['virus', '--output', 'x.txt'], ['info', '--scan'], ['report', '--json', '--stdout']]) {
    const res = runCli(args);
    assert.equal(res.status, 2, `mã thoát sai cho: ${args.join(' ')}`);
    assert.match(res.stderr, /Lỗi:/);
    assert.match(res.stderr, /kiem-tra --help/);
  }
});

test('CLI: keyboard cần TTY và trả mã thoát 1 khi không có terminal', () => {
  const res = runCli(['keyboard']);
  assert.equal(res.status, 1);
  assert.match(res.stderr, /TTY/);
});
