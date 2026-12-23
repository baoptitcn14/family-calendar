// Thao tác trên danh sách sự kiện (hàm thuần) và lưu trên máy.
// Sự kiện riêng tư chỉ nằm trên máy này, không bao giờ được gửi đi.

const EVENTS_KEY = 'fc.events';
const SETTINGS_KEY = 'fc.settings';

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export const loadEvents = () => read(EVENTS_KEY, []);
export const saveEvents = (events) => localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
export const loadSettings = () => read(SETTINGS_KEY, { name: '', url: '', code: '' });
export const saveSettings = (s) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

const tombstone = (id, updatedAt) => ({ id, updatedAt, deleted: true, visibility: 'public' });

// Luôn mới hơn bản cũ, kể cả khi đồng hồ máy này chạy chậm.
const stamp = (old, now) => Math.max(now, (old?.updatedAt ?? 0) + 1);

export function upsert(events, input, now = Date.now(), makeId = newId) {
  const old = events.find((e) => e.id === input.id);
  const rest = events.filter((e) => e.id !== input.id);
  const next = { ...old, ...input, id: input.id || makeId(), updatedAt: stamp(old, now), deleted: false };

  // Chuyển từ chung sang riêng: xóa bản chung và tạo bản riêng với mã mới.
  if (old?.visibility === 'public' && next.visibility === 'private') {
    return [...rest, tombstone(old.id, next.updatedAt), { ...next, id: makeId() }];
  }
  return [...rest, next];
}

export function remove(events, id, now = Date.now()) {
  const old = events.find((e) => e.id === id);
  if (!old) return events;
  const rest = events.filter((e) => e.id !== id);
  return old.visibility === 'public' ? [...rest, tombstone(id, stamp(old, now))] : rest;
}

export const shareable = (events) => events.filter((e) => e.visibility === 'public');

// Gộp dữ liệu từ máy chủ: bản sửa sau cùng được giữ.
export function mergeRemote(local, remote) {
  const byId = new Map(local.map((e) => [e.id, e]));
  for (const item of remote) {
    const mine = byId.get(item.id);
    if (mine?.visibility === 'private') continue;
    if (!mine || item.updatedAt > mine.updatedAt) byId.set(item.id, { ...item, visibility: 'public' });
  }
  return [...byId.values()];
}
