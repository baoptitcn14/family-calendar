// Đồng bộ lịch chung qua Google Apps Script, và link mời người nhà.

// Chỉ chấp nhận máy chủ của Google Apps Script để link mời lạ không chuyển dữ liệu đi nơi khác.
const SCRIPT_URL = /^https:\/\/script\.google\.com\/(?:[\w.-]+\/)*s\/[\w-]+\/exec$/;

export const isValidUrl = (url) => SCRIPT_URL.test(url);

export function makeInvite(appUrl, { url, code }) {
  const bytes = new TextEncoder().encode(JSON.stringify({ u: url, c: code }));
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${appUrl.split('#')[0]}#join=${b64}`;
}

export function parseInvite(text) {
  const match = /#join=([\w-]+)/.exec(text || '');
  if (!match) return null;
  try {
    const bin = atob(match[1].replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const { u, c } = JSON.parse(new TextDecoder().decode(bytes));
    return isValidUrl(u) && typeof c === 'string' && c ? { url: u, code: c } : null;
  } catch {
    return null;
  }
}

export async function pushAndPull({ url, code }, events) {
  // Không đặt Content-Type để trình duyệt không gửi preflight (Apps Script không hỗ trợ).
  const response = await fetch(url, { method: 'POST', body: JSON.stringify({ code, events }) });
  if (!response.ok) throw new Error(`Máy chủ trả về lỗi ${response.status}`);
  const data = await response.json();
  if (!data.ok) throw new Error(data.error === 'wrong_code' ? 'Sai mã gia đình (xem FAMILY_CODE trong Apps Script)' : 'Máy chủ từ chối yêu cầu');
  return data.events;
}
