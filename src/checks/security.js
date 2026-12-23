// Kiểm tra virus & bảo mật:
// - Trạng thái Windows Defender (bảo vệ thời gian thực, chữ ký, lịch sử phát hiện)
// - Danh sách sản phẩm diệt virus đăng ký, tường lửa Windows
// - Dấu hiệu đáng ngờ trong mục khởi động (Registry Run/RunOnce, Startup) và file hosts
// - Quét nhanh bằng Windows Defender (khi người dùng chọn)

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  runPowerShell,
  runPowerShellJson,
  parsePsDate,
  formatDate,
  formatRelative,
  errorMessage,
} from '../util.js';
import {
  c,
  badge,
  wrapText,
  padEnd,
  truncate,
  visibleLength,
} from '../ui.js';
import { getBackgroundPaths } from '../background.js';

const SECURITY_SCRIPT = `
function Iso($d) {
  if ($null -eq $d) { return $null }
  try { return ([datetime]$d).ToUniversalTime().ToString('o') } catch { return $null }
}
$r = [ordered]@{}
try {
  $s = Get-MpComputerStatus -ErrorAction Stop
  $r.Defender = [PSCustomObject]@{
    Available = $true
    AntivirusEnabled = [bool]$s.AntivirusEnabled
    RealTimeProtectionEnabled = [bool]$s.RealTimeProtectionEnabled
    BehaviorMonitorEnabled = [bool]$s.BehaviorMonitorEnabled
    IoavProtectionEnabled = [bool]$s.IoavProtectionEnabled
    AMServiceEnabled = [bool]$s.AMServiceEnabled
    IsTamperProtected = [bool]$s.IsTamperProtected
    SignatureVersion = [string]$s.AntivirusSignatureVersion
    SignatureUpdatedAt = Iso $s.AntivirusSignatureLastUpdated
    QuickScanAge = [int64]$s.QuickScanAge
    QuickScanStartTime = Iso $s.QuickScanStartTime
    FullScanAge = [int64]$s.FullScanAge
    FullScanStartTime = Iso $s.FullScanStartTime
  }
} catch {
  $r.Defender = [PSCustomObject]@{ Available = $false; Error = [string]$_.Exception.Message }
}
try {
  $r.Threats = @(Get-MpThreat -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{ ThreatId = [int64]$_.ThreatID; Name = [string]$_.ThreatName; Severity = [int]$_.SeverityID; IsActive = [bool]$_.IsActive; DidExecute = [bool]$_.DidThreatExecute }
  })
} catch { $r.Threats = @(); $r.ThreatsError = [string]$_.Exception.Message }
try {
  $r.Detections = @(Get-MpThreatDetection -ErrorAction Stop | Sort-Object InitialDetectionTime -Descending | Select-Object -First 20 | ForEach-Object {
    [PSCustomObject]@{
      ThreatId = [int64]$_.ThreatID
      InitialDetectionTime = Iso $_.InitialDetectionTime
      LastThreatStatusChangeTime = Iso $_.LastThreatStatusChangeTime
      ActionSuccess = [bool]$_.ActionSuccess
      ProcessName = [string]$_.ProcessName
      Resources = @($_.Resources | Select-Object -First 2 | ForEach-Object { [string]$_ })
    }
  })
} catch { $r.Detections = @(); $r.DetectionsError = [string]$_.Exception.Message }
try {
  $r.AvProducts = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{ Name = [string]$_.displayName; State = [int64]$_.productState; Path = [string]$_.pathToSignedProductExe }
  })
} catch { $r.AvProducts = @(); $r.AvProductsError = [string]$_.Exception.Message }
try {
  $r.Firewall = @(Get-NetFirewallProfile -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{ Name = [string]$_.Name; Enabled = [bool]$_.Enabled }
  })
} catch { $r.Firewall = @(); $r.FirewallError = [string]$_.Exception.Message }
[PSCustomObject]$r | ConvertTo-Json -Depth 6 -Compress
`;

const STARTUP_SCRIPT = `
$result = @()
$runKeys = @(
  @{ Hive = 'HKLM'; Path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'; Label = 'HKLM Run' },
  @{ Hive = 'HKLM'; Path = 'Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce'; Label = 'HKLM RunOnce' },
  @{ Hive = 'HKLM'; Path = 'Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run'; Label = 'HKLM Run (32-bit)' },
  @{ Hive = 'HKCU'; Path = 'Software\\Microsoft\\Windows\\CurrentVersion\\Run'; Label = 'HKCU Run' },
  @{ Hive = 'HKCU'; Path = 'Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce'; Label = 'HKCU RunOnce' }
)
foreach ($k in $runKeys) {
  $full = if ($k.Hive -eq 'HKLM') { 'HKLM:\\' + $k.Path } else { 'HKCU:\\' + $k.Path }
  if (Test-Path -LiteralPath $full) {
    try {
      $item = Get-ItemProperty -LiteralPath $full -ErrorAction Stop
      $item.PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' } | ForEach-Object {
        $result += [PSCustomObject]@{ Location = $k.Label; Name = [string]$_.Name; Command = [string]$_.Value; Type = 'Registry' }
      }
    } catch {}
  }
}
$startupDirs = @([Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup'))
foreach ($dir in $startupDirs) {
  if ($dir -and (Test-Path -LiteralPath $dir)) {
    try {
      Get-ChildItem -LiteralPath $dir -File -ErrorAction SilentlyContinue | ForEach-Object {
        $result += [PSCustomObject]@{ Location = 'Startup'; Name = [string]$_.Name; Command = [string]$_.FullName; Type = 'StartupFolder' }
      }
    } catch {}
  }
}
[PSCustomObject]@{ Entries = @($result) } | ConvertTo-Json -Depth 5 -Compress
`;

// ---------------------------------------------------------------------------
// Phân tích dấu hiệu đáng ngờ (hàm thuần, dễ kiểm thử)
// ---------------------------------------------------------------------------

const STARTUP_RULES = [
  {
    re: /\b(powershell|pwsh)(\.exe)?\b[\s\S]*(\s-(enc|ec|encodedcommand|e)\b|frombase64string|\biex\b|invoke-expression|downloadstring|\s-(w|win) hidden|bypass)/i,
    reason: 'PowerShell chạy ẩn, mã hóa hoặc tải lệnh từ xa',
  },
  {
    re: /\b(mshta|regsvr32|rundll32|wscript|cscript)(\.exe)?\b[\s\S]*(https?:\/\/|javascript:|vbscript:|scrobj|\\temp\\|\\appdata\\)/i,
    reason: 'Cách chạy script đáng ngờ (mshta/regsvr32/wscript...)',
  },
  {
    re: /\b(certutil|bitsadmin)(\.exe)?\b[\s\S]*(-urlcache|-decode|-decodehex|-transfer)/i,
    reason: 'Dùng công cụ hệ thống để tải hoặc giải mã tệp',
  },
  {
    re: /\bcmd(\.exe)?\s+\/c\b[\s\S]*(powershell|bitsadmin|certutil|mshta|wscript|curl|https?:\/\/)/i,
    reason: 'cmd /c gọi lệnh đáng ngờ',
  },
  {
    re: /\b(curl|wget)(\.exe)?\b[\s\S]*\|\s*(sh|bash|powershell|pwsh)\b/i,
    reason: 'Tải và chạy lệnh trực tiếp từ Internet',
  },
];

const TEMP_EXEC_RE = /\\(appdata\\local\\temp|windows\\temp|users\\public|programdata)\\[^"]*\.(exe|scr|bat|cmd|vbs|js|ps1)\b/i;
const KNOWN_UPDATER_RE = /(microsoft|windows|onedrive|teams|discord|slack|chrome|edge|spotify|zoom|dropbox|adobe|java|nvidia|realtek|intel|steam|epic games|telegram|zalo|google|mozilla|firefox|opera|brave|viber|nordvpn|sharex|lightshot)/i;

// Mục tự khởi động do chính công cụ tạo (WScript chạy launcher.vbs ẩn trong thư mục dữ liệu).
// Không tính là đáng ngờ để tránh tự báo nhầm; vẫn kiểm tra đúng tên, đúng wscript và đúng tệp launcher.
const OWN_AUTOSTART_NAME = 'kiem-tra-may-tinh';
const OWN_AUTOSTART_RE = /\bwscript(\.exe)?\b[\s\S]*\\kiem-tra-may-tinh\\launcher\.vbs"?\s*$/i;

export function isOwnAutostartEntry(name, command, launcherPath = getBackgroundPaths().launcher) {
  if (String(name || '').trim() !== OWN_AUTOSTART_NAME) return false;
  const cmd = String(command || '').trim();
  if (!/^wscript(\.exe)?\s/i.test(cmd)) return false;
  const expected = path.resolve(launcherPath).toLowerCase();
  const lower = cmd.toLowerCase();
  const exactLauncher = lower.includes(expected) && /launcher\.vbs"?\s*$/i.test(cmd);
  return exactLauncher || OWN_AUTOSTART_RE.test(cmd);
}

/**
 * Kiểm tra danh sách mục khởi động bằng các mẫu hành vi đáng ngờ.
 * @param {Array<{location?:string,name?:string,command?:string}>} entries
 */
export function analyzeStartupEntries(entries = []) {
  const flags = [];
  for (const raw of Array.isArray(entries) ? entries : []) {
    const name = String(raw.name || raw.Name || '').trim();
    const command = String(raw.command || raw.Command || '').trim();
    const location = String(raw.location || raw.Location || '').trim();
    if (!command) continue;
    if (isOwnAutostartEntry(name, command)) continue;
    const reasons = [];
    for (const rule of STARTUP_RULES) {
      if (rule.re.test(command)) reasons.push(rule.reason);
    }
    if (TEMP_EXEC_RE.test(command) && !KNOWN_UPDATER_RE.test(`${name} ${command}`)) {
      reasons.push('Chạy tệp thực thi từ thư mục tạm/công khai');
    }
    if (reasons.length) {
      flags.push({
        name,
        location,
        command: truncate(command, 240),
        reasons: [...new Set(reasons)],
      });
    }
  }
  return {
    total: Array.isArray(entries) ? entries.length : 0,
    flags,
  };
}

const BENIGN_HOSTS = new Set([
  'localhost', 'localhost.localdomain', 'localhost4', 'localhost4.localdomain4',
  'localhost6', 'localhost6.localdomain6', 'broadcasthost', 'ip6-localhost',
  'ip6-loopback', 'ip6-localnet', 'ip6-mcastprefix', 'ip6-allnodes',
  'ip6-allrouters', 'ip6-allhosts', '0.0.0.0',
]);

const LOOPBACK_IP_RE = /^(127(?:\.\d{1,3}){3}|0\.0\.0\.0|::1)$/;
const PROTECTED_HOST_RE = /(windowsupdate|update\.microsoft|definitionupdates|wdcp|smartscreen|malwareprotection|microsoft\.com|windows\.com|windowsdefender|kaspersky|bitdefender|avast|avg\.com|eset|mcafee|norton|symantec|malwarebytes|trendmicro|f-secure|drweb|clamav)/i;

/**
 * Phân tích nội dung file hosts: tìm tên miền bị chặn/trỏ sai.
 * @param {string} content
 */
export function analyzeHosts(content) {
  const suspicious = [];
  const activeEntries = [];
  const lines = String(content ?? '').split(/\r?\n/);
  let lineCount = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    if (!raw || /^\s*#/.test(raw)) continue;
    lineCount += 1;
    const cleaned = raw.split('#')[0].trim();
    if (!cleaned) continue;
    const parts = cleaned.split(/\s+/);
    if (parts.length < 2) continue;
    const ip = parts[0];
    const hostnames = parts.slice(1).map((h) => h.toLowerCase()).filter((h) => h && !BENIGN_HOSTS.has(h));
    if (!hostnames.length) continue;
    const loopback = LOOPBACK_IP_RE.test(ip);
    for (const host of hostnames) {
      activeEntries.push({ ip, host });
      if (PROTECTED_HOST_RE.test(host) && loopback) {
        suspicious.push({
          line: i + 1,
          ip,
          host,
          reason: 'Chặn tên miền cập nhật/bảo mật của Windows hoặc hãng diệt virus',
        });
      } else if (!loopback && ip !== '::') {
        suspicious.push({
          line: i + 1,
          ip,
          host,
          reason: 'Tên miền được trỏ tới địa chỉ IP không phải localhost',
        });
      }
    }
  }

  return {
    available: true,
    lineCount,
    entryCount: activeEntries.length,
    samples: activeEntries.slice(0, 5),
    suspicious: suspicious.slice(0, 30),
    suspiciousCount: suspicious.length,
  };
}

async function readHostsFile() {
  const hostsPath = process.platform === 'win32'
    ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts')
    : '/etc/hosts';
  try {
    const content = await fs.readFile(hostsPath, 'utf8');
    return { ...analyzeHosts(content), path: hostsPath };
  } catch (error) {
    return {
      available: false,
      path: hostsPath,
      entryCount: 0,
      samples: [],
      suspicious: [],
      suspiciousCount: 0,
      error: errorMessage(error),
    };
  }
}

// ---------------------------------------------------------------------------
// Thu thập dữ liệu
// ---------------------------------------------------------------------------

function normalizeAge(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n >= 4000000000) return null;
  return n;
}

function normalizeThreats(list) {
  if (!Array.isArray(list)) return [];
  return list.map((t) => ({
    threatId: Number(t.ThreatId) || 0,
    name: String(t.Name || 'Không rõ tên'),
    severity: Number(t.Severity) || 0,
    isActive: Boolean(t.IsActive),
    didExecute: Boolean(t.DidExecute),
  }));
}

function normalizeDetections(list) {
  if (!Array.isArray(list)) return [];
  return list.map((d) => ({
    threatId: Number(d.ThreatId) || 0,
    initialDetectionTime: parsePsDate(d.InitialDetectionTime)?.toISOString() || null,
    lastStatusChangeTime: parsePsDate(d.LastThreatStatusChangeTime)?.toISOString() || null,
    actionSuccess: Boolean(d.ActionSuccess),
    processName: String(d.ProcessName || ''),
    resources: Array.isArray(d.Resources) ? d.Resources.map(String) : [],
  })).sort((a, b) => {
    const ta = a.initialDetectionTime ? Date.parse(a.initialDetectionTime) : 0;
    const tb = b.initialDetectionTime ? Date.parse(b.initialDetectionTime) : 0;
    return tb - ta;
  });
}

/** Xem xét toàn bộ dữ liệu và đưa ra kết luận + danh sách vấn đề. Hàm thuần. */
export function evaluateSecurity(report) {
  const issues = [];
  const defender = report.defender || { available: false };
  const threats = Array.isArray(report.threats) ? report.threats : [];
  const detections = Array.isArray(report.detections) ? report.detections : [];
  const activeThreats = threats.filter((t) => t.isActive);
  const firewall = Array.isArray(report.firewall) ? report.firewall : [];
  const startup = report.startup || { total: 0, flags: [] };
  const hosts = report.hosts || { suspicious: [] };

  if (defender.available) {
    if (!defender.antivirusEnabled) {
      issues.push({ level: 'danger', text: 'Windows Defender đang tắt (AntivirusEnabled = false).' });
    }
    if (!defender.realTimeProtectionEnabled) {
      issues.push({ level: 'warning', text: 'Bảo vệ thời gian thực (Real-time protection) đang tắt.' });
    } else if (defender.antivirusEnabled) {
      issues.push({ level: 'ok', text: 'Bảo vệ thời gian thực đang bật.' });
    }
    const sigDate = defender.signatureUpdatedAt ? new Date(defender.signatureUpdatedAt) : null;
    if (sigDate && !Number.isNaN(sigDate.getTime())) {
      const ageDays = Math.floor((Date.now() - sigDate.getTime()) / 86400000);
      if (ageDays > 7) {
        issues.push({ level: 'warning', text: `Chữ ký virus đã cũ (${ageDays} ngày tuổi) — nên cập nhật Windows Defender.` });
      } else {
        issues.push({ level: 'ok', text: `Chữ ký virus tương đối mới (cập nhật ${formatRelative(sigDate)}).` });
      }
    } else {
      issues.push({ level: 'info', text: 'Không rõ thời điểm cập nhật chữ ký virus.' });
    }
    if (defender.signatureVersion) {
      // Chỉ hiển thị ở phần chi tiết, không tạo thêm issue.
    }
    if (defender.behaviorMonitorEnabled === false) {
      issues.push({ level: 'warning', text: 'Giám sát hành vi (Behavior monitor) đang tắt.' });
    }
  } else if (process.platform === 'win32') {
    issues.push({
      level: 'warning',
      text: `Không đọc được trạng thái Windows Defender${defender.error ? ` (${truncate(defender.error, 120)})` : ''}. Có thể máy đang dùng phần mềm diệt virus khác hoặc Defender bị tắt.`,
    });
  } else {
    issues.push({ level: 'info', text: 'Kiểm tra Windows Defender chỉ hỗ trợ đầy đủ trên Windows.' });
  }

  if (activeThreats.length > 0) {
    issues.push({
      level: 'danger',
      text: `Có ${activeThreats.length} mối đe dọa đang hoạt động: ${activeThreats.map((t) => t.name).join(', ')}.`,
    });
  } else if (defender.available) {
    issues.push({ level: 'ok', text: 'Không có mối đe dọa đang hoạt động trong Windows Defender.' });
  }

  const unresolved = detections.filter((d) => !d.actionSuccess);
  if (unresolved.length > 0) {
    issues.push({
      level: 'warning',
      text: `Có ${unresolved.length} lần phát hiện trong lịch sử chưa xử lý thành công — nên quét lại và kiểm tra thủ công.`,
    });
  } else if (detections.length > 0 && activeThreats.length === 0) {
    issues.push({
      level: 'info',
      text: `Lịch sử ghi nhận ${detections.length} lần phát hiện trước đây; các lần gần nhất đã được xử lý thành công.`,
    });
  }

  if (firewall.length > 0) {
    const disabled = firewall.filter((f) => !f.enabled);
    if (disabled.length > 0) {
      issues.push({
        level: 'warning',
        text: `Tường lửa Windows đang tắt cho hồ sơ: ${disabled.map((f) => f.name).join(', ')}.`,
      });
    } else {
      issues.push({ level: 'ok', text: 'Tường lửa Windows đang bật cho tất cả hồ sơ.' });
    }
  } else if (process.platform === 'win32' && report.firewallError) {
    issues.push({ level: 'info', text: `Không đọc được trạng thái tường lửa (${truncate(report.firewallError, 120)}).` });
  }

  if (startup.flags && startup.flags.length > 0) {
    issues.push({
      level: 'warning',
      text: `Có ${startup.flags.length} mục khởi động mang dấu hiệu đáng ngờ (xem chi tiết bên dưới).`,
    });
  } else if (startup.total > 0 || startup.available) {
    issues.push({ level: 'ok', text: `Đã kiểm tra ${startup.total} mục khởi động, không thấy mẫu hành vi đáng ngờ.` });
  }

  if (hosts.suspiciousCount > 0) {
    issues.push({
      level: 'warning',
      text: `File hosts có ${hosts.suspiciousCount} dòng đáng chú ý (tên miền bị chặn hoặc trỏ tới IP lạ).`,
    });
  } else if (hosts.available) {
    issues.push({ level: 'ok', text: `File hosts bình thường (${hosts.entryCount} ánh xạ tùy chỉnh).` });
  } else if (hosts.error) {
    issues.push({ level: 'info', text: `Không đọc được file hosts (${truncate(hosts.error, 100)}).` });
  }

  const hasDanger = issues.some((i) => i.level === 'danger');
  const hasWarning = issues.some((i) => i.level === 'warning');
  let verdict = 'clean';
  if (hasDanger) verdict = 'danger';
  else if (hasWarning) verdict = 'attention';
  else if (!defender.available && process.platform === 'win32') verdict = 'unknown';

  return { verdict, issues, activeThreats, unresolvedDetections: unresolved };
}

export async function getSecurityReport({ timeout = 25000 } = {}) {
  const generatedAt = new Date().toISOString();
  const hostsPromise = readHostsFile();

  if (process.platform !== 'win32') {
    const hosts = await hostsPromise;
    const report = {
      generatedAt,
      platform: process.platform,
      defender: { available: false, error: 'Chỉ hỗ trợ đầy đủ trên Windows.' },
      threats: [],
      detections: [],
      avProducts: [],
      firewall: [],
      startup: { available: false, total: 0, flags: [], entries: [] },
      hosts,
    };
    report.evaluation = evaluateSecurity(report);
    report.verdict = report.evaluation.verdict;
    report.issues = report.evaluation.issues;
    return report;
  }

  const [securityResult, startupResult, hosts] = await Promise.all([
    runPowerShellJson(SECURITY_SCRIPT, { timeout }).catch((error) => ({ __error: errorMessage(error) })),
    runPowerShellJson(STARTUP_SCRIPT, { timeout: 30000 }).catch((error) => ({ __error: errorMessage(error) })),
    hostsPromise,
  ]);

  if (!securityResult || securityResult.__error) {
    throw new Error(`Không đọc được trạng thái bảo mật: ${securityResult ? securityResult.__error : 'không có dữ liệu'}`);
  }

  const rawDefender = securityResult.Defender || {};
  const defender = rawDefender.Available
    ? {
      available: true,
      antivirusEnabled: Boolean(rawDefender.AntivirusEnabled),
      realTimeProtectionEnabled: Boolean(rawDefender.RealTimeProtectionEnabled),
      behaviorMonitorEnabled: Boolean(rawDefender.BehaviorMonitorEnabled),
      ioavProtectionEnabled: Boolean(rawDefender.IoavProtectionEnabled),
      amServiceEnabled: Boolean(rawDefender.AMServiceEnabled),
      isTamperProtected: Boolean(rawDefender.IsTamperProtected),
      signatureVersion: String(rawDefender.SignatureVersion || ''),
      signatureUpdatedAt: parsePsDate(rawDefender.SignatureUpdatedAt)?.toISOString() || null,
      quickScanAge: normalizeAge(rawDefender.QuickScanAge),
      quickScanStartTime: parsePsDate(rawDefender.QuickScanStartTime)?.toISOString() || null,
      fullScanAge: normalizeAge(rawDefender.FullScanAge),
      fullScanStartTime: parsePsDate(rawDefender.FullScanStartTime)?.toISOString() || null,
    }
    : { available: false, error: String(rawDefender.Error || 'Không có dữ liệu') };

  const threats = normalizeThreats(securityResult.Threats);
  const detections = normalizeDetections(securityResult.Detections);
  const avProducts = Array.isArray(securityResult.AvProducts)
    ? securityResult.AvProducts.map((a) => ({ name: String(a.Name || ''), state: Number(a.State) || 0 }))
    : [];
  const firewall = Array.isArray(securityResult.Firewall)
    ? securityResult.Firewall.map((f) => ({ name: String(f.Name || ''), enabled: Boolean(f.Enabled) }))
    : [];
  const startupEntries = startupResult && Array.isArray(startupResult.Entries) ? startupResult.Entries : [];
  const startupAnalysis = startupResult && startupResult.__error
    ? { available: false, total: 0, flags: [], error: startupResult.__error }
    : { available: true, total: startupEntries.length, flags: analyzeStartupEntries(startupEntries).flags };

  const report = {
    generatedAt,
    platform: 'win32',
    defender,
    threats,
    detections,
    avProducts,
    firewall,
    firewallError: securityResult.FirewallError || null,
    threatsError: securityResult.ThreatsError || null,
    detectionsError: securityResult.DetectionsError || null,
    startup: startupAnalysis,
    hosts,
  };
  report.evaluation = evaluateSecurity(report);
  report.verdict = report.evaluation.verdict;
  report.issues = report.evaluation.issues;
  return report;
}

/** Chạy quét nhanh bằng Windows Defender (có thể mất vài phút). */
export async function runDefenderQuickScan({ timeout = 20 * 60 * 1000 } = {}) {
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Quét nhanh bằng Windows Defender chỉ hỗ trợ trên Windows.' };
  }
  try {
    await runPowerShell('Start-MpScan -ScanType QuickScan -ErrorAction Stop', { timeout });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

// ---------------------------------------------------------------------------
// Hiển thị
// ---------------------------------------------------------------------------

const VERDICT_META = {
  clean: { label: 'ỔN ĐỊNH', tone: 'ok' },
  attention: { label: 'CẦN CHÚ Ý', tone: 'warn' },
  danger: { label: 'NGUY HIỂM', tone: 'danger' },
  unknown: { label: 'CHƯA ĐỦ THÔNG TIN', tone: 'muted' },
};

const LEVEL_META = {
  danger: { badge: 'NGUY HIỂM', tone: 'danger', color: c.boldRed },
  warning: { badge: 'CHÚ Ý', tone: 'warn', color: c.yellow },
  ok: { badge: 'OK', tone: 'ok', color: c.green },
  info: { badge: 'INFO', tone: 'muted', color: c.gray },
};

function detailRow(label, value, width, labelWidth = 20) {
  const lw = Math.min(labelWidth, Math.max(10, Math.floor(width * 0.32)));
  const maxValue = Math.max(12, width - lw - 2);
  return `${c.cyan(padEnd(label, lw))}  ${truncate(String(value ?? '—'), maxValue)}`;
}

/** Rút gọn danh sách tài nguyên bị Defender phát hiện thành chuỗi dễ đọc. */
export function formatDetectionResources(resources) {
  if (!Array.isArray(resources)) return '';
  const parts = [];
  for (const raw of resources) {
    for (const piece of String(raw ?? '').split('|')) {
      const cleaned = piece.trim().replace(/^(?:web|container|file)?file:_?/i, '').trim();
      if (cleaned && !parts.includes(cleaned)) parts.push(cleaned);
    }
  }
  return parts.slice(0, 4).join('  ·  ');
}

function formatScanAge(age, startIso) {
  if (age === null || age === undefined) return 'Chưa từng quét';
  const when = startIso ? ` (${formatRelative(startIso)})` : '';
  if (age === 0) return `Hôm nay${when}`;
  return `${age} ngày trước${when}`;
}

/**
 * Dựng nội dung màn hình kiểm tra virus & bảo mật.
 * @param {object} report
 * @param {{ width?: number, interactive?: boolean }} options
 */
export function renderSecurityLines(report, { width = 92, interactive = true } = {}) {
  const w = Math.max(48, width);
  const lines = [];
  const ev = report.evaluation || evaluateSecurity(report);
  const meta = VERDICT_META[ev.verdict] || VERDICT_META.unknown;

  lines.push(`${c.boldCyan('KIỂM TRA VIRUS & BẢO MẬT')}  ${c.gray(`·  ${formatDate(report.generatedAt, { seconds: true })}`)}`);
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(`${badge('KẾT LUẬN', 'accent')}  ${badge(meta.label, meta.tone)}`);
  lines.push('');

  // 1) Các vấn đề / ghi nhận chính
  const order = { danger: 0, warning: 1, ok: 2, info: 3 };
  const issues = [...(ev.issues || [])].sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9));
  for (const issue of issues) {
    const lm = LEVEL_META[issue.level] || LEVEL_META.info;
    const marker = badge(lm.badge, lm.tone);
    const prefixWidth = visibleLength(lm.badge) + 2;
    const wrapped = wrapText(issue.text, Math.max(20, w - prefixWidth - 3));
    wrapped.forEach((part, idx) => {
      lines.push(idx === 0 ? `  ${marker} ${lm.color(part)}` : `  ${' '.repeat(prefixWidth + 1)}${lm.color(part)}`);
    });
  }

  // 2) Chi tiết Defender
  lines.push('');
  lines.push(c.bold('WINDOWS DEFENDER & PHẦN MỀM BẢO MẬT'));
  const d = report.defender || { available: false };
  if (d.available) {
    lines.push(detailRow('Phần mềm', 'Windows Defender (Microsoft Defender Antivirus)', w));
    lines.push(detailRow('Bảo vệ thời gian thực', d.realTimeProtectionEnabled ? 'Bật' : 'Tắt', w));
    lines.push(detailRow('Chống virus / gián điệp', d.antivirusEnabled ? 'Bật' : 'Tắt', w));
    lines.push(detailRow('Giám sát hành vi', d.behaviorMonitorEnabled ? 'Bật' : 'Tắt', w));
    lines.push(detailRow('Chữ ký virus', `${d.signatureVersion || '—'}${d.signatureUpdatedAt ? `  ·  cập nhật ${formatRelative(d.signatureUpdatedAt)}` : ''}`, w));
    lines.push(detailRow('Quét nhanh gần nhất', formatScanAge(d.quickScanAge, d.quickScanStartTime), w));
    lines.push(detailRow('Quét toàn bộ gần nhất', formatScanAge(d.fullScanAge, d.fullScanStartTime), w));
    if (d.isTamperProtected) lines.push(detailRow('Chống can thiệp', 'Đang bật (Tamper Protection)', w));
  } else {
    lines.push(detailRow('Windows Defender', `Không khả dụng${d.error ? ` — ${d.error}` : ''}`, w));
  }
  const avNames = (report.avProducts || []).map((a) => a.name).filter(Boolean);
  if (avNames.length) {
    lines.push(detailRow('Sản phẩm đã đăng ký', [...new Set(avNames)].join(', '), w));
  }
  const fw = report.firewall || [];
  if (fw.length) {
    lines.push(detailRow('Tường lửa Windows', fw.map((f) => `${f.name}: ${f.enabled ? 'Bật' : 'Tắt'}`).join('  ·  '), w));
  }

  // 3) Lịch sử phát hiện
  lines.push('');
  lines.push(c.bold('LỊCH SỬ PHÁT HIỆN & NGUY HIỂM'));
  const threats = report.threats || [];
  const detections = report.detections || [];
  const threatNameById = new Map(threats.map((t) => [t.threatId, t.name]));
  const active = threats.filter((t) => t.isActive);
  if (active.length) {
    for (const t of active) {
      lines.push(`  ${badge('ĐANG HOẠT ĐỘNG', 'danger')} ${c.boldRed(t.name)}${t.didExecute ? c.red('  ·  đã thực thi') : ''}`);
    }
  } else {
    lines.push(`  ${c.green('✓')} Không có mối đe dọa đang hoạt động.`);
  }
  if (detections.length) {
    const recent = detections.slice(0, 6);
    lines.push(c.gray(`  ${detections.length > recent.length ? `${recent.length}/${detections.length}` : detections.length} lần phát hiện gần đây:`));
    for (const det of recent) {
      const name = threatNameById.get(det.threatId) || `Mã mối đe dọa ${det.threatId}`;
      const when = det.initialDetectionTime ? formatDate(det.initialDetectionTime) : 'không rõ thời gian';
      const status = det.actionSuccess ? c.green('đã xử lý') : c.boldRed('chưa xử lý thành công');
      lines.push(`  • ${c.bold(when)}  ${name}  ·  ${status}`);
      const resource = formatDetectionResources(det.resources);
      if (resource) {
        for (const part of wrapText(resource, Math.max(20, w - 10), { maxLines: 3 })) {
          lines.push(c.gray(`      ${part}`));
        }
      }
    }
  } else {
    lines.push(c.gray('  Chưa ghi nhận lần phát hiện nào trong lịch sử Defender.'));
  }

  // 4) Khởi động & hosts
  lines.push('');
  lines.push(c.bold('MỤC KHỞI ĐỘNG & FILE HOSTS'));
  const startup = report.startup || { total: 0, flags: [] };
  if (startup.available === false) {
    lines.push(detailRow('Khởi động', `Không đọc được (${startup.error || 'lỗi không xác định'})`, w, 16));
  } else {
    lines.push(detailRow('Mục khởi động', `${startup.total} mục đã kiểm tra  ·  ${(startup.flags || []).length} dấu hiệu đáng ngờ`, w, 16));
    for (const flag of (startup.flags || []).slice(0, 6)) {
      lines.push(`  ${badge('CHÚ Ý', 'warn')} ${c.bold(flag.name || '(không tên)')}${flag.location ? c.gray(`  ·  ${flag.location}`) : ''}`);
      lines.push(c.gray(`      Lý do: ${flag.reasons.join('; ')}`));
      for (const part of wrapText(flag.command, Math.max(20, w - 8), { maxLines: 2 })) {
        lines.push(c.gray(`      ${part}`));
      }
    }
  }
  const hosts = report.hosts || {};
  if (hosts.available) {
    lines.push(detailRow('File hosts', `${hosts.entryCount} ánh xạ tùy chỉnh  ·  ${hosts.suspiciousCount || 0} dòng đáng chú ý`, w, 16));
    for (const item of (hosts.suspicious || []).slice(0, 5)) {
      lines.push(`  ${badge('CHÚ Ý', 'warn')} ${item.host} → ${item.ip}  ${c.gray(`(dòng ${item.line})`)}`);
      lines.push(c.gray(`      ${item.reason}`));
    }
  } else {
    lines.push(detailRow('File hosts', `Không đọc được${hosts.error ? ` (${hosts.error})` : ''}`, w, 16));
  }

  lines.push('');
  const note = interactive
    ? 'Lưu ý: Đây là kiểm tra nhanh (Defender + dấu hiệu khởi động/hosts), không thay thế phần mềm diệt virus chuyên dụng. Nhấn S để quét nhanh bằng Windows Defender.'
    : 'Lưu ý: Đây là kiểm tra nhanh (Defender + dấu hiệu khởi động/hosts), không thay thế phần mềm diệt virus chuyên dụng.';
  for (const part of wrapText(note, w)) lines.push(c.gray(part));

  return lines;
}
