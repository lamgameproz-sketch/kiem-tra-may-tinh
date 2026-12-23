// Kiểm tra mạng: bộ điều hợp, IP, gateway, DNS, ping và TCP tới Internet.

import os from 'node:os';
import dns from 'node:dns/promises';
import net from 'node:net';
import {
  runCommand,
  runPowerShellJson,
  formatDate,
  formatNumber,
  errorMessage,
  firstLine,
} from '../util.js';
import { c, badge, truncate, wrapText, stripAnsi, visibleLength } from '../ui.js';

const NETWORK_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$out = [ordered]@{}
try {
  $out.Adapters = @(Get-CimInstance Win32_NetworkAdapterConfiguration -Filter "IPEnabled=True" -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{
      Description = [string]$_.Description
      MAC = [string]$_.MACAddress
      IPAddresses = @($_.IPAddress | Where-Object { $_ })
      Gateways = @($_.DefaultIPGateway | Where-Object { $_ })
      DNS = @($_.DNSServerSearchOrder | Where-Object { $_ })
      Dhcp = [bool]$_.DHCPEnabled
    }
  })
} catch { $out.Adapters = @(); $out.AdaptersError = [string]$_.Exception.Message }
try {
  $out.Profiles = @(Get-NetConnectionProfile -ErrorAction Stop | ForEach-Object {
    [PSCustomObject]@{ Name = [string]$_.Name; Interface = [string]$_.InterfaceAlias; Category = [string]$_.NetworkCategory; IPv4 = [string]$_.IPv4Connectivity; IPv6 = [string]$_.IPv6Connectivity }
  })
} catch { $out.Profiles = @() }
try {
  $out.Links = @(Get-NetAdapter -Physical -ErrorAction Stop | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {
    [PSCustomObject]@{ Name = [string]$_.Name; Description = [string]$_.InterfaceDescription; LinkSpeed = [string]$_.LinkSpeed; Mac = [string]$_.MacAddress }
  })
} catch { $out.Links = @() }
[PSCustomObject]$out | ConvertTo-Json -Depth 5 -Compress
`;

const CATEGORY_LABELS = {
  Public: 'Công cộng',
  Private: 'Riêng tư',
  DomainAuthenticated: 'Miền (Domain)',
};

const CONNECTIVITY_LABELS = {
  Internet: 'Có Internet',
  LocalNetwork: 'Chỉ mạng nội bộ',
  NoTraffic: 'Không có lưu lượng',
  Disconnected: 'Mất kết nối',
  None: 'Không rõ',
};

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function pingHost(host, timeoutMs = 1800) {
  if (!host) return { host, ok: false, ms: null, error: 'Không có địa chỉ' };
  const isWin = process.platform === 'win32';
  const args = isWin ? ['-n', '1', '-w', String(timeoutMs), host] : ['-c', '1', '-W', String(Math.max(1, Math.ceil(timeoutMs / 1000))), host];
  const started = Date.now();
  const res = await runCommand('ping', args, { timeout: timeoutMs + 3500 });
  const elapsed = Date.now() - started;
  if (!res.ok) {
    const text = `${res.stdout}\n${res.stderr}`;
    const match = /[=<]\s*(\d+(?:[.,]\d+)?)\s*ms/i.exec(text);
    return { host, ok: false, ms: match ? Number(match[1].replace(',', '.')) : null, error: res.error && res.error.code === 'ENOENT' ? 'Không tìm thấy lệnh ping' : 'Không phản hồi' };
  }
  const match = /[=<]\s*(\d+(?:[.,]\d+)?)\s*ms/i.exec(res.stdout);
  return { host, ok: true, ms: match ? Number(match[1].replace(',', '.')) : null, error: null, elapsed };
}

function tcpProbe(host, port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const started = Date.now();
    let done = false;
    const socket = net.connect({ host, port });
    const finish = (result) => {
      if (done) return;
      done = true;
      try { socket.destroy(); } catch { /* bỏ qua */ }
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish({ ok: true, ms: Date.now() - started, error: null }));
    socket.once('timeout', () => finish({ ok: false, ms: null, error: 'Hết thời gian chờ' }));
    socket.once('error', (error) => finish({ ok: false, ms: null, error: firstLine(error.message, 80) }));
  });
}

async function resolveDns(host) {
  const started = Date.now();
  try {
    const addresses = await withTimeout(dns.resolve4(host), 4500, 'DNS quá thời gian chờ');
    return { host, ok: addresses.length > 0, addresses, ms: Date.now() - started, error: addresses.length ? null : 'Không có bản ghi A' };
  } catch (error) {
    return { host, ok: false, addresses: [], ms: null, error: firstLine(error.message || error.code || String(error), 100) };
  }
}

function osAdaptersFallback() {
  const result = [];
  const ifaces = os.networkInterfaces();
  for (const [name, entries] of Object.entries(ifaces)) {
    const list = Array.isArray(entries) ? entries : [];
    const ipv4 = list.filter((e) => e.family === 'IPv4' || e.family === 4);
    const ipv6 = list.filter((e) => e.family === 'IPv6' || e.family === 6);
    if (!ipv4.length && !ipv6.length) continue;
    result.push({
      name,
      description: name,
      mac: (ipv4[0] || ipv6[0] || {}).mac || '',
      ipv4: ipv4.map((e) => e.address),
      ipv6: ipv6.map((e) => e.address).slice(0, 2),
      gateways: [],
      dns: [],
      dhcp: null,
      linkSpeed: null,
      profile: null,
      category: null,
      ipv4Connectivity: null,
    });
  }
  return result;
}

export async function getNetworkReport({ timeout = 25000 } = {}) {
  const generatedAt = new Date().toISOString();
  let adapters = [];
  let adaptersError = null;

  if (process.platform === 'win32') {
    try {
      const raw = await runPowerShellJson(NETWORK_SCRIPT, { timeout });
      const rawAdapters = Array.isArray(raw && raw.Adapters) ? raw.Adapters : [];
      const profiles = Array.isArray(raw && raw.Profiles) ? raw.Profiles : [];
      const links = Array.isArray(raw && raw.Links) ? raw.Links : [];
      adapters = rawAdapters.map((a, idx) => {
        const description = String(a.Description || 'Bộ điều hợp mạng');
        const profile = profiles.find((p) => description.toLowerCase().includes(String(p.Interface || '').toLowerCase()))
          || profiles.find((p) => String(p.Interface || '').toLowerCase().includes(description.toLowerCase()))
          || profiles[idx] || null;
        const link = links.find((l) => String(l.Description || '').toLowerCase() === description.toLowerCase())
          || links.find((l) => String(l.Name || '').toLowerCase() === String(profile && profile.Interface || '').toLowerCase())
          || null;
        const ips = Array.isArray(a.IPAddresses) ? a.IPAddresses.map(String) : [];
        return {
          name: String(link && link.Name ? link.Name : (profile && profile.Interface) || `Bộ điều hợp ${idx + 1}`),
          description,
          mac: String(a.MAC || (link && link.Mac) || ''),
          ipv4: ips.filter((ip) => !ip.includes(':')),
          ipv6: ips.filter((ip) => ip.includes(':')).slice(0, 2),
          gateways: Array.isArray(a.Gateways) ? a.Gateways.map(String) : [],
          dns: Array.isArray(a.DNS) ? a.DNS.map(String) : [],
          dhcp: Boolean(a.Dhcp),
          linkSpeed: link && link.LinkSpeed ? String(link.LinkSpeed) : null,
          profile: profile && profile.Name ? String(profile.Name) : null,
          category: profile && profile.Category ? (CATEGORY_LABELS[profile.Category] || String(profile.Category)) : null,
          ipv4Connectivity: profile && profile.IPv4 ? (CONNECTIVITY_LABELS[profile.IPv4] || String(profile.IPv4)) : null,
        };
      });
      adaptersError = raw && raw.AdaptersError ? firstLine(raw.AdaptersError, 160) : null;
      if (!adapters.length) {
        adapters = osAdaptersFallback();
      }
    } catch (error) {
      adaptersError = errorMessage(error);
      adapters = osAdaptersFallback();
    }
  } else {
    adapters = osAdaptersFallback();
  }

  const primary = adapters.find((a) => a.ipv4.length && a.gateways.length) || adapters.find((a) => a.ipv4.length) || adapters[0] || null;
  const gateway = primary && primary.gateways.length ? primary.gateways[0] : null;

  const [gatewayPing, pingInternet, tcp, dnsResult] = await Promise.all([
    gateway ? pingHost(gateway) : Promise.resolve(null),
    pingHost('1.1.1.1'),
    tcpProbe('1.1.1.1', 443),
    resolveDns('www.microsoft.com'),
  ]);

  const internetOk = Boolean(tcp.ok || pingInternet.ok);
  const dnsOk = Boolean(dnsResult.ok);
  let verdict = 'offline';
  if (internetOk) verdict = 'online';
  else if ((gatewayPing && gatewayPing.ok) || dnsOk) verdict = 'limited';

  return {
    generatedAt,
    hostname: os.hostname(),
    adapters,
    adaptersError,
    primary,
    checks: {
      gateway: gatewayPing,
      internetPing: pingInternet,
      tcp: { host: '1.1.1.1', port: 443, ...tcp },
      dns: dnsResult,
    },
    verdict,
  };
}

function checkLine(label, result, renderDetail, width) {
  const ok = Boolean(result && result.ok);
  const mark = ok ? c.boldGreen('✓') : c.boldRed('✗');
  const prefix = `${mark} ${c.cyan(label.padEnd(22))}  `;
  const detail = renderDetail(result);
  const available = Math.max(12, width - 26);
  const finalDetail = visibleLength(detail) > available ? c.gray(truncate(stripAnsi(detail), available)) : detail;
  return `${prefix}${finalDetail}`;
}

const VERDICT_INFO = {
  online: { text: 'ĐANG ONLINE', tone: 'ok', color: c.green, note: 'Máy có kết nối Internet.' },
  limited: { text: 'KẾT NỐI HẠN CHẾ', tone: 'warn', color: c.yellow, note: 'Có tín hiệu mạng nội bộ nhưng chưa ra được Internet.' },
  offline: { text: 'MẤT KẾT NỐI', tone: 'danger', color: c.boldRed, note: 'Không ping/TCP được ra Internet. Hãy kiểm tra Wi-Fi, dây mạng hoặc bộ phát.' },
};

/** Dựng màn hình kiểm tra mạng đã tô màu. */
export function renderNetworkLines(report, { width = 92 } = {}) {
  const w = Math.max(48, width);
  const lines = [];
  const info = VERDICT_INFO[report.verdict] || VERDICT_INFO.offline;
  const checks = report.checks || {};

  lines.push(`${c.boldCyan('KIỂM TRA MẠNG & KẾT NỐI INTERNET')}  ${c.gray(`·  ${formatDate(report.generatedAt, { seconds: true })}`)}`);
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(`${badge('KẾT LUẬN', 'accent')}  ${badge(info.text, info.tone)}  ${info.color(info.note)}`);
  lines.push('');

  lines.push(c.bold('KIỂM TRA KẾT NỐI NHANH'));
  if (checks.gateway) {
    lines.push(checkLine(`Ping gateway ${checks.gateway.host}`, checks.gateway, (r) => (r.ok ? `OK${r.ms !== null ? `  ·  ${formatNumber(r.ms, 1)} ms` : ''}` : c.yellow(r.error || 'Không phản hồi')), w));
  } else {
    lines.push(`  ${c.gray('—')} ${c.cyan('Ping gateway'.padEnd(22))}  ${c.gray('Không xác định được gateway')}`);
  }
  lines.push(checkLine('Ping 1.1.1.1', checks.internetPing, (r) => (r.ok ? `OK${r.ms !== null ? `  ·  ${formatNumber(r.ms, 1)} ms` : ''}` : c.yellow(r.error || 'Không phản hồi (có thể bị chặn ICMP)')), w));
  lines.push(checkLine('TCP 1.1.1.1:443', checks.tcp, (r) => (r.ok ? `Kết nối được${r.ms !== null ? `  ·  ${formatNumber(r.ms, 1)} ms` : ''}` : c.yellow(r.error || 'Không kết nối được')), w));
  lines.push(checkLine('DNS www.microsoft.com', checks.dns, (r) => {
    if (!r.ok) return c.yellow(r.error || 'Phân giải thất bại');
    const first = r.addresses.slice(0, 2).join(', ');
    const more = r.addresses.length > 2 ? ` (+${r.addresses.length - 2})` : '';
    return `OK  ·  ${first}${more}${r.ms !== null ? `  ·  ${formatNumber(r.ms, 0)} ms` : ''}`;
  }, w));

  lines.push('');
  lines.push(c.bold('BỘ ĐIỀU HỢP MẠNG'));
  if (report.adaptersError) {
    lines.push(c.yellow(`  Không đọc được đầy đủ thông tin bộ điều hợp: ${truncate(report.adaptersError, w - 4)}`));
  }
  if (!report.adapters.length) {
    lines.push(c.gray('  Không tìm thấy bộ điều hợp mạng nào đang hoạt động.'));
  } else {
    report.adapters.forEach((adapter, idx) => {
      lines.push(`  ${c.bold(truncate(adapter.name || adapter.description, 40))}${adapter.linkSpeed ? c.gray(`  ·  ${adapter.linkSpeed}`) : ''}`);
      lines.push(c.gray(`    ${truncate(adapter.description, w - 4)}`));
      if (adapter.ipv4.length) lines.push(`    ${c.cyan('IPv4')}  ${adapter.ipv4.join(', ')}`);
      if (adapter.ipv6.length) lines.push(c.gray(`    IPv6  ${truncate(adapter.ipv6.join(', '), w - 10)}`));
      if (adapter.mac) lines.push(c.gray(`    MAC   ${adapter.mac}`));
      if (adapter.gateways.length) lines.push(`    ${c.cyan('Gateway')}  ${adapter.gateways.join(', ')}`);
      if (adapter.dns.length) lines.push(c.gray(`    DNS   ${truncate(adapter.dns.join(', '), w - 10)}`));
      const netBits = [];
      if (adapter.profile) netBits.push(`Mạng: ${adapter.profile}`);
      if (adapter.category) netBits.push(adapter.category);
      if (adapter.ipv4Connectivity) netBits.push(adapter.ipv4Connectivity);
      if (adapter.dhcp !== null && adapter.dhcp !== undefined) netBits.push(adapter.dhcp ? 'DHCP' : 'IP tĩnh');
      if (netBits.length) lines.push(c.gray(`    ${truncate(netBits.join('  ·  '), w - 4)}`));
      if (idx < report.adapters.length - 1) lines.push('');
    });
  }

  if (report.verdict !== 'online') {
    lines.push('');
    for (const part of wrapText('Gợi ý: kiểm tra Wi-Fi/dây mạng, khởi động lại router, tắt VPN nếu đang bật, hoặc thử đổi DNS sang 1.1.1.1 / 8.8.8.8.', w)) {
      lines.push(c.yellow(part));
    }
  }
  return lines;
}
