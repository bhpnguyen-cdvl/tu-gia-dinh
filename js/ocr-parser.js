/* Smart Vietnamese Package Text Parser for Tủ Gia Đình
 * Zero-dependency, lightweight, works offline on Vivo 1906 & Vivo V2507.
 * Shared between:
 *   1) Zero-setup paste from Google Lens / Vivo Camera text copy
 *   2) Google Drive OCR output returned from gas/Code.gs (action: "scanItemOcr")
 */
(function (global) {
  const U = global.Utils;

  const KEYWORD_RULES = [
    // Snacks & fast food -> Tủ bếp / Đồ ăn nhanh
    {
      category: 'pantry',
      subCategory: 'Đồ ăn nhanh',
      cabinetId: 'cab_kitchen',
      cabinetHint: ['bep', 'kitchen'],
      emoji: '🍿',
      trackOpen: false,
      keywords: [
        'snack', 'bim bim', 'bimbim', 'khoai tay chien', 'chips', 'oishi', 'poca',
        'swing', 'toonies', 'lay', 'lays', 'pringles', 'banh trang', 'banh gao',
        'banh quy', 'cookie', 'cracker', 'keo', 'socola', 'chocolate', 'hat dieu',
        'hanh nhan', 'rong bien', 'mi goi', 'mi tom', 'mi an lien', 'hao hao',
        'omachi', 'pho goi', 'bun goi', 'chao an lien', 'do an vat', 'do an nhanh',
        'xuc xich an lien', 'kho ga', 'kho bo'
      ]
    },
    // Pantry / spices / drinks
    {
      category: 'pantry',
      subCategory: 'Gia vị & Nước chấm',
      cabinetId: 'cab_kitchen',
      cabinetHint: ['bep', 'kitchen'],
      emoji: '🧂',
      trackOpen: false,
      keywords: [
        'nuoc mam', 'nuoc tuong', 'xi dau', 'tuong ot', 'tuong ca', 'dau an',
        'dau hao', 'hat nem', 'bot ngot', 'mi chinh', 'muoi', 'duong', 'tieu',
        'giam', 'sa te', 'gia vi', 'mayonnaise', 'mat ong'
      ]
    },
    {
      category: 'pantry',
      subCategory: 'Đồ uống & Bột pha',
      cabinetId: 'cab_kitchen',
      cabinetHint: ['bep', 'kitchen'],
      emoji: '☕',
      trackOpen: false,
      keywords: [
        'ca phe', 'coffee', 'tra', 'tea', 'milo', 'ovaltine', 'bot ngu coc',
        'yen mach', 'ngu coc', 'bot cacao', 'nuoc ngot', 'coca', 'pepsi', 'suoi'
      ]
    },
    // Frozen food -> Tủ lạnh (ngăn đá)
    {
      category: 'food_frozen',
      subCategory: 'Đồ đông lạnh',
      cabinetId: 'cab_freezer',
      cabinetHint: ['ngan da', 'dong lanh', 'freezer'],
      emoji: '🧊',
      trackOpen: false,
      keywords: [
        'dong lanh', 'cap dong', 'kem que', 'kem hop', 'ca vien', 'bo vien',
        'tom vien', 'dimsum', 'ha cao', 'sui cao', 'pizza dong lanh', 'thit dong',
        'khoai tay dong lanh', 'xuc xich dong', 'ba chi bo my'
      ]
    },
    // Chilled food -> Tủ lạnh (ngăn mát)
    {
      category: 'food_fresh',
      subCategory: 'Sữa & Chế phẩm sữa',
      cabinetId: 'cab_fridge',
      cabinetHint: ['ngan mat', 'fridge'],
      emoji: '🥛',
      trackOpen: false,
      keywords: [
        'sua tuoi', 'sua chua', 'yogurt', 'yakult', 'pho mai', 'cheese',
        'bo nhat', 'whipping cream', 'sua dau nanh', 'sua hat', 'sua dac', 'milk'
      ]
    },
    {
      category: 'food_fresh',
      subCategory: 'Rau củ & Trái cây',
      cabinetId: 'cab_fridge',
      cabinetHint: ['ngan mat', 'fridge'],
      emoji: '🥬',
      trackOpen: false,
      keywords: [
        'rau', 'cai', 'xa lach', 'ca chua', 'dua leo', 'ca rot', 'tao', 'le',
        'cam', 'quyt', 'nho', 'dau tay', 'kiwi', 'trai cay', 'nam', 'dau hu', 'trung ga'
      ]
    },
    // Cosmetics -> Tủ mỹ phẩm
    {
      category: 'cosmetic',
      subCategory: 'Chăm sóc da',
      cabinetId: 'cab_cosmetic',
      cabinetHint: ['my pham', 'cosmetic'],
      emoji: '🧴',
      trackOpen: true,
      paoMonths: 6,
      keywords: [
        'serum', 'toner', 'nuoc hoa hong', 'kem chong nang', 'sunscreen', 'spf',
        'sua rua mat', 'cleanser', 'tay trang', 'micellar', 'kem duong', 'lotion',
        'essence', 'ampoule', 'retinol', 'niacinamide', 'mat na', 'mask', 'bha', 'aha',
        'dau goi', 'dau xa', 'sua tam', 'son duong', 'my pham', 'skincare'
      ]
    },
    {
      category: 'cosmetic',
      subCategory: 'Trang điểm',
      cabinetId: 'cab_cosmetic',
      cabinetHint: ['my pham', 'cosmetic'],
      emoji: '💄',
      trackOpen: true,
      paoMonths: 12,
      keywords: [
        'son moi', 'lipstick', 'cushion', 'phan phu', 'kem nen', 'foundation',
        'mascara', 'ke mat', 'eyeliner', 'phan mat', 'ma hong', 'blush'
      ]
    },
    // Medicine -> Tủ thuốc
    {
      category: 'medicine',
      subCategory: 'Thuốc thông dụng',
      cabinetId: 'cab_medicine',
      cabinetHint: ['thuoc', 'y te', 'medicine'],
      emoji: '💊',
      trackOpen: true,
      paoMonths: 3,
      keywords: [
        'thuoc', 'vien nen', 'vien nang', 'paracetamol', 'panadol', 'efferalgan',
        'hapacol', 'siro', 'ho', 'giam dau', 'ha sot', 'khang sinh', 'men vi sinh',
        'oresol', 'vitamin', 'dau gio', 'cao dan', 'salonpas', 'gac', 'bang ca nhan',
        'nuoc muoi sinh ly', 'povidine', 'con sat trung', 'duoc pham'
      ]
    },
    {
      category: 'medicine',
      subCategory: 'Nhỏ mắt / Nhỏ mũi',
      cabinetId: 'cab_medicine',
      cabinetHint: ['thuoc', 'y te', 'medicine'],
      emoji: '💧',
      trackOpen: true,
      paoMonths: 1,
      keywords: [
        'nho mat', 'nho mui', 'xit mui', 'vrohto', 'eyemiru', 'natri clorid'
      ]
    },
    // Documents / Archive
    {
      category: 'document',
      subCategory: 'Hợp đồng & Giấy tờ',
      cabinetId: 'cab_docs',
      cabinetHint: ['tai lieu', 'dang dung'],
      emoji: '📝',
      trackOpen: false,
      keywords: [
        'hop dong', 'bao hiem', 'bao hanh', 'phieu bao hanh', 'dang ky',
        'giay phep', 'bien lai', 'giay hen', 'toa thuoc', 'ket qua kham'
      ]
    },
    {
      category: 'archive',
      subCategory: 'Hồ sơ lưu trữ',
      cabinetId: 'cab_archive',
      cabinetHint: ['ho so', 'luu'],
      emoji: '📦',
      trackOpen: false,
      keywords: [
        'hoa don', 'chung tu', 'bang cap', 'chung chi', 'so do', 'khai sinh',
        'ho chieu', 'cccd', 'cmnd', 'sao ke', 'thue'
      ]
    }
  ];

  // Lines that are almost certainly metadata rather than a product name
  const SKIP_NAME_PATTERNS = [
    /\b(hsd|nsx|mfg|exp|bbe|bb|best\s*before|use\s*by|lot|so\s*lo|batch)\b/i,
    /\b(thanh\s*phan|ingredients|huong\s*dan|bao\s*quan|xuat\s*xu|san\s*xuat|phan\s*phoi)\b/i,
    /\b(trong\s*luong|khoi\s*luong|kl\s*tinh|net\s*wt|the\s*tich|dung\s*tich|kcal|nang\s*luong)\b/i,
    /\b(dia\s*chi|hotline|dien\s*thoai|website|www\.|http|barcode|ma\s*vach)\b/i,
    /^\s*[\d\s./\-:+,xXgGmMlL%]+\s*$/
  ];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function makeValidDateStr(y, m, d) {
    let year = Number(y);
    const month = Number(m);
    const day = Number(d);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (year < 2015 || year > 2050) return null;
    if (month < 1 || month > 12) return null;
    const maxDay = new Date(year, month, 0).getDate();
    if (day < 1 || day > maxDay) return null;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  function lastDayOfMonth(y, m) {
    let year = Number(y);
    const month = Number(m);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (year < 2015 || year > 2050 || month < 1 || month > 12) return null;
    const maxDay = new Date(year, month, 0).getDate();
    return `${year}-${pad2(month)}-${pad2(maxDay)}`;
  }

  function extractDates(rawText) {
    const text = String(rawText || '');
    const hsdCandidates = [];
    const nsxCandidates = [];
    const genericCandidates = [];

    const pushDate = (list, iso, label, score) => {
      if (!iso) return;
      if (!list.some((x) => x.date === iso)) {
        list.push({ date: iso, label, score });
      }
    };

    // 1. Explicit labeled HSD / EXP / Best Before dates
    const hsdLabelRe = /(?:hsd|h[aạ]n\s*s[uử]\s*d[uụ]ng|h[aạ]n\s*d[uù]ng|exp(?:iry|ired|\.?)|best\s*before|bb|bbe|use\s*by)[\s:.\-/]*([^\n;]{4,28})/gi;
    let m;
    while ((m = hsdLabelRe.exec(text)) !== null) {
      const seg = m[1];
      const parsed = parseDateFromSegment(seg);
      if (parsed) {
        pushDate(hsdCandidates, parsed.date, `Nhãn "${m[0].split(/[\s:]/)[0].trim()}" (${parsed.raw})`, 100);
      }
    }

    // 2. Explicit labeled NSX / MFG dates
    const nsxLabelRe = /(?:nsx|ng[aà]y\s*s[aả]n\s*xu[aấ]t|mfg\.?|prod\.?|pdate)[\s:.\-/]*([^\n;]{4,24})/gi;
    while ((m = nsxLabelRe.exec(text)) !== null) {
      const parsed = parseDateFromSegment(m[1]);
      if (parsed) {
        pushDate(nsxCandidates, parsed.date, parsed.raw, 50);
      }
    }

    // 3. Shelf life relative to NSX: e.g. "HSD: 12 tháng kể từ NSX"
    const shelfRe = /(?:hsd|h[aạ]n\s*s[uử]\s*d[uụ]ng|d[uù]ng\s*trong)[\s:]*(\d{1,3})\s*(th[aá]ng|months?|ng[aà]y|days?|n[aă]m|years?)/gi;
    let shelfMonths = 0;
    let shelfDays = 0;
    while ((m = shelfRe.exec(text)) !== null) {
      const n = Number(m[1]);
      const unit = U.normalizeText(m[2]);
      if (unit.startsWith('thang') || unit.startsWith('month')) shelfMonths = n;
      else if (unit.startsWith('nam') || unit.startsWith('year')) shelfMonths = n * 12;
      else if (unit.startsWith('ngay') || unit.startsWith('day')) shelfDays = n;
    }

    if (nsxCandidates.length && (shelfMonths > 0 || shelfDays > 0)) {
      const baseDate = nsxCandidates[0].date;
      if (shelfMonths > 0) {
        const computed = U.addMonths(baseDate, shelfMonths);
        pushDate(hsdCandidates, computed, `Tính từ NSX ${U.formatDateVN(baseDate)} + ${shelfMonths} tháng`, 90);
      } else if (shelfDays > 0) {
        const dt = U.parseDateStr(baseDate);
        dt.setDate(dt.getDate() + shelfDays);
        pushDate(hsdCandidates, U.toDateStr(dt), `Tính từ NSX ${U.formatDateVN(baseDate)} + ${shelfDays} ngày`, 90);
      }
    }

    // 4. Generic dates anywhere in text (exclude known NSX dates)
    const nsxSet = new Set(nsxCandidates.map((x) => x.date));
    const fullDateRe = /\b(\d{1,2})[./\-](\d{1,2})[./\-](\d{2,4})\b/g;
    while ((m = fullDateRe.exec(text)) !== null) {
      const iso = makeValidDateStr(m[3], m[2], m[1]);
      if (iso && !nsxSet.has(iso)) {
        pushDate(genericCandidates, iso, `Ngày tìm thấy (${m[0]})`, 40);
      }
    }
    const isoDateRe = /\b(20\d{2})[./\-](\d{1,2})[./\-](\d{1,2})\b/g;
    while ((m = isoDateRe.exec(text)) !== null) {
      const iso = makeValidDateStr(m[1], m[2], m[3]);
      if (iso && !nsxSet.has(iso)) {
        pushDate(genericCandidates, iso, `Ngày tìm thấy (${m[0]})`, 40);
      }
    }

    // Pick best HSD: explicit first; if multiple generic dates, prefer the latest future date
    if (hsdCandidates.length) {
      hsdCandidates.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date));
      return {
        expiryDate: hsdCandidates[0].date,
        expiryNote: hsdCandidates[0].label,
        allDates: hsdCandidates.concat(genericCandidates)
      };
    }

    if (genericCandidates.length) {
      const today = U.todayStr();
      // Prefer future dates (latest date is usually HSD when NSX & HSD both appear unlabeled)
      const sorted = genericCandidates.slice().sort((a, b) => {
        const aFuture = a.date >= today ? 1 : 0;
        const bFuture = b.date >= today ? 1 : 0;
        if (aFuture !== bFuture) return bFuture - aFuture;
        return b.date.localeCompare(a.date);
      });
      return {
        expiryDate: sorted[0].date,
        expiryNote: `${sorted[0].label} — nhớ kiểm tra lại tránh nhầm NSX!`,
        allDates: sorted
      };
    }

    return { expiryDate: '', expiryNote: '', allDates: [] };
  }

  function parseDateFromSegment(seg) {
    let m;
    // DD/MM/YYYY or DD.MM.YY or DD-MM-YY
    m = seg.match(/(\d{1,2})\s*[./\-]\s*(\d{1,2})\s*[./\-]\s*(\d{2,4})/);
    if (m) {
      const iso = makeValidDateStr(m[3], m[2], m[1]);
      if (iso) return { date: iso, raw: m[0].trim() };
    }
    // YYYY/MM/DD
    m = seg.match(/(20\d{2})\s*[./\-]\s*(\d{1,2})\s*[./\-]\s*(\d{1,2})/);
    if (m) {
      const iso = makeValidDateStr(m[1], m[2], m[3]);
      if (iso) return { date: iso, raw: m[0].trim() };
    }
    // Compact DDMMYYYY (e.g. 18052027)
    m = seg.match(/\b(\d{2})(\d{2})(20\d{2})\b/);
    if (m) {
      const iso = makeValidDateStr(m[3], m[2], m[1]);
      if (iso) return { date: iso, raw: m[0] };
    }
    // Compact DDMMYY (e.g. 180527)
    m = seg.match(/\b(\d{2})(\d{2})(\d{2})\b/);
    if (m) {
      const iso = makeValidDateStr(m[3], m[2], m[1]);
      if (iso) return { date: iso, raw: m[0] };
    }
    // Month / Year only (e.g. 05/2027 or 05/27) -> last day of month
    m = seg.match(/\b(\d{1,2})\s*[./\-]\s*(\d{2,4})\b/);
    if (m) {
      const iso = lastDayOfMonth(m[2], m[1]);
      if (iso) return { date: iso, raw: m[0].trim() };
    }
    return null;
  }

  function detectClassification(rawText, cabinets) {
    const norm = U.normalizeText(rawText);
    let best = null;
    let bestScore = 0;

    KEYWORD_RULES.forEach((rule) => {
      let score = 0;
      const hits = [];
      rule.keywords.forEach((kw) => {
        if (norm.includes(kw)) {
          score += kw.includes(' ') ? 3 : 2;
          hits.push(kw);
        }
      });
      if (score > bestScore) {
        bestScore = score;
        best = Object.assign({}, rule, { hits });
      }
    });

    if (!best) return null;

    // Resolve cabinet dynamically against user's actual cabinet list
    let matchedCab = cabinets.find((c) => c.id === best.cabinetId) || null;
    if (!matchedCab && best.cabinetHint) {
      matchedCab = cabinets.find((c) => {
        const cn = U.normalizeText(c.name);
        return best.cabinetHint.some((h) => cn.includes(h));
      }) || null;
    }
    if (!matchedCab) {
      matchedCab = cabinets.find((c) => c.defaultCategory === best.category) || cabinets[0] || null;
    }

    return {
      category: best.category,
      subCategory: best.subCategory,
      cabinetId: matchedCab ? matchedCab.id : '',
      cabinetName: matchedCab ? matchedCab.name : '',
      emoji: best.emoji,
      trackOpenDate: !!best.trackOpen,
      paoMonths: best.paoMonths || 0,
      hits: best.hits.slice(0, 3)
    };
  }

  function extractNameCandidate(rawText) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const scored = [];
    lines.forEach((line, idx) => {
      if (line.length < 3 || line.length > 60) return;
      if (SKIP_NAME_PATTERNS.some((re) => re.test(line))) return;
      const letters = (line.match(/[A-Za-zÀ-ỹ]/g) || []).length;
      if (letters < 3) return;
      const digits = (line.match(/\d/g) || []).length;
      if (digits > letters) return;

      let score = idx === 0 ? 15 : idx <= 2 ? 10 : 4;
      if (line.length >= 6 && line.length <= 36) score += 8;
      if (digits === 0) score += 4;
      // Bonus if line contains recognizable product nouns
      const norm = U.normalizeText(line);
      if (/(snack|banh|sua|keo|mi |tra |ca phe|serum|kem |toner|thuoc|nho mat|nuoc |dau |hat |socola|hop dong|bao hiem)/.test(norm)) {
        score += 12;
      }
      scored.push({ line, score });
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.length ? scored[0].line : '';
  }

  function parse(rawText, cabinets, catalog) {
    const cleanText = String(rawText || '').trim();
    const dateInfo = extractDates(cleanText);
    const cls = detectClassification(cleanText, cabinets || []);
    const name = extractNameCandidate(cleanText);

    // Check if an existing catalog item matches the OCR text strongly
    const normAll = U.normalizeText(cleanText);
    let matchedCatalog = null;
    if (Array.isArray(catalog) && catalog.length) {
      let bestMatchLen = 0;
      catalog.forEach((item) => {
        const ni = U.normalizeText(item.name);
        if (ni.length >= 3 && normAll.includes(ni) && ni.length > bestMatchLen) {
          matchedCatalog = item;
          bestMatchLen = ni.length;
        }
      });
    }

    return {
      rawText: cleanText,
      name: matchedCatalog ? matchedCatalog.name : name,
      matchedCatalog,
      expiryDate: dateInfo.expiryDate,
      expiryNote: dateInfo.expiryNote,
      category: matchedCatalog ? matchedCatalog.category : (cls ? cls.category : ''),
      subCategory: matchedCatalog ? (matchedCatalog.subCategory || (cls ? cls.subCategory : '')) : (cls ? cls.subCategory : ''),
      cabinetId: matchedCatalog ? (matchedCatalog.defaultCabinetId || (cls ? cls.cabinetId : '')) : (cls ? cls.cabinetId : ''),
      cabinetName: cls ? cls.cabinetName : '',
      emoji: matchedCatalog ? matchedCatalog.emoji : (cls ? cls.emoji : ''),
      trackOpenDate: matchedCatalog ? !!matchedCatalog.trackOpenDate : (cls ? !!cls.trackOpenDate : false),
      paoMonths: matchedCatalog ? (matchedCatalog.paoMonths || 0) : (cls ? (cls.paoMonths || 0) : 0),
      keywordHits: cls ? cls.hits : []
    };
  }

  global.OcrParser = { parse };
})(window);
