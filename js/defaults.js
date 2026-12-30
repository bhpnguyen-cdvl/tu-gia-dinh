/* Starter cabinets, categories, and optional demo data for Tủ Gia Đình */
(function (global) {
  const DEFAULT_CATEGORIES = [
    { id: 'food_frozen', label: 'Đồ đông lạnh', emoji: '🧊', defaultWarnDays: 21, defaultTrackOpen: false },
    { id: 'food_fresh', label: 'Thực phẩm tươi / mát', emoji: '🥬', defaultWarnDays: 7, defaultTrackOpen: false },
    { id: 'pantry', label: 'Đồ khô / Gia vị', emoji: '🧂', defaultWarnDays: 30, defaultTrackOpen: false },
    { id: 'cosmetic', label: 'Mỹ phẩm', emoji: '🧴', defaultWarnDays: 60, defaultTrackOpen: true, defaultPaoMonths: 6 },
    { id: 'medicine', label: 'Thuốc / Y tế', emoji: '💊', defaultWarnDays: 60, defaultTrackOpen: true, defaultPaoMonths: 3 },
    { id: 'archive', label: 'Hồ sơ lưu', emoji: '📦', defaultWarnDays: 30, defaultTrackOpen: false },
    { id: 'document', label: 'Tài liệu đang dùng', emoji: '📝', defaultWarnDays: 30, defaultTrackOpen: false },
    { id: 'other', label: 'Khác', emoji: '✨', defaultWarnDays: 30, defaultTrackOpen: false }
  ];

  const DEFAULT_CABINETS = [
    {
      id: 'cab_freezer',
      name: 'Tủ lạnh (ngăn đá)',
      icon: '🧊',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'food_frozen',
      trackExpiry: true,
      order: 1
    },
    {
      id: 'cab_fridge',
      name: 'Tủ lạnh (ngăn mát)',
      icon: '🥬 🍎 🥛',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'food_fresh',
      trackExpiry: true,
      order: 2
    },
    {
      id: 'cab_kitchen',
      name: 'Tủ bếp',
      icon: '🧂',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'pantry',
      trackExpiry: true,
      order: 3
    },
    {
      id: 'cab_cosmetic',
      name: 'Tủ mỹ phẩm',
      icon: '🧴',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'cosmetic',
      trackExpiry: true,
      order: 4
    },
    {
      id: 'cab_medicine',
      name: 'Tủ thuốc',
      icon: '💊',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'medicine',
      trackExpiry: true,
      order: 5
    },
    {
      id: 'cab_archive',
      name: 'Tủ hồ sơ lưu',
      icon: '📦',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'archive',
      trackExpiry: false,
      order: 6
    },
    {
      id: 'cab_docs',
      name: 'Tủ tài liệu đang dùng',
      icon: '📝',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'document',
      trackExpiry: false,
      order: 7
    }
  ];

  const CABINET_EMOJI_SUGGESTIONS = [
    '🧊', '🥬', '🍎', '🥛', '🧂', '🧴', '💊', '📦', '📝',
    '🍜', '☕', '🍪', '🧹', '🧦', '🔧', '📚', '🧸', '💍', '🔑', '🌿'
  ];

  const ITEM_EMOJI_SUGGESTIONS = [
    '🥛', '🥬', '🍎', '🥚', '🥩', '🦐', '🧊', '🍿', '🧂', '🍜', '🍯',
    '🧴', '💄', '🧼', '🫧', '💊', '🩹', '🌡️', '📦', '📄', '📝', '✨'
  ];

  const DEFAULT_SUB_CATEGORIES = [
    'Đồ ăn nhanh',
    'Gia vị & Nước chấm',
    'Đồ uống & Bột pha',
    'Sữa & Chế phẩm sữa',
    'Rau củ & Trái cây',
    'Đồ đông lạnh',
    'Chăm sóc da',
    'Trang điểm',
    'Thuốc thông dụng',
    'Nhỏ mắt / Nhỏ mũi',
    'Hợp đồng & Giấy tờ',
    'Hồ sơ lưu trữ'
  ];

  function createDefaultSettings() {
    const categoryWarnDays = {};
    DEFAULT_CATEGORIES.forEach((c) => {
      categoryWarnDays[c.id] = c.defaultWarnDays;
    });
    return {
      defaultWarnDays: 30,
      categoryWarnDays,
      subCategories: DEFAULT_SUB_CATEGORIES.slice(),
      hideLockedInAlerts: true,
      remindBackupDaily: true,
      lastBackupAt: null,
      lastSyncAt: null,
      dirtyCount: 0,
      gasUrl: '',
      gasToken: '',
      autoSyncGas: false
    };
  }

  function createSampleData() {
    const addDays = (n) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return global.Utils.toDateStr(d);
    };
    const nowIso = new Date().toISOString();

    const catalog = [
      {
        id: 'cat_demo_milk',
        name: 'Sữa tươi tiệt trùng',
        category: 'food_fresh',
        defaultCabinetId: 'cab_fridge',
        unit: 'hộp',
        defaultPrice: 32000,
        emoji: '🥛',
        imageData: '',
        trackOpenDate: false,
        paoMonths: 0,
        warnDays: 7,
        note: 'Bảo quản mát 4°C sau khi mở',
        updatedAt: nowIso
      },
      {
        id: 'cat_demo_serum',
        name: 'Serum cấp ẩm B5',
        category: 'cosmetic',
        defaultCabinetId: 'cab_cosmetic',
        unit: 'chai',
        defaultPrice: 380000,
        emoji: '🧴',
        imageData: '',
        trackOpenDate: true,
        paoMonths: 6,
        warnDays: 45,
        note: 'Dùng tối đa 6 tháng sau khi mở nắp',
        updatedAt: nowIso
      },
      {
        id: 'cat_demo_med',
        name: 'Nước nhỏ mắt',
        category: 'medicine',
        defaultCabinetId: 'cab_medicine',
        unit: 'lọ',
        defaultPrice: 45000,
        emoji: '💊',
        imageData: '',
        trackOpenDate: true,
        paoMonths: 1,
        warnDays: 30,
        note: 'Bỏ đi sau 30 ngày kể từ lúc mở nắp',
        updatedAt: nowIso
      },
      {
        id: 'cat_demo_soy',
        name: 'Nước tương đậu nành',
        category: 'pantry',
        defaultCabinetId: 'cab_kitchen',
        unit: 'chai',
        defaultPrice: 28000,
        emoji: '🧂',
        imageData: '',
        trackOpenDate: false,
        paoMonths: 0,
        warnDays: 30,
        note: '',
        updatedAt: nowIso
      },
      {
        id: 'cat_demo_meat',
        name: 'Thịt heo xay đóng khay',
        category: 'food_frozen',
        defaultCabinetId: 'cab_freezer',
        unit: 'khay',
        defaultPrice: 65000,
        emoji: '🥩',
        imageData: '',
        trackOpenDate: false,
        paoMonths: 0,
        warnDays: 14,
        note: '',
        updatedAt: nowIso
      },
      {
        id: 'cat_demo_contract',
        name: 'Hợp đồng bảo hiểm xe',
        category: 'document',
        defaultCabinetId: 'cab_docs',
        unit: 'bộ',
        defaultPrice: 0,
        emoji: '📝',
        imageData: '',
        trackOpenDate: false,
        paoMonths: 0,
        warnDays: 30,
        note: 'Kiểm tra gia hạn trước 1 tháng',
        updatedAt: nowIso
      }
    ];

    const batches = [
      // Duplicate HSD example for FEFO reminder
      {
        id: 'bat_demo_milk_1',
        catalogId: 'cat_demo_milk',
        cabinetId: 'cab_fridge',
        qty: 2,
        price: 30000,
        expiryDate: addDays(3),
        openedDate: '',
        paoMonths: 0,
        note: 'Hộp mua tuần trước',
        createdAt: nowIso,
        updatedAt: nowIso
      },
      {
        id: 'bat_demo_milk_2',
        catalogId: 'cat_demo_milk',
        cabinetId: 'cab_fridge',
        qty: 4,
        price: 32000,
        expiryDate: addDays(25),
        openedDate: '',
        paoMonths: 0,
        note: 'Lốc mới mua',
        createdAt: nowIso,
        updatedAt: nowIso
      },
      {
        id: 'bat_demo_serum_1',
        catalogId: 'cat_demo_serum',
        cabinetId: 'cab_cosmetic',
        qty: 1,
        price: 380000,
        expiryDate: addDays(360),
        openedDate: addDays(-165),
        paoMonths: 6,
        note: 'Đang dùng buổi tối',
        createdAt: nowIso,
        updatedAt: nowIso
      },
      {
        id: 'bat_demo_med_1',
        catalogId: 'cat_demo_med',
        cabinetId: 'cab_medicine',
        qty: 1,
        price: 45000,
        expiryDate: addDays(200),
        openedDate: addDays(-34),
        paoMonths: 1,
        note: 'Đã quá 1 tháng mở nắp',
        createdAt: nowIso,
        updatedAt: nowIso
      },
      {
        id: 'bat_demo_soy_1',
        catalogId: 'cat_demo_soy',
        cabinetId: 'cab_kitchen',
        qty: 1,
        price: 28000,
        expiryDate: addDays(18),
        openedDate: '',
        paoMonths: 0,
        note: '',
        createdAt: nowIso,
        updatedAt: nowIso
      },
      {
        id: 'bat_demo_meat_1',
        catalogId: 'cat_demo_meat',
        cabinetId: 'cab_freezer',
        qty: 2,
        price: 65000,
        expiryDate: addDays(40),
        openedDate: '',
        paoMonths: 0,
        note: '',
        createdAt: nowIso,
        updatedAt: nowIso
      },
      {
        id: 'bat_demo_doc_1',
        catalogId: 'cat_demo_contract',
        cabinetId: 'cab_docs',
        qty: 1,
        price: 0,
        expiryDate: addDays(20),
        openedDate: '',
        paoMonths: 0,
        note: 'Ngày gia hạn',
        createdAt: nowIso,
        updatedAt: nowIso
      }
    ];

    return { catalog, batches };
  }

  global.Defaults = {
    DEFAULT_CATEGORIES,
    DEFAULT_CABINETS,
    DEFAULT_SUB_CATEGORIES,
    CABINET_EMOJI_SUGGESTIONS,
    ITEM_EMOJI_SUGGESTIONS,
    createDefaultSettings,
    createSampleData
  };
})(window);
