// Kiểm tra phần cứng: sức khỏe ổ đĩa vật lý, dung lượng volume, thanh RAM, pin, tải CPU.

import os from 'node:os';
import {
  runPowerShellJson,
  formatBytes,
  formatDate,
  formatNumber,
  formatPercent,
  firstLine,
} from '../util.js';
import { c, badge, truncate, wrapText } from '../ui.js';

const HARDWARE_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$out = [ordered]@{}
try {
  $disks = @()
  foreach ($d in @(Get-PhysicalDisk -ErrorAction Stop)) {
    $temp = $null; $wear = $null; $hours = $null; $readErr = $null; $writeErr = $null; $readUnc = $null; $writeUnc = $null
    try {
      $r = $d | Get-StorageReliabilityCounter -ErrorAction Stop
      if ($null -ne $r) {
        if ($r.Temperature -gt 0) { $temp = [int]$r.Temperature }
        $wear = [int]$r.Wear
        $hours = [int64]$r.PowerOnHours
        $readErr = [int64]$r.ReadErrorsTotal
        $writeErr = [int64]$r.WriteErrorsTotal
        $readUnc = [int64]$r.ReadErrorsUncorrected
        $writeUnc = [int64]$r.WriteErrorsUncorrected
      }
    } catch {}
    $disks += [PSCustomObject]@{
      Name = [string]$d.FriendlyName
      MediaType = [string]$d.MediaType
      BusType = [string]$d.BusType
      Health = [string]$d.HealthStatus
      Operational = ((@($d.OperationalStatus) | ForEach-Object { [string]$_ }) -join ', ')
      Size = [int64]$d.Size
      Usage = [string]$d.Usage
      Temperature = $temp
      Wear = $wear
      PowerOnHours = $hours
      ReadErrors = $readErr
      WriteErrors = $writeErr
      ReadErrorsUncorrected = $readUnc
      WriteErrorsUncorrected = $writeUnc
    }
  }
  $out.Disks = @($disks)
} catch { $out.Disks = @(); $out.DisksError = [string]$_.Exception.Message }
try {
  $out.Memory = @(Get-CimInstance Win32_PhysicalMemory -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{
      Slot = [string]$_.DeviceLocator
      Capacity = [int64]$_.Capacity
      Speed = if ($_.Speed) { [int]$_.Speed } else { 0 }
      ConfiguredSpeed = if ($_.ConfiguredClockSpeed) { [int]$_.ConfiguredClockSpeed } else { 0 }
      Manufacturer = ([string]$_.Manufacturer).Trim()
      PartNumber = ([string]$_.PartNumber).Trim()
      Type = if ($_.SMBIOSMemoryType) { [int]$_.SMBIOSMemoryType } else { 0 }
    }
  })
} catch { $out.Memory = @(); $out.MemoryError = [string]$_.Exception.Message }
try {
  $out.Battery = @(Get-CimInstance Win32_Battery -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{ Name = [string]$_.Name; Charge = [int]$_.EstimatedChargeRemaining; Status = [int]$_.BatteryStatus; RunTime = [int64]$_.EstimatedRunTime }
  })
} catch { $out.Battery = @() }
try {
  $out.BatteryWmi = @(Get-CimInstance -Namespace root/wmi -ClassName BatteryStatus -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{ PowerOnline = [bool]$_.PowerOnline; Charging = [bool]$_.Charging; Discharging = [bool]$_.Discharging; RemainingCapacity = [int]$_.RemainingCapacity; Voltage = [int]$_.Voltage }
  })
} catch { $out.BatteryWmi = @() }
try {
  $out.CpuLoad = [int]((Get-CimInstance Win32_Processor -ErrorAction Stop | Measure-Object -Property LoadPercentage -Average).Average)
} catch { $out.CpuLoad = $null }
try {
  $out.Volumes = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{ Drive = [string]$_.DeviceID; Label = [string]$_.VolumeName; FileSystem = [string]$_.FileSystem; Size = [int64]$_.Size; Free = [int64]$_.FreeSpace }
  })
} catch { $out.Volumes = @() }
[PSCustomObject]$out | ConvertTo-Json -Depth 6 -Compress
`;

const MEDIA_LABELS = { SSD: 'SSD', HDD: 'HDD', SCM: 'SCM', Unspecified: 'Không rõ' };
const HEALTH_META = {
  Healthy: { text: 'Tốt', tone: 'ok' },
  Warning: { text: 'Cảnh báo', tone: 'warn' },
  Unhealthy: { text: 'Có vấn đề', tone: 'danger' },
  Unknown: { text: 'Không rõ', tone: 'muted' },
};
const MEMORY_TYPE = {
  20: 'DDR', 21: 'DDR2', 22: 'DDR2 FB-DIMM', 24: 'DDR3', 26: 'DDR4',
  27: 'LPDDR', 28: 'LPDDR2', 29: 'LPDDR3', 30: 'LPDDR4', 34: 'DDR5', 35: 'LPDDR5',
};

export async function getHardwareReport({ timeout = 30000 } = {}) {
  const generatedAt = new Date().toISOString();
  if (process.platform !== 'win32') {
    const cpus = os.cpus() || [];
    return {
      supported: false,
      platform: process.platform,
      generatedAt,
      note: 'Kiểm tra sức khỏe ổ đĩa, RAM và pin chi tiết hiện hỗ trợ đầy đủ trên Windows.',
      cpuLoad: null,
      cpuName: (cpus[0] && cpus[0].model ? cpus[0].model : '').trim(),
      memoryTotal: os.totalmem(),
      memoryFree: os.freemem(),
      disks: [],
      disksError: 'Không hỗ trợ trên hệ điều hành này.',
      memory: [],
      battery: [],
      volumes: [],
    };
  }

  const raw = await runPowerShellJson(HARDWARE_SCRIPT, { timeout });
  const disks = (Array.isArray(raw && raw.Disks) ? raw.Disks : []).map((d) => ({
    name: String(d.Name || 'Ổ đĩa'),
    mediaType: MEDIA_LABELS[String(d.MediaType)] || String(d.MediaType || 'Không rõ'),
    busType: String(d.BusType || '—'),
    health: String(d.Health || 'Unknown'),
    operational: String(d.Operational || '—'),
    size: Number(d.Size) || 0,
    usage: String(d.Usage || ''),
    temperature: d.Temperature === null || d.Temperature === undefined ? null : Number(d.Temperature),
    wear: d.Wear === null || d.Wear === undefined ? null : Number(d.Wear),
    powerOnHours: d.PowerOnHours === null || d.PowerOnHours === undefined ? null : Number(d.PowerOnHours),
    readErrors: d.ReadErrors === null || d.ReadErrors === undefined ? null : Number(d.ReadErrors),
    writeErrors: d.WriteErrors === null || d.WriteErrors === undefined ? null : Number(d.WriteErrors),
  }));
  const memory = (Array.isArray(raw && raw.Memory) ? raw.Memory : []).map((m) => ({
    slot: String(m.Slot || '—'),
    capacity: Number(m.Capacity) || 0,
    speed: Number(m.Speed) || Number(m.ConfiguredSpeed) || 0,
    manufacturer: String(m.Manufacturer || '').trim(),
    partNumber: String(m.PartNumber || '').trim(),
    type: MEMORY_TYPE[Number(m.Type)] || '',
  }));
  const battery = Array.isArray(raw && raw.Battery) ? raw.Battery : [];
  const batteryWmi = Array.isArray(raw && raw.BatteryWmi) ? raw.BatteryWmi : [];
  const batteryItems = battery.map((b, idx) => ({
    name: String(b.Name || 'Pin'),
    charge: Number(b.Charge) || 0,
    statusCode: Number(b.Status) || 0,
    powerOnline: Boolean(batteryWmi[idx] && batteryWmi[idx].PowerOnline),
    charging: Boolean(batteryWmi[idx] && batteryWmi[idx].Charging),
    discharging: Boolean(batteryWmi[idx] && batteryWmi[idx].Discharging),
  }));
  const volumes = (Array.isArray(raw && raw.Volumes) ? raw.Volumes : []).map((v) => ({
    drive: String(v.Drive || ''),
    label: String(v.Label || ''),
    fileSystem: String(v.FileSystem || ''),
    size: Number(v.Size) || 0,
    free: Number(v.Free) || 0,
  }));

  return {
    supported: true,
    platform: 'win32',
    generatedAt,
    cpuLoad: raw && raw.CpuLoad !== null && raw.CpuLoad !== undefined ? Number(raw.CpuLoad) : null,
    disks,
    disksError: raw && raw.DisksError ? firstLine(raw.DisksError, 200) : null,
    memory,
    memoryError: raw && raw.MemoryError ? firstLine(raw.MemoryError, 200) : null,
    battery: batteryItems,
    volumes,
  };
}

function batteryStatusText(b) {
  if (b.powerOnline && b.charging) return 'Đang sạc';
  if (b.powerOnline && !b.discharging) return b.charge >= 95 ? 'Đã cắm sạc (đầy)' : 'Đang cắm sạc';
  if (!b.powerOnline && b.discharging) return 'Đang dùng pin';
  if (b.charge >= 95) return 'Đã đầy';
  return 'Không xác định';
}

/** Dựng màn hình phần cứng đã tô màu. */
export function renderHardwareLines(report, { width = 92 } = {}) {
  const w = Math.max(48, width);
  const lines = [];
  lines.push(`${c.boldCyan('KIỂM TRA PHẦN CỨNG, Ổ ĐĨA & PIN')}  ${c.gray(`·  ${formatDate(report.generatedAt, { seconds: true })}`)}`);
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));

  if (!report.supported) {
    lines.push('');
    for (const part of wrapText(report.note, w)) lines.push(c.yellow(part));
    lines.push('');
    if (report.cpuName) lines.push(`${c.cyan('CPU')}  ${truncate(report.cpuName, w - 8)}`);
    lines.push(`${c.cyan('RAM')}  ${formatBytes(report.memoryFree)} trống / ${formatBytes(report.memoryTotal)}`);
    return lines;
  }

  const cpuText = report.cpuLoad === null || report.cpuLoad === undefined
    ? 'Không đọc được tải CPU'
    : `Tải CPU hiện tại: ${report.cpuLoad}%${report.cpuLoad >= 90 ? '  (đang rất cao)' : ''}`;
  lines.push(`${c.cyan('CPU')}  ${cpuText}${report.cpuLoad !== null && report.cpuLoad !== undefined && report.cpuLoad >= 90 ? c.yellow('  ⚠') : ''}`);
  lines.push(c.cyan(`Thời điểm: `) + formatDate(report.generatedAt));
  lines.push('');

  // Ổ đĩa vật lý
  lines.push(c.bold('Ổ ĐĨA VẬT LÝ & SỨC KHỎE (SMART)'));
  if (report.disksError) {
    for (const part of wrapText(`Không đọc được thông tin ổ đĩa vật lý: ${report.disksError}`, w - 2)) {
      lines.push(c.yellow(`  ${part}`));
    }
  } else if (!report.disks.length) {
    lines.push(c.gray('  Không tìm thấy ổ đĩa vật lý nào.'));
  } else {
    for (const disk of report.disks) {
      const hm = HEALTH_META[disk.health] || HEALTH_META.Unknown;
      lines.push(`  ${badge(hm.text, hm.tone)} ${c.bold(truncate(disk.name, Math.max(16, w - 30)))}  ${c.gray(`·  ${disk.mediaType}  ·  ${disk.busType}  ·  ${formatBytes(disk.size)}`)}`);
      const statusLine = `Sức khỏe: ${hm.text}  ·  Trạng thái: ${disk.operational || '—'}`;
      lines.push(c.gray(`    ${truncate(statusLine, w - 4)}`));
      const extras = [];
      if (disk.temperature !== null && disk.temperature > 0) extras.push(`Nhiệt độ: ${disk.temperature}°C`);
      if (disk.wear !== null) extras.push(`Độ mòn: ${disk.wear}%`);
      if (disk.powerOnHours !== null) extras.push(`Giờ hoạt động: ${formatNumber(disk.powerOnHours, 0)} giờ`);
      if (disk.readErrors !== null) extras.push(`Lỗi đọc/ghi: ${formatNumber(disk.readErrors, 0)}/${formatNumber(disk.writeErrors ?? 0, 0)}`);
      if (extras.length) lines.push(c.gray(`    ${truncate(extras.join('  ·  '), w - 4)}`));
      if (disk.temperature !== null && disk.temperature >= 70) {
        lines.push(c.yellow(`    ⚠ Nhiệt độ ổ đĩa cao (${disk.temperature}°C).`));
      }
      if (disk.wear !== null && disk.wear >= 80) {
        lines.push(c.yellow(`    ⚠ Độ mòn ổ đĩa đã cao (${disk.wear}%) — nên sao lưu dữ liệu quan trọng.`));
      }
      if (disk.health === 'Warning' || disk.health === 'Unhealthy') {
        lines.push(c.yellow('    ⚠ Hãy sao lưu dữ liệu quan trọng và kiểm tra ổ đĩa bằng công cụ của hãng.'));
      }
    }
    if (report.disks.every((d) => d.temperature === null && d.wear === null && d.powerOnHours === null)) {
      lines.push(c.gray('  (Ổ đĩa không cung cấp chỉ số SMART chi tiết — vẫn có thể xem tình trạng chung ở trên.)'));
    }
  }

  // Volume logic
  lines.push('');
  lines.push(c.bold('DUNG LƯỢNG CÁC Ổ ĐĨA'));
  if (!report.volumes.length) {
    lines.push(c.gray('  Không có ổ đĩa cố định nào.'));
  } else {
    for (const vol of report.volumes) {
      const used = Math.max(0, vol.size - vol.free);
      const freePct = vol.size > 0 ? (vol.free / vol.size) * 100 : 0;
      const name = `${vol.drive}${vol.label ? ` ${vol.label}` : ''}`;
      const low = freePct < 10;
      const row = `  ${c.bold(truncate(name, 18).padEnd(18))}  ${formatBytes(vol.free)} trống / ${formatBytes(vol.size)}  ·  đã dùng ${formatBytes(used)} (${formatPercent(used, vol.size)})  ·  ${vol.fileSystem || '—'}`;
      lines.push(truncate(row, w));
      if (low) lines.push(c.yellow(`    ⚠ ${name} chỉ còn ${formatPercent(vol.free, vol.size)} dung lượng trống — nên dọn dẹp.`));
    }
  }

  // RAM
  lines.push('');
  lines.push(c.bold('THANH RAM'));
  if (report.memoryError) {
    lines.push(c.yellow(`  Không đọc được thông tin RAM: ${report.memoryError}`));
  } else if (!report.memory.length) {
    lines.push(c.gray('  Không đọc được thông tin thanh RAM.'));
  } else {
    const total = report.memory.reduce((sum, m) => sum + m.capacity, 0);
    lines.push(c.gray(`  Tổng dung lượng module: ${formatBytes(total)}  ·  ${report.memory.length} thanh`));
    for (const m of report.memory) {
      const bits = [formatBytes(m.capacity)];
      if (m.speed) bits.push(`${formatNumber(m.speed, 0)} MHz`);
      if (m.type) bits.push(m.type);
      if (m.manufacturer) bits.push(m.manufacturer);
      lines.push(`  • ${c.bold(m.slot.padEnd(8))}  ${truncate(bits.join('  ·  '), w - 16)}`);
      if (m.partNumber) lines.push(c.gray(`      Mã linh kiện: ${truncate(m.partNumber, w - 22)}`));
    }
  }

  // Pin
  lines.push('');
  lines.push(c.bold('PIN'));
  if (!report.battery.length) {
    lines.push(c.gray('  Không phát hiện pin (máy để bàn hoặc thiết bị không báo pin).'));
  } else {
    for (const b of report.battery) {
      const status = batteryStatusText(b);
      lines.push(`  ${c.bold(truncate(b.name, 28))}  ${c.green(`${b.charge}%`)}  ·  ${status}`);
      if ((b.discharging || !b.powerOnline) && b.charge <= 20) {
        lines.push(c.yellow('    ⚠ Pin yếu — hãy cắm sạc.'));
      }
    }
  }

  return lines;
}
