// Chạy nền riêng (background) và tự khởi động cùng Windows.
// Tiến trình nền ẩn định kỳ kiểm tra nhanh Defender, dung lượng ổ đĩa, pin và tải CPU,
// ghi trạng thái + nhật ký vào thư mục dữ liệu người dùng (không gửi dữ liệu đi đâu).

import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  runCommand,
  runPowerShellJson,
  errorMessage,
  formatDate,
  formatRelative,
  formatBytes,
  formatNumber,
} from './util.js';
import { c, wrapText } from './ui.js';

export const BACKGROUND_DEFAULT_INTERVAL = 15;
export const BACKGROUND_MIN_INTERVAL = 1;
export const BACKGROUND_MAX_INTERVAL = 1440;
export const AUTOSTART_NAME = 'kiem-tra-may-tinh';
export const RUN_REGISTRY_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

export const DEFAULT_ENTRY_PATH = fileURLToPath(new URL('../bin/kiem-tra.js', import.meta.url));

const LOG_MAX_BYTES = 512 * 1024;
const CHECK_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$out = [ordered]@{ Defender = $null; DefenderError = $null; Disks = @(); DisksError = $null; Battery = @(); BatteryError = $null; CpuLoad = $null }
try {
  $s = Get-MpComputerStatus -ErrorAction Stop
  $threats = @(Get-MpThreat -ErrorAction SilentlyContinue | Where-Object { $_.IsActive })
  $out.Defender = [pscustomobject]@{
    Available = $true
    AntivirusEnabled = [bool]$s.AntivirusEnabled
    RealTimeProtectionEnabled = [bool]$s.RealTimeProtectionEnabled
    BehaviorMonitorEnabled = [bool]$s.BehaviorMonitorEnabled
    SignatureAge = [int]$s.AntivirusSignatureAge
    SignatureVersion = [string]$s.AntivirusSignatureVersion
    ActiveThreats = [int]$threats.Count
  }
} catch { $out.DefenderError = [string]$_.Exception.Message }
try {
  $out.Disks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction Stop | ForEach-Object {
    [pscustomobject]@{ Drive = [string]$_.DeviceID; FreeBytes = [int64]$_.FreeSpace; TotalBytes = [int64]$_.Size }
  })
} catch { $out.DisksError = [string]$_.Exception.Message }
try {
  $out.Battery = @(Get-CimInstance Win32_Battery -ErrorAction Stop | ForEach-Object {
    [pscustomobject]@{ ChargePercent = [int]$_.EstimatedChargeRemaining; Status = [int]$_.BatteryStatus }
  })
} catch { $out.BatteryError = [string]$_.Exception.Message }
try {
  $load = @(Get-CimInstance Win32_Processor -ErrorAction Stop | Measure-Object -Property LoadPercentage -Average)
  if ($load.Count -gt 0 -and $null -ne $load[0].Average) { $out.CpuLoad = [double]$load[0].Average }
} catch {}
$out | ConvertTo-Json -Depth 5 -Compress
`;

// ---------------------------------------------------------------------------
// Đường dẫn & tiện ích tệp
// ---------------------------------------------------------------------------

/** Thư mục lưu trạng thái/nhật ký của tiến trình nền. Có thể ghi đè bằng KIEM_TRA_HOME. */
export function getBackgroundDir({ env = process.env, platform = process.platform, homedir = os.homedir() } = {}) {
  const override = env && env.KIEM_TRA_HOME;
  if (override && String(override).trim()) return path.resolve(String(override).trim());
  if (platform === 'win32') return path.join(homedir, 'AppData', 'Local', 'kiem-tra-may-tinh');
  if (platform === 'darwin') return path.join(homedir, 'Library', 'Application Support', 'kiem-tra-may-tinh');
  const stateHome = env && env.XDG_STATE_HOME ? env.XDG_STATE_HOME : path.join(homedir, '.local', 'state');
  return path.join(stateHome, 'kiem-tra-may-tinh');
}

export function getBackgroundPaths(dir = getBackgroundDir()) {
  const base = path.resolve(dir);
  return {
    dir: base,
    lock: path.join(base, 'daemon.json'),
    status: path.join(base, 'status.json'),
    log: path.join(base, 'background.log'),
    launcher: path.join(base, 'launcher.vbs'),
  };
}

export function clampIntervalMinutes(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return BACKGROUND_DEFAULT_INTERVAL;
  return Math.max(BACKGROUND_MIN_INTERVAL, Math.min(BACKGROUND_MAX_INTERVAL, Math.round(n)));
}

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function isProcessAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (error) {
    return error && error.code === 'EPERM';
  }
}

/** Đọc thông tin tiến trình nền đang chạy (nếu còn sống). */
export async function readDaemonInfo(paths = getBackgroundPaths()) {
  const info = await readJson(paths.lock);
  if (!info || !info.pid) return { running: false, pid: null };
  const alive = isProcessAlive(info.pid);
  return { ...info, running: alive };
}

// ---------------------------------------------------------------------------
// Thu thập & đánh giá trạng thái (hàm thuần cho phần đánh giá)
// ---------------------------------------------------------------------------

function toNumber(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Chuẩn hoá dữ liệu thô từ PowerShell thành snapshot kiểm tra nền. */
export function normalizeBackgroundSnapshot(raw, { platform = process.platform, now = new Date() } = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const errors = [];
  const d = source.Defender;
  let defender;
  if (platform !== 'win32') {
    defender = { available: false, error: 'Chỉ kiểm tra Windows Defender trên Windows.' };
  } else if (d && d.Available) {
    defender = {
      available: true,
      antivirusEnabled: Boolean(d.AntivirusEnabled),
      realTimeProtectionEnabled: Boolean(d.RealTimeProtectionEnabled),
      behaviorMonitorEnabled: Boolean(d.BehaviorMonitorEnabled),
      signatureAge: toNumber(d.SignatureAge),
      signatureVersion: String(d.SignatureVersion || ''),
      activeThreats: Math.max(0, Math.round(toNumber(d.ActiveThreats, 0))),
    };
  } else {
    const error = String(source.DefenderError || 'Không đọc được trạng thái Windows Defender.');
    defender = { available: false, error };
    errors.push(`Defender: ${error}`);
  }
  if (platform === 'win32' && source.DisksError) errors.push(`Ổ đĩa: ${String(source.DisksError)}`);

  const disks = (Array.isArray(source.Disks) ? source.Disks : []).map((item) => ({
    drive: String(item.Drive || '?'),
    freeBytes: Math.max(0, toNumber(item.FreeBytes, 0)),
    totalBytes: Math.max(0, toNumber(item.TotalBytes, 0)),
  })).filter((item) => item.totalBytes > 0);

  const battery = (Array.isArray(source.Battery) ? source.Battery : []).map((item) => ({
    chargePercent: Math.max(0, Math.min(100, Math.round(toNumber(item.ChargePercent, 0)))),
    status: Math.round(toNumber(item.Status, 0)),
  }));

  return {
    checkedAt: now.toISOString(),
    platform,
    defender,
    disks,
    battery,
    cpuLoadPercent: toNumber(source.CpuLoad),
    errors,
  };
}

/**
 * Đánh giá snapshot và trả về danh sách cảnh báo (hàm thuần).
 * @returns {{alerts: Array<{code:string, level:string, text:string}>, ok: boolean}}
 */
export function evaluateBackgroundSnapshot(snapshot = {}) {
  const alerts = [];
  const platform = snapshot.platform || process.platform;
  const defender = snapshot.defender || { available: false };
  const add = (code, level, text) => alerts.push({ code, level, text });

  if (platform === 'win32' && !defender.available) {
    add('defender-unavailable', 'warning', 'Không đọc được trạng thái Windows Defender.');
  } else if (defender.available) {
    if (!defender.antivirusEnabled) {
      add('antivirus-off', 'danger', 'Windows Defender đang tắt (AntivirusEnabled = false).');
    }
    if (!defender.realTimeProtectionEnabled) {
      add('rtp-off', 'warning', 'Bảo vệ thời gian thực (Real-time protection) đang tắt.');
    }
    if (defender.behaviorMonitorEnabled === false) {
      add('behavior-off', 'warning', 'Giám sát hành vi (Behavior monitor) đang tắt.');
    }
    if (Number(defender.activeThreats) > 0) {
      add('active-threats', 'danger', `Có ${defender.activeThreats} mối đe dọa đang hoạt động trong Windows Defender.`);
    }
    if (Number(defender.signatureAge) > 7) {
      add('signature-old', 'warning', `Chữ ký virus đã cũ (${defender.signatureAge} ngày tuổi).`);
    }
  }

  for (const disk of Array.isArray(snapshot.disks) ? snapshot.disks : []) {
    if (!disk || !(disk.totalBytes > 0)) continue;
    const freePercent = (disk.freeBytes / disk.totalBytes) * 100;
    if (freePercent < 10) {
      add(
        `disk-low:${disk.drive}`,
        'warning',
        `Ổ ${disk.drive} chỉ còn ${formatNumber(freePercent, 1)}% dung lượng trống (${formatBytes(disk.freeBytes)} / ${formatBytes(disk.totalBytes)}).`,
      );
    }
  }

  for (const bat of Array.isArray(snapshot.battery) ? snapshot.battery : []) {
    if (!bat) continue;
    const charging = bat.status >= 6 && bat.status <= 9;
    const fullyCharged = bat.status === 3;
    if (!charging && !fullyCharged && bat.chargePercent <= 20) {
      add('battery-low', 'warning', `Pin yếu: còn ${bat.chargePercent}% và không ở trạng thái sạc.`);
    }
  }

  return { alerts, ok: alerts.length === 0 };
}

/** Thu thập snapshot kiểm tra nền. Trên Windows dùng một lệnh PowerShell nhẹ. */
export async function collectBackgroundSnapshot({ timeout = 30000, now = new Date(), platform = process.platform } = {}) {
  if (platform !== 'win32') {
    let disks = [];
    if (typeof fs.statfs === 'function') {
      try {
        const st = await fs.statfs(os.homedir());
        const totalBytes = Number(st.blocks) * Number(st.bsize);
        const freeBytes = Number(st.bavail) * Number(st.bsize);
        if (totalBytes > 0) disks = [{ drive: '/', freeBytes, totalBytes }];
      } catch { /* bỏ qua */ }
    }
    const load = typeof os.loadavg === 'function' && platform !== 'win32' ? os.loadavg()[0] : null;
    return normalizeBackgroundSnapshot({ Disks: disks, CpuLoad: load }, { platform, now });
  }
  const raw = await runPowerShellJson(CHECK_SCRIPT, { timeout });
  return normalizeBackgroundSnapshot(raw, { platform, now });
}

/** Chạy một lần kiểm tra nền (không đụng tới tiến trình nền). */
export async function runBackgroundOnce({ now = new Date(), timeout = 30000 } = {}) {
  let snapshot;
  try {
    snapshot = await collectBackgroundSnapshot({ now, timeout });
  } catch (error) {
    snapshot = normalizeBackgroundSnapshot({ DefenderError: errorMessage(error) }, { now });
  }
  const evaluation = evaluateBackgroundSnapshot(snapshot);
  return { ...snapshot, ...evaluation };
}

export function formatBackgroundLogLine(status) {
  const stamp = formatDate(status.checkedAt || new Date(), { seconds: true });
  if (status.ok) return `[${stamp}] ỔN — không có cảnh báo.`;
  const parts = (status.alerts || []).map((a) => `${a.level === 'danger' ? 'NGUY HIỂM' : 'CẢNH BÁO'}: ${a.text}`);
  if (status.errors && status.errors.length) parts.push(`Lỗi đọc dữ liệu: ${status.errors.join('; ')}`);
  return `[${stamp}] ${parts.join(' | ')}`;
}

async function appendLog(logPath, line) {
  try {
    await fs.mkdir(path.dirname(logPath), { recursive: true });
    try {
      const stat = await fs.stat(logPath);
      if (stat.size > LOG_MAX_BYTES) {
        await fs.rename(logPath, `${logPath}.old`).catch(() => {});
      }
    } catch { /* tệp chưa có */ }
    await fs.appendFile(logPath, `${line}\n`, 'utf8');
  } catch { /* ghi log lỗi không làm dừng tiến trình nền */ }
}

// ---------------------------------------------------------------------------
// Tiến trình nền
// ---------------------------------------------------------------------------

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Chạy vòng lặp tiến trình nền (thường được gọi ẩn qua `kiem-tra background --run`).
 * Ghi lock daemon.json, cập nhật status.json và background.log mỗi chu kỳ.
 */
export async function runBackgroundDaemon({
  intervalMinutes = BACKGROUND_DEFAULT_INTERVAL,
  dir = getBackgroundDir(),
  once = false,
  nowFn = () => new Date(),
  checkFn = null,
} = {}) {
  const interval = clampIntervalMinutes(intervalMinutes);
  const paths = getBackgroundPaths(dir);
  await fs.mkdir(paths.dir, { recursive: true });

  if (!once) {
    const existing = await readDaemonInfo(paths);
    if (existing.running && existing.pid !== process.pid) {
      return { alreadyRunning: true, pid: existing.pid, ranChecks: 0, lastStatus: null };
    }
  }

  let stopping = false;
  const requestStop = () => { stopping = true; };
  if (!once) {
    process.once('SIGINT', requestStop);
    process.once('SIGTERM', requestStop);
  }

  if (!once) {
    await writeJson(paths.lock, {
      pid: process.pid,
      startedAt: new Date().toISOString(),
      intervalMinutes: interval,
      entry: DEFAULT_ENTRY_PATH,
    });
  }

  let ranChecks = 0;
  let lastStatus = null;
  try {
    while (!stopping) {
      const checkNow = nowFn();
      let status;
      if (checkFn) {
        status = await checkFn(checkNow);
      } else {
        status = await runBackgroundOnce({ now: checkNow });
      }
      lastStatus = { ...status, intervalMinutes: interval, pid: process.pid };
      if (!once) {
        await writeJson(paths.status, lastStatus);
        await appendLog(paths.log, formatBackgroundLogLine(lastStatus));
      }
      ranChecks += 1;
      if (once) break;
      // Ngủ theo từng đoạn ngắn để phản hồi tín hiệu dừng nhanh.
      const until = Date.now() + interval * 60 * 1000;
      while (!stopping && Date.now() < until) {
        await sleep(Math.min(1000, Math.max(1, until - Date.now())));
      }
    }
  } finally {
    if (!once) {
      if (typeof process.off === 'function') {
        process.off('SIGINT', requestStop);
        process.off('SIGTERM', requestStop);
      }
      // Chỉ xoá lock nếu vẫn là của tiến trình này.
      try {
        const info = await readJson(paths.lock);
        if (info && Number(info.pid) === process.pid) await fs.unlink(paths.lock).catch(() => {});
      } catch { /* bỏ qua */ }
    }
  }
  return { alreadyRunning: false, pid: process.pid, ranChecks, lastStatus };
}

/** Khởi động tiến trình nền ẩn (tách khỏi tiến trình hiện tại). */
export async function startBackground({
  intervalMinutes = BACKGROUND_DEFAULT_INTERVAL,
  dir = getBackgroundDir(),
  entryPath = DEFAULT_ENTRY_PATH,
  spawnImpl = spawn,
} = {}) {
  const interval = clampIntervalMinutes(intervalMinutes);
  const paths = getBackgroundPaths(dir);
  await fs.mkdir(paths.dir, { recursive: true });

  const existing = await readDaemonInfo(paths);
  if (existing.running) {
    return { started: false, alreadyRunning: true, state: existing, intervalMinutes: existing.intervalMinutes || interval };
  }

  let child;
  try {
    child = spawnImpl(
      process.execPath,
      [entryPath, 'background', '--run', '--interval', String(interval)],
      {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env, KIEM_TRA_HOME: paths.dir },
      },
    );
  } catch (error) {
    return { started: false, alreadyRunning: false, error: errorMessage(error) };
  }

  let exitCode = null;
  let spawnError = null;
  child.once('exit', (code) => { exitCode = code === null ? 1 : code; });
  child.once('error', (error) => { spawnError = error; });
  child.unref();

  for (let i = 0; i < 50; i += 1) {
    await sleep(100);
    if (spawnError) break;
    const info = await readDaemonInfo(paths);
    if (info.running && info.pid === child.pid) {
      return { started: true, alreadyRunning: false, state: info, pid: child.pid, intervalMinutes: interval };
    }
    if (exitCode !== null) break;
  }
  return {
    started: false,
    alreadyRunning: false,
    error: spawnError
      ? errorMessage(spawnError)
      : (exitCode !== null ? `Tiến trình nền dừng ngay sau khi khởi động (mã ${exitCode}).` : 'Không xác nhận được tiến trình nền đã chạy.'),
  };
}

/** Dừng tiến trình nền đang chạy (nếu có). */
export async function stopBackground({ dir = getBackgroundDir() } = {}) {
  const paths = getBackgroundPaths(dir);
  const info = await readDaemonInfo(paths);
  if (!info.running || !info.pid) {
    // Dọn lock cũ nếu có.
    if (existsSync(paths.lock) && !info.running) await fs.unlink(paths.lock).catch(() => {});
    return { stopped: false, wasRunning: false };
  }
  const pid = Number(info.pid);
  let killed = false;
  try {
    process.kill(pid, 'SIGTERM');
    killed = true;
  } catch (error) {
    if (!error || error.code !== 'ESRCH') {
      return { stopped: false, wasRunning: true, pid, error: errorMessage(error) };
    }
  }
  for (let i = 0; i < 20; i += 1) {
    await sleep(100);
    if (!isProcessAlive(pid)) break;
  }
  if (isProcessAlive(pid)) {
    try { process.kill(pid, 'SIGKILL'); } catch { /* bỏ qua */ }
    await sleep(120);
  }
  await fs.unlink(paths.lock).catch(() => {});
  return { stopped: killed, wasRunning: true, pid };
}

/** Đọc trạng thái tổng hợp cho `kiem-tra background --status`. */
export async function getBackgroundStatus({ dir = getBackgroundDir() } = {}) {
  const paths = getBackgroundPaths(dir);
  const daemon = await readDaemonInfo(paths);
  const last = await readJson(paths.status);
  return {
    paths,
    running: Boolean(daemon.running),
    pid: daemon.running ? daemon.pid : null,
    startedAt: daemon.running ? daemon.startedAt || null : null,
    intervalMinutes: daemon.running ? daemon.intervalMinutes || null : null,
    last: last && typeof last === 'object' ? last : null,
  };
}

// ---------------------------------------------------------------------------
// Tự khởi động cùng Windows (HKCU Run + trình khởi chạy ẩn VBScript)
// ---------------------------------------------------------------------------

/** Tạo nội dung launcher.vbs để chạy `kiem-tra background --run` hoàn toàn ẩn. */
export function buildVbsLauncher({ nodePath = process.execPath, entryPath = DEFAULT_ENTRY_PATH, intervalMinutes = BACKGROUND_DEFAULT_INTERVAL } = {}) {
  const interval = clampIntervalMinutes(intervalMinutes);
  const commandLine = `"${nodePath}" "${entryPath}" background --run --interval ${interval}`;
  const literal = commandLine.replace(/"/g, '""');
  return [
    'Option Explicit',
    'Dim shell, cmd',
    'Set shell = CreateObject("WScript.Shell")',
    `cmd = "${literal}"`,
    "' 0 = cửa sổ ẩn, False = không chờ tiến trình kết thúc",
    'shell.Run cmd, 0, False',
    '',
  ].join('\r\n');
}

export function getAutostartCommandValue(launcherPath) {
  return `wscript.exe //B //NoLogo "${launcherPath}"`;
}

async function queryAutostartRegistry() {
  if (process.platform !== 'win32') return { supported: false, enabled: false };
  const res = await runCommand('reg.exe', ['query', RUN_REGISTRY_KEY, '/v', AUTOSTART_NAME], { timeout: 10000 });
  return { supported: true, enabled: res.ok };
}

/** Trạng thái tự khởi động cùng Windows. */
export async function getAutostartStatus({ dir = getBackgroundDir() } = {}) {
  const paths = getBackgroundPaths(dir);
  const reg = await queryAutostartRegistry();
  const launcherExists = existsSync(paths.launcher);
  return {
    supported: reg.supported,
    enabled: Boolean(reg.enabled),
    launcherExists,
    launcherPath: paths.launcher,
    entryPath: DEFAULT_ENTRY_PATH,
  };
}

/**
 * Bật tự khởi động cùng Windows: tạo launcher.vbs ẩn, thêm giá trị vào HKCU Run
 * và khởi động tiến trình nền ngay.
 */
export async function installAutostart({
  intervalMinutes = BACKGROUND_DEFAULT_INTERVAL,
  dir = getBackgroundDir(),
  entryPath = DEFAULT_ENTRY_PATH,
  nodePath = process.execPath,
} = {}) {
  if (process.platform !== 'win32') {
    throw new Error('Tự khởi động cùng Windows chỉ hỗ trợ trên Windows.');
  }
  const interval = clampIntervalMinutes(intervalMinutes);
  const paths = getBackgroundPaths(dir);
  await fs.mkdir(paths.dir, { recursive: true });
  const vbs = `\uFEFF${buildVbsLauncher({ nodePath, entryPath, intervalMinutes: interval })}`;
  await fs.writeFile(paths.launcher, vbs, 'utf16le');

  const commandValue = getAutostartCommandValue(paths.launcher);
  const reg = await runCommand(
    'reg.exe',
    ['add', RUN_REGISTRY_KEY, '/v', AUTOSTART_NAME, '/t', 'REG_SZ', '/d', commandValue, '/f'],
    { timeout: 15000 },
  );
  if (!reg.ok) {
    throw new Error(`Không ghi được mục tự khởi động vào Registry: ${(reg.stderr || reg.stdout || 'lỗi không rõ').trim()}`);
  }

  const started = await startBackground({ intervalMinutes: interval, dir: paths.dir, entryPath });
  return {
    installed: true,
    registryKey: RUN_REGISTRY_KEY,
    registryName: AUTOSTART_NAME,
    registryValue: commandValue,
    launcherPath: paths.launcher,
    intervalMinutes: interval,
    background: started,
  };
}

/** Tắt tự khởi động cùng Windows, dừng tiến trình nền và xoá launcher. */
export async function uninstallAutostart({ dir = getBackgroundDir() } = {}) {
  if (process.platform !== 'win32') {
    throw new Error('Tự khởi động cùng Windows chỉ hỗ trợ trên Windows.');
  }
  const paths = getBackgroundPaths(dir);
  const stopped = await stopBackground({ dir: paths.dir });
  const reg = await runCommand('reg.exe', ['delete', RUN_REGISTRY_KEY, '/v', AUTOSTART_NAME, '/f'], { timeout: 15000 });
  let launcherRemoved = false;
  try {
    await fs.unlink(paths.launcher);
    launcherRemoved = true;
  } catch { /* không có cũng được */ }
  return {
    removedRegistry: reg.ok,
    launcherRemoved,
    stopped,
  };
}

// ---------------------------------------------------------------------------
// Hiển thị
// ---------------------------------------------------------------------------

function alertStyle(level) {
  return level === 'danger' ? c.red : c.yellow;
}

/** Dựng nội dung trạng thái chạy nền & tự khởi động để hiển thị. */
export function buildBackgroundStatusLines({ status, autostart, width = 100 } = {}) {
  const w = Math.max(48, width);
  const s = status || {};
  const auto = autostart || { supported: false, enabled: false };
  const last = s.last || null;
  const lines = [];
  lines.push(c.boldCyan('CHẠY NỀN & TỰ KHỞI ĐỘNG'));
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push('');

  if (s.running) {
    lines.push(`  ${c.gray('Tiến trình nền  ')} ${c.green('Đang chạy')} ${c.gray(`(PID ${s.pid} · kiểm tra mỗi ${s.intervalMinutes || BACKGROUND_DEFAULT_INTERVAL} phút)`)}`);
    if (s.startedAt) lines.push(`  ${c.gray('Bắt đầu lúc     ')} ${formatDate(s.startedAt, { seconds: true })}`);
  } else {
    lines.push(`  ${c.gray('Tiến trình nền  ')} ${c.yellow('Chưa chạy')}`);
  }

  if (last && last.checkedAt) {
    lines.push(`  ${c.gray('Kiểm tra gần nhất')} ${formatDate(last.checkedAt, { seconds: true })} ${c.gray(`(${formatRelative(last.checkedAt)})`)}`);
    if (last.ok) {
      lines.push(`  ${c.gray('Kết quả gần nhất ')} ${c.green('ỔN — không có cảnh báo')}`);
    } else {
      const alerts = Array.isArray(last.alerts) ? last.alerts : [];
      lines.push(`  ${c.gray('Kết quả gần nhất ')} ${c.yellow(`CẦN CHÚ Ý — ${alerts.length} cảnh báo`)}`);
      for (const alert of alerts) {
        const style = alertStyle(alert.level);
        for (const part of wrapText(`• ${alert.text}`, w - 8)) lines.push(`    ${style(part)}`);
      }
    }
    if (Array.isArray(last.errors) && last.errors.length) {
      for (const part of wrapText(`Lỗi đọc dữ liệu: ${last.errors.join('; ')}`, w - 8)) lines.push(`    ${c.yellow(part)}`);
    }
    if (last.defender && last.defender.available) {
      const d = last.defender;
      const summary = `Defender: ${d.antivirusEnabled ? 'bật' : 'tắt'}  ·  Bảo vệ thời gian thực: ${d.realTimeProtectionEnabled ? 'bật' : 'tắt'}  ·  Đang hoạt động: ${d.activeThreats}  ·  Chữ ký: ${d.signatureVersion || '—'}`;
      lines.push(`  ${c.gray('Tóm tắt         ')} ${c.gray(summary)}`);
    }
  } else {
    lines.push(`  ${c.gray('Kiểm tra gần nhất')} ${c.gray(s.running ? 'Chưa có dữ liệu (đang kiểm tra lần đầu…)' : 'Chưa có dữ liệu')}`);
  }

  lines.push('');
  if (!auto.supported) {
    lines.push(`  ${c.gray('Tự khởi động    ')} ${c.gray('Chỉ hỗ trợ trên Windows')}`);
  } else if (auto.enabled) {
    lines.push(`  ${c.gray('Tự khởi động    ')} ${c.green('Đã bật')} ${c.gray(`(HKCU Run: ${AUTOSTART_NAME} · launcher.vbs)`)}`);
  } else {
    lines.push(`  ${c.gray('Tự khởi động    ')} ${c.yellow('Chưa bật')}`);
  }
  if (s.paths) {
    lines.push(`  ${c.gray('Thư mục dữ liệu ')} ${s.paths.dir}`);
    lines.push(`  ${c.gray('Nhật ký         ')} ${s.paths.log}`);
  }
  lines.push('');
  lines.push(c.bold('LỆNH NHANH'));
  lines.push(`  ${c.boldCyan('kiem-tra background --status')}   Xem trạng thái này`);
  lines.push(`  ${c.boldCyan('kiem-tra background --once')}     Kiểm tra nền một lần rồi in kết quả`);
  lines.push(`  ${c.boldCyan('kiem-tra background --stop')}     Dừng tiến trình nền`);
  lines.push(`  ${c.boldCyan('kiem-tra autostart install')}     Bật tự khởi động cùng Windows và chạy nền`);
  lines.push(`  ${c.boldCyan('kiem-tra autostart uninstall')}   Tắt tự khởi động và dừng tiến trình nền`);
  lines.push('');
  lines.push(...wrapText('Tiến trình nền chạy ẩn, không mở cửa sổ, không gửi dữ liệu ra ngoài. Mỗi chu kỳ chỉ đọc trạng thái Defender, dung lượng ổ đĩa, pin và tải CPU.', w - 2).map((part) => c.gray(part)));
  return lines;
}

/** Dòng thông báo khi chạy `background --start`. */
export function buildBackgroundStartLines(result = {}, { width = 100 } = {}) {
  const w = Math.max(48, width);
  const lines = [c.boldCyan('CHẠY NỀN'), c.gray('─'.repeat(Math.min(w, 100))), ''];
  if (result.started) {
    lines.push(`  ${c.green('✓ Đã khởi động tiến trình nền ẩn')} ${c.gray(`(PID ${result.pid} · kiểm tra mỗi ${result.intervalMinutes} phút)`)}`);
  } else if (result.alreadyRunning) {
    const state = result.state || {};
    lines.push(`  ${c.yellow('Tiến trình nền đang chạy sẵn')} ${c.gray(`(PID ${state.pid || '?'} · kiểm tra mỗi ${state.intervalMinutes || result.intervalMinutes || BACKGROUND_DEFAULT_INTERVAL} phút)`)}`);
  } else {
    for (const part of wrapText(`✗ Chưa khởi động được tiến trình nền: ${result.error || 'lỗi không rõ'}`, w - 4)) lines.push(`  ${c.red(part)}`);
  }
  lines.push('');
  lines.push(c.gray('  Xem trạng thái: kiem-tra background --status'));
  return lines;
}

/** Dòng thông báo khi chạy `background --stop`. */
export function buildBackgroundStopLines(result = {}, { width = 100 } = {}) {
  const w = Math.max(48, width);
  const lines = [c.boldCyan('DỪNG TIẾN TRÌNH NỀN'), c.gray('─'.repeat(Math.min(w, 100))), ''];
  if (result.error) {
    for (const part of wrapText(`✗ Không dừng được tiến trình nền: ${result.error}`, w - 4)) lines.push(`  ${c.red(part)}`);
  } else if (result.wasRunning) {
    lines.push(`  ${c.green(`✓ Đã dừng tiến trình nền${result.pid ? ` (PID ${result.pid})` : ''}.`)}`);
  } else {
    lines.push(`  ${c.gray('Không có tiến trình nền nào đang chạy.')}`);
  }
  return lines;
}

/** Dòng thông báo kết quả bật/tắt tự khởi động cùng Windows. */
export function buildAutostartResultLines(action, result = {}, { width = 100 } = {}) {
  const w = Math.max(48, width);
  const lines = [c.boldCyan('TỰ KHỞI ĐỘNG CÙNG WINDOWS'), c.gray('─'.repeat(Math.min(w, 100))), ''];
  if (action === 'install') {
    if (result.installed) {
      lines.push(`  ${c.green('✓ Đã bật tự khởi động cùng Windows')} ${c.gray('(HKCU Run, không cần quyền Administrator)')}`);
      lines.push(`  ${c.gray('Tên mục   ')} ${AUTOSTART_NAME}`);
      lines.push(`  ${c.gray('Lệnh chạy ')} ${result.registryValue}`);
      lines.push(`  ${c.gray('Launcher  ')} ${result.launcherPath}`);
    }
    if (result.background && result.background.started) {
      lines.push(`  ${c.green('✓ Tiến trình nền đang chạy ẩn')} ${c.gray(`(PID ${result.background.pid} · mỗi ${result.intervalMinutes} phút)`)}`);
    } else if (result.background && result.background.alreadyRunning) {
      lines.push(`  ${c.gray('• Tiến trình nền đã chạy sẵn.')}`);
    } else if (result.background && result.background.error) {
      for (const part of wrapText(`! Chưa chạy được nền ngay: ${result.background.error}`, w - 4)) lines.push(`  ${c.yellow(part)}`);
    }
  } else if (action === 'uninstall') {
    lines.push(`  ${result.removedRegistry ? c.green('✓ Đã xoá mục tự khởi động khỏi HKCU Run.') : c.gray('• Không có mục tự khởi động trong HKCU Run.')}`);
    lines.push(`  ${result.launcherRemoved ? c.green('✓ Đã xoá tệp launcher.vbs.') : c.gray('• Không có tệp launcher.vbs.')}`);
    if (result.stopped && result.stopped.wasRunning) lines.push(`  ${c.green('✓ Đã dừng tiến trình nền.')}`);
    else lines.push(`  ${c.gray('• Tiến trình nền không chạy.')}`);
  }
  lines.push('');
  lines.push(c.gray('  Trạng thái: kiem-tra autostart status'));
  return lines;
}

/** Dòng tóm tắt sau khi chạy `background --once`. */
export function buildBackgroundOnceLines(status, { width = 100 } = {}) {
  const w = Math.max(48, width);
  const lines = [];
  lines.push(c.boldCyan('KIỂM TRA NỀN — KẾT QUẢ MỘT LẦN'));
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(`  ${c.gray('Thời điểm:')} ${formatDate(status.checkedAt, { seconds: true })}`);
  if (status.ok) {
    lines.push(`  ${c.green('✓ ỔN — không có cảnh báo')}`);
  } else {
    lines.push(`  ${c.yellow(`⚠ CẦN CHÚ Ý — ${status.alerts.length} cảnh báo`)}`);
    for (const alert of status.alerts) {
      for (const part of wrapText(`• ${alert.text}`, w - 6)) lines.push(`  ${alertStyle(alert.level)(part)}`);
    }
  }
  if (Array.isArray(status.errors) && status.errors.length) {
    for (const part of wrapText(`Lỗi đọc dữ liệu: ${status.errors.join('; ')}`, w - 6)) lines.push(c.gray(`  ${part}`));
  }
  if (status.defender && status.defender.available) {
    const d = status.defender;
    lines.push(`  ${c.gray(`Defender: ${d.antivirusEnabled ? 'bật' : 'tắt'} · RTP: ${d.realTimeProtectionEnabled ? 'bật' : 'tắt'} · Mối đe dọa: ${d.activeThreats} · Chữ ký: ${d.signatureVersion || '—'}`)}`);
  } else if (status.defender && status.defender.error) {
    lines.push(`  ${c.gray(`Defender: ${status.defender.error}`)}`);
  }
  if (Array.isArray(status.disks) && status.disks.length) {
    const diskText = status.disks.map((d) => `${d.drive} còn ${formatNumber((d.freeBytes / d.totalBytes) * 100, 0)}% (${formatBytes(d.freeBytes)} trống)`).join(' · ');
    for (const part of wrapText(`Ổ đĩa: ${diskText}`, w - 4)) lines.push(c.gray(`  ${part}`));
  }
  if (status.cpuLoadPercent !== null && status.cpuLoadPercent !== undefined) {
    lines.push(`  ${c.gray(`Tải CPU: ${formatNumber(status.cpuLoadPercent, 0)}%`)}`);
  }
  return lines;
}
