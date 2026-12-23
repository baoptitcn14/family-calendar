// Giao diện. Mọi nội dung người dùng nhập đều gán bằng textContent.
import {
  REMINDERS, REPEATS, addDays, dueReminders, eventsOn, holidaysOn, isoOf, lunarOf, pad, parseIso,
} from './events.js';
import { loadEvents, loadSettings, mergeRemote, remove, saveEvents, saveSettings, shareable, upsert } from './store.js';
import { isValidUrl, makeInvite, parseInvite, pushAndPull } from './sync.js';
import { toIcs } from './ics.js';

const $ = (id) => document.getElementById(id);
const WEEKDAYS = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

let events = loadEvents();
let settings = loadSettings();
let selected = isoOf(new Date());
let shown = parseIso(selected);
let view = 'month';
let editing = null;
let syncing = false;
let syncAgain = false;
let announce = false;
let lastSync = '';

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

const solarLabel = (iso) => {
  const { year, month, day } = parseIso(iso);
  return `${WEEKDAYS[new Date(year, month - 1, day).getDay()]}, ${day}/${month}/${year}`;
};

const lunarLabel = (iso) => {
  const l = lunarOf(iso);
  return `${l.day}/${l.month}${l.leap ? ' nhuận' : ''} âm lịch`;
};

/* ---------- Hiển thị ---------- */

function eventItem(ev, extra = '') {
  const details = [extra, ev.time || 'Cả ngày', ev.visibility === 'private' ? '🔒 Chỉ mình tôi' : ev.author]
    .filter(Boolean).join(' · ');
  const button = el('button', { type: 'button', onclick: () => openEditor(ev) },
    el('strong', { textContent: ev.title }), el('small', { textContent: details }));
  return el('li', {}, button);
}

const holidayItem = (name, extra = '') =>
  el('li', {}, el('div', { className: 'holiday-item' },
    el('strong', { textContent: name }), el('small', { textContent: extra })));

function renderMonth() {
  const { year, month } = shown;
  const first = `${year}-${pad(month)}-01`;
  const lead = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const total = Math.ceil((lead + new Date(year, month, 0).getDate()) / 7) * 7;
  const today = isoOf(new Date());

  const cells = Array.from({ length: total }, (_, i) => {
    const iso = addDays(first, i - lead);
    const date = parseIso(iso);
    const lunar = lunarOf(iso);
    const classes = [
      date.month !== month && 'outside',
      i % 7 === 6 && 'sunday',
      holidaysOn(iso).length && 'holiday',
      iso === today && 'today',
      iso === selected && 'selected',
    ].filter(Boolean).join(' ');
    const cell = el('button', {
      type: 'button',
      className: classes,
      ariaLabel: `${solarLabel(iso)}, ${lunarLabel(iso)}`,
      onclick: () => { selected = iso; shown = parseIso(iso); render(); },
    },
    el('b', { textContent: date.day }),
    el('small', { textContent: lunar.day === 1 ? `${lunar.day}/${lunar.month}` : lunar.day }));
    if (eventsOn(events, iso).length) cell.append(el('i'));
    return cell;
  });
  $('grid').replaceChildren(...cells);

  $('day-title').textContent = `${solarLabel(selected)} · ${lunarLabel(selected)}`;
  const items = [
    ...holidaysOn(selected).map((name) => holidayItem(name)),
    ...eventsOn(events, selected).map((ev) => eventItem(ev)),
  ];
  $('day-list').replaceChildren(...(items.length ? items : [el('li', { className: 'empty', textContent: 'Chưa có sự kiện.' })]));
}

function renderUpcoming() {
  const today = isoOf(new Date());
  const items = [];
  for (let i = 0; i < 60; i += 1) {
    const iso = addDays(today, i);
    const when = `${i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : `Còn ${i} ngày`} · ${solarLabel(iso)}`;
    items.push(...holidaysOn(iso).map((name) => holidayItem(name, when)));
    items.push(...eventsOn(events, iso).map((ev) => eventItem(ev, when)));
  }
  $('upcoming-list').replaceChildren(...items);
}

function renderSettings() {
  $('name').value = settings.name;
  $('url').value = settings.url;
  $('code').value = settings.code;
  $('sync-status').textContent = !settings.url
    ? 'Chưa kết nối. Sự kiện đang chỉ lưu trên máy này.'
    : lastSync || 'Đã kết nối lịch chung.';
}

function render() {
  for (const name of ['month', 'upcoming', 'settings']) $(`view-${name}`).hidden = name !== view;
  for (const tab of document.querySelectorAll('.tabs button')) {
    if (tab.dataset.view === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  for (const id of ['prev', 'next']) $(id).style.visibility = view === 'month' ? 'visible' : 'hidden';
  $('add').hidden = view === 'settings';
  $('title').textContent = view === 'month' ? `Tháng ${shown.month}, ${shown.year}`
    : view === 'upcoming' ? '60 ngày tới' : 'Cài đặt';
  if (view === 'month') renderMonth();
  else if (view === 'upcoming') renderUpcoming();
  else renderSettings();
}

/* ---------- Soạn sự kiện ---------- */

const form = $('form');
const field = (name) => form.elements.namedItem(name);

function updateFields() {
  const repeat = field('repeat').value;
  const lunar = repeat.startsWith('lunar');
  $('f-date').hidden = lunar;
  field('date').required = !lunar;
  $('f-lunar').hidden = !lunar;
  $('f-lunar-month').hidden = repeat !== 'lunar-yearly';
  const allDay = field('allday').checked;
  $('f-time').hidden = allDay;
  field('time').required = !allDay;
  if (!allDay && !field('time').value) field('time').value = '09:00';
  const date = field('date').value;
  $('lunar-hint').textContent = !lunar && date ? `Tức ngày ${lunarLabel(date)}` : '';
  $('shared-hint').textContent = field('shared').checked
    ? 'Mọi người trong nhà xem và sửa được'
    : 'Chỉ lưu trên máy này';
}

function openEditor(ev) {
  editing = ev ?? null;
  const lunar = lunarOf(selected);
  form.reset();
  $('form-title').textContent = ev ? 'Sửa sự kiện' : 'Sự kiện mới';
  field('title').value = ev?.title ?? '';
  field('repeat').value = ev?.repeat ?? 'none';
  field('date').value = ev?.date ?? selected;
  field('lunarDay').value = ev?.lunarDay ?? lunar.day;
  field('lunarMonth').value = ev?.lunarMonth ?? lunar.month;
  field('time').value = ev?.time ?? '';
  field('allday').checked = !ev?.time;
  field('remind').value = ev ? String(ev.remind ?? '') : '1440';
  field('note').value = ev?.note ?? '';
  field('shared').checked = ev ? ev.visibility === 'public' : true;
  $('author').textContent = ev?.author ? `Tạo bởi ${ev.author}` : '';
  $('delete').hidden = !ev;
  updateFields();
  $('editor').showModal();
  form.scrollTop = 0;
}

function commit(next) {
  events = next;
  saveEvents(events);
  render();
  sync();
}

// Lưu form và trả về sự kiện vừa lưu, hoặc null nếu còn thiếu thông tin.
function saveForm() {
  field('title').value = field('title').value.trim();
  if (!form.reportValidity()) return null;
  const title = field('title').value;
  const repeat = field('repeat').value;
  const lunar = repeat.startsWith('lunar');
  const next = upsert(events, {
    id: editing?.id,
    title,
    repeat,
    date: lunar ? null : field('date').value,
    lunarDay: lunar ? Number(field('lunarDay').value) : null,
    lunarMonth: repeat === 'lunar-yearly' ? Number(field('lunarMonth').value) : null,
    time: field('allday').checked ? '' : field('time').value,
    remind: field('remind').value === '' ? null : Number(field('remind').value),
    note: field('note').value.trim(),
    visibility: field('shared').checked ? 'public' : 'private',
    author: editing?.author || settings.name,
  });
  commit(next);
  $('editor').close();
  return next.at(-1);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  saveForm();
});

form.addEventListener('input', updateFields);
$('cancel').onclick = () => $('editor').close();
$('delete').onclick = () => {
  const warning = editing.visibility === 'public' ? ' Cả nhà sẽ không còn thấy nữa.' : '';
  if (!confirm(`Xóa “${editing.title}”?${warning}`)) return;
  commit(remove(events, editing.id));
  $('editor').close();
};
$('export').onclick = () => {
  const saved = saveForm();
  if (!saved) return;
  const blob = new Blob([toIcs(saved, isoOf(new Date()))], { type: 'text/calendar;charset=utf-8' });
  const link = el('a', { href: URL.createObjectURL(blob), download: 'su-kien.ics' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};

/* ---------- Đồng bộ ---------- */

async function sync() {
  if (!settings.url || !settings.code) return;
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  try {
    const remote = await pushAndPull(settings, shareable(events));
    events = mergeRemote(events, remote);
    saveEvents(events);
    lastSync = `Đã đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}.`;
  } catch (error) {
    lastSync = `Chưa đồng bộ được: ${error.message}. Dữ liệu vẫn còn trên máy.`;
  }
  syncing = false;
  if (!$('editor').open && !(view === 'settings' && document.activeElement?.tagName === 'INPUT')) render();
  if (view === 'settings') $('sync-status').textContent = lastSync;
  if (syncAgain) { syncAgain = false; sync(); return; }
  if (announce) { announce = false; toast(lastSync); }
}

// Người dùng tự bấm thì luôn báo kết quả ngay trên màn hình.
function syncNow() {
  announce = true;
  lastSync = 'Đang đồng bộ…';
  toast(lastSync);
  render();
  return sync();
}

function connect(url, code) {
  if (!isValidUrl(url) || !code) return toast('Đường dẫn hoặc mã gia đình chưa đúng.');
  settings = { ...settings, url, code };
  $('invite-out-label').hidden = true;
  saveSettings(settings);
  return syncNow();
}

function join(text) {
  const invite = parseInvite(text);
  if (!invite) return toast('Link mời không hợp lệ.');
  if (!confirm('Tham gia lịch chung này? Các sự kiện “Cả nhà cùng thấy” trên máy bạn sẽ được gửi vào đó. Chỉ đồng ý nếu link do người nhà gửi.')) return null;
  $('invite').value = '';
  return connect(invite.url, invite.code);
}

$('join').onclick = () => join($('invite').value.trim());
$('save-sync').onclick = () => connect($('url').value.trim(), $('code').value.trim());
$('sync-now').onclick = () => (settings.url ? syncNow() : toast('Chưa kết nối lịch chung.'));
$('copy-invite').onclick = async () => {
  if (!settings.url) return toast('Hãy lưu đường dẫn và mã gia đình trước.');
  const link = makeInvite(location.href, settings);
  // Luôn hiện link: có trình duyệt không cho tự sao chép.
  $('invite-out').value = link;
  $('invite-out-label').hidden = false;
  $('invite-out').select();
  try {
    await navigator.clipboard.writeText(link);
    toast('Đã sao chép. Nếu dán ra không phải link, hãy chép từ ô bên dưới nút.');
  } catch {
    toast('Máy không cho tự sao chép. Hãy chép link trong ô bên dưới nút.');
  }
  return null;
};
$('name').onchange = () => {
  settings = { ...settings, name: $('name').value.trim() };
  saveSettings(settings);
};

/* ---------- Nhắc lịch ---------- */

async function checkReminders() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  let sent;
  try { sent = JSON.parse(localStorage.getItem('fc.sent')) ?? []; } catch { sent = []; }
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) return;
  for (const { key, ev, iso } of dueReminders(events)) {
    if (sent.includes(key)) continue;
    await registration.showNotification(ev.title, {
      body: `${solarLabel(iso)} ${ev.time || ''}`.trim(),
      icon: 'icons/icon-192.png',
      tag: key,
    });
    sent.push(key);
  }
  localStorage.setItem('fc.sent', JSON.stringify(sent.slice(-300)));
}

$('notify').onclick = async () => {
  if (!('Notification' in window)) return toast('Hãy cài app lên màn hình chính rồi thử lại.');
  const result = await Notification.requestPermission();
  toast(result === 'granted' ? 'Đã bật thông báo.' : 'Thông báo đang bị chặn trong cài đặt máy.');
  return checkReminders();
};

/* ---------- Khởi động ---------- */

field('repeat').append(...Object.entries(REPEATS).map(([value, text]) => new Option(text, value)));
field('remind').append(...REMINDERS.map(([value, text]) => new Option(text, value)));
field('lunarDay').append(...Array.from({ length: 30 }, (_, i) => new Option(i + 1, i + 1)));
field('lunarMonth').append(...Array.from({ length: 12 }, (_, i) => new Option(i + 1, i + 1)));

function moveMonth(step) {
  const d = new Date(shown.year, shown.month - 1 + step, 1);
  shown = parseIso(isoOf(d));
  selected = isoOf(d);
  render();
}

$('prev').onclick = () => moveMonth(-1);
$('next').onclick = () => moveMonth(1);
$('title').onclick = () => { selected = isoOf(new Date()); shown = parseIso(selected); render(); };
$('add').onclick = () => openEditor();
for (const tab of document.querySelectorAll('.tabs button')) {
  tab.onclick = () => { view = tab.dataset.view; render(); };
}

function handleHash() {
  if (!location.hash.startsWith('#join=')) return;
  const link = location.href;
  history.replaceState(null, '', location.pathname);
  join(link);
}

addEventListener('hashchange', handleHash);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  sync();
  checkReminders();
});
setInterval(checkReminders, 60000);
setInterval(() => { if (!document.hidden) sync(); }, 5 * 60000);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(checkReminders);

render();
handleHash();
sync();
