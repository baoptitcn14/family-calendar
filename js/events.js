// Ngày tháng, lặp lại sự kiện, ngày lễ và nhắc lịch. Không phụ thuộc giao diện.
import { solarToLunar } from './lunar.js';

export const REPEATS = {
  none: 'Không lặp lại',
  weekly: 'Hằng tuần',
  monthly: 'Hằng tháng (dương lịch)',
  yearly: 'Hằng năm (dương lịch)',
  'lunar-monthly': 'Hằng tháng (âm lịch)',
  'lunar-yearly': 'Hằng năm (âm lịch) - ngày giỗ',
};

export const REMINDERS = [
  ['', 'Không nhắc'],
  ['0', 'Đúng giờ'],
  ['30', 'Trước 30 phút'],
  ['60', 'Trước 1 giờ'],
  ['1440', 'Trước 1 ngày'],
  ['4320', 'Trước 3 ngày'],
  ['10080', 'Trước 1 tuần'],
];

// Sự kiện cả ngày được nhắc mốc 7 giờ sáng.
export const ALL_DAY_HOUR = 7;

export const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function parseIso(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return { year, month, day };
}

export function addDays(iso, n) {
  const { year, month, day } = parseIso(iso);
  const d = new Date(Date.UTC(year, month - 1, day + n));
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

export function lunarOf(iso) {
  const { year, month, day } = parseIso(iso);
  return solarToLunar(year, month, day);
}

const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

// Ngày 30 âm ở tháng thiếu thì tính vào ngày 29.
function matchesLunarDay(wanted, lunar, iso) {
  if (lunar.day === wanted) return true;
  return wanted === 30 && lunar.day === 29 && lunarOf(addDays(iso, 1)).day === 1;
}

export function occursOn(ev, iso) {
  if (ev.deleted) return false;

  if (ev.repeat === 'lunar-monthly' || ev.repeat === 'lunar-yearly') {
    const lunar = lunarOf(iso);
    // Giỗ rơi vào tháng nhuận thì cúng theo tháng thường.
    if (ev.repeat === 'lunar-yearly' && (lunar.leap || lunar.month !== ev.lunarMonth)) return false;
    return matchesLunarDay(ev.lunarDay, lunar, iso);
  }

  if (!ev.date || iso < ev.date) return false;
  if (ev.repeat === 'none') return iso === ev.date;
  if (ev.repeat === 'weekly') return daysBetween(ev.date, iso) % 7 === 0;

  const start = parseIso(ev.date);
  const now = parseIso(iso);
  if (ev.repeat === 'monthly') return now.day === start.day;
  if (ev.repeat === 'yearly') {
    if (now.month !== start.month) return false;
    if (now.day === start.day) return true;
    return start.month === 2 && start.day === 29 && now.day === 28 && !isLeapYear(now.year);
  }
  return false;
}

export function eventsOn(events, iso) {
  return events
    .filter((ev) => occursOn(ev, iso))
    .sort((a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title, 'vi'));
}

const SOLAR_HOLIDAYS = {
  '1/1': 'Tết Dương lịch',
  '8/3': 'Quốc tế Phụ nữ',
  '30/4': 'Giải phóng miền Nam',
  '1/5': 'Quốc tế Lao động',
  '1/6': 'Quốc tế Thiếu nhi',
  '2/9': 'Quốc khánh',
  '20/10': 'Phụ nữ Việt Nam',
  '20/11': 'Nhà giáo Việt Nam',
  '24/11': 'Văn hóa Việt Nam',
  '24/12': 'Giáng sinh',
};

const LUNAR_HOLIDAYS = {
  '1/1': 'Tết Nguyên Đán',
  '2/1': 'Mùng 2 Tết',
  '3/1': 'Mùng 3 Tết',
  '15/1': 'Rằm tháng Giêng',
  '3/3': 'Tết Hàn thực',
  '10/3': 'Giỗ Tổ Hùng Vương',
  '15/4': 'Phật Đản',
  '5/5': 'Tết Đoan Ngọ',
  '15/7': 'Vu Lan',
  '15/8': 'Trung Thu',
  '23/12': 'Ông Công Ông Táo',
};

export function holidaysOn(iso) {
  const { month, day } = parseIso(iso);
  const list = [];
  if (SOLAR_HOLIDAYS[`${day}/${month}`]) list.push(SOLAR_HOLIDAYS[`${day}/${month}`]);

  const lunar = lunarOf(iso);
  if (!lunar.leap && LUNAR_HOLIDAYS[`${lunar.day}/${lunar.month}`]) {
    list.push(LUNAR_HOLIDAYS[`${lunar.day}/${lunar.month}`]);
  }
  const next = lunarOf(addDays(iso, 1));
  if (next.day === 1 && next.month === 1 && !next.leap) list.push('Tất niên');
  return list;
}

export function occurrences(ev, fromIso, days, limit = Infinity) {
  const found = [];
  for (let i = 0; i < days && found.length < limit; i += 1) {
    const iso = addDays(fromIso, i);
    if (occursOn(ev, iso)) found.push(iso);
  }
  return found;
}

export function startOf(ev, iso) {
  const { year, month, day } = parseIso(iso);
  const [h, m] = ev.time ? ev.time.split(':').map(Number) : [ALL_DAY_HOUR, 0];
  return new Date(year, month - 1, day, h, m);
}

// Các lời nhắc đã đến giờ trong khoảng `windowMs` gần đây.
export function dueReminders(events, now = new Date(), windowMs = 12 * 3600 * 1000) {
  const due = [];
  const today = isoOf(now);
  for (const ev of events) {
    if (ev.deleted || ev.remind === null || ev.remind === undefined) continue;
    for (const iso of occurrences(ev, addDays(today, -1), 10)) {
      const late = now - (startOf(ev, iso) - ev.remind * 60000);
      if (late >= 0 && late < windowMs) due.push({ key: `${ev.id}@${iso}@${ev.remind}`, ev, iso });
    }
  }
  return due;
}
