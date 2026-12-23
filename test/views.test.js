import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { setColorEnabled, stripAnsi } from '../src/ui.js';
import { isPagerBackKey } from '../src/pager.js';
import { renderLogsLines } from '../src/checks/logs.js';
import { renderHardwareLines } from '../src/checks/hardware.js';
import { renderNetworkLines } from '../src/checks/network.js';
import {
  defaultReportFilename,
  saveReportFile,
  buildReportViewLines,
  reportSummaryLines,
} from '../src/checks/report.js';

setColorEnabled(false);

const NOW = new Date('2026-12-23T10:00:00.000Z').toISOString();

function logsReport(overrides = {}) {
  return {
    supported: true,
    generatedAt: NOW,
    days: 7,
    source: 'Windows Event Log (System + Application)',
    events: [],
    counts: { critical: 0, error: 0, warning: 0, total: 0 },
    note: null,
    ...overrides,
  };
}

function hardwareReport(overrides = {}) {
  return {
    supported: true,
    platform: 'win32',
    generatedAt: NOW,
    cpuLoad: 15,
    cpuName: '',
    disks: [],
    disksError: null,
    memory: [],
    memoryError: null,
    battery: [],
    volumes: [],
    ...overrides,
  };
}

function networkReport(overrides = {}) {
  return {
    generatedAt: NOW,
    hostname: 'PC-TEST',
    adapters: [],
    adaptersError: null,
    primary: null,
    verdict: 'online',
    checks: {
      gateway: { host: '192.168.1.1', ok: true, ms: 2, error: null },
      internetPing: { host: '1.1.1.1', ok: true, ms: 20, error: null },
      tcp: { host: '1.1.1.1', port: 443, ok: true, ms: 30, error: null },
      dns: { host: 'www.microsoft.com', ok: true, addresses: ['1.2.3.4', '5.6.7.8', '9.9.9.9'], ms: 12, error: null },
    },
    ...overrides,
  };
}

test('isPagerBackKey nhận Enter/Esc/Q/Backspace để quay lại menu', () => {
  assert.equal(isPagerBackKey({ name: 'backspace' }, '\x7f'), true);
  assert.equal(isPagerBackKey({}, '\x7f'), true);
  assert.equal(isPagerBackKey({}, '\b'), true);
  assert.equal(isPagerBackKey({ name: 'escape' }), true);
  assert.equal(isPagerBackKey({ name: 'return' }), true);
  assert.equal(isPagerBackKey({ name: 'enter' }), true);
  assert.equal(isPagerBackKey({ name: 'q' }), true);
  assert.equal(isPagerBackKey({ name: 'down' }, '\x1b[B'), false);
  assert.equal(isPagerBackKey({ name: 'b' }), false);
  assert.equal(isPagerBackKey({ name: 's' }), false);
});

// ---------------------------------------------------------------------------
// Logs
// ---------------------------------------------------------------------------

test('renderLogsLines hiển thị tổng hợp, nhãn mức độ và nội dung sự kiện', () => {
  const report = logsReport({
    events: [
      {
        time: '2026-12-23T09:30:00.000Z',
        id: 41,
        level: 1,
        levelName: 'Nghiêm trọng',
        provider: 'Microsoft-Windows-Kernel-Power',
        log: 'System',
        message: 'The system has rebooted without cleanly shutting down first.',
      },
      {
        time: '2026-12-23T08:00:00.000Z',
        id: 7034,
        level: 2,
        levelName: 'Lỗi',
        provider: 'Service Control Manager',
        log: 'System',
        message: 'The service terminated unexpectedly. '.repeat(8),
      },
      {
        time: '2026-12-22T20:00:00.000Z',
        id: 10016,
        level: 3,
        levelName: 'Cảnh báo',
        provider: 'Microsoft-Windows-DistributedCOM',
        log: 'System',
        message: 'The machine-default permission settings do not grant Local Activation permission.',
      },
    ],
    counts: { critical: 1, error: 1, warning: 1, total: 3 },
  });
  const text = stripAnsi(renderLogsLines(report, { width: 100 }).join('\n'));
  assert.match(text, /KIỂM TRA LOG MÁY TÍNH/);
  assert.match(text, /Nguồn: Windows Event Log/);
  assert.match(text, /Tổng: 3 sự kiện/);
  assert.match(text, /Nghiêm trọng: 1/);
  assert.match(text, /Có 1 sự kiện nghiêm trọng/);
  assert.match(text, /NGHIÊM TRỌNG\s+.*\(ID 41\)/);
  assert.match(text, /Kernel-Power/);
  assert.match(text, /\[LỖI\].*\(ID 7034\)/);
  assert.match(text, /\[CẢNH BÁO\].*\(ID 10016\)/);
  assert.match(text, /system has rebooted/);
  assert.match(text, /…/);
});

test('renderLogsLines thông báo khi không có sự kiện hoặc không hỗ trợ', () => {
  const empty = stripAnsi(renderLogsLines(logsReport(), { width: 100 }).join('\n'));
  assert.match(empty, /Không có sự kiện mức Nghiêm trọng \/ Lỗi \/ Cảnh báo trong 7 ngày qua/);

  const unsupported = stripAnsi(renderLogsLines(logsReport({ supported: false, note: 'Chỉ hỗ trợ trên Windows.' }), { width: 100 }).join('\n'));
  assert.match(unsupported, /Chỉ hỗ trợ trên Windows/);
  assert.doesNotMatch(unsupported, /Tổng:/);

  const withNote = stripAnsi(renderLogsLines(logsReport({ note: 'Một phần log không đọc được.' }), { width: 100 }).join('\n'));
  assert.match(withNote, /Một phần log không đọc được/);
});

// ---------------------------------------------------------------------------
// Phần cứng
// ---------------------------------------------------------------------------

test('renderHardwareLines cảnh báo ổ đĩa, dung lượng thấp, CPU cao và pin yếu', () => {
  const report = hardwareReport({
    cpuLoad: 95,
    disks: [
      {
        name: 'SSD Test 512GB', mediaType: 'SSD', busType: 'NVMe', health: 'Warning', operational: 'OK',
        size: 512 * 1024 ** 3, temperature: 76, wear: 85, powerOnHours: 1234, readErrors: 0, writeErrors: 3,
      },
    ],
    volumes: [
      { drive: 'C:', label: '', fileSystem: 'NTFS', size: 100 * 1024 ** 3, free: 5 * 1024 ** 3 },
    ],
    memory: [
      { slot: 'DIMM0', capacity: 8 * 1024 ** 3, speed: 3200, manufacturer: 'Kingston', partNumber: 'KF3200', type: 'DDR4' },
    ],
    battery: [
      { name: 'Pin chính', charge: 10, statusCode: 1, powerOnline: false, charging: false, discharging: true },
    ],
  });
  const text = stripAnsi(renderHardwareLines(report, { width: 100 }).join('\n'));
  assert.match(text, /Tải CPU hiện tại: 95%/);
  assert.match(text, /SSD Test 512GB/);
  assert.match(text, /Cảnh báo/);
  assert.match(text, /Nhiệt độ ổ đĩa cao \(76°C\)/);
  assert.match(text, /Độ mòn ổ đĩa đã cao \(85%\)/);
  assert.match(text, /Hãy sao lưu dữ liệu quan trọng/);
  assert.match(text, /chỉ còn 5% dung lượng trống/);
  assert.match(text, /DIMM0.*8 GB.*3[.,]200 MHz.*DDR4.*Kingston/);
  assert.match(text, /KF3200/);
  assert.match(text, /Pin chính.*10%/);
  assert.match(text, /Đang dùng pin/);
  assert.match(text, /Pin yếu/);
});

test('renderHardwareLines trạng thái bình thường, không có pin và hệ điều hành khác', () => {
  const report = hardwareReport({
    disks: [
      {
        name: 'Ổ tốt', mediaType: 'SSD', busType: 'SATA', health: 'Healthy', operational: 'OK',
        size: 256 * 1024 ** 3, temperature: null, wear: null, powerOnHours: null, readErrors: null, writeErrors: null,
      },
    ],
  });
  const text = stripAnsi(renderHardwareLines(report, { width: 100 }).join('\n'));
  assert.match(text, /Ổ tốt/);
  assert.match(text, /Tốt/);
  assert.match(text, /không cung cấp chỉ số SMART/);
  assert.match(text, /Không phát hiện pin/);
  assert.doesNotMatch(text, /Pin yếu/);

  const otherOs = stripAnsi(renderHardwareLines({
    supported: false, note: 'Chi tiết chỉ hỗ trợ trên Windows.', cpuName: 'Test CPU', memoryFree: 2 * 1024 ** 3, memoryTotal: 8 * 1024 ** 3,
  }, { width: 100 }).join('\n'));
  assert.match(otherOs, /Chi tiết chỉ hỗ trợ trên Windows/);
  assert.match(otherOs, /Test CPU/);
  assert.match(otherOs, /8 GB/);
});

// ---------------------------------------------------------------------------
// Mạng
// ---------------------------------------------------------------------------

test('renderNetworkLines trạng thái online với đầy đủ bộ điều hợp', () => {
  const report = networkReport({
    adapters: [
      {
        name: 'Wi-Fi', description: 'Intel Wi-Fi 6 AX201', mac: 'AA:BB:CC:DD:EE:FF',
        ipv4: ['192.168.1.5'], ipv6: ['fe80::1'], gateways: ['192.168.1.1'], dns: ['1.1.1.1'],
        dhcp: true, linkSpeed: '866 Mbps', profile: 'Nha Toi', category: 'Riêng tư', ipv4Connectivity: 'Có Internet',
      },
    ],
    primary: null,
  });
  const text = stripAnsi(renderNetworkLines(report, { width: 100 }).join('\n'));
  assert.match(text, /KIỂM TRA MẠNG & KẾT NỐI INTERNET/);
  assert.match(text, /ĐANG ONLINE/);
  assert.match(text, /Ping gateway 192\.168\.1\.1.*OK.*2 ms/);
  assert.match(text, /Ping 1\.1\.1\.1.*OK/);
  assert.match(text, /TCP 1\.1\.1\.1:443.*Kết nối được/);
  assert.match(text, /DNS www\.microsoft\.com.*OK.*1\.2\.3\.4, 5\.6\.7\.8 \(\+1\)/);
  assert.match(text, /Wi-Fi.*866 Mbps/);
  assert.match(text, /IPv4\s+192\.168\.1\.5/);
  assert.match(text, /AA:BB:CC:DD:EE:FF/);
  assert.match(text, /Gateway\s+192\.168\.1\.1/);
  assert.match(text, /Mạng: Nha Toi.*Riêng tư.*Có Internet.*DHCP/);
  assert.doesNotMatch(text, /Gợi ý:/);
});

test('renderNetworkLines trạng thái mất kết nối và kết nối hạn chế', () => {
  const offline = networkReport({
    verdict: 'offline',
    adaptersError: 'Không đọc được WMI',
    checks: {
      gateway: null,
      internetPing: { host: '1.1.1.1', ok: false, ms: null, error: 'Không phản hồi' },
      tcp: { host: '1.1.1.1', port: 443, ok: false, ms: null, error: 'Hết thời gian chờ' },
      dns: { host: 'www.microsoft.com', ok: false, addresses: [], ms: null, error: 'ENOTFOUND' },
    },
  });
  const offlineText = stripAnsi(renderNetworkLines(offline, { width: 100 }).join('\n'));
  assert.match(offlineText, /MẤT KẾT NỐI/);
  assert.match(offlineText, /Không xác định được gateway/);
  assert.match(offlineText, /✗/);
  assert.match(offlineText, /Hết thời gian chờ/);
  assert.match(offlineText, /Không đọc được đầy đủ thông tin bộ điều hợp/);
  assert.match(offlineText, /Không tìm thấy bộ điều hợp mạng/);
  assert.match(offlineText, /Gợi ý:/);

  const limited = networkReport({
    verdict: 'limited',
    checks: {
      gateway: { host: '192.168.1.1', ok: true, ms: 1, error: null },
      internetPing: { host: '1.1.1.1', ok: false, ms: null, error: 'Không phản hồi' },
      tcp: { host: '1.1.1.1', port: 443, ok: false, ms: null, error: 'Hết thời gian chờ' },
      dns: { host: 'www.microsoft.com', ok: true, addresses: ['1.2.3.4'], ms: 300, error: null },
    },
  });
  const limitedText = stripAnsi(renderNetworkLines(limited, { width: 100 }).join('\n'));
  assert.match(limitedText, /KẾT NỐI HẠN CHẾ/);
  assert.match(limitedText, /Gợi ý:/);
});

// ---------------------------------------------------------------------------
// Báo cáo tổng hợp
// ---------------------------------------------------------------------------

test('defaultReportFilename tạo tên an toàn theo hostname và thời gian', () => {
  const name = defaultReportFilename('DESKTOP-ULGU5NC', new Date(2026, 11, 23, 16, 5, 9));
  assert.equal(name, 'bao-cao-kiem-tra-DESKTOP-ULGU5NC-20261223-160509.txt');
  assert.equal(defaultReportFilename('  máy tính / xấu  ', new Date(2026, 0, 2, 3, 4, 5)), 'bao-cao-kiem-tra-may-tinh-xau-20260102-030405.txt');
  assert.equal(defaultReportFilename('', new Date(2026, 0, 2, 3, 4, 5)), 'bao-cao-kiem-tra-may-tinh-20260102-030405.txt');
});

test('saveReportFile ghi UTF-8 có BOM và tạo thư mục cha nếu cần', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiem-tra-test-'));
  try {
    const target = path.join(tmp, 'thu-muc-moi', 'bao-cao.txt');
    const saved = await saveReportFile('Xin chào tiếng Việt: ổ đĩa, bảo mật', target);
    assert.equal(saved, path.resolve(target));
    const buffer = await fs.readFile(saved);
    assert.deepEqual([...buffer.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    assert.equal(buffer.toString('utf8'), '\uFEFFXin chào tiếng Việt: ổ đĩa, bảo mật');
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('reportSummaryLines tóm tắt bảo mật, log, mạng, RAM và nhóm lỗi', () => {
  const lines = reportSummaryLines({
    sections: [{ title: 'Hệ thống' }, { title: 'Phần cứng', error: 'lỗi' }],
    data: {
      security: { verdict: 'danger' },
      logs: { counts: { total: 10, critical: 2, error: 3, warning: 5 } },
      network: { verdict: 'online' },
      system: { memory: { used: 3 * 1024 ** 3, total: 8 * 1024 ** 3 } },
    },
  }, 'C:\\bao-cao.txt').join('\n');
  assert.match(lines, /Đã tạo báo cáo tổng hợp \(2 nhóm kiểm tra\)/);
  assert.match(lines, /Đã lưu: C:\\bao-cao\.txt/);
  assert.match(lines, /Bảo mật: Nguy hiểm/);
  assert.match(lines, /Log 7 ngày: 10 sự kiện \(2 nghiêm trọng, 3 lỗi, 5 cảnh báo\)/);
  assert.match(lines, /Mạng: Đang online/);
  assert.match(lines, /RAM: 3 GB \/ 8 GB đã dùng/);
  assert.match(lines, /1 nhóm không hoàn tất: Phần cứng/);
});

test('buildReportViewLines dựng lại báo cáo từ dữ liệu đã thu thập và báo lỗi lưu file', () => {
  const result = {
    generatedAt: NOW,
    meta: { hostname: 'PC-TEST', user: 'an', version: '1.0.0' },
    sections: [
      { key: 'logs', title: 'Log máy tính', lines: [] },
      { key: 'system', title: 'Tổng quan', lines: [], error: 'Không đọc được WMI' },
    ],
    data: { logs: logsReport() },
  };
  const text = stripAnsi(buildReportViewLines(result, { width: 100, savedPath: 'C:\\out\\bao-cao.txt' }).join('\n'));
  assert.match(text, /BÁO CÁO TỔNG HỢP/);
  assert.match(text, /Máy: PC-TEST/);
  assert.match(text, /Đã lưu báo cáo: C:\\out\\bao-cao\.txt/);
  assert.match(text, /KIỂM TRA LOG MÁY TÍNH/);
  assert.match(text, /Không hoàn tất: Không đọc được WMI/);

  const noSave = stripAnsi(buildReportViewLines(result, { width: 100, saveError: 'Hết dung lượng' }).join('\n'));
  assert.match(noSave, /Không lưu được báo cáo ra file: Hết dung lượng/);
});
