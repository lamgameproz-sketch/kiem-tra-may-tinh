// Phát hiện màn hình cảm ứng (Windows: API hệ thống + thiết bị PnP; Linux: /proc/bus/input/devices).
// Chỉ dùng để quyết định có hiện mục "Kiểm tra màn hình cảm ứng" hay không.

import fs from 'node:fs/promises';
import { runPowerShellJson, errorMessage } from '../util.js';

const TOUCH_NAME_RE = /(touch[\s_-]*(screen|display|panel|digitizer)|touchscreen|màn hình cảm ứng|hid[- ]compliant touch|multi[\s_-]*touch|precision touch)/i;
const NOT_TOUCH_RE = /(touch[\s_-]*pad|trackpad|touchpad|\bmouse\b|\bkeyboard\b|\bpen\b|stylus)/i;

const TOUCH_DETECT_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$out = [ordered]@{ NativeAvailable = $false; Digitizer = 0; MaxTouches = 0; Devices = @() }
try {
  if (-not ('KT.Native' -as [type])) {
    Add-Type -Namespace KT -Name Native -MemberDefinition '[DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);' -ErrorAction Stop
  }
  $out.Digitizer = [int][KT.Native]::GetSystemMetrics(94)
  $out.MaxTouches = [int][KT.Native]::GetSystemMetrics(95)
  $out.NativeAvailable = $true
} catch { $out.NativeError = [string]$_.Exception.Message }
try {
  $devices = @(Get-CimInstance Win32_PnPEntity -Filter "Name LIKE '%touch%' OR Name LIKE '%digitizer%' OR Name LIKE '%tablet%'" -ErrorAction Stop | ForEach-Object {
    [pscustomobject]@{ Name = [string]$_.Name; Status = [string]$_.Status; DeviceId = [string]$_.DeviceID }
  })
  $out.Devices = $devices
} catch { $out.DevicesError = [string]$_.Exception.Message }
$out | ConvertTo-Json -Depth 5 -Compress
`;

/**
 * Lọc danh sách thiết bị PnP để tìm màn hình cảm ứng thật (bỏ qua touchpad, bút, chuột).
 * Hàm thuần, dùng được trong kiểm thử.
 * @param {Array<{name?:string,Name?:string,status?:string,Status?:string,deviceId?:string,DeviceId?:string}>} rawDevices
 */
export function classifyTouchDevices(rawDevices = []) {
  const matched = [];
  for (const raw of Array.isArray(rawDevices) ? rawDevices : []) {
    if (!raw) continue;
    if (typeof raw === 'string') {
      if (isTouchName(raw)) matched.push({ name: raw, status: '', deviceId: '' });
      continue;
    }
    const name = String(raw.name || raw.Name || '').trim();
    if (!name || !isTouchName(name)) continue;
    const status = String(raw.status || raw.Status || '').trim();
    if (status && !/^ok$/i.test(status) && !/^unknown$/i.test(status)) continue;
    matched.push({ name, status, deviceId: String(raw.deviceId || raw.DeviceId || '').trim() });
  }
  // Khử trùng lặp theo tên + DeviceId
  const seen = new Set();
  return matched.filter((item) => {
    const key = `${item.name.toLowerCase()}|${item.deviceId.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isTouchName(name) {
  return TOUCH_NAME_RE.test(name) && !NOT_TOUCH_RE.test(name);
}

function parseLinuxInputDevices(text) {
  const names = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^N:\s*Name="([^"]+)"/.exec(line);
    if (m) names.push(m[1].trim());
  }
  return names.filter(isTouchName);
}

async function detectLinux() {
  try {
    const text = await fs.readFile('/proc/bus/input/devices', 'utf8');
    const devices = parseLinuxInputDevices(text);
    return {
      platform: 'linux',
      source: 'linux-input',
      available: true,
      detected: devices.length > 0,
      devices,
      digitizer: null,
      maxTouches: devices.length ? null : 0,
      error: null,
    };
  } catch (error) {
    return {
      platform: 'linux',
      source: 'linux-input',
      available: false,
      detected: false,
      devices: [],
      digitizer: null,
      maxTouches: 0,
      error: errorMessage(error),
    };
  }
}

/**
 * Kiểm tra máy có màn hình cảm ứng hay không.
 * @returns {Promise<{platform:string,source:string,available:boolean,detected:boolean,devices:string[],digitizer:number|null,maxTouches:number|null,error:string|null}>}
 */
export async function getTouchscreenInfo({ timeout = 20000 } = {}) {
  if (process.platform === 'linux') return detectLinux();
  if (process.platform !== 'win32') {
    return {
      platform: process.platform,
      source: 'unsupported',
      available: false,
      detected: false,
      devices: [],
      digitizer: null,
      maxTouches: 0,
      error: 'Chỉ hỗ trợ phát hiện màn hình cảm ứng trên Windows/Linux.',
    };
  }

  try {
    const raw = await runPowerShellJson(TOUCH_DETECT_SCRIPT, { timeout });
    const digitizer = Number(raw && raw.Digitizer) || 0;
    const maxTouches = Number(raw && raw.MaxTouches) || 0;
    const matched = classifyTouchDevices((raw && raw.Devices) || []);
    const nativeTouch = maxTouches > 0 || (digitizer & 0x03) !== 0;
    const detected = nativeTouch || matched.length > 0;
    return {
      platform: 'win32',
      source: 'windows-native+pnp',
      available: true,
      detected,
      devices: matched.map((d) => d.name),
      digitizer,
      maxTouches,
      error: raw && raw.NativeError ? String(raw.NativeError) : null,
    };
  } catch (error) {
    return {
      platform: 'win32',
      source: 'windows-native+pnp',
      available: false,
      detected: false,
      devices: [],
      digitizer: null,
      maxTouches: 0,
      error: errorMessage(error),
    };
  }
}

/** Mô tả ngắn gọn tình trạng cảm ứng để hiển thị. */
export function describeTouchscreen(info) {
  if (!info || !info.available) {
    return info && info.error ? `Không kiểm tra được màn hình cảm ứng: ${info.error}` : 'Không kiểm tra được màn hình cảm ứng.';
  }
  if (!info.detected) return 'Không phát hiện màn hình cảm ứng trên máy này.';
  const parts = [];
  if (info.devices && info.devices.length) parts.push(info.devices.join(' · '));
  if (info.maxTouches > 0) parts.push(`hỗ trợ tới ${info.maxTouches} điểm chạm`);
  return `Phát hiện màn hình cảm ứng${parts.length ? `: ${parts.join(' · ')}` : ''}.`;
}
