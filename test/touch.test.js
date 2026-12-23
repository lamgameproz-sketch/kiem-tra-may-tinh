import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

import { setColorEnabled, stripAnsi } from '../src/ui.js';
import { classifyTouchDevices, describeTouchscreen } from '../src/touch/detect.js';
import {
  normalizeTouchResult,
  createTouchTestServer,
  runTouchTest,
  buildTouchResultLines,
  buildTouchUnavailableLines,
  TOUCH_TEST_PAGE_PATH,
} from '../src/touch/test.js';

setColorEnabled(false);

test('classifyTouchDevices nhận màn hình cảm ứng thật, bỏ touchpad/chuột/bút và khử trùng lặp', () => {
  const matched = classifyTouchDevices([
    { Name: 'HID-compliant touch screen', Status: 'OK', DeviceID: 'HID\\001' },
    { Name: 'ELAN Touchscreen', Status: 'OK', DeviceID: 'HID\\002' },
    { Name: 'HID-compliant touch screen', Status: 'OK', DeviceID: 'HID\\001' },
    { Name: 'Synaptics TouchPad', Status: 'OK', DeviceID: 'HID\\003' },
    { Name: 'HID-compliant mouse', Status: 'OK', DeviceID: 'HID\\004' },
    { Name: 'Wacom Pen stylus', Status: 'OK', DeviceID: 'HID\\005' },
    { Name: 'Surface Touchscreen', Status: 'Error', DeviceID: 'HID\\006' },
    { Name: 'Precision touch pad', Status: 'OK', DeviceID: 'HID\\007' },
    'Multi-touch display',
    null,
    { Name: '' },
  ]);
  assert.deepEqual(matched.map((d) => d.name), [
    'HID-compliant touch screen',
    'ELAN Touchscreen',
    'Multi-touch display',
  ]);
  assert.deepEqual(classifyTouchDevices(null), []);
});

test('describeTouchscreen mô tả đúng trạng thái có/không có/lỗi', () => {
  assert.match(describeTouchscreen({ available: false, error: 'WMI lỗi' }), /Không kiểm tra được.*WMI lỗi/);
  assert.match(describeTouchscreen({ available: true, detected: false }), /Không phát hiện màn hình cảm ứng/);
  assert.match(
    describeTouchscreen({ available: true, detected: true, devices: ['ELAN Touchscreen'], maxTouches: 10 }),
    /Phát hiện màn hình cảm ứng: ELAN Touchscreen · hỗ trợ tới 10 điểm chạm/,
  );
});

test('normalizeTouchResult chuẩn hoá đạt/chưa đạt/huỷ/đóng tab và giới hạn dữ liệu', () => {
  const passed = normalizeTouchResult({ status: 'done', passed: true, total: 9, touched: 9, durationMs: 2100, touchStarts: 12, mouseIgnored: 3 });
  assert.equal(passed.passed, true);
  assert.equal(passed.status, 'done');
  assert.equal(passed.reason, '');
  assert.equal(passed.touched, 9);
  assert.equal(passed.mouseIgnored, 3);

  const incomplete = normalizeTouchResult({ status: 'done', passed: true, total: 9, touched: 4 });
  assert.equal(incomplete.passed, false);
  assert.equal(incomplete.status, 'done');
  assert.equal(incomplete.reason, 'incomplete');

  const closed = normalizeTouchResult({ status: 'cancelled', passed: false, total: 9, touched: 2, reason: 'closed', durationMs: -50 });
  assert.equal(closed.passed, false);
  assert.equal(closed.reason, 'closed');
  assert.equal(closed.durationMs, 0);

  const weird = normalizeTouchResult({ status: 'hacked', total: 999, touched: 500, touchStarts: 'abc' });
  assert.equal(weird.status, 'cancelled');
  assert.equal(weird.passed, false);
  assert.equal(weird.total, 100);
  assert.equal(weird.touched, 100);
  assert.equal(weird.touchStarts, 0);

  const timeout = normalizeTouchResult({ status: 'timeout', passed: false });
  assert.equal(timeout.status, 'timeout');
  assert.equal(timeout.reason, 'timeout');
});

test('trang touch-test.html chỉ xử lý cảm ứng và script hợp lệ cú pháp', async () => {
  const html = await fs.readFile(TOUCH_TEST_PAGE_PATH, 'utf8');
  assert.match(html, /<meta name="viewport"[^>]*user-scalable=no/);
  assert.match(html, /pointerType === 'touch'/);
  assert.match(html, /mouseIgnored/);
  assert.match(html, /không có tác dụng/);
  assert.match(html, /touch-action:\s*none/);
  const script = /<script>([\s\S]*?)<\/script>/.exec(html);
  assert.ok(script, 'phải có script trong trang kiểm tra');
  assert.doesNotThrow(() => new Function(script[1]), 'script trang kiểm tra phải hợp lệ cú pháp');
  // Không có chỗ nào gọi handleTouchStart từ sự kiện chuột.
  assert.doesNotMatch(script[1], /mouse\w*[\s\S]{0,80}handleTouchStart\(/i);
});

async function openWithResult(result, seen) {
  return async (url) => {
    const page = await fetch(url);
    seen.pageStatus = page.status;
    seen.html = await page.text();
    const res = await fetch(new URL('/api/result', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    });
    seen.postStatus = res.status;
    return { ok: true };
  };
}

test('runTouchTest mở server cục bộ, nhận kết quả đạt từ trình duyệt và đóng server', async () => {
  const seen = {};
  const result = await runTouchTest({
    timeoutMs: 5000,
    open: await openWithResult({
      status: 'done',
      passed: true,
      total: 9,
      touched: 9,
      durationMs: 3200,
      touchStarts: 14,
      mouseIgnored: 2,
      nonTouchIgnored: 1,
    }, seen),
  });
  assert.match(result.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.equal(seen.pageStatus, 200);
  assert.equal(seen.postStatus, 200);
  assert.match(seen.html, /KIỂM TRA MÀN HÌNH CẢM ỨNG/);
  assert.equal(result.passed, true);
  assert.equal(result.touched, 9);
  assert.equal(result.mouseIgnored, 2);

  // Server phải được đóng sau khi có kết quả.
  await assert.rejects(() => fetch(result.url), /fetch failed|ECONNREFUSED/);
});

test('runTouchTest ghi nhận đóng tab giữa chừng và báo lỗi khi không mở được trình duyệt', async () => {
  const closed = await runTouchTest({
    timeoutMs: 5000,
    open: await openWithResult({ status: 'cancelled', passed: false, total: 9, touched: 3, reason: 'closed' }, {}),
  });
  assert.equal(closed.passed, false);
  assert.equal(closed.status, 'cancelled');
  assert.equal(closed.reason, 'closed');
  assert.equal(closed.touched, 3);

  await assert.rejects(
    () => runTouchTest({ timeoutMs: 5000, open: async () => ({ ok: false, error: new Error('không có trình duyệt') }) }),
    /Không mở được trình duyệt tự động.*không có trình duyệt/,
  );
});

test('createTouchTestServer trả 404 cho đường dẫn lạ và đóng an toàn', async () => {
  const server = await createTouchTestServer({ timeoutMs: 5000 });
  try {
    const missing = await fetch(new URL('/khong-ton-tai', server.url));
    assert.equal(missing.status, 404);
    const icon = await fetch(new URL('/favicon.ico', server.url));
    assert.equal(icon.status, 204);
  } finally {
    await server.close();
  }
});

test('buildTouchResultLines và buildTouchUnavailableLines hiển thị tiếng Việt đúng trạng thái', () => {
  const detection = { available: true, detected: true, devices: ['ELAN Touchscreen'], maxTouches: 10 };
  const passed = stripAnsi(buildTouchResultLines(detection, { status: 'done', passed: true, total: 9, touched: 9, durationMs: 2500, mouseIgnored: 1 }, { width: 96 }).join('\n'));
  assert.match(passed, /KIỂM TRA MÀN HÌNH CẢM ỨNG/);
  assert.match(passed, /ELAN Touchscreen/);
  assert.match(passed, /Đạt: đã nhận đủ 9\/9 điểm chạm/);
  assert.match(passed, /Thao tác chuột \/ không phải cảm ứng bị bỏ qua:\s*1/);

  const cancelled = stripAnsi(buildTouchResultLines(detection, { status: 'cancelled', passed: false, total: 9, touched: 2, reason: 'closed' }, { width: 96 }).join('\n'));
  assert.match(cancelled, /Chưa hoàn tất: đã chạm 2\/9 điểm/);
  assert.match(cancelled, /Trình duyệt đã đóng trước khi hoàn tất/);

  const unavailable = stripAnsi(buildTouchUnavailableLines({ available: true, detected: false }, { width: 96 }).join('\n'));
  assert.match(unavailable, /Không phát hiện màn hình cảm ứng trên máy này/);
  assert.match(unavailable, /chỉ xuất hiện trong menu khi hệ thống nhận diện được màn hình/);
  assert.match(unavailable, /Enter, Esc hoặc Backspace để quay lại/);
});
