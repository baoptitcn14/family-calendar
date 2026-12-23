// Máy chủ đồng bộ lịch chung, chạy trong Google Apps Script gắn với một Google Sheet.
// Mỗi dòng ở cột A là một sự kiện dạng JSON. Xem README để cài đặt.

var SHEET_NAME = 'events';
var MAX_EVENTS = 3000;
var FIELDS = ['id', 'updatedAt', 'deleted', 'title', 'repeat', 'date', 'lunarDay', 'lunarMonth',
  'time', 'remind', 'note', 'author'];

function reply(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

// Chỉ giữ các trường hợp lệ. Sự kiện đã xóa không giữ nội dung.
function clean(item) {
  if (!item || typeof item.id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(item.id)) return null;
  if (typeof item.updatedAt !== 'number' || !isFinite(item.updatedAt)) return null;
  if (item.deleted) return { id: item.id, updatedAt: item.updatedAt, deleted: true };
  if (typeof item.title !== 'string' || !item.title) return null;
  var out = {};
  FIELDS.forEach(function (key) {
    if (item[key] !== undefined) out[key] = item[key];
  });
  return JSON.stringify(out).length <= 4000 ? out : null;
}

// Chạy một lần trong trình soạn Apps Script: cấp quyền cho script và tạo mã gia đình.
function setup() {
  SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var code = props.getProperty('FAMILY_CODE');
  if (!code) {
    code = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('FAMILY_CODE', code);
  }
  Logger.log('Mã gia đình: ' + code);
}

// Đổi mã gia đình: tạo mã ngẫu nhiên mới, mã cũ hết hiệu lực ngay. Sau đó gửi link mời mới.
function doiMa() {
  var code = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
  PropertiesService.getScriptProperties().setProperty('FAMILY_CODE', code);
  Logger.log('Mã gia đình mới: ' + code);
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (error) {
    return reply({ ok: false, error: 'bad_request' });
  }
  var code = PropertiesService.getScriptProperties().getProperty('FAMILY_CODE');
  if (!code || !body || body.code !== code) return reply({ ok: false, error: 'wrong_code' });
  if (!Array.isArray(body.events)) return reply({ ok: false, error: 'bad_request' });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var book = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);
    var last = sheet.getLastRow();
    var byId = {};
    if (last) {
      sheet.getRange(1, 1, last, 1).getValues().forEach(function (row) {
        if (!row[0]) return;
        var saved = JSON.parse(row[0]);
        byId[saved.id] = saved;
      });
    }

    var changed = false;
    body.events.slice(0, MAX_EVENTS).forEach(function (raw) {
      var item = clean(raw);
      if (item && (!byId.hasOwnProperty(item.id) || item.updatedAt > byId[item.id].updatedAt)) {
        byId[item.id] = item;
        changed = true;
      }
    });

    var all = Object.keys(byId).map(function (id) { return byId[id]; });
    if (changed) {
      sheet.getRange(1, 1, all.length, 1).setValues(all.map(function (item) { return [JSON.stringify(item)]; }));
    }
    return reply({ ok: true, events: all });
  } finally {
    lock.releaseLock();
  }
}
