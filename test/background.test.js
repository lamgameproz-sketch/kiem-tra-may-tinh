import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { setColorEnabled, stripAnsi } from '../src/ui.js';
import {
  BACKGROUND_DEFAULT_INTERVAL,
  BACKGROUND_MIN_INTERVAL,
  BACKGROUND_MAX_INTERVAL,
  AUTOSTART_NAME,
  getBackgroundDir,
  getBackgroundPaths,
  clampIntervalMinutes,
  isProcessAlive,
  normalizeBackgroundSnapshot,
  evaluateBackgroundSnapshot,
  formatBackgroundLogLine,
  runBackgroundDaemon,
  buildVbsLauncher,
  getAutostartCommandValue,
  buildBackgroundStatusLines,
  buildBackgroundOnceLines,
  buildBackgroundStartLines,
  buildBackgroundStopLines,
  buildAutostartResultLines,
} from '../src/background.js';

setColorEnabled(false);

const NOW = new Date('2026-12-23T10:00:00.000Z');

function cleanRaw(overrides = {}) {
  return {
    Defender: {
      Available: true,
      AntivirusEnabled: true,
      RealTimeProtectionEnabled: true,
      BehaviorMonitorEnabled: true,
      SignatureAge: 2,
      SignatureVersion: '1.467.133.0',
      ActiveThreats: 0,
    },
    Disks: [{ Drive: 'C:', FreeBytes: 50 * 1024 ** 3, TotalBytes: 100 * 1024 ** 3 }],
    Battery: [{ ChargePercent: 80, Status: 2 }],
    CpuLoad: 12.5,
    ...overrides,
  };
}

function cleanSnapshot() {
  return normalizeBackgroundSnapshot(cleanRaw(), { platform: 'win32', now: NOW });
}

test('getBackgroundDir và getBackgroundPaths hỗ trợ ghi đè KIEM_TRA_HOME và từng hệ điều hành', () => {
  const winHome = 'C:\\Users\\me';
  assert.equal(
    getBackgroundDir({ env: {}, platform: 'win32', homedir: winHome }),
    path.join(winHome, 'AppData', 'Local', 'kiem-tra-may-tinh'),
  );
  assert.equal(
    getBackgroundDir({ env: { KIEM_TRA_HOME: path.join(winHome, 'custom-kt') }, platform: 'win32', homedir: winHome }),
    path.resolve(path.join(winHome, 'custom-kt')),
  );
  assert.equal(
    getBackgroundDir({ env: {}, platform: 'darwin', homedir: '/Users/me' }),
    path.join('/Users/me', 'Library', 'Application Support', 'kiem-tra-may-tinh'),
  );
  assert.equal(
    getBackgroundDir({ env: {}, platform: 'linux', homedir: '/home/me' }),
    path.join('/home/me', '.local', 'state', 'kiem-tra-may-tinh'),
  );
  assert.equal(
    getBackgroundDir({ env: { XDG_STATE_HOME: '/home/me/.state' }, platform: 'linux', homedir: '/home/me' }),
    path.join('/home/me/.state', 'kiem-tra-may-tinh'),
  );

  const paths = getBackgroundPaths('C:\\data\\kt');
  assert.deepEqual(paths, {
    dir: path.resolve('C:\\data\\kt'),
    lock: path.join(path.resolve('C:\\data\\kt'), 'daemon.json'),
    status: path.join(path.resolve('C:\\data\\kt'), 'status.json'),
    log: path.join(path.resolve('C:\\data\\kt'), 'background.log'),
    launcher: path.join(path.resolve('C:\\data\\kt'), 'launcher.vbs'),
  });
});

test('clampIntervalMinutes và isProcessAlive xử lý biên và giá trị bất thường', () => {
  assert.equal(clampIntervalMinutes(undefined), BACKGROUND_DEFAULT_INTERVAL);
  assert.equal(clampIntervalMinutes('abc'), BACKGROUND_DEFAULT_INTERVAL);
  assert.equal(clampIntervalMinutes(0), BACKGROUND_MIN_INTERVAL);
  assert.equal(clampIntervalMinutes(-10), BACKGROUND_MIN_INTERVAL);
  assert.equal(clampIntervalMinutes(15.6), 16);
  assert.equal(clampIntervalMinutes(99999), BACKGROUND_MAX_INTERVAL);
  assert.equal(BACKGROUND_MIN_INTERVAL, 1);
  assert.equal(BACKGROUND_MAX_INTERVAL, 1440);

  assert.equal(isProcessAlive(process.pid), true);
  assert.equal(isProcessAlive(0), false);
  assert.equal(isProcessAlive(-3), false);
  assert.equal(isProcessAlive('abc'), false);
});

test('normalizeBackgroundSnapshot chuẩn hoá dữ liệu Defender, ổ đĩa, pin và lỗi', () => {
  const snapshot = normalizeBackgroundSnapshot(cleanRaw(), { platform: 'win32', now: NOW });
  assert.equal(snapshot.checkedAt, NOW.toISOString());
  assert.equal(snapshot.platform, 'win32');
  assert.deepEqual(snapshot.defender, {
    available: true,
    antivirusEnabled: true,
    realTimeProtectionEnabled: true,
    behaviorMonitorEnabled: true,
    signatureAge: 2,
    signatureVersion: '1.467.133.0',
    activeThreats: 0,
  });
  assert.deepEqual(snapshot.disks, [{ drive: 'C:', freeBytes: 50 * 1024 ** 3, totalBytes: 100 * 1024 ** 3 }]);
  assert.deepEqual(snapshot.battery, [{ chargePercent: 80, status: 2 }]);
  assert.equal(snapshot.cpuLoadPercent, 12.5);
  assert.deepEqual(snapshot.errors, []);

  const broken = normalizeBackgroundSnapshot(
    { DefenderError: 'bị chặn', DisksError: 'không đọc được', Disks: [{ Drive: 'X:', TotalBytes: 0 }] },
    { platform: 'win32', now: NOW },
  );
  assert.equal(broken.defender.available, false);
  assert.equal(broken.defender.error, 'bị chặn');
  assert.deepEqual(broken.disks, []);
  assert.equal(broken.errors.length, 2);
  assert.match(broken.errors[0], /Defender: bị chặn/);
  assert.match(broken.errors[1], /Ổ đĩa: không đọc được/);

  const linux = normalizeBackgroundSnapshot({ Disks: cleanRaw().Disks, CpuLoad: 0.5 }, { platform: 'linux', now: NOW });
  assert.equal(linux.defender.available, false);
  assert.match(linux.defender.error, /Chỉ kiểm tra Windows Defender/);
  assert.deepEqual(linux.errors, []);
  assert.equal(linux.cpuLoadPercent, 0.5);
});

test('evaluateBackgroundSnapshot: trạng thái sạch không có cảnh báo', () => {
  assert.deepEqual(evaluateBackgroundSnapshot(cleanSnapshot()), { alerts: [], ok: true });
  // Trên Linux/macOS không coi việc thiếu Defender là cảnh báo.
  const linux = normalizeBackgroundSnapshot({ Disks: cleanRaw().Disks }, { platform: 'linux', now: NOW });
  assert.deepEqual(evaluateBackgroundSnapshot(linux).alerts, []);
});

test('evaluateBackgroundSnapshot phát hiện Defender tắt, mối đe dọa, chữ ký cũ, ổ đĩa đầy và pin yếu', () => {
  const raw = cleanRaw({
    Defender: {
      Available: true,
      AntivirusEnabled: false,
      RealTimeProtectionEnabled: false,
      BehaviorMonitorEnabled: false,
      SignatureAge: 10,
      SignatureVersion: '1.0.0',
      ActiveThreats: 2,
    },
    Disks: [
      { Drive: 'C:', FreeBytes: 5 * 1024 ** 3, TotalBytes: 100 * 1024 ** 3 },
      { Drive: 'D:', FreeBytes: 60 * 1024 ** 3, TotalBytes: 100 * 1024 ** 3 },
    ],
    Battery: [
      { ChargePercent: 10, Status: 1 },
      { ChargePercent: 10, Status: 6 },
      { ChargePercent: 10, Status: 3 },
      { ChargePercent: 50, Status: 1 },
    ],
  });
  const snapshot = normalizeBackgroundSnapshot(raw, { platform: 'win32', now: NOW });
  const { alerts, ok } = evaluateBackgroundSnapshot(snapshot);
  assert.equal(ok, false);
  const codes = alerts.map((a) => a.code);
  assert.deepEqual(codes, [
    'antivirus-off', 'rtp-off', 'behavior-off', 'active-threats', 'signature-old', 'disk-low:C:', 'battery-low',
  ]);
  assert.equal(alerts[0].level, 'danger');
  assert.equal(alerts.find((a) => a.code === 'rtp-off').level, 'warning');
  assert.match(alerts.find((a) => a.code === 'active-threats').text, /2 mối đe dọa/);
  assert.match(alerts.find((a) => a.code === 'disk-low:C:').text, /5%/);
  assert.match(alerts.find((a) => a.code === 'battery-low').text, /10%/);
});

test('evaluateBackgroundSnapshot cảnh báo khi không đọc được Defender trên Windows', () => {
  const snapshot = normalizeBackgroundSnapshot({ DefenderError: 'truy cập bị chặn' }, { platform: 'win32', now: NOW });
  const { alerts, ok } = evaluateBackgroundSnapshot(snapshot);
  assert.equal(ok, false);
  assert.deepEqual(alerts.map((a) => a.code), ['defender-unavailable']);
  assert.equal(alerts[0].level, 'warning');
});

test('formatBackgroundLogLine ghi thời gian, kết quả ổn hoặc cảnh báo và lỗi đọc dữ liệu', () => {
  const ok = formatBackgroundLogLine({ checkedAt: NOW.toISOString(), ok: true, alerts: [] });
  assert.match(ok, /^\[.*\] ỔN — không có cảnh báo\.$/);
  const bad = formatBackgroundLogLine({
    checkedAt: NOW.toISOString(),
    ok: false,
    alerts: [
      { level: 'danger', text: 'Có mối đe dọa.' },
      { level: 'warning', text: 'Pin yếu.' },
    ],
    errors: ['Defender: lỗi đọc'],
  });
  assert.match(bad, /NGUY HIỂM: Có mối đe dọa\. \| CẢNH BÁO: Pin yếu\. \| Lỗi đọc dữ liệu: Defender: lỗi đọc/);
});

test('buildVbsLauncher tạo lệnh chạy ẩn, nhân đôi dấu nháy và giới hạn chu kỳ', () => {
  const vbs = buildVbsLauncher({
    nodePath: 'C:\\Program Files\\nodejs\\node.exe',
    entryPath: 'C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\kiem-tra-may-tinh\\bin\\kiem-tra.js',
    intervalMinutes: 30,
  });
  assert.match(vbs, /Set shell = CreateObject\("WScript\.Shell"\)/);
  assert.match(vbs, /cmd = """C:\\Program Files\\nodejs\\node\.exe"" ""C:\\Users\\me\\AppData\\Roaming\\npm\\node_modules\\kiem-tra-may-tinh\\bin\\kiem-tra\.js"" background --run --interval 30"/);
  assert.match(vbs, /shell\.Run cmd, 0, False/);
  assert.match(vbs, /\r\n/);

  assert.match(buildVbsLauncher({ nodePath: 'node.exe', entryPath: 'entry.js', intervalMinutes: 0 }), /--interval 1"/);
  assert.match(buildVbsLauncher({ nodePath: 'node.exe', entryPath: 'entry.js', intervalMinutes: 99999 }), /--interval 1440"/);
  assert.equal(getAutostartCommandValue('C:\\data\\launcher.vbs'), 'wscript.exe //B //NoLogo "C:\\data\\launcher.vbs"');
  assert.equal(AUTOSTART_NAME, 'kiem-tra-may-tinh');
});

test('runBackgroundDaemon ghi lock, status, nhật ký và dọn lock khi nhận tín hiệu dừng', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kiem-tra-bg-test-'));
  const paths = getBackgroundPaths(dir);
  try {
    let markFirst;
    const first = new Promise((resolve) => { markFirst = resolve; });
    const checkFn = async (when) => {
      markFirst();
      return {
        checkedAt: when.toISOString(),
        ok: false,
        alerts: [{ code: 'test', level: 'warning', text: 'Cảnh báo thử nghiệm' }],
        errors: [],
      };
    };
    const running = runBackgroundDaemon({ intervalMinutes: 5, dir, checkFn, nowFn: () => NOW });
    await first;

    let status = null;
    for (let i = 0; i < 60 && !status; i += 1) {
      try {
        status = JSON.parse(await fs.readFile(paths.status, 'utf8'));
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }
    assert.ok(status, 'status.json phải được ghi');
    assert.equal(status.ok, false);
    assert.equal(status.intervalMinutes, 5);
    assert.equal(status.pid, process.pid);
    assert.equal(status.alerts[0].text, 'Cảnh báo thử nghiệm');

    const lock = JSON.parse(await fs.readFile(paths.lock, 'utf8'));
    assert.equal(lock.pid, process.pid);
    assert.equal(lock.intervalMinutes, 5);
    assert.ok(lock.startedAt);

    process.emit('SIGTERM');
    const result = await running;
    assert.equal(result.ranChecks, 1);
    assert.equal(result.alreadyRunning, false);
    await assert.rejects(() => fs.access(paths.lock));
    const log = await fs.readFile(paths.log, 'utf8');
    assert.match(log, /CẢNH BÁO: Cảnh báo thử nghiệm/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('runBackgroundDaemon chế độ once=true không ghi lock/status/nhật ký', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kiem-tra-bg-once-'));
  const paths = getBackgroundPaths(dir);
  try {
    const result = await runBackgroundDaemon({
      once: true,
      dir,
      nowFn: () => NOW,
      checkFn: async (when) => ({ checkedAt: when.toISOString(), ok: true, alerts: [], errors: [] }),
    });
    assert.equal(result.ranChecks, 1);
    assert.equal(result.lastStatus.ok, true);
    await assert.rejects(() => fs.access(paths.lock));
    await assert.rejects(() => fs.access(paths.status));
    await assert.rejects(() => fs.access(paths.log));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('buildBackgroundStatusLines hiển thị trạng thái chạy, cảnh báo gần nhất và tự khởi động', () => {
  const dir = path.resolve(os.tmpdir(), 'kiem-tra-bg-display');
  const paths = getBackgroundPaths(dir);
  const running = stripAnsi(buildBackgroundStatusLines({
    status: {
      running: true,
      pid: 4321,
      startedAt: '2026-12-23T09:00:00.000Z',
      intervalMinutes: 15,
      paths,
      last: {
        checkedAt: NOW.toISOString(),
        ok: false,
        intervalMinutes: 15,
        pid: 4321,
        alerts: [{ code: 'rtp-off', level: 'warning', text: 'Bảo vệ thời gian thực đang tắt.' }],
        errors: ['Defender: lỗi đọc'],
        defender: {
          available: true,
          antivirusEnabled: true,
          realTimeProtectionEnabled: false,
          behaviorMonitorEnabled: true,
          activeThreats: 0,
          signatureVersion: '1.467.133.0',
        },
      },
    },
    autostart: { supported: true, enabled: true },
    width: 100,
  }).join('\n'));
  assert.match(running, /CHẠY NỀN & TỰ KHỞI ĐỘNG/);
  assert.match(running, /Đang chạy \(PID 4321 · kiểm tra mỗi 15 phút\)/);
  assert.match(running, /CẦN CHÚ Ý — 1 cảnh báo/);
  assert.match(running, /Bảo vệ thời gian thực đang tắt\./);
  assert.match(running, /Lỗi đọc dữ liệu: Defender: lỗi đọc/);
  assert.match(running, /Defender: bật\s+·\s+Bảo vệ thời gian thực: tắt/);
  assert.match(running, /Đã bật \(HKCU Run: kiem-tra-may-tinh · launcher\.vbs\)/);
  assert.match(running, /kiem-tra autostart install/);
  assert.ok(running.includes(`Thư mục dữ liệu  ${paths.dir}`), 'phải hiển thị đúng thư mục dữ liệu');
  assert.ok(running.includes(`Nhật ký          ${paths.log}`), 'phải hiển thị đúng tệp nhật ký');

  const stopped = stripAnsi(buildBackgroundStatusLines({
    status: { running: false, pid: null, intervalMinutes: null, last: null, paths },
    autostart: { supported: false, enabled: false },
    width: 100,
  }).join('\n'));
  assert.match(stopped, /Chưa chạy/);
  assert.match(stopped, /Chưa có dữ liệu/);
  assert.match(stopped, /Chỉ hỗ trợ trên Windows/);

  const healthy = stripAnsi(buildBackgroundStatusLines({
    status: { running: false, paths, last: { checkedAt: NOW.toISOString(), ok: true, alerts: [] } },
    autostart: { supported: true, enabled: false },
    width: 100,
  }).join('\n'));
  assert.match(healthy, /ỔN — không có cảnh báo/);
  assert.match(healthy, /Chưa bật/);
});

test('buildBackgroundOnceLines và các dòng kết quả hành động hiển thị đúng', () => {
  const onceOk = stripAnsi(buildBackgroundOnceLines({
    checkedAt: NOW.toISOString(),
    ok: true,
    alerts: [],
    errors: [],
    defender: { available: true, antivirusEnabled: true, realTimeProtectionEnabled: true, activeThreats: 0, signatureVersion: '1.467.133.0' },
    disks: [{ drive: 'C:', freeBytes: 50 * 1024 ** 3, totalBytes: 100 * 1024 ** 3 }],
    cpuLoadPercent: 12,
  }, { width: 100 }).join('\n'));
  assert.match(onceOk, /KIỂM TRA NỀN — KẾT QUẢ MỘT LẦN/);
  assert.match(onceOk, /ỔN — không có cảnh báo/);
  assert.match(onceOk, /C: còn 50% \(50 GB trống\)/);
  assert.match(onceOk, /Tải CPU: 12%/);

  const onceBad = stripAnsi(buildBackgroundOnceLines({
    checkedAt: NOW.toISOString(),
    ok: false,
    alerts: [{ level: 'danger', text: 'Có mối đe dọa.' }],
    errors: ['Defender: lỗi'],
    defender: { available: false, error: 'Defender: lỗi' },
  }, { width: 100 }).join('\n'));
  assert.match(onceBad, /CẦN CHÚ Ý — 1 cảnh báo/);
  assert.match(onceBad, /Có mối đe dọa\./);
  assert.match(onceBad, /Defender: lỗi/);

  assert.match(stripAnsi(buildBackgroundStartLines({ started: true, pid: 99, intervalMinutes: 15 }).join('\n')), /Đã khởi động tiến trình nền ẩn \(PID 99 · kiểm tra mỗi 15 phút\)/);
  assert.match(stripAnsi(buildBackgroundStartLines({ started: false, alreadyRunning: true, state: { pid: 12, intervalMinutes: 20 } }).join('\n')), /đang chạy sẵn \(PID 12 · kiểm tra mỗi 20 phút\)/);
  assert.match(stripAnsi(buildBackgroundStartLines({ started: false, error: 'không spawn được' }).join('\n')), /Chưa khởi động được tiến trình nền: không spawn được/);

  assert.match(stripAnsi(buildBackgroundStopLines({ stopped: true, wasRunning: true, pid: 99 }).join('\n')), /Đã dừng tiến trình nền \(PID 99\)/);
  assert.match(stripAnsi(buildBackgroundStopLines({ stopped: false, wasRunning: false }).join('\n')), /Không có tiến trình nền nào đang chạy/);
  assert.match(stripAnsi(buildBackgroundStopLines({ error: 'bị chặn' }).join('\n')), /Không dừng được tiến trình nền: bị chặn/);

  const autoOn = stripAnsi(buildAutostartResultLines('install', {
    installed: true,
    registryValue: 'wscript.exe //B //NoLogo "C:\\data\\kt\\launcher.vbs"',
    launcherPath: 'C:\\data\\kt\\launcher.vbs',
    intervalMinutes: 15,
    background: { started: true, pid: 77 },
  }).join('\n'));
  assert.match(autoOn, /Đã bật tự khởi động cùng Windows/);
  assert.match(autoOn, /Tiến trình nền đang chạy ẩn \(PID 77 · mỗi 15 phút\)/);

  const autoOff = stripAnsi(buildAutostartResultLines('uninstall', {
    removedRegistry: true,
    launcherRemoved: true,
    stopped: { stopped: true, wasRunning: true, pid: 77 },
  }).join('\n'));
  assert.match(autoOff, /Đã xoá mục tự khởi động khỏi HKCU Run/);
  assert.match(autoOff, /Đã xoá tệp launcher\.vbs/);
  assert.match(autoOff, /Đã dừng tiến trình nền/);
});
