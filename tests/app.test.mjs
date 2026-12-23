import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { solarToLunar } from '../js/lunar.js';
import { dueReminders, holidaysOn, occurrences, occursOn, lunarOf, addDays } from '../js/events.js';
import { mergeRemote, remove, shareable, upsert } from '../js/store.js';
import { makeInvite, parseInvite } from '../js/sync.js';
import { toIcs } from '../js/ics.js';

const lunar = (y, m, d) => {
  const { day, month, leap } = solarToLunar(y, m, d);
  return `${day}/${month}${leap ? 'n' : ''}`;
};

test('âm lịch: các mốc đã biết', () => {
  for (const [y, m, d] of [[1985, 1, 21], [2007, 2, 17], [2024, 2, 10], [2025, 1, 29], [2026, 2, 17], [2027, 2, 6]]) {
    assert.equal(lunar(y, m, d), '1/1', `Tết ${y}`);
  }
  assert.equal(lunar(2026, 4, 26), '10/3');
  assert.equal(lunar(2026, 9, 25), '15/8');
  assert.equal(lunar(2025, 7, 25), '1/6n');
});

test('âm lịch: các ngày liên tiếp không bị đứt quãng 1950-2070', () => {
  let previous = lunarOf('1950-01-01');
  for (let iso = '1950-01-02'; iso < '2070-12-31'; iso = addDays(iso, 1)) {
    const now = lunarOf(iso);
    if (now.day === 1) assert.ok(previous.day === 29 || previous.day === 30, iso);
    else assert.equal(now.day, previous.day + 1, iso);
    previous = now;
  }
});

const gio = { id: 'g', title: 'Giỗ', repeat: 'lunar-yearly', lunarDay: 30, lunarMonth: 1 };

test('giỗ: mỗi năm đúng một lần, ngày 30 ở tháng thiếu tính là 29', () => {
  for (let year = 2025; year < 2040; year += 1) {
    const from = [...Array(60).keys()].map((i) => addDays(`${year}-01-15`, i))
      .find((iso) => lunarOf(iso).month === 1 && lunarOf(iso).day === 1);
    const days = occurrences(gio, from, 340);
    assert.equal(days.length, 1, String(year));
    assert.ok([29, 30].includes(lunarOf(days[0]).day));
  }
});

test('lặp lại dương lịch', () => {
  const yearly = { repeat: 'yearly', date: '2024-02-29' };
  assert.ok(occursOn(yearly, '2025-02-28'));
  assert.ok(occursOn(yearly, '2028-02-29'));
  assert.ok(!occursOn(yearly, '2028-02-28'));
  assert.ok(occursOn({ repeat: 'weekly', date: '2026-12-23' }, '2026-12-30'));
  assert.ok(!occursOn({ repeat: 'weekly', date: '2026-12-23' }, '2026-12-16'));
});

test('ngày lễ và tất niên', () => {
  assert.deepEqual(holidaysOn('2027-02-06'), ['Tết Nguyên Đán']);
  assert.ok(holidaysOn('2027-02-05').includes('Tất niên'));
});

test('nhắc trước một ngày', () => {
  const ev = { id: 'a', repeat: 'none', date: '2026-12-25', time: '09:00', remind: 1440 };
  assert.equal(dueReminders([ev], new Date(2026, 11, 24, 9, 5)).length, 1);
  assert.equal(dueReminders([ev], new Date(2026, 11, 24, 8, 0)).length, 0);
});

test('mặc định chung / riêng tư không bao giờ bị gửi đi', () => {
  let n = 0;
  const id = () => `id-${n += 1}`;
  let list = upsert([], { title: 'A', visibility: 'public' }, 100, id);
  list = upsert(list, { title: 'Bí mật', visibility: 'private' }, 100, id);
  assert.deepEqual(shareable(list).map((e) => e.title), ['A']);

  list = upsert(list, { id: 'id-1', title: 'A', visibility: 'private' }, 200, id);
  assert.deepEqual(shareable(list), [{ id: 'id-1', updatedAt: 200, deleted: true, visibility: 'public' }]);
  const merged = mergeRemote(list, [{ id: 'id-1', title: 'A', updatedAt: 100 }]);
  assert.equal(merged.filter((e) => e.title === 'A' && !e.deleted).length, 1);
});

test('xóa sự kiện chung để lại dấu xóa, sự kiện riêng xóa hẳn', () => {
  assert.equal(remove([{ id: 'x', visibility: 'public', updatedAt: 1 }], 'x', 5)[0].deleted, true);
  assert.deepEqual(remove([{ id: 'y', visibility: 'private', updatedAt: 1 }], 'y'), []);
});

test('link mời chỉ nhận máy chủ Apps Script', () => {
  const config = { url: 'https://script.google.com/macros/s/abc_DEF-1/exec', code: 'mã nhà mình' };
  assert.deepEqual(parseInvite(makeInvite('https://x.test/app/', config)), config);
  assert.equal(parseInvite(makeInvite('https://x.test/', { url: 'https://evil.test/exec', code: 'a' })), null);
});

test('file .ics cho ngày giỗ có 10 năm và có nhắc', () => {
  const ics = toIcs({ ...gio, remind: 1440 }, '2026-12-23');
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 10);
  assert.match(ics, /TRIGGER:-PT1020M/);
});

test('máy chủ Apps Script: kiểm tra mã, bản sửa sau cùng thắng, không giữ nội dung đã xóa', () => {
  const rows = [];
  const sheet = {
    getLastRow: () => rows.length,
    getRange: (r, c, count) => ({
      getValues: () => rows.slice(0, count).map((v) => [v]),
      setValues: (values) => values.forEach(([v], i) => { rows[i] = v; }),
    }),
  };
  const context = {
    ContentService: { MimeType: {}, createTextOutput: (text) => ({ setMimeType: () => JSON.parse(text) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'ma-nha' }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) },
  };
  vm.runInNewContext(readFileSync(new URL('../server/Code.gs', import.meta.url), 'utf8'), context);
  const post = (body) => context.doPost({ postData: { contents: JSON.stringify(body) } });

  assert.equal(post({ code: 'sai', events: [] }).error, 'wrong_code');
  assert.equal(post({ code: 'ma-nha', events: [{ id: 'a', updatedAt: 2, title: 'Mới' }] }).events.length, 1);
  assert.equal(post({ code: 'ma-nha', events: [{ id: 'a', updatedAt: 1, title: 'Cũ' }] }).events[0].title, 'Mới');
  const gone = post({ code: 'ma-nha', events: [{ id: 'a', updatedAt: 3, deleted: true, title: 'Mới' }] });
  assert.equal(gone.events[0].title, undefined);
  assert.equal(rows.length, 1);
});

test('setup tạo mã gia đình một lần rồi giữ nguyên', () => {
  const saved = {};
  const context = {
    SpreadsheetApp: { getActiveSpreadsheet() {} },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => saved[k], setProperty: (k, v) => { saved[k] = v; },
    }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    Logger: { log() {} },
  };
  vm.runInNewContext(readFileSync(new URL('../server/Code.gs', import.meta.url), 'utf8'), context);
  context.setup();
  const first = saved.FAMILY_CODE;
  context.setup();
  assert.equal(first.length, 20);
  assert.equal(saved.FAMILY_CODE, first);
});

test('doiMa thay mã cũ bằng mã dài mới', () => {
  const saved = { FAMILY_CODE: 'ngan' };
  const context = {
    PropertiesService: { getScriptProperties: () => ({ setProperty: (k, v) => { saved[k] = v; } }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    Logger: { log() {} },
  };
  vm.runInNewContext(readFileSync(new URL('../server/Code.gs', import.meta.url), 'utf8'), context);
  context.doiMa();
  assert.match(saved.FAMILY_CODE, /^[0-9a-f]{20}$/);
});

test('file .ics lặp dương lịch chỉ có một sự kiện tự lặp', () => {
  const make = (repeat, date) => toIcs({ id: 's', title: 'Sinh nhật', repeat, date, remind: 1440 }, '2026-12-23');
  const yearly = make('yearly', '2015-12-28');
  assert.equal(yearly.match(/BEGIN:VEVENT/g).length, 1);
  assert.match(yearly, /DTSTART;VALUE=DATE:20261228\r\n/);
  assert.match(yearly, /RRULE:FREQ=YEARLY\r\n/);
  assert.match(make('weekly', '2026-12-01'), /RRULE:FREQ=WEEKLY/);
  assert.doesNotMatch(make('none', '2026-12-28'), /RRULE/);
  assert.equal(make('yearly', '2024-02-29').match(/BEGIN:VEVENT/g).length, 10);
});
