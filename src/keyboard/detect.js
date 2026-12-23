// Nhận diện bàn phím gaming đang kết nối.
// Windows: đọc danh sách thiết bị PnP (lớp Keyboard + một số HID có tên bàn phím).
// Đây là nhận diện theo tên hãng/model và USB vendor ID — không phải phép đo phần cứng tuyệt đối.

import fs from 'node:fs/promises';
import { runPowerShellJson, errorMessage } from '../util.js';

const DEVICE_QUERY_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$devices = @(Get-CimInstance Win32_PnPEntity | Where-Object {
  $_.PNPClass -eq 'Keyboard' -or
  $_.Name -match '(?i)keyboard|keypad|bàn phím|blackwidow|huntsman|cynosa|ornata|apex (pro|7|9|3)|k70|k65|k100|k95|alloy|origins|wooting|keychron|ducky|gmmk|g512|g513|g915|g715|g413|g213|pro x tkl|redragon|bloody'
} | ForEach-Object {
  [PSCustomObject]@{
    Name = [string]$_.Name
    Manufacturer = [string]$_.Manufacturer
    Class = [string]$_.PNPClass
    Status = [string]$_.Status
    DeviceId = [string]$_.PNPDeviceID
  }
})
[PSCustomObject]@{ Devices = @($devices) } | ConvertTo-Json -Depth 5 -Compress
`;

const VIRTUAL_RE = /virtual|remote desktop|\brdp\b|teamviewer|anydesk|parsec|synergy|barrier|input director|mouse without borders|powertoys|keyboard manager|logmein|screen.?share|vmware|virtualbox|hyper-v|radmin|tightvnc|\bvnc\b|splashtop|chrome remote/i;

// Các hãng gần như chỉ làm bàn phím gaming (hoặc dòng sản phẩm gaming) — nhận diện qua USB vendor ID.
// Lưu ý: Logitech (046D) cố ý không nằm ở đây vì hãng làm cả bàn phím văn phòng phổ thông.
const GAMING_VENDOR_BRANDS = {
  '1532': 'Razer',
  '1B1C': 'Corsair',
  '1038': 'SteelSeries',
  '09DA': 'A4Tech / Bloody',
  '0951': 'HyperX',
  '3434': 'Keychron',
  '31E3': 'Wooting',
};

// Hãng phổ thông có cả bàn phím gaming lẫn văn phòng: chỉ nhận diện gaming khi tên/model có từ khóa.
// Logitech (046D) rất phổ biến ở bàn phím văn phòng nên chỉ nhận dòng G / gaming / Pro X.
const BRAND_PATTERNS = [
  [/razer|blackwidow|huntsman|cynosa|ornata|deathstalker/i, 'Razer'],
  [/logitech.*\b(g\d{3}|gaming|pro x|aurora)\b|\b(g512|g513|g915|g715|g413|g213|g310|g610|g810|g910|g410|g815)\b|pro x tkl|pro x 60/i, 'Logitech'],
  [/corsair|\bk70\b|\bk65\b|\bk100\b|\bk95\b|\bk90\b|\bstrafe\b/i, 'Corsair'],
  [/steelseries|\bapex\b/i, 'SteelSeries'],
  [/hyperx|\balloy\b|\borigins\b/i, 'HyperX'],
  [/redragon/i, 'Redragon'],
  [/keychron/i, 'Keychron'],
  [/ducky/i, 'Ducky'],
  [/wooting/i, 'Wooting'],
  [/akko/i, 'Akko'],
  [/aula/i, 'Aula'],
  [/bloody|a4tech/i, 'A4Tech / Bloody'],
  [/asus|\brog\b|\btuf\b|\bstrix\b/i, 'ASUS ROG/TUF'],
  [/\bmsi\b|micro-star/i, 'MSI'],
  [/acer|predator|nitro/i, 'Acer'],
  [/lenovo|legion|ideapad|\bloq\b/i, 'Lenovo'],
  [/alienware/i, 'Alienware'],
  [/\bhp\b|omen|victus/i, 'HP'],
  [/fantech/i, 'Fantech'],
  [/dareu/i, 'Dareu'],
  [/ajazz/i, 'Ajazz'],
  [/attack shark/i, 'Attack Shark'],
  [/ziyoulang/i, 'Ziyoulang'],
  [/magegee/i, 'MageGee'],
  [/royal kludge|\brk61\b/i, 'Royal Kludge'],
  [/nuphy/i, 'NuPhy'],
  [/monsgeek/i, 'MonsGeek'],
  [/varmilo/i, 'Varmilo'],
  [/glorious|\bgmmk\b/i, 'Glorious'],
  [/\bxtrfy\b/i, 'Xtrfy'],
  [/keylab/i, 'Arturia KeyLab'],
  [/marvo/i, 'Marvo'],
  [/meetion/i, 'Meetion'],
  [/motospeed/i, 'Motospeed'],
  [/gamakay/i, 'Gamakay'],
];

const GAMING_NAME_RE = /gaming|gamer|mechanical|blackwidow|huntsman|cynosa|ornata|k70|k65|k100|k95|k90|strafe|\bapex\b|alloy|origins|hyperx|wooting|keychron|ducky|gmmk|glorious|xtrfy|redragon|bloody|aula|magegee|royal kludge|rk61|nuphy|monsgeek|akko|varmilo|keylab|g512|g513|g915|g715|g413|g213|g310|g610|g810|g910|pro x tkl|pro x 60|\brog\b|\btuf\b|\bstrix\b|predator|legion|alienware|omen|victus|ideapad gaming|\bloq\b|nitro|helios|katana|raider|cyborg|\btitan\b|bravo|\balpha\b|hot-?swap|\brgb\b/i;

function extractVid(device) {
  const fromId = /VID_([0-9A-Fa-f]{4})/i.exec(device && device.deviceId ? device.deviceId : '');
  if (fromId) return fromId[1].toUpperCase();
  const raw = device && (device.vid || device.VendorId) ? String(device.vid || device.VendorId) : '';
  const cleaned = raw.replace(/^0x/i, '').replace(/[^0-9a-f]/gi, '').toUpperCase();
  return cleaned.length >= 4 ? cleaned.slice(0, 4) : null;
}

/** Phân loại một thiết bị: có phải bàn phím gaming/mở rộng không, hãng nào. */
export function classifyKeyboardDevice(device = {}) {
  const name = String(device.name || device.Name || '').trim();
  const vid = extractVid(device);
  let brand = null;
  for (const [re, label] of BRAND_PATTERNS) {
    if (re.test(name)) {
      brand = label;
      break;
    }
  }
  const vendorBrand = vid && GAMING_VENDOR_BRANDS[vid] ? GAMING_VENDOR_BRANDS[vid] : null;
  if (!brand && vendorBrand) brand = vendorBrand;
  const gaming = Boolean(brand) || GAMING_NAME_RE.test(name) || Boolean(vendorBrand);
  return { gaming, brand: gaming ? (brand || 'Gaming') : null, vid };
}

function isVirtual(device) {
  const text = `${device.name || ''} ${device.manufacturer || ''}`;
  return VIRTUAL_RE.test(text);
}

function isPresent(device) {
  const status = String(device.status || device.Status || '').trim();
  return !status || /^ok$/i.test(status);
}

function normalizeDevice(device) {
  return {
    name: String(device.name || device.Name || '').trim(),
    manufacturer: String(device.manufacturer || device.Manufacturer || '').trim(),
    deviceClass: String(device.class || device.Class || device.pnpClass || '').trim(),
    status: String(device.status || device.Status || '').trim(),
    deviceId: String(device.deviceId || device.DeviceId || '').trim(),
    vid: extractVid(device),
  };
}

/**
 * Tổng hợp danh sách thiết bị thô thành kết quả nhận diện.
 * Hàm thuần, dùng được trong kiểm thử.
 */
export function summarizeKeyboards(rawDevices = [], fallback = {}) {
  const seen = new Set();
  const devices = [];
  for (const raw of Array.isArray(rawDevices) ? rawDevices : []) {
    const dev = normalizeDevice(raw);
    if (!dev.name || isVirtual(dev) || !isPresent(dev)) continue;
    const key = `${dev.name}|${dev.vid || ''}|${dev.deviceClass}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cls = classifyKeyboardDevice(dev);
    devices.push({
      ...dev,
      gaming: cls.gaming,
      brand: cls.brand,
    });
  }

  const gamingDevices = devices.filter((d) => d.gaming);
  const standardDevices = devices.filter((d) => !d.gaming);
  const brands = [];
  for (const d of gamingDevices) {
    if (d.brand && !brands.includes(d.brand)) brands.push(d.brand);
  }
  const gaming = gamingDevices.length > 0;
  const brand = brands[0] || null;

  return {
    platform: process.platform,
    source: fallback.source || 'none',
    detected: gaming || standardDevices.length > 0,
    gaming,
    brand: gaming ? brand : null,
    gamingDevices: gamingDevices.map(({ name, brand: b, vid, manufacturer, deviceClass }) => ({
      name, brand: b, vid, manufacturer, deviceClass,
    })),
    standardDevices: standardDevices.map(({ name, vid, manufacturer, deviceClass }) => ({
      name, vid, manufacturer, deviceClass,
    })),
    allDevices: devices.map(({ name, brand: b, gaming: g, vid, deviceClass }) => ({
      name, brand: b, gaming: g, vid, deviceClass,
    })),
    error: fallback.error || null,
  };
}

async function detectLinuxKeyboards() {
  const raw = [];
  try {
    const entries = await fs.readdir('/sys/class/input');
    for (const entry of entries) {
      if (!/^input\d+$/.test(entry)) continue;
      try {
        const name = (await fs.readFile(`/sys/class/input/${entry}/name`, 'utf8')).trim();
        if (!/keyboard|keypad|bàn phím/i.test(name) && !GAMING_NAME_RE.test(name)) continue;
        let vid = null;
        try {
          vid = (await fs.readFile(`/sys/class/input/${entry}/id/vendor`, 'utf8')).trim().toUpperCase();
        } catch { /* bỏ qua */ }
        raw.push({ name, class: 'input', status: 'OK', vid });
      } catch { /* bỏ qua thiết bị không đọc được */ }
    }
  } catch { /* không có /sys/class/input */ }
  return summarizeKeyboards(raw, { source: 'linux-sysfs' });
}

/**
 * Phát hiện bàn phím đang kết nối. Không bao giờ ném lỗi:
 * nếu không đọc được danh sách thiết bị, trả về gaming=false để dùng bố cục tiêu chuẩn.
 */
export async function detectKeyboards() {
  if (process.platform === 'win32') {
    try {
      const data = await runPowerShellJson(DEVICE_QUERY_SCRIPT, { timeout: 20000 });
      const rawDevices = data && Array.isArray(data.Devices) ? data.Devices : [];
      const summary = summarizeKeyboards(rawDevices, { source: 'win32-cim' });
      if (!summary.detected) {
        // Máy vẫn có bàn phím nhưng tên thiết bị không khớp bộ lọc nào.
        summary.note = 'Không đọc được tên bàn phím cụ thể — dùng bố cục tiêu chuẩn.';
      }
      return summary;
    } catch (error) {
      return summarizeKeyboards([], {
        source: 'win32-cim',
        error: `Không đọc được danh sách thiết bị bàn phím (${errorMessage(error)}).`,
      });
    }
  }
  if (process.platform === 'linux') return detectLinuxKeyboards();
  return summarizeKeyboards([], {
    source: 'unsupported',
    error: 'Tự nhận diện bàn phím gaming hiện hỗ trợ đầy đủ trên Windows; đang dùng bố cục tiêu chuẩn.',
  });
}
