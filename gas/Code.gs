/**
 * Tủ Gia Đình — Google Apps Script (GAS) Backend API & Daily Drive Backup
 *
 * Tính năng:
 * 1. Đọc/ghi dữ liệu đồng bộ giữa nhiều điện thoại (Vivo 1906 ↔ Vivo V2507) qua Google Sheets.
 * 2. Lưu ảnh món đồ (đã nén nhẹ từ PWA) vào thư mục riêng trên Google Drive (`TuGiaDinh_Anh`)
 *    để KHÔNG làm nặng Google Sheets và vẫn giữ ảnh riêng tư (không cần bật link công khai).
 * 3. Tự động chụp bản sao lưu JSON cuối ngày lưu vào thư mục `TuGiaDinh_Backup` trên Drive,
 *    giữ lại 30 bản gần nhất và tự chuyển bản cũ vào thùng rác.
 * 4. (Tùy chọn) OCR đọc chữ trên bao bì (snack, mỹ phẩm, thuốc...) qua Google Drive OCR miễn phí:
 *    Trong trình soạn thảo Apps Script → cột trái "Dịch vụ (+)" → chọn "Drive API" → Thêm (Add).
 *
 * Cách dùng nhanh:
 * 1. Tạo Google Sheets mới → Tiện ích mở rộng → Apps Script.
 * 2. Dán toàn bộ file này vào Code.gs → Lưu.
 * 3. (Khuyên dùng) Đặt SECRET_TOKEN ở bên dưới thành một mật khẩu ngắn của gia đình bạn.
 * 4. Triển khai → Tùy chọn triển khai mới → Ứng dụng web:
 *    - Thực thi dưới dạng: Tôi (Me)
 *    - Ai có quyền truy cập: Bất kỳ ai (Anyone)
 * 5. Copy URL Web App dán vào tab "Cấu hình" trong app Tủ Gia Đình.
 * 6. Chạy hàm `setupDailyBackupTrigger()` 1 lần trong Apps Script để bật backup 23:00 mỗi tối.
 */

const SECRET_TOKEN = ''; // VD: 'giadinh2026' (để trống nếu không dùng mã bảo vệ)
const BACKUP_FOLDER_NAME = 'TuGiaDinh_Backup';
const IMAGE_FOLDER_NAME = 'TuGiaDinh_Anh';
const KEEP_BACKUPS = 30;
const BACKUP_HOUR = 23; // 23:00 theo múi giờ của project Apps Script

const SHEET_NAMES = {
  cabinets: 'Tu',
  catalog: 'DanhMuc',
  batches: 'LoHang',
  history: 'LichSu',
  settings: 'CauHinh'
};

const HEADERS = {
  cabinets: ['id', 'name', 'icon', 'pin', 'lockEnabled', 'defaultCategory', 'trackExpiry', 'order'],
  catalog: ['id', 'name', 'category', 'subCategory', 'defaultCabinetId', 'unit', 'defaultPrice', 'emoji', 'imageRef', 'trackOpenDate', 'paoMonths', 'warnDays', 'note', 'updatedAt'],
  batches: ['id', 'catalogId', 'cabinetId', 'qty', 'price', 'expiryDate', 'openedDate', 'paoMonths', 'note', 'createdAt', 'updatedAt'],
  history: ['id', 'at', 'type', 'itemName', 'cabinetName', 'detail'],
  settings: ['key', 'value']
};

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'Tủ Gia Đình API',
    time: new Date().toISOString()
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    if (SECRET_TOKEN && String(body.token || '').trim() !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: 'Sai mã bảo vệ gia đình (SECRET_TOKEN).' });
    }

    ensureSheets_();
    const action = body.action;

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        message: 'Kết nối thành công!',
        time: new Date().toISOString()
      });
    }

    if (action === 'pull') {
      return jsonResponse({ ok: true, data: readAllData_() });
    }

    if (action === 'pushAll') {
      writeAllData_(body.payload || {});
      return jsonResponse({ ok: true, savedAt: new Date().toISOString() });
    }

    if (action === 'backupNow') {
      const info = dailyBackupToDrive();
      return jsonResponse({ ok: true, fileName: info.fileName, fileId: info.fileId });
    }

    if (action === 'scanItemOcr') {
      const text = runDriveOcr_((body.payload && body.payload.imageData) || '');
      return jsonResponse({ ok: true, text: text });
    }

    return jsonResponse({ ok: false, error: 'Action không hợp lệ: ' + action });
  } catch (err) {
    return jsonResponse({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

/**
 * Chụp bản backup JSON toàn bộ dữ liệu hiện tại lưu vào Google Drive.
 * Có thể chạy thủ công hoặc tự động mỗi tối bằng Time-driven Trigger.
 */
function dailyBackupToDrive() {
  ensureSheets_();
  const data = readAllData_();
  const tz = Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh';
  const stamp = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd_HH-mm');
  const fileName = 'tu-gia-dinh-backup-' + stamp + '.json';

  const payload = {
    app: 'Tủ Gia Đình',
    version: 1,
    exportedAt: new Date().toISOString(),
    source: 'GAS Daily Auto Backup',
    cabinets: data.cabinets,
    catalog: data.catalog,
    batches: data.batches,
    history: data.history,
    settings: data.settings
  };

  const folder = getOrCreateFolder_(BACKUP_FOLDER_NAME);
  const file = folder.createFile(fileName, JSON.stringify(payload, null, 2), MimeType.PLAIN_TEXT);

  pruneOldBackups_(folder, KEEP_BACKUPS);

  return { fileId: file.getId(), fileName: fileName };
}

/**
 * Chạy hàm này ĐÚNG 1 LẦN trong trình soạn thảo Apps Script để cài lịch backup 23:00 mỗi ngày.
 */
function setupDailyBackupTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyBackupToDrive') {
      ScriptApp.deleteTrigger(t);
    }
  });
  ScriptApp.newTrigger('dailyBackupToDrive')
    .timeBased()
    .everyDays(1)
    .atHour(BACKUP_HOUR)
    .create();
  Logger.log('Đã cài lịch tự động backup lên Drive lúc ~' + BACKUP_HOUR + ':00 mỗi ngày.');
}

/* -------------------------------------------------------------------------- */
/* Internal Helpers                                                           */
/* -------------------------------------------------------------------------- */

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function ensureSheets_() {
  const ss = getSpreadsheet_();
  Object.keys(SHEET_NAMES).forEach(function (key) {
    const name = SHEET_NAMES[key];
    const headers = HEADERS[key];
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
      sheet.setFrozenRows(1);
    } else if (key === 'catalog') {
      // Upgrade header cleanly if an older sheet lacks the subCategory column
      const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
      if (String(firstRow[3] || '') !== 'subCategory') {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      }
    }
  });
}

function readSheetObjects_(sheetName, headers) {
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  return values
    .filter(function (row) { return String(row[0] || '').trim() !== ''; })
    .map(function (row) {
      const obj = {};
      headers.forEach(function (h, i) {
        obj[h] = row[i];
      });
      return obj;
    });
}

function writeSheetObjects_(sheetName, headers, rows) {
  const sheet = getSpreadsheet_().getSheetByName(sheetName);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (!rows || rows.length === 0) return;
  const matrix = rows.map(function (item) {
    return headers.map(function (h) {
      const val = item[h];
      return val === undefined || val === null ? '' : val;
    });
  });
  sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
}

function toBool_(v) {
  return v === true || String(v).toLowerCase() === 'true';
}

function readAllData_() {
  const rawCabs = readSheetObjects_(SHEET_NAMES.cabinets, HEADERS.cabinets);
  const cabinets = rawCabs.map(function (c) {
    const rawPin = String(c.pin === null || c.pin === undefined ? '' : c.pin).replace(/^'/, '').trim();
    return {
      id: String(c.id),
      name: String(c.name || ''),
      icon: String(c.icon || '📦'),
      pin: rawPin ? rawPin.padStart(3, '0') : '',
      lockEnabled: toBool_(c.lockEnabled),
      defaultCategory: String(c.defaultCategory || 'other'),
      trackExpiry: c.trackExpiry === '' ? true : toBool_(c.trackExpiry),
      order: Number(c.order) || 0
    };
  });

  const rawCat = readSheetObjects_(SHEET_NAMES.catalog, HEADERS.catalog);
  const catalog = rawCat.map(function (it) {
    return {
      id: String(it.id),
      name: String(it.name || ''),
      category: String(it.category || 'other'),
      subCategory: String(it.subCategory || ''),
      defaultCabinetId: String(it.defaultCabinetId || ''),
      unit: String(it.unit || 'món'),
      defaultPrice: Number(it.defaultPrice) || 0,
      emoji: String(it.emoji || ''),
      imageData: resolveImageRef_(String(it.imageRef || '')),
      trackOpenDate: toBool_(it.trackOpenDate),
      paoMonths: Number(it.paoMonths) || 0,
      warnDays: Number(it.warnDays) || 0,
      note: String(it.note || ''),
      updatedAt: String(it.updatedAt || '')
    };
  });

  const rawBat = readSheetObjects_(SHEET_NAMES.batches, HEADERS.batches);
  const batches = rawBat.map(function (b) {
    return {
      id: String(b.id),
      catalogId: String(b.catalogId || ''),
      cabinetId: String(b.cabinetId || ''),
      qty: Number(b.qty) || 0,
      price: Number(b.price) || 0,
      expiryDate: formatDateCell_(b.expiryDate),
      openedDate: formatDateCell_(b.openedDate),
      paoMonths: Number(b.paoMonths) || 0,
      note: String(b.note || ''),
      createdAt: String(b.createdAt || ''),
      updatedAt: String(b.updatedAt || '')
    };
  });

  const history = readSheetObjects_(SHEET_NAMES.history, HEADERS.history).map(function (h) {
    return {
      id: String(h.id),
      at: String(h.at || ''),
      type: String(h.type || ''),
      itemName: String(h.itemName || ''),
      cabinetName: String(h.cabinetName || ''),
      detail: String(h.detail || '')
    };
  });

  const rawSettings = readSheetObjects_(SHEET_NAMES.settings, HEADERS.settings);
  let settings = {};
  rawSettings.forEach(function (row) {
    if (row.key === 'json' && row.value) {
      try { settings = JSON.parse(String(row.value)); } catch (_) {}
    }
  });

  return { cabinets: cabinets, catalog: catalog, batches: batches, history: history, settings: settings };
}

function writeAllData_(payload) {
  const existingCat = readSheetObjects_(SHEET_NAMES.catalog, HEADERS.catalog);
  const existingImageRefById = {};
  existingCat.forEach(function (row) {
    existingImageRefById[String(row.id)] = String(row.imageRef || '');
  });

  if (Array.isArray(payload.cabinets)) {
    const cabRows = payload.cabinets.map(function (c, i) {
      return {
        id: c.id,
        name: c.name || '',
        icon: c.icon || '📦',
        pin: c.pin ? "'" + String(c.pin) : '',
        lockEnabled: !!c.lockEnabled,
        defaultCategory: c.defaultCategory || 'other',
        trackExpiry: c.trackExpiry !== false,
        order: Number(c.order) || (i + 1)
      };
    });
    writeSheetObjects_(SHEET_NAMES.cabinets, HEADERS.cabinets, cabRows);
  }

  if (Array.isArray(payload.catalog)) {
    const imgFolder = getOrCreateFolder_(IMAGE_FOLDER_NAME);
    const catRows = payload.catalog.map(function (it) {
      const oldRef = existingImageRefById[String(it.id)] || '';
      const imageRef = saveImageToDriveIfNeeded_(imgFolder, it.id, it.imageData, oldRef);
      return {
        id: it.id,
        name: it.name || '',
        category: it.category || 'other',
        subCategory: it.subCategory || '',
        defaultCabinetId: it.defaultCabinetId || '',
        unit: it.unit || 'món',
        defaultPrice: Number(it.defaultPrice) || 0,
        emoji: it.emoji || '',
        imageRef: imageRef,
        trackOpenDate: !!it.trackOpenDate,
        paoMonths: Number(it.paoMonths) || 0,
        warnDays: Number(it.warnDays) || 0,
        note: it.note || '',
        updatedAt: it.updatedAt || new Date().toISOString()
      };
    });
    writeSheetObjects_(SHEET_NAMES.catalog, HEADERS.catalog, catRows);
  }

  if (Array.isArray(payload.batches)) {
    const batRows = payload.batches.map(function (b) {
      return {
        id: b.id,
        catalogId: b.catalogId || '',
        cabinetId: b.cabinetId || '',
        qty: Number(b.qty) || 0,
        price: Number(b.price) || 0,
        expiryDate: b.expiryDate ? "'" + b.expiryDate : '',
        openedDate: b.openedDate ? "'" + b.openedDate : '',
        paoMonths: Number(b.paoMonths) || 0,
        note: b.note || '',
        createdAt: b.createdAt || '',
        updatedAt: b.updatedAt || ''
      };
    });
    writeSheetObjects_(SHEET_NAMES.batches, HEADERS.batches, batRows);
  }

  if (Array.isArray(payload.history)) {
    writeSheetObjects_(SHEET_NAMES.history, HEADERS.history, payload.history.slice(0, 200));
  }

  if (payload.settings && typeof payload.settings === 'object') {
    writeSheetObjects_(SHEET_NAMES.settings, HEADERS.settings, [
      { key: 'json', value: JSON.stringify(payload.settings) }
    ]);
  }
}

function saveImageToDriveIfNeeded_(folder, catalogId, imageData, oldRef) {
  if (!imageData) return '';
  const str = String(imageData);
  if (str.indexOf('drive:') === 0) return str;
  if (str.indexOf('data:image/') !== 0) return oldRef || '';

  const parts = str.split(',');
  if (parts.length !== 2) return '';
  const mimeMatch = parts[0].match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const ext = mimeType.indexOf('png') >= 0 ? 'png' : 'jpg';
  const bytes = Utilities.base64Decode(parts[1]);

  // Skip re-uploading identical image bytes to keep Drive fast and clean
  if (oldRef && oldRef.indexOf('drive:') === 0) {
    try {
      const oldId = oldRef.slice(6);
      const oldFile = DriveApp.getFileById(oldId);
      const oldBytes = oldFile.getBlob().getBytes();
      if (oldBytes.length === bytes.length &&
          Utilities.base64Encode(oldBytes) === parts[1]) {
        return oldRef;
      }
      oldFile.setTrashed(true);
    } catch (_) {}
  }

  const blob = Utilities.newBlob(bytes, mimeType, catalogId + '_' + Date.now() + '.' + ext);
  const file = folder.createFile(blob);
  return 'drive:' + file.getId();
}

function resolveImageRef_(ref) {
  if (!ref) return '';
  if (ref.indexOf('drive:') !== 0) return ref;
  try {
    const file = DriveApp.getFileById(ref.slice(6));
    const blob = file.getBlob();
    return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
  } catch (_) {
    return '';
  }
}

function formatDateCell_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const tz = Session.getScriptTimeZone() || 'Asia/Ho_Chi_Minh';
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  const s = String(val).replace(/^'/, '').trim();
  return s;
}

function getOrCreateFolder_(folderName) {
  const iter = DriveApp.getFoldersByName(folderName);
  if (iter.hasNext()) return iter.next();
  return DriveApp.createFolder(folderName);
}

function pruneOldBackups_(folder, keepCount) {
  const files = [];
  const iter = folder.getFiles();
  while (iter.hasNext()) {
    const f = iter.next();
    if (!f.isTrashed()) {
      files.push({ file: f, created: f.getDateCreated().getTime() });
    }
  }
  if (files.length <= keepCount) return;
  files.sort(function (a, b) { return b.created - a.created; });
  for (var i = keepCount; i < files.length; i++) {
    try { files[i].file.setTrashed(true); } catch (_) {}
  }
}

/**
 * OCR miễn phí bằng Google Drive API (hỗ trợ cả Drive API v3 mặc định lẫn v2 cũ).
 * Tạo Google Doc tạm để đọc chữ tiếng Việt + Anh, sau đó chuyển ngay Doc tạm vào thùng rác.
 */
function runDriveOcr_(imageData) {
  if (!imageData || String(imageData).indexOf('data:image/') !== 0) {
    throw new Error('Không nhận được dữ liệu ảnh hợp lệ để OCR.');
  }
  if (typeof Drive === 'undefined' || !Drive.Files) {
    throw new Error('Chưa bật Drive API. Trong Apps Script hãy bấm "Dịch vụ (+)" → thêm "Drive API".');
  }

  const parts = String(imageData).split(',');
  if (parts.length !== 2) {
    throw new Error('Dữ liệu ảnh OCR không hợp lệ.');
  }
  const mimeMatch = parts[0].match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const bytes = Utilities.base64Decode(parts[1]);
  const blob = Utilities.newBlob(bytes, mimeType, 'tugiadinh_ocr_' + Date.now() + '.jpg');

  let tempDocId = '';
  try {
    let created;
    if (typeof Drive.Files.create === 'function') {
      // Drive API v3
      created = Drive.Files.create(
        { name: blob.getName(), mimeType: MimeType.GOOGLE_DOCS },
        blob,
        { ocrLanguage: 'vi' }
      );
    } else {
      // Drive API v2
      created = Drive.Files.insert(
        { title: blob.getName(), mimeType: MimeType.GOOGLE_DOCS },
        blob,
        { ocr: true, ocrLanguage: 'vi' }
      );
    }
    tempDocId = created && created.id ? created.id : '';
    if (!tempDocId) {
      throw new Error('Google Drive không trả về kết quả OCR.');
    }
    const doc = DocumentApp.openById(tempDocId);
    return String(doc.getBody().getText() || '').trim();
  } finally {
    if (tempDocId) {
      try { DriveApp.getFileById(tempDocId).setTrashed(true); } catch (_) {}
    }
  }
}
