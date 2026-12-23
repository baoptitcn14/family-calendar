// Xuất file .ics để lịch có sẵn trên điện thoại nhắc, kể cả khi app đã đóng.
import { ALL_DAY_HOUR, addDays, occurrences, pad } from './events.js';

// [số ngày quét tới, số lần tối đa]
const HORIZON = {
  none: [3660, 1],
  weekly: [730, 104],
  monthly: [1100, 36],
  yearly: [3700, 10],
  'lunar-monthly': [740, 24],
  'lunar-yearly': [3900, 10],
};

// Lặp theo dương lịch thì để điện thoại tự lặp. Âm lịch không có quy tắc chung nên phải ghi từng năm;
// 29/2 cũng vậy vì năm thường app tính vào 28/2.
const RULES = { weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
const ruleFor = (ev) => (ev.repeat === 'yearly' && ev.date.endsWith('-02-29') ? undefined : RULES[ev.repeat]);

const escapeText = (s) =>
  String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

const duration = (minutes) => `${minutes < 0 ? '-' : ''}PT${Math.abs(minutes)}M`;

export function toIcs(ev, fromIso, now = new Date()) {
  const [days, limit] = HORIZON[ev.repeat];
  const rule = ruleFor(ev);
  const from = ev.repeat === 'none' ? ev.date : fromIso;
  const compact = (iso) => iso.replace(/-/g, '');
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//family-calendar//VI'];

  for (const iso of occurrences(ev, from, days, rule ? 1 : limit)) {
    lines.push('BEGIN:VEVENT', `UID:${ev.id}-${compact(iso)}@family-calendar`, `DTSTAMP:${stamp}`);
    if (ev.time) {
      const [h, m] = ev.time.split(':').map(Number);
      lines.push(`DTSTART:${compact(iso)}T${pad(h)}${pad(m)}00`, 'DURATION:PT1H');
    } else {
      lines.push(`DTSTART;VALUE=DATE:${compact(iso)}`, `DTEND;VALUE=DATE:${compact(addDays(iso, 1))}`);
    }
    if (rule) lines.push(`RRULE:${rule}`);
    lines.push(`SUMMARY:${escapeText(ev.title)}`);
    if (ev.note) lines.push(`DESCRIPTION:${escapeText(ev.note)}`);
    if (ev.remind !== null && ev.remind !== undefined) {
      const offset = ev.time ? -ev.remind : ALL_DAY_HOUR * 60 - ev.remind;
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(ev.title)}`,
        `TRIGGER:${duration(offset)}`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
