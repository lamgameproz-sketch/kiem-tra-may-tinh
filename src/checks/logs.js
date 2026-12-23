// Kiểm tra log sự kiện Windows (System + Application) trong những ngày gần nhất.
// Tập trung vào sự kiện mức Nghiêm trọng (1), Lỗi (2), Cảnh báo (3).

import {
  runPowerShellJson,
  parsePsDate,
  formatDate,
  formatRelative,
  firstLine,
} from '../util.js';
import { c, badge, wrapText, truncate } from '../ui.js';

const LEVEL_NAMES = {
  1: 'Nghiêm trọng',
  2: 'Lỗi',
  3: 'Cảnh báo',
};

function buildLogScript(days, maxPerLog) {
  return `
$since = (Get-Date).AddDays(-${days})
function Read-EventLogSafe($logName, $maxEvents) {
  try {
    $items = Get-WinEvent -FilterHashtable @{ LogName = $logName; Level = 1, 2, 3; StartTime = $since } -MaxEvents $maxEvents -ErrorAction Stop
    $out = @()
    foreach ($ev in $items) {
      $msg = ''
      try { if ($ev.Message) { $msg = (($ev.Message -replace '\\s+', ' ').Trim()) } } catch {}
      $out += [PSCustomObject]@{
        Time = $ev.TimeCreated.ToUniversalTime().ToString('o')
        Id = [int]$ev.Id
        Level = [int]$ev.Level
        Provider = [string]$ev.ProviderName
        Log = [string]$logName
        Message = [string]$msg
      }
    }
    return [PSCustomObject]@{ Events = @($out); Error = $null }
  } catch {
    return [PSCustomObject]@{ Events = @(); Error = [string]$_.Exception.Message }
  }
}
$sys = Read-EventLogSafe 'System' ${maxPerLog}
$app = Read-EventLogSafe 'Application' ${maxPerLog}
$events = @($sys.Events) + @($app.Events)
[PSCustomObject]@{
  Since = $since.ToUniversalTime().ToString('o')
  SystemError = $sys.Error
  ApplicationError = $app.Error
  Events = @($events)
} | ConvertTo-Json -Depth 5 -Compress
`;
}

function normalizeEvent(raw) {
  const level = Number(raw.Level) || 3;
  return {
    time: parsePsDate(raw.Time)?.toISOString() || null,
    id: Number(raw.Id) || 0,
    level,
    levelName: LEVEL_NAMES[level] || 'Khác',
    provider: String(raw.Provider || 'Không rõ'),
    log: String(raw.Log || ''),
    message: firstLine(raw.Message || '', 2000),
  };
}

function isNoEventsError(text) {
  return !text || /no events were found|không tìm thấy sự kiện|not found/i.test(String(text));
}

/**
 * Đọc log sự kiện. Trên Windows dùng Get-WinEvent; nền tảng khác trả về thông báo.
 * @param {{ days?: number, maxEvents?: number, timeout?: number }} options
 */
export async function getEventLogs({ days = 7, maxEvents = 80, timeout = 30000 } = {}) {
  const safeDays = Math.max(1, Math.min(90, Number(days) || 7));
  const maxPerLog = Math.max(10, Math.min(200, Number(maxEvents) || 80));
  const generatedAt = new Date().toISOString();

  if (process.platform !== 'win32') {
    return {
      supported: false,
      generatedAt,
      days: safeDays,
      source: 'Windows Event Log',
      events: [],
      counts: { critical: 0, error: 0, warning: 0, total: 0 },
      note: 'Đọc log sự kiện System/Application hiện hỗ trợ đầy đủ trên Windows.',
    };
  }

  const raw = await runPowerShellJson(buildLogScript(safeDays, maxPerLog), { timeout });
  const events = (raw && Array.isArray(raw.Events) ? raw.Events : [])
    .map(normalizeEvent)
    .sort((a, b) => {
      const ta = a.time ? Date.parse(a.time) : 0;
      const tb = b.time ? Date.parse(b.time) : 0;
      return tb - ta;
    })
    .slice(0, maxPerLog * 2);

  const counts = { critical: 0, error: 0, warning: 0, total: events.length };
  for (const ev of events) {
    if (ev.level === 1) counts.critical += 1;
    else if (ev.level === 2) counts.error += 1;
    else if (ev.level === 3) counts.warning += 1;
  }

  const errors = [raw && raw.SystemError, raw && raw.ApplicationError].filter((e) => e && !isNoEventsError(e));
  return {
    supported: true,
    generatedAt,
    days: safeDays,
    since: parsePsDate(raw && raw.Since)?.toISOString() || null,
    source: 'Windows Event Log (System + Application)',
    events,
    counts,
    note: errors.length ? `Một phần log không đọc được: ${firstLine(errors[0], 160)}` : null,
  };
}

function levelTag(level) {
  if (level === 1) return badge('NGHIÊM TRỌNG', 'danger');
  if (level === 2) return c.boldRed('[LỖI]');
  return c.boldYellow('[CẢNH BÁO]');
}

/** Dựng nội dung màn hình log đã tô màu. */
export function renderLogsLines(report, { width = 92 } = {}) {
  const w = Math.max(48, width);
  const lines = [];
  lines.push(`${c.boldCyan('KIỂM TRA LOG MÁY TÍNH')}  ${c.gray(`·  ${formatDate(report.generatedAt, { seconds: true })}`)}`);
  lines.push(c.gray('─'.repeat(Math.min(w, 100))));
  lines.push(c.gray(`Nguồn: ${report.source}  ·  ${report.days} ngày gần nhất`));

  if (!report.supported) {
    lines.push('');
    for (const part of wrapText(report.note || 'Không hỗ trợ trên hệ điều hành này.', w)) {
      lines.push(c.yellow(part));
    }
    return lines;
  }

  const { counts } = report;
  const summary = [
    c.bold(`Tổng: ${counts.total} sự kiện`),
    c.boldRed(`Nghiêm trọng: ${counts.critical}`),
    c.boldYellow(`Lỗi: ${counts.error}`),
    c.yellow(`Cảnh báo: ${counts.warning}`),
  ].join(c.gray('  ·  '));
  lines.push(summary);
  lines.push('');

  if (!report.events.length) {
    lines.push(c.green(`✓ Không có sự kiện mức Nghiêm trọng / Lỗi / Cảnh báo trong ${report.days} ngày qua.`));
  } else {
    if (counts.critical > 0) {
      lines.push(c.boldRed(`Có ${counts.critical} sự kiện nghiêm trọng — nên xem kỹ các mục [NGHIÊM TRỌNG] bên dưới.`));
    } else {
      lines.push(c.green('✓ Không có sự kiện mức Nghiêm trọng trong khoảng thời gian này.'));
    }
    lines.push(c.gray('Sự kiện mới nhất ở trên cùng. Nhấn ↓/PgDn để xem thêm.'));
    lines.push('');

    const maxMessageWidth = Math.max(24, w - 4);
    for (const ev of report.events) {
      const time = ev.time ? formatDate(ev.time) : '—';
      const when = ev.time ? formatRelative(ev.time) : '';
      const provider = truncate(ev.provider, 34);
      const meta = `${c.bold(time)}${when ? c.gray(` (${when})`) : ''}  ${c.gray('·')}  ${c.cyan(ev.log)}  ${c.gray('·')}  ${provider}  ${c.gray(`(ID ${ev.id})`)}`;
      lines.push(`${levelTag(ev.level)}  ${meta}`);
      if (ev.message) {
        const msgLines = wrapText(ev.message, maxMessageWidth, { maxLines: 3 });
        const truncated = ev.message.length > msgLines.join(' ').length + 3;
        msgLines.forEach((part, idx) => {
          const suffix = idx === msgLines.length - 1 && truncated ? ' …' : '';
          lines.push(c.gray(`    ${part}${suffix}`));
        });
      }
      lines.push('');
    }
  }

  if (report.note) {
    for (const part of wrapText(report.note, w)) lines.push(c.yellow(part));
  }
  return lines;
}
