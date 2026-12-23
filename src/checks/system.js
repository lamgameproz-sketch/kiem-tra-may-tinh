// Tổng quan hệ thống: CPU, RAM, bo mạch chủ, hệ điều hành, ổ đĩa, thời gian bật máy.

import os from 'node:os';
import fs from 'node:fs/promises';
import {
  runPowerShellJson,
  parsePsDate,
  formatBytes,
  formatDate,
  formatDuration,
  formatNumber,
  formatPercent,
  errorMessage,
} from '../util.js';
import { c, truncate, padEnd } from '../ui.js';

const WINDOWS_INFO_SCRIPT = `
function Iso($d) {
  if ($null -eq $d) { return $null }
  try { return ([datetime]$d).ToUniversalTime().ToString('o') } catch { return $null }
}
$r = [ordered]@{}
try {
  $os = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
  $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction Stop
  $r.OsCaption = $os.Caption
  $r.OsVersion = $os.Version
  $r.OsBuild = [string]$os.BuildNumber
  $r.OsArch = $os.OSArchitecture
  $r.Hostname = $cs.Name
  $r.User = $cs.UserName
  $r.Manufacturer = $cs.Manufacturer
  $r.Model = $cs.Model
  $r.TotalMemory = [int64]$cs.TotalPhysicalMemory
  $r.FreeMemory = [int64]$os.FreePhysicalMemory * 1024
  $r.BootTime = Iso $os.LastBootUpTime
  $r.UptimeSeconds = [int64]((Get-Date) - $os.LastBootUpTime).TotalSeconds
  $r.TimeZone = [string]$os.LocalDateTime.ToString('zzz')
  try {
    $cv = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion' -ErrorAction Stop
    $r.DisplayVersion = [string]$cv.DisplayVersion
    $r.Ubr = if ($null -ne $cv.UBR) { [string]$cv.UBR } else { $null }
  } catch {}
} catch { $r.Error = $_.Exception.Message }
try {
  $cpus = @(Get-CimInstance Win32_Processor -ErrorAction Stop)
  $r.Cpu = [PSCustomObject]@{
    Name = [string]$cpus[0].Name
    PhysicalCores = [int](($cpus | Measure-Object -Property NumberOfCores -Sum).Sum)
    LogicalCores = [int](($cpus | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum)
    MaxClockMHz = [int](($cpus | Measure-Object -Property MaxClockSpeed -Maximum).Maximum)
    LoadPercent = [int](($cpus | Measure-Object -Property LoadPercentage -Average).Average)
  }
} catch {}
try {
  $bb = Get-CimInstance Win32_BaseBoard -ErrorAction Stop | Select-Object -First 1
  $bios = Get-CimInstance Win32_BIOS -ErrorAction Stop | Select-Object -First 1
  $r.Motherboard = (([string]$bb.Manufacturer).Trim() + ' ' + ([string]$bb.Product).Trim()).Trim()
  $r.Bios = (([string]$bios.Manufacturer).Trim() + ' ' + ([string]$bios.SMBIOSBIOSVersion).Trim()).Trim()
} catch {}
try {
  $r.Gpus = @(Get-CimInstance Win32_VideoController -ErrorAction Stop | Where-Object { $_.Name } | ForEach-Object {
    [PSCustomObject]@{ Name = [string]$_.Name; Memory = if ($_.AdapterRAM) { [int64]$_.AdapterRAM } else { $null } }
  })
} catch {}
try {
  $r.Disks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{
      Drive = [string]$_.DeviceID
      Label = [string]$_.VolumeName
      FileSystem = [string]$_.FileSystem
      Size = [int64]$_.Size
      Free = [int64]$_.FreeSpace
    }
  })
} catch {}
[PSCustomObject]$r | ConvertTo-Json -Depth 6 -Compress
`;

async function readLinuxPrettyName() {
  try {
    const text = await fs.readFile('/etc/os-release', 'utf8');
    const m = /^PRETTY_NAME="?([^"\n]+)"?/m.exec(text);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

async function getFallbackSystemInfo() {
  const cpus = os.cpus() || [];
  const first = cpus[0] || {};
  const total = os.totalmem();
  const free = os.freemem();
  let osName = `${os.type()} ${os.release()}`;
  if (process.platform === 'linux') {
    const pretty = await readLinuxPrettyName();
    if (pretty) osName = pretty;
  } else if (process.platform === 'darwin') {
    osName = `macOS ${os.release()}`;
  }
  let disks = [];
  if (process.platform !== 'win32') {
    try {
      const { runCommand } = await import('../util.js');
      const res = await runCommand('df', ['-kP'], { timeout: 5000 });
      if (res.ok) {
        disks = res.stdout.split(/\r?\n/).slice(1).map((line) => line.trim().split(/\s+/)).filter((parts) => parts.length >= 6 && parts[0].startsWith('/dev'))
          .slice(0, 8)
          .map((parts) => ({
            drive: parts[5],
            label: '',
            fileSystem: parts[0],
            size: Number(parts[1]) * 1024,
            free: Number(parts[3]) * 1024,
          }));
      }
    } catch { /* bỏ qua */ }
  }
  return {
    platform: process.platform,
    osName,
    osVersion: os.release(),
    osBuild: '',
    displayVersion: '',
    architecture: os.arch(),
    hostname: os.hostname(),
    user: os.userInfo().username,
    manufacturer: '',
    model: '',
    motherboard: '',
    bios: '',
    cpu: {
      name: (first.model || 'CPU').trim(),
      physicalCores: null,
      logicalCores: cpus.length,
      maxClockMHz: first.speed || null,
      loadPercent: null,
    },
    memory: { total, free, used: total - free, installed: total },
    gpus: [],
    disks,
    uptimeSeconds: os.uptime(),
    bootTime: new Date(Date.now() - os.uptime() * 1000).toISOString(),
    timezone: '',
    source: 'node-os',
  };
}

export async function getSystemInfo({ timeout = 35000 } = {}) {
  if (process.platform !== 'win32') return getFallbackSystemInfo();

  try {
    const raw = await runPowerShellJson(WINDOWS_INFO_SCRIPT, { timeout });
    if (!raw || raw.Error) throw new Error(raw && raw.Error ? raw.Error : 'Không đọc được thông tin hệ thống.');
    const total = Number(raw.TotalMemory) || 0;
    const free = Number(raw.FreeMemory) || 0;
    const majors = String(raw.OsVersion || '').split('.');
    const win11 = Number(majors[2]) >= 22000;
    let osName = String(raw.OsCaption || 'Windows').replace(/^Microsoft\s+/i, '').replace(/^Windows\s+10\b/i, win11 ? 'Windows 11' : 'Windows 10');
    const versionBits = [raw.DisplayVersion, raw.Ubr ? `Build ${raw.OsBuild}.${raw.Ubr}` : (raw.OsBuild ? `Build ${raw.OsBuild}` : '')].filter(Boolean);
    return {
      platform: 'win32',
      osName,
      osVersion: raw.OsVersion || '',
      osBuild: raw.OsBuild || '',
      displayVersion: raw.DisplayVersion || '',
      architecture: raw.OsArch || 'x64',
      hostname: raw.Hostname || os.hostname(),
      user: raw.User || '',
      manufacturer: (raw.Manufacturer || '').trim(),
      model: (raw.Model || '').trim(),
      motherboard: (raw.Motherboard || '').trim(),
      bios: (raw.Bios || '').trim(),
      cpu: {
        name: (raw.Cpu && raw.Cpu.Name ? raw.Cpu.Name : 'Không xác định').replace(/\s+/g, ' ').trim(),
        physicalCores: raw.Cpu ? raw.Cpu.PhysicalCores : null,
        logicalCores: raw.Cpu ? raw.Cpu.LogicalCores : null,
        maxClockMHz: raw.Cpu ? raw.Cpu.MaxClockMHz : null,
        loadPercent: raw.Cpu ? raw.Cpu.LoadPercent : null,
      },
      memory: {
        total,
        free,
        used: Math.max(0, total - free),
        installed: total,
      },
      gpus: Array.isArray(raw.Gpus) ? raw.Gpus.map((g) => ({ name: g.Name, memory: g.Memory })) : [],
      disks: Array.isArray(raw.Disks) ? raw.Disks.map((d) => ({
        drive: d.Drive || '',
        label: d.Label || '',
        fileSystem: d.FileSystem || '',
        size: Number(d.Size) || 0,
        free: Number(d.Free) || 0,
      })) : [],
      uptimeSeconds: Number(raw.UptimeSeconds) || 0,
      bootTime: parsePsDate(raw.BootTime)?.toISOString() || null,
      timezone: raw.TimeZone || '',
      osVersionLabel: versionBits.join(' · '),
      source: 'win32-cim',
    };
  } catch (error) {
    const fallback = await getFallbackSystemInfo();
    return { ...fallback, warning: `Không đọc được đầy đủ thông tin Windows (${errorMessage(error)}). Đang hiển thị thông tin cơ bản.` };
  }
}

function row(label, value, width, labelWidth = 14) {
  const lw = Math.min(labelWidth, Math.max(8, Math.floor(width * 0.3)));
  const maxValue = Math.max(8, width - lw - 2);
  const cleanValue = truncate(String(value ?? '—'), maxValue);
  return `${c.cyan(padEnd(label, lw))}  ${cleanValue}`;
}

/** Trả về các dòng đã tô màu (không gồm lề ngoài). */
export function buildSystemLines(info, width = 92) {
  const lines = [];
  const w = Math.max(40, width);
  lines.push(c.boldCyan('TỔNG QUAN HỆ THỐNG'));
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(row('Máy tính', info.hostname + (info.user ? `  ·  Người dùng: ${info.user}` : ''), w));
  const osLine = `${info.osName}${info.osVersionLabel ? ` ${info.osVersionLabel}` : ''} (${info.architecture})`;
  lines.push(row('Hệ điều hành', osLine, w));
  if (info.manufacturer || info.model) {
    lines.push(row('Thiết bị', `${info.manufacturer} ${info.model}`.trim(), w));
  }
  if (info.motherboard) lines.push(row('Bo mạch chủ', info.motherboard, w));
  if (info.bios) lines.push(row('BIOS', info.bios, w));
  const cpu = info.cpu || {};
  let cpuLine = cpu.name || 'Không xác định';
  const cpuBits = [];
  if (cpu.physicalCores) cpuBits.push(`${cpu.physicalCores} nhân / ${cpu.logicalCores ?? '?'} luồng`);
  else if (cpu.logicalCores) cpuBits.push(`${cpu.logicalCores} luồng`);
  if (cpu.maxClockMHz) cpuBits.push(`${formatNumber(cpu.maxClockMHz / 1000, 2)} GHz`);
  if (Number.isFinite(cpu.loadPercent)) cpuBits.push(`tải hiện tại ${cpu.loadPercent}%`);
  if (cpuBits.length) cpuLine += `  ·  ${cpuBits.join(', ')}`;
  lines.push(row('CPU', cpuLine, w));

  const mem = info.memory || {};
  const memUsedPct = formatPercent(mem.used, mem.total);
  lines.push(row('RAM', `${formatBytes(mem.total)}  ·  đã dùng ${formatBytes(mem.used)} (${memUsedPct})  ·  trống ${formatBytes(mem.free)}`, w));

  const gpus = Array.isArray(info.gpus) ? info.gpus.map((g) => g.name).filter(Boolean) : [];
  if (gpus.length) lines.push(row('Đồ họa', [...new Set(gpus)].join('  ·  '), w));

  lines.push(row('Thời gian bật', `${formatDuration(info.uptimeSeconds)}${info.bootTime ? `  (từ ${formatDate(info.bootTime)})` : ''}`, w));

  if (Array.isArray(info.disks) && info.disks.length) {
    lines.push('');
    lines.push(c.bold('Ổ ĐĨA LOGIC'));
    for (const disk of info.disks) {
      const used = Math.max(0, disk.size - disk.free);
      const pct = disk.size > 0 ? (disk.free / disk.size) * 100 : 0;
      const name = `${disk.drive}${disk.label ? ` ${disk.label}` : ''}`;
      const detail = `${formatBytes(disk.free)} trống / ${formatBytes(disk.size)}  ·  đã dùng ${formatBytes(used)} (${formatPercent(used, disk.size)})  ·  ${disk.fileSystem || '—'}`;
      lines.push(row(name, detail, w, 16));
      if (disk.size > 0 && pct < 10) {
        lines.push(c.yellow(`  ${' '.repeat(16)}  ⚠ Dung lượng trống dưới 10% — nên dọn dẹp ổ ${disk.drive}.`));
      }
    }
  }

  if (info.warning) {
    lines.push('');
    lines.push(c.yellow(`⚠ ${info.warning}`));
  }
  return lines;
}
