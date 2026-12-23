import test from 'node:test';
import assert from 'node:assert/strict';

import { setColorEnabled, stripAnsi } from '../src/ui.js';
import {
  classifyKeyboardDevice,
  summarizeKeyboards,
} from '../src/keyboard/detect.js';
import {
  STANDARD_TESTABLE_IDS,
  GAMING_EXTRA_TESTABLE_IDS,
  STANDARD_KEY_COUNT,
  GAMING_EXTRA_KEY_COUNT,
  totalTestableKeys,
  keyLabel,
  mapHookKey,
  mapKeypress,
  buildKeyboardLines,
  buildKeyboardMessageLines,
} from '../src/keyboard/layout.js';

setColorEnabled(false);

// ---------------------------------------------------------------------------
// Nhận diện bàn phím gaming
// ---------------------------------------------------------------------------

test('classifyKeyboardDevice nhận diện hãng gaming qua tên và USB vendor ID', () => {
  assert.deepEqual(classifyKeyboardDevice({ name: 'Razer BlackWidow Elite' }), { gaming: true, brand: 'Razer', vid: null });
  assert.equal(classifyKeyboardDevice({ name: 'USB Keyboard', deviceId: 'USB\\VID_1532&PID_0221\\5&1234' }).brand, 'Razer');
  assert.equal(classifyKeyboardDevice({ name: 'Corsair K70 RGB MK.2' }).brand, 'Corsair');
  assert.equal(classifyKeyboardDevice({ name: 'SteelSeries Apex Pro' }).brand, 'SteelSeries');
  assert.equal(classifyKeyboardDevice({ name: 'A4Tech Bloody B810R' }).brand, 'A4Tech / Bloody');
  assert.equal(classifyKeyboardDevice({ name: 'Logitech G915 TKL' }).brand, 'Logitech');
  assert.equal(classifyKeyboardDevice({ name: 'Bàn phím cơ Gaming RGB' }).gaming, true);
  assert.equal(classifyKeyboardDevice({ name: 'HyperX Alloy Origins', deviceId: 'USB\\VID_0951&PID_16E5' }).brand, 'HyperX');
});

test('classifyKeyboardDevice không đánh dấu bàn phím văn phòng là gaming', () => {
  for (const device of [
    { name: 'Standard PS/2 Keyboard', deviceId: 'ACPI\\PNP0303\\4&1' },
    { name: 'HID Keyboard Device', deviceId: 'HID\\VID_2A7A&PID_0001' },
    { name: 'Dell KB216 Wired Keyboard', deviceId: 'USB\\VID_413C&PID_2113' },
    { name: 'Logitech USB Keyboard', deviceId: 'USB\\VID_046D&PID_C31C\\6&2' },
    { name: 'Logitech K380', deviceId: 'USB\\VID_046D&PID_B342' },
  ]) {
    const result = classifyKeyboardDevice(device);
    assert.equal(result.gaming, false, `không nên nhận nhầm: ${device.name}`);
    assert.equal(result.brand, null);
  }
});

test('summarizeKeyboards tổng hợp thiết bị, bỏ qua virtual/trùng/lỗi và tách gaming/thường', () => {
  const raw = [
    { Name: 'Razer BlackWidow Elite', Class: 'Keyboard', Status: 'OK', DeviceId: 'USB\\VID_1532&PID_0221\\A' },
    { Name: 'Standard PS/2 Keyboard', Class: 'Keyboard', Status: 'OK', DeviceId: 'ACPI\\PNP0303\\B' },
    { Name: 'TeamViewer Virtual Keyboard', Class: 'Keyboard', Status: 'OK', DeviceId: 'ROOT\\TEAMVIEWER\\C' },
    { Name: 'HID Keyboard Device', Class: 'Keyboard', Status: 'Error', DeviceId: 'HID\\VID_2A7A&PID_0001\\D' },
    { Name: 'Razer BlackWidow Elite', Class: 'Keyboard', Status: 'OK', DeviceId: 'USB\\VID_1532&PID_0221\\A' },
    { Name: '', Class: 'Keyboard', Status: 'OK', DeviceId: 'USB\\VID_0001\\E' },
  ];
  const summary = summarizeKeyboards(raw);
  assert.equal(summary.gaming, true);
  assert.equal(summary.brand, 'Razer');
  assert.equal(summary.detected, true);
  assert.equal(summary.gamingDevices.length, 1);
  assert.equal(summary.gamingDevices[0].name, 'Razer BlackWidow Elite');
  assert.equal(summary.gamingDevices[0].brand, 'Razer');
  assert.deepEqual(summary.standardDevices.map((d) => d.name), ['Standard PS/2 Keyboard']);
  assert.equal(summary.allDevices.length, 2);
  assert.equal(summary.error, null);
});

test('summarizeKeyboards chỉ có bàn phím thường hoặc không có thiết bị', () => {
  const standard = summarizeKeyboards([
    { Name: 'HID Keyboard Device', Status: 'OK', DeviceId: 'HID\\VID_2A7A&PID_0001' },
  ]);
  assert.equal(standard.gaming, false);
  assert.equal(standard.brand, null);
  assert.equal(standard.detected, true);
  assert.deepEqual(standard.gamingDevices, []);
  assert.equal(standard.standardDevices.length, 1);

  const empty = summarizeKeyboards([], { source: 'win32-cim', error: 'Không đọc được' });
  assert.equal(empty.gaming, false);
  assert.equal(empty.detected, false);
  assert.equal(empty.source, 'win32-cim');
  assert.equal(empty.error, 'Không đọc được');

  const notArray = summarizeKeyboards(null);
  assert.equal(notArray.gaming, false);
  assert.equal(notArray.detected, false);
});

// ---------------------------------------------------------------------------
// Ánh xạ phím
// ---------------------------------------------------------------------------

test('mapHookKey ánh xạ phím Esc, chữ, mũi tên, numpad, media và mã mở rộng', () => {
  assert.equal(mapHookKey({ vk: 0x1b, sc: 0x01, ext: 0 }), 'esc');
  assert.equal(mapHookKey({ vk: 0x41, sc: 0x1e, ext: 0 }), 'a');
  assert.equal(mapHookKey({ vk: 0x31, sc: 0x02, ext: 0 }), '1');
  assert.equal(mapHookKey({ vk: 0x20, sc: 0x39, ext: 0 }), 'space');
  assert.equal(mapHookKey({ vk: 0x0d, sc: 0x1c, ext: 0 }), 'enter');
  assert.equal(mapHookKey({ vk: 0x25, sc: 0x4b, ext: 1 }), 'left');
  assert.equal(mapHookKey({ vk: 0x26, sc: 0x48, ext: 1 }), 'up');
  assert.equal(mapHookKey({ vk: 0x27, sc: 0x4d, ext: 1 }), 'right');
  assert.equal(mapHookKey({ vk: 0x28, sc: 0x50, ext: 1 }), 'down');
  assert.equal(mapHookKey({ vk: 0x61, sc: 0x4f, ext: 0 }), 'num1');
  assert.equal(mapHookKey({ vk: 0x60, sc: 0x52, ext: 0 }), 'num0');
  assert.equal(mapHookKey({ vk: 0x6b, sc: 0x4e, ext: 0 }), 'numadd');
  assert.equal(mapHookKey({ vk: 0x0d, sc: 0x1c, ext: 1 }), 'numenter');
  assert.equal(mapHookKey({ vk: 0x11, sc: 0x1d, ext: 1 }), 'rctrl');
  assert.equal(mapHookKey({ vk: 0x2c, sc: 0x37, ext: 1 }), 'prtsc');
  assert.equal(mapHookKey({ vk: 0x13, sc: 0x45, ext: 0 }), 'pause');
  assert.equal(mapHookKey({ vk: 0x90, sc: 0x45, ext: 0 }), 'numlock');
  assert.equal(mapHookKey({ vk: 0xad, sc: 0x20, ext: 1 }), 'mute');
  assert.equal(mapHookKey({ vk: 0xb3, sc: 0x22, ext: 1 }), 'play');
  assert.equal(mapHookKey({ vk: 0xb7, sc: 0x32, ext: 1 }), 'calc');
  assert.equal(mapHookKey({ sc: 0xe04b, ext: 0 }), 'left');
  assert.equal(mapHookKey({ vk: 0xa6, sc: 0x6a, ext: 1 }), null);
  assert.equal(mapHookKey({ vk: 0xff, sc: 0xff, ext: 0 }), null);
  assert.equal(mapHookKey(), null);
});

test('mapKeypress ánh xạ chữ, dấu, phím chức năng, tổ hợp và chữ có dấu tiếng Việt', () => {
  assert.deepEqual(mapKeypress({ name: 'a', sequence: 'a' }), { id: 'a', shift: false, ctrl: false, alt: false });
  assert.deepEqual(mapKeypress({ name: 'a', sequence: 'A', shift: true }), { id: 'a', shift: true, ctrl: false, alt: false });
  assert.equal(mapKeypress({ name: '!', sequence: '!' }).id, '1');
  assert.equal(mapKeypress({ name: '?', sequence: '?' }).id, 'slash');
  assert.equal(mapKeypress({ name: 'up', sequence: '\x1b[A' }).id, 'up');
  assert.equal(mapKeypress({ name: 'return', sequence: '\r' }).id, 'enter');
  assert.equal(mapKeypress({ name: 'escape', sequence: '\x1b' }).id, 'esc');
  assert.equal(mapKeypress({ name: 'backspace', sequence: '\x7f' }).id, 'bksp');
  assert.equal(mapKeypress({ name: 'f12' }).id, 'f12');
  assert.equal(mapKeypress({ name: 'space', sequence: ' ' }).id, 'space');
  assert.equal(mapKeypress({ name: 'á', sequence: 'á' }).id, 'a');
  assert.deepEqual(mapKeypress({ name: 'c', ctrl: true, sequence: '\x03' }), { id: 'c', shift: false, ctrl: true, alt: false });
  assert.equal(mapKeypress({ name: 'a', meta: true, sequence: 'a' }).alt, true);
  assert.equal(mapKeypress({ name: 'unknown', sequence: '' }), null);
  assert.equal(mapKeypress(null), null);
});

// ---------------------------------------------------------------------------
// Bố cục & hiển thị
// ---------------------------------------------------------------------------

test('danh sách phím kiểm tra được: không gồm Esc/Fn/phím riêng hãng và đếm đúng', () => {
  assert.equal(STANDARD_KEY_COUNT, 102);
  assert.equal(GAMING_EXTRA_KEY_COUNT, 10);
  assert.equal(STANDARD_TESTABLE_IDS.length, new Set(STANDARD_TESTABLE_IDS).size);
  assert.equal(GAMING_EXTRA_TESTABLE_IDS.length, new Set(GAMING_EXTRA_TESTABLE_IDS).size);
  assert.ok(!STANDARD_TESTABLE_IDS.includes('esc'));
  assert.ok(!STANDARD_TESTABLE_IDS.includes('fn'));
  assert.ok(STANDARD_TESTABLE_IDS.every((id) => !id.startsWith('x:')));
  for (const id of ['a', 'z', 'space', 'f12', 'num0', 'numenter', 'left', 'rctrl', 'prtsc']) {
    assert.ok(STANDARD_TESTABLE_IDS.includes(id), `thiếu phím ${id}`);
  }
  for (const id of ['prev', 'play', 'next', 'stop', 'mute', 'voldown', 'volup', 'calc', 'mail', 'web']) {
    assert.ok(GAMING_EXTRA_TESTABLE_IDS.includes(id), `thiếu phím media ${id}`);
  }
  for (const id of ['g1', 'game', 'winlock', 'rgb', 'power', 'fn']) {
    assert.ok(!STANDARD_TESTABLE_IDS.includes(id));
    assert.ok(!GAMING_EXTRA_TESTABLE_IDS.includes(id));
  }
  assert.ok(!GAMING_EXTRA_TESTABLE_IDS.some((id) => STANDARD_TESTABLE_IDS.includes(id)));
  assert.equal(totalTestableKeys({ gaming: false }), 102);
  assert.equal(totalTestableKeys({ gaming: true }), 112);
  assert.equal(totalTestableKeys(null), 102);
  assert.equal(keyLabel('k'), 'K');
  assert.equal(keyLabel('a'), 'A');
  assert.equal(keyLabel('khong-co'), 'khong-co');
});

test('buildKeyboardLines: bàn phím thường chỉ hiện bố cục tiêu chuẩn', () => {
  const detection = { gaming: false, standardDevices: [{ name: 'Standard PS/2 Keyboard' }] };
  const lines = buildKeyboardLines({ tested: new Set(), pressed: new Set() }, { width: 100, rows: 30, detection });
  const text = stripAnsi(lines.join('\n'));
  assert.match(text, /KIỂM TRA BÀN PHÍM/);
  assert.match(text, /TIÊU CHUẨN/);
  assert.match(text, /Không phát hiện bàn phím gaming/);
  assert.match(text, /102 phím/);
  assert.match(text, /Thiết bị: Standard PS\/2 Keyboard/);
  assert.match(text, /Đã test 0\/102 phím \(0%\)/);
  assert.match(text, /\[Tab\]/);
  assert.match(text, /\[Num\]/);
  assert.doesNotMatch(text, /\[G1\]/);
  assert.doesNotMatch(text, /\[Power\]/);
  assert.doesNotMatch(text, /\[Prev\]/);
  assert.doesNotMatch(text, /\[Mute\]/);
  assert.doesNotMatch(text, /GAMING/);
});

test('buildKeyboardLines: bàn phím gaming hiện thêm phím hãng và hàng media', () => {
  const detection = {
    gaming: true,
    brand: 'Razer',
    gamingDevices: [{ name: 'Razer BlackWidow Elite' }],
    standardDevices: [],
  };
  const lines = buildKeyboardLines({ tested: new Set(), pressed: new Set() }, { width: 110, rows: 32, detection, hookMode: true });
  const text = stripAnsi(lines.join('\n'));
  assert.match(text, /GAMING/);
  assert.match(text, /Razer · Razer BlackWidow Elite — 112 phím có thể kiểm tra/);
  assert.match(text, /112 phím/);
  assert.match(text, /\[G1\].*\[G2\].*\[G3\].*\[G4\].*\[G5\].*\[G6\]/);
  assert.match(text, /\[Game\].*\[WinLk\].*\[Prof\].*\[RGB\].*\[Power\]/);
  assert.match(text, /\[Prev\].*\[Play\].*\[Next\].*\[Stop\].*\[Mute\].*\[Vol-\].*\[Vol\+\].*\[Calc\].*\[Mail\].*\[Web\s*\]/);
  assert.match(text, /Đã test 0\/112 phím \(0%\)/);
  assert.match(text, /phím riêng của hãng/);
  assert.match(text, /\[Fn\]/);
});

test('buildKeyboardLines: tiến độ, phím vừa bấm, tín hiệu lạ và hoàn tất', () => {
  const standardDetection = { gaming: false };
  const nearly = new Set(STANDARD_TESTABLE_IDS.slice(0, -1));
  let text = stripAnsi(buildKeyboardLines({ tested: nearly, pressed: new Set(), lastId: 'k' }, { width: 100, rows: 28, detection: standardDetection }).join('\n'));
  assert.match(text, /Đã test 101\/102 phím \(99%\)/);
  assert.match(text, /Vừa bấm: K/);

  const all = new Set(STANDARD_TESTABLE_IDS);
  text = stripAnsi(buildKeyboardLines({ tested: all, pressed: new Set() }, { width: 100, rows: 28, detection: standardDetection }).join('\n'));
  assert.match(text, /Đã test 102\/102 phím \(100%\)\s+✓ Hoàn tất!/);

  const gamingDetection = { gaming: true, brand: 'Corsair', gamingDevices: [{ name: 'Corsair K70' }] };
  const allGaming = new Set([...STANDARD_TESTABLE_IDS, ...GAMING_EXTRA_TESTABLE_IDS]);
  text = stripAnsi(buildKeyboardLines({ tested: allGaming, pressed: new Set() }, { width: 100, rows: 28, detection: gamingDetection }).join('\n'));
  assert.match(text, /Đã test 112\/112 phím \(100%\)\s+✓ Hoàn tất!/);

  // Thiếu phím media thì chưa hoàn tất với bàn phím gaming.
  text = stripAnsi(buildKeyboardLines({ tested: all, pressed: new Set(), unknown: { vk: 0xff, sc: 0x70 } }, { width: 100, rows: 28, detection: gamingDetection }).join('\n'));
  assert.match(text, /Đã test 102\/112 phím \(91%\)/);
  assert.match(text, /Tín hiệu lạ VK 0xFF\/scan 0x70/);
});

test('buildKeyboardLines: báo lỗi khi cửa sổ quá hẹp/quá thấp và luôn vừa số dòng', () => {
  const tooNarrow = stripAnsi(buildKeyboardLines({ tested: new Set() }, { width: 60, rows: 24 }).join('\n'));
  assert.match(tooNarrow, /quá hẹp/);
  const tooShort = stripAnsi(buildKeyboardLines({ tested: new Set() }, { width: 100, rows: 12 }).join('\n'));
  assert.match(tooShort, /quá thấp/);

  const detection = { gaming: true, brand: 'Razer', gamingDevices: [{ name: 'Razer BlackWidow' }], standardDevices: [] };
  for (const [width, rows] of [[72, 17], [80, 20], [80, 24], [100, 28], [120, 40], [160, 50]]) {
    const lines = buildKeyboardLines({ tested: new Set(), pressed: new Set(), unknown: { vk: 0x1b, sc: 0x01 } }, { width, rows, detection, hookMode: true });
    assert.ok(lines.length <= rows - 1, `width=${width} rows=${rows} cho ${lines.length} dòng`);
    assert.match(stripAnsi(lines[0]), /KIỂM TRA BÀN PHÍM/);
  }
});

test('buildKeyboardMessageLines dựng thông báo lỗi gọn gàng', () => {
  const lines = buildKeyboardMessageLines('KIỂM TRA BÀN PHÍM', 'Không chạy được hook. Nhấn Esc để quay lại.', 'Esc: quay lại');
  const text = stripAnsi(lines.join('\n'));
  assert.match(text, /Không chạy được hook/);
  assert.match(text, /Esc: quay lại/);
});
