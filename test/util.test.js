import test from 'node:test';
import assert from 'node:assert/strict';

import {
  parsePsDate,
  pad2,
  formatBytes,
  formatPercent,
  formatDuration,
  firstLine,
  errorMessage,
  formatRelative,
  formatDate,
} from '../src/util.js';

test('parsePsDate hiểu /Date(ms)/, ISO, số mili giây và giá trị rỗng', () => {
  assert.equal(parsePsDate('/Date(1700000000000)/').getTime(), 1700000000000);
  assert.equal(parsePsDate('/Date(1700000000000+0700)/').getTime(), 1700000000000);
  assert.equal(parsePsDate('2026-12-23T09:30:00.000Z').toISOString(), '2026-12-23T09:30:00.000Z');
  assert.equal(parsePsDate(1700000000000).getTime(), 1700000000000);
  assert.equal(parsePsDate(null), null);
  assert.equal(parsePsDate(''), null);
  assert.equal(parsePsDate('không phải ngày'), null);
  assert.equal(parsePsDate('0'), null);
});

test('pad2 và formatDate định dạng ngày giờ tiếng Việt', () => {
  assert.equal(pad2(3), '03');
  assert.equal(pad2(12), '12');
  const date = new Date(2026, 11, 23, 9, 5, 7);
  assert.equal(formatDate(date), '23/12/2026 09:05');
  assert.equal(formatDate(date, { seconds: true }), '23/12/2026 09:05:07');
  assert.equal(formatDate(date, { year: false }), '23/12 09:05');
  assert.equal(formatDate('không hợp lệ'), '—');
});

test('formatRelative diễn tả thời gian tương đối', () => {
  const now = new Date(2026, 11, 23, 12, 0, 0).getTime();
  assert.equal(formatRelative(now - 10 * 1000, now), 'vừa xong');
  assert.equal(formatRelative(now - 5 * 60 * 1000, now), '5 phút trước');
  assert.equal(formatRelative(now - 3 * 3600 * 1000, now), '3 giờ trước');
  assert.equal(formatRelative(now - 2 * 86400 * 1000, now), '2 ngày trước');
  assert.equal(formatRelative(now + 3600 * 1000, now), 'sau 1 giờ');
  assert.equal(formatRelative('không hợp lệ', now), 'không rõ');
});

test('formatBytes đổi đơn vị và xử lý giá trị bất thường', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.match(formatBytes(1024), /^1 KB$/);
  assert.match(formatBytes(1536), /^1[.,]5 KB$/);
  assert.match(formatBytes(5 * 1024 ** 3), /^5 GB$/);
  assert.equal(formatBytes(-1), '—');
  assert.equal(formatBytes('abc'), '—');
});

test('formatPercent và formatDuration', () => {
  assert.equal(formatPercent(1, 4), '25%');
  assert.equal(formatPercent(1, 3, 1), '33,3%');
  assert.equal(formatPercent(1, 0), '—');
  assert.equal(formatDuration(0), '0 giây');
  assert.equal(formatDuration(59), '59 giây');
  assert.equal(formatDuration(65), '1 phút');
  assert.equal(formatDuration(90061), '1 ngày 1 giờ 1 phút');
  assert.equal(formatDuration(-5), '0 giây');
});

test('firstLine gộp khoảng trắng, cắt ngắn và errorMessage an toàn', () => {
  assert.equal(firstLine('  Xin   chào\n\tnhân   viên  '), 'Xin chào nhân viên');
  assert.equal(firstLine('abcdef', 4), 'abc…');
  assert.equal(firstLine(null, 10), '');
  assert.equal(errorMessage(new Error('Lỗi thử nghiệm')), 'Lỗi thử nghiệm');
  assert.equal(errorMessage('Chuỗi lỗi'), 'Chuỗi lỗi');
});
