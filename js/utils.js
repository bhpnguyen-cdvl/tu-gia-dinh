/* Utility helpers for Tủ Gia Đình */
(function (global) {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  function uid(prefix = 'id') {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return `${prefix}_${global.crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayStr() {
    const d = new Date();
    return toDateStr(d);
  }

  function toDateStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseDateStr(str) {
    if (!str || typeof str !== 'string') return null;
    const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    const d = Number(match[3]);
    const dt = new Date(y, m, d);
    dt.setHours(0, 0, 0, 0);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  function formatDateVN(str) {
    const dt = parseDateStr(str);
    if (!dt) return '—';
    const d = String(dt.getDate()).padStart(2, '0');
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const y = dt.getFullYear();
    return `${d}/${m}/${y}`;
  }

  function formatDateTimeVN(iso) {
    if (!iso) return 'Chưa có';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'Chưa có';
    const d = String(dt.getDate()).padStart(2, '0');
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const y = dt.getFullYear();
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${hh}:${mm} ${d}/${m}/${y}`;
  }

  function daysUntil(dateStr) {
    const target = parseDateStr(dateStr);
    if (!target) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - now.getTime()) / MS_PER_DAY);
  }

  function addMonths(dateStr, months) {
    const dt = parseDateStr(dateStr);
    const num = Number(months);
    if (!dt || !num || num <= 0) return null;
    const target = new Date(dt.getTime());
    target.setMonth(target.getMonth() + num);
    return toDateStr(target);
  }

  function formatVND(amount) {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return '';
    return `${Math.round(num).toLocaleString('vi-VN')}đ`;
  }

  function formatQty(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return '0';
    return Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100);
  }

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .trim();
  }

  /**
   * Compress an uploaded image to a tiny JPEG data URL so Vivo 1906 stays fast
   * and Google Drive / Sheets sync stays light.
   */
  function compressImage(file, maxSize = 480, quality = 0.72) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Vui lòng chọn tệp hình ảnh hợp lệ.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Không xử lý được hình ảnh.'));
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxSize || h > maxSize) {
            if (w >= h) {
              h = Math.round((h * maxSize) / w);
              w = maxSize;
            } else {
              w = Math.round((w * maxSize) / h);
              h = maxSize;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          try {
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            resolve(dataUrl);
          } catch (err) {
            reject(err);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function countEmojiChars(str) {
    if (!str) return 0;
    return String(str).trim().split(/\s+/).filter(Boolean).length;
  }

  function isSameLocalDay(isoA, isoB) {
    if (!isoA || !isoB) return false;
    const a = new Date(isoA);
    const b = new Date(isoB);
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  /**
   * Compute effective expiry info for a batch + catalog item.
   * Considers both printed HSD and PAO (Hạn sau khi mở nắp) for cosmetics/medicine.
   */
  function getBatchExpiryInfo(batch, catalogItem, settings) {
    const warnDays = getWarnDays(catalogItem, settings);
    const hsdDate = batch.expiryDate || null;
    const hsdDays = hsdDate ? daysUntil(hsdDate) : null;

    let paoDate = null;
    let paoDays = null;
    if (catalogItem && catalogItem.trackOpenDate && batch.openedDate) {
      const paoMonths = Number(batch.paoMonths || catalogItem.paoMonths || 0);
      if (paoMonths > 0) {
        paoDate = addMonths(batch.openedDate, paoMonths);
        paoDays = daysUntil(paoDate);
      }
    }

    // Choose whichever expiry hits first
    let effectiveDate = hsdDate;
    let effectiveDays = hsdDays;
    let source = hsdDate ? 'hsd' : 'none';
    if (paoDays !== null && (effectiveDays === null || paoDays < effectiveDays)) {
      effectiveDate = paoDate;
      effectiveDays = paoDays;
      source = 'pao';
    }

    let status = 'none';
    let label = 'Không hạn';
    if (effectiveDays !== null) {
      if (effectiveDays < 0) {
        status = 'expired';
        label = `Quá hạn ${Math.abs(effectiveDays)} ngày`;
      } else if (effectiveDays === 0) {
        status = 'expired';
        label = 'Hết hạn hôm nay';
      } else if (effectiveDays <= warnDays) {
        status = 'soon';
        label = `Còn ${effectiveDays} ngày`;
      } else {
        status = 'ok';
        label = `Còn ${effectiveDays} ngày`;
      }
    }

    return {
      hsdDate,
      hsdDays,
      paoDate,
      paoDays,
      effectiveDate,
      effectiveDays,
      source,
      warnDays,
      status,
      label
    };
  }

  function getWarnDays(catalogItem, settings) {
    if (catalogItem && Number(catalogItem.warnDays) > 0) {
      return Number(catalogItem.warnDays);
    }
    const cat = catalogItem ? catalogItem.category : null;
    const byCat = settings && settings.categoryWarnDays;
    if (cat && byCat && Number(byCat[cat]) > 0) {
      return Number(byCat[cat]);
    }
    return Number((settings && settings.defaultWarnDays) || 30);
  }

  function isValidPin(pin) {
    return /^\d{3}$/.test(String(pin || ''));
  }

  global.Utils = {
    uid,
    escapeHtml,
    todayStr,
    toDateStr,
    parseDateStr,
    formatDateVN,
    formatDateTimeVN,
    daysUntil,
    addMonths,
    formatVND,
    formatQty,
    normalizeText,
    compressImage,
    countEmojiChars,
    isSameLocalDay,
    getBatchExpiryInfo,
    getWarnDays,
    isValidPin
  };
})(window);
