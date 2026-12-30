/* Tủ Gia Đình — Main Application Controller (Offline-First PWA + GAS Hybrid Ready) */
(function () {
  const U = window.Utils;
  const D = window.Defaults;
  const LocalDB = window.LocalStorageAdapter;
  const GasAPI = window.GasAdapter;
  const Ocr = window.OcrParser;

  const state = {
    cabinets: [],
    catalog: [],
    batches: [],
    history: [],
    settings: D.createDefaultSettings(),
    // UI state
    activeTab: 'cabinets', // cabinets | alerts | catalog | settings
    activeCabinetId: null,
    unlockedCabinetIds: new Set(),
    cabinetFilter: 'all', // all | soon | expired | opened
    cabinetSearch: '',
    catalogSearch: '',
    catalogFilter: 'all',
    alertFilter: 'all', // all | expired | soon | dup
    syncStatus: 'local', // local | synced | syncing | dirty | error
    syncTimer: null,
    undoBatch: null,
    deferredInstallPrompt: null
  };

  const INSTALL_GUIDE_KEY = 'tgd_install_guide_dismissed';

  const els = {};

  function cacheElements() {
    els.btnBack = document.getElementById('btnBack');
    els.topbarTitle = document.getElementById('topbarTitle');
    els.topbarSubtitle = document.getElementById('topbarSubtitle');
    els.syncStatusBtn = document.getElementById('syncStatusBtn');
    els.syncDot = document.getElementById('syncDot');
    els.syncText = document.getElementById('syncText');
    els.btnRelock = document.getElementById('btnRelock');
    els.backupBanner = document.getElementById('backupBanner');
    els.backupBannerTitle = document.getElementById('backupBannerTitle');
    els.backupBannerSub = document.getElementById('backupBannerSub');
    els.btnQuickBackup = document.getElementById('btnQuickBackup');
    els.mainContent = document.getElementById('mainContent');
    els.fabAdd = document.getElementById('fabAdd');
    els.fabLabel = document.getElementById('fabLabel');
    els.bottomNav = document.getElementById('bottomNav');
    els.navAlertBadge = document.getElementById('navAlertBadge');
    els.modalBackdrop = document.getElementById('modalBackdrop');
    els.modalTitle = document.getElementById('modalTitle');
    els.modalBody = document.getElementById('modalBody');
    els.modalClose = document.getElementById('modalClose');
    els.toastWrap = document.getElementById('toastWrap');
    els.importJsonInput = document.getElementById('importJsonInput');
  }

  /* -------------------------------------------------------------------------- */
  /* Initialization                                                             */
  /* -------------------------------------------------------------------------- */
  async function init() {
    cacheElements();
    bindGlobalEvents();
    registerServiceWorker();

    try {
      const saved = await LocalDB.loadAll();
      if (saved.cabinets && saved.cabinets.length > 0) {
        state.cabinets = saved.cabinets;
        state.catalog = saved.catalog || [];
        state.batches = saved.batches || [];
        state.history = saved.history || [];
        state.settings = Object.assign(D.createDefaultSettings(), saved.settings || {});
        if (!state.settings.categoryWarnDays) {
          state.settings.categoryWarnDays = D.createDefaultSettings().categoryWarnDays;
        }
        if (!Array.isArray(state.settings.subCategories) || !state.settings.subCategories.length) {
          state.settings.subCategories = D.DEFAULT_SUB_CATEGORIES.slice();
        }
      } else {
        // First time launch: seed the 7 requested cabinets cleanly
        state.cabinets = D.DEFAULT_CABINETS.map((c) => Object.assign({}, c));
        state.catalog = [];
        state.batches = [];
        state.history = [];
        state.settings = D.createDefaultSettings();
        await LocalDB.saveAll(state);
      }
    } catch (err) {
      console.error('Init error:', err);
      state.cabinets = D.DEFAULT_CABINETS.map((c) => Object.assign({}, c));
      showToast('Không đọc được bộ nhớ thiết bị, đang dùng dữ liệu tạm.', 'warn');
    }

    updateSyncIndicator();
    render();
    maybeShowFirstVisitInstallGuide();
  }

  function isStandalonePwa() {
    return (
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
  }

  function maybeShowFirstVisitInstallGuide() {
    if (isStandalonePwa()) return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(INSTALL_GUIDE_KEY) === '1';
    } catch (_) {}
    if (dismissed) return;
    // Slight delay so the main marble screen renders cleanly first
    setTimeout(() => {
      if (els.modalBackdrop.classList.contains('hidden')) {
        openInstallGuideModal(true);
      }
    }, 550);
  }

  function openInstallGuideModal(markOnDismiss = false) {
    const ua = navigator.userAgent || '';
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isInApp = /Zalo|FBAN|FBAV|Messenger|Line|Instagram/i.test(ua);
    const canOneTap = !!state.deferredInstallPrompt;

    const noteHtml = isInApp
      ? `<div class="callout warn" style="margin-bottom:12px">Bạn đang mở trong ứng dụng chat (Zalo/Facebook...). Hãy bấm dấu <strong>⋮</strong> → chọn <strong>Mở bằng Chrome</strong> trước rồi mới cài thành app nhé!</div>`
      : isIos
        ? `<div class="callout info" style="margin-bottom:12px">Trên <strong>iPhone / iPad (Safari)</strong>: bấm nút <strong>Chia sẻ (⎋)</strong> ở dưới → chọn <strong>Thêm vào MH chính</strong>.</div>`
        : '';

    openModal(
      '📲 Cài Tủ Gia Đình thành app',
      `
        <div class="install-hero">
          <img src="./icons/icon-192.png" alt="Icon Tủ Gia Đình">
          <div>
            <div style="font-size:0.95rem;font-weight:800;color:var(--ink-900)">Tủ Gia Đình</div>
            <div style="font-size:0.77rem;color:var(--ink-500)">Mở toàn màn hình nhanh hơn, dùng được cả khi mất mạng</div>
          </div>
        </div>
        ${noteHtml}
        <div class="install-step-box">
          Bấm dấu <span class="install-menu-badge">⋮</span> → <strong>Cài đặt ứng dụng / Thêm vào màn hình chính</strong> để có icon <strong>Tủ Gia Đình</strong> ngoài màn hình.
        </div>
        <div class="btn-row">
          ${canOneTap ? `<button class="btn btn-primary" type="button" id="btnInstallNow">Cài đặt ngay</button>` : ''}
          <button class="btn ${canOneTap ? 'btn-outline' : 'btn-primary'}" type="button" id="btnInstallDismiss">${canOneTap ? 'Để sau' : 'Đã hiểu'}</button>
        </div>
      `
    );

    const markDismissed = () => {
      if (!markOnDismiss) return;
      try {
        localStorage.setItem(INSTALL_GUIDE_KEY, '1');
      } catch (_) {}
    };

    const btnNow = document.getElementById('btnInstallNow');
    if (btnNow) {
      btnNow.addEventListener('click', async () => {
        const promptEvt = state.deferredInstallPrompt;
        if (!promptEvt) return;
        promptEvt.prompt();
        const choice = await promptEvt.userChoice.catch(() => null);
        state.deferredInstallPrompt = null;
        if (choice && choice.outcome === 'accepted') {
          markDismissed();
          closeModal();
          showToast('Đang cài Tủ Gia Đình ra màn hình chính!', 'ok');
        }
      });
    }

    document.getElementById('btnInstallDismiss').addEventListener('click', () => {
      markDismissed();
      closeModal();
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function bindGlobalEvents() {
    els.bottomNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-btn');
      if (!btn) return;
      const tab = btn.dataset.tab;
      if (tab === 'cabinets' && state.activeTab === 'cabinets' && state.activeCabinetId) {
        state.activeCabinetId = null;
      }
      state.activeTab = tab;
      if (tab !== 'cabinets') {
        state.activeCabinetId = null;
      }
      render();
    });

    els.btnBack.addEventListener('click', () => {
      state.activeCabinetId = null;
      state.cabinetSearch = '';
      state.cabinetFilter = 'all';
      render();
    });

    els.btnRelock.addEventListener('click', () => {
      if (!state.activeCabinetId) return;
      state.unlockedCabinetIds.delete(state.activeCabinetId);
      const cab = getCabinetById(state.activeCabinetId);
      state.activeCabinetId = null;
      showToast(`Đã khóa lại ${cab ? cab.name : 'tủ'}.`, 'ok');
      render();
    });

    els.fabAdd.addEventListener('click', () => {
      if (state.activeTab === 'cabinets' && state.activeCabinetId) {
        openPickCatalogModal(state.activeCabinetId);
      } else if (state.activeTab === 'catalog') {
        openCatalogFormModal(null);
      }
    });

    els.syncStatusBtn.addEventListener('click', () => {
      state.activeTab = 'settings';
      state.activeCabinetId = null;
      render();
    });

    els.btnQuickBackup.addEventListener('click', () => {
      shareOrDownloadBackup();
    });

    els.modalClose.addEventListener('click', closeModal);
    els.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === els.modalBackdrop) closeModal();
    });

    els.importJsonInput.addEventListener('change', handleImportFile);

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
    });

    window.addEventListener('appinstalled', () => {
      state.deferredInstallPrompt = null;
      try {
        localStorage.setItem(INSTALL_GUIDE_KEY, '1');
      } catch (_) {}
      closeModal();
      showToast('Đã cài Tủ Gia Đình thành app!', 'ok');
    });
  }

  /* -------------------------------------------------------------------------- */
  /* Helpers & Persistence                                                      */
  /* -------------------------------------------------------------------------- */
  function getCabinetById(id) {
    return state.cabinets.find((c) => c.id === id) || null;
  }

  function getCatalogById(id) {
    return state.catalog.find((c) => c.id === id) || null;
  }

  function getCategoryMeta(catId) {
    return D.DEFAULT_CATEGORIES.find((c) => c.id === catId) || D.DEFAULT_CATEGORIES[D.DEFAULT_CATEGORIES.length - 1];
  }

  function isCabinetLocked(cab) {
    if (!cab || !cab.lockEnabled || !U.isValidPin(cab.pin)) return false;
    return !state.unlockedCabinetIds.has(cab.id);
  }

  function addHistory(entry) {
    state.history.unshift(
      Object.assign(
        {
          id: U.uid('his'),
          at: new Date().toISOString()
        },
        entry
      )
    );
    if (state.history.length > 300) {
      state.history = state.history.slice(0, 300);
    }
  }

  async function persist(markDirty = true) {
    if (markDirty) {
      state.settings.dirtyCount = (state.settings.dirtyCount || 0) + 1;
    }
    try {
      await LocalDB.saveAll(state);
    } catch (err) {
      showToast('Lưu dữ liệu thất bại: ' + err.message, 'error');
    }

    if (markDirty && state.settings.gasUrl && state.settings.autoSyncGas) {
      state.syncStatus = 'dirty';
      updateSyncIndicator();
      scheduleGasPush();
    } else {
      updateSyncIndicator();
    }
    updateBackupBanner();
    updateNavBadges();
  }

  function scheduleGasPush() {
    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(() => {
      syncPushToGas(true);
    }, 2800);
  }

  async function syncPushToGas(silent = false) {
    if (!state.settings.gasUrl) return;
    if (state.syncStatus === 'syncing') return;
    state.syncStatus = 'syncing';
    updateSyncIndicator();
    try {
      await GasAPI.pushAll(state.settings.gasUrl, state.settings.gasToken, state);
      state.settings.lastSyncAt = new Date().toISOString();
      state.settings.dirtyCount = 0;
      await LocalDB.saveAll(state);
      state.syncStatus = 'synced';
      if (!silent) showToast('Đã đồng bộ lên Google Sheets!', 'ok');
    } catch (err) {
      state.syncStatus = 'error';
      if (!silent) showToast(err.message || 'Không đồng bộ được lên GAS.', 'error');
    }
    updateSyncIndicator();
    updateBackupBanner();
  }

  async function syncPullFromGas() {
    if (!state.settings.gasUrl) {
      showToast('Hãy nhập URL Google Apps Script trước.', 'warn');
      return;
    }
    state.syncStatus = 'syncing';
    updateSyncIndicator();
    try {
      const data = await GasAPI.pullAll(state.settings.gasUrl, state.settings.gasToken);
      if (!data || !Array.isArray(data.cabinets)) {
        throw new Error('Google Sheets chưa có dữ liệu. Hãy bấm "Đẩy dữ liệu lên Sheets" trước.');
      }
      state.cabinets = data.cabinets.sort((a, b) => (a.order || 0) - (b.order || 0));
      state.catalog = data.catalog || [];
      state.batches = data.batches || [];
      state.history = data.history || [];
      const keepLocal = {
        gasUrl: state.settings.gasUrl,
        gasToken: state.settings.gasToken,
        autoSyncGas: state.settings.autoSyncGas
      };
      state.settings = Object.assign(D.createDefaultSettings(), data.settings || {}, keepLocal, {
        lastSyncAt: new Date().toISOString(),
        dirtyCount: 0
      });
      await LocalDB.saveAll(state);
      state.syncStatus = 'synced';
      showToast('Đã kéo dữ liệu mới nhất từ Google Sheets!', 'ok');
      render();
    } catch (err) {
      state.syncStatus = 'error';
      updateSyncIndicator();
      showToast(err.message || 'Không tải được dữ liệu từ GAS.', 'error');
    }
  }

  function getCabinetStats(cabId) {
    const batches = state.batches.filter((b) => b.cabinetId === cabId && Number(b.qty) > 0);
    let soon = 0;
    let expired = 0;
    let totalValue = 0;
    batches.forEach((b) => {
      const cat = getCatalogById(b.catalogId);
      const exp = U.getBatchExpiryInfo(b, cat, state.settings);
      if (exp.status === 'expired') expired++;
      else if (exp.status === 'soon') soon++;
      totalValue += Number(b.qty || 0) * Number(b.price || 0);
    });
    return { count: batches.length, soon, expired, alerts: soon + expired, totalValue };
  }

  function getDuplicateCatalogMap() {
    const counts = {};
    state.batches.forEach((b) => {
      if (Number(b.qty) <= 0) return;
      if (!counts[b.catalogId]) counts[b.catalogId] = new Set();
      counts[b.catalogId].add(b.expiryDate || '__none__');
    });
    const dupMap = {};
    Object.keys(counts).forEach((catId) => {
      if (counts[catId].size > 1) {
        dupMap[catId] = true;
      }
    });
    return dupMap;
  }

  function getAllAlerts() {
    const items = [];
    const dupMap = getDuplicateCatalogMap();
    state.batches.forEach((b) => {
      if (Number(b.qty) <= 0) return;
      const cab = getCabinetById(b.cabinetId);
      const cat = getCatalogById(b.catalogId);
      if (!cab || !cat) return;
      const exp = U.getBatchExpiryInfo(b, cat, state.settings);
      if (exp.status === 'expired' || exp.status === 'soon' || dupMap[b.catalogId]) {
        items.push({ batch: b, cabinet: cab, catalog: cat, exp, isDup: !!dupMap[b.catalogId] });
      }
    });
    items.sort((a, b) => {
      const da = a.exp.effectiveDays === null ? 999999 : a.exp.effectiveDays;
      const db = b.exp.effectiveDays === null ? 999999 : b.exp.effectiveDays;
      return da - db;
    });
    return items;
  }

  function updateSyncIndicator() {
    if (!state.settings.gasUrl) {
      els.syncStatusBtn.classList.add('hidden');
      return;
    }
    els.syncStatusBtn.classList.remove('hidden');
    els.syncDot.className = 'sync-dot';
    if (state.syncStatus === 'syncing') {
      els.syncDot.classList.add('syncing');
      els.syncText.textContent = 'Đang đồng bộ';
    } else if (state.syncStatus === 'synced' && !state.settings.dirtyCount) {
      els.syncDot.classList.add('synced');
      els.syncText.textContent = 'Đã lưu';
    } else if (state.syncStatus === 'error') {
      els.syncDot.classList.add('error');
      els.syncText.textContent = 'Lỗi sync';
    } else {
      els.syncDot.classList.add('dirty');
      els.syncText.textContent = 'Chờ sync';
    }
  }

  function updateBackupBanner() {
    if (!state.settings.remindBackupDaily || state.settings.gasUrl && state.settings.autoSyncGas) {
      els.backupBanner.classList.add('hidden');
      return;
    }
    const dirty = Number(state.settings.dirtyCount || 0);
    const hasData = state.batches.length > 0 || state.catalog.length > 0;
    const backedToday = U.isSameLocalDay(state.settings.lastBackupAt, new Date().toISOString());
    if (hasData && dirty > 0 && !backedToday) {
      els.backupBannerTitle.textContent = 'Chưa sao lưu hôm nay';
      els.backupBannerSub.textContent = `Có ${dirty} thay đổi mới — bấm để lưu file lên Drive.`;
      els.backupBanner.classList.remove('hidden');
    } else {
      els.backupBanner.classList.add('hidden');
    }
  }

  function updateNavBadges() {
    let count = 0;
    state.batches.forEach((b) => {
      if (Number(b.qty) <= 0) return;
      const cab = getCabinetById(b.cabinetId);
      const cat = getCatalogById(b.catalogId);
      if (!cab || !cat) return;
      const exp = U.getBatchExpiryInfo(b, cat, state.settings);
      if (exp.status === 'expired' || exp.status === 'soon') count++;
    });
    if (count > 0) {
      els.navAlertBadge.textContent = count > 99 ? '99+' : String(count);
      els.navAlertBadge.classList.remove('hidden');
    } else {
      els.navAlertBadge.classList.add('hidden');
    }
  }

  /* -------------------------------------------------------------------------- */
  /* Render Controller                                                          */
  /* -------------------------------------------------------------------------- */
  function render() {
    // Update bottom nav active state
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    });

    updateNavBadges();
    updateBackupBanner();
    updateSyncIndicator();

    // Header & FAB defaults
    els.btnBack.classList.add('hidden');
    els.btnRelock.classList.add('hidden');
    els.fabAdd.classList.add('hidden');

    if (state.activeTab === 'cabinets') {
      if (state.activeCabinetId) {
        renderCabinetDetailView(state.activeCabinetId);
      } else {
        els.topbarTitle.textContent = 'Tủ Gia Đình';
        els.topbarSubtitle.textContent = 'Ngăn nắp từng tủ, nhớ hạn từng món';
        renderCabinetsGridView();
      }
    } else if (state.activeTab === 'alerts') {
      els.topbarTitle.textContent = 'Cảnh báo & Dùng trước';
      els.topbarSubtitle.textContent = 'Ưu tiên món cận date & mở nắp lâu';
      renderAlertsView();
    } else if (state.activeTab === 'catalog') {
      els.topbarTitle.textContent = 'Danh mục đồ dùng';
      els.topbarSubtitle.textContent = `${state.catalog.length} món đã khai báo`;
      els.fabAdd.classList.remove('hidden');
      els.fabLabel.textContent = 'Khai báo';
      renderCatalogView();
    } else if (state.activeTab === 'settings') {
      els.topbarTitle.textContent = 'Cấu hình';
      els.topbarSubtitle.textContent = 'Tùy chỉnh tủ, khóa 3 số & sao lưu Drive';
      renderSettingsView();
    }
  }

  /* -------------------------------------------------------------------------- */
  /* View: Cabinets Grid                                                        */
  /* -------------------------------------------------------------------------- */
  function renderCabinetsGridView() {
    let totalBatches = 0;
    let totalSoon = 0;
    let totalExpired = 0;

    state.cabinets.forEach((c) => {
      const st = getCabinetStats(c.id);
      totalBatches += st.count;
      totalSoon += st.soon;
      totalExpired += st.expired;
    });

    const cardsHtml = state.cabinets
      .map((cab) => {
        const st = getCabinetStats(cab.id);
        const locked = isCabinetLocked(cab);
        const hasPin = cab.lockEnabled && U.isValidPin(cab.pin);
        const isMulti = U.countEmojiChars(cab.icon) > 1;
        const badgeHtml =
          st.alerts > 0
            ? `<span class="alert-badge ${st.expired > 0 ? '' : 'warn'}" title="${st.alerts} món cần chú ý">${st.alerts}</span>`
            : '';

        const lockHtml = hasPin
          ? `<span class="lock-chip ${locked ? '' : 'unlocked'}" title="${locked ? 'Đang khóa' : 'Đã mở khóa'}">
              ${
                locked
                  ? `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 118 0v4"/></svg>`
                  : `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.5-1.9"/></svg>`
              }
             </span>`
          : '';

        const metaText = locked
          ? `<span class="meta-pill pink">🔒 Nhấn mở khóa</span>`
          : st.count > 0
            ? `<span class="meta-pill">${st.count} lô đồ</span>`
            : `<span class="meta-pill">Trống</span>`;

        const alertText =
          !locked && st.expired > 0
            ? `<span class="meta-pill pink">${st.expired} quá hạn</span>`
            : !locked && st.soon > 0
              ? `<span class="meta-pill pink">${st.soon} cận date</span>`
              : '';

        return `
          <button class="cabinet-card" type="button" data-open-cab="${U.escapeHtml(cab.id)}">
            ${badgeHtml}
            <div class="cabinet-top-row">
              <div class="cabinet-icons ${isMulti ? 'multi' : ''}">${U.escapeHtml(cab.icon || '📦')}</div>
              ${lockHtml}
            </div>
            <div>
              <h2 class="cabinet-name">${U.escapeHtml(cab.name)}</h2>
              <div class="cabinet-meta">${metaText}${alertText}</div>
            </div>
          </button>
        `;
      })
      .join('');

    els.mainContent.innerHTML = `
      <div class="summary-strip">
        <div class="summary-chip">
          <span class="summary-num">${totalBatches}</span>
          <span class="summary-lbl">Lô đồ đang có</span>
        </div>
        <div class="summary-chip warn">
          <span class="summary-num">${totalSoon}</span>
          <span class="summary-lbl">Sắp hết hạn</span>
        </div>
        <div class="summary-chip danger">
          <span class="summary-num">${totalExpired}</span>
          <span class="summary-lbl">Đã quá hạn</span>
        </div>
      </div>

      <div class="cabinets-grid">
        ${cardsHtml}
        <button class="cabinet-card add-card" type="button" id="btnAddCabShortcut">
          <span style="font-size:1.6rem;line-height:1">＋</span>
          <span>Thêm tủ mới</span>
        </button>
      </div>
    `;

    els.mainContent.querySelectorAll('[data-open-cab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cab = getCabinetById(btn.dataset.openCab);
        if (!cab) return;
        if (isCabinetLocked(cab)) {
          openPinModal(cab, () => {
            state.unlockedCabinetIds.add(cab.id);
            state.activeCabinetId = cab.id;
            render();
          });
        } else {
          state.activeCabinetId = cab.id;
          render();
        }
      });
    });

    const addBtn = document.getElementById('btnAddCabShortcut');
    if (addBtn) {
      addBtn.addEventListener('click', () => openCabinetFormModal(null));
    }
  }

  /* -------------------------------------------------------------------------- */
  /* View: Inside a Cabinet                                                     */
  /* -------------------------------------------------------------------------- */
  function renderCabinetDetailView(cabId) {
    const cab = getCabinetById(cabId);
    if (!cab) {
      state.activeCabinetId = null;
      render();
      return;
    }

    const st = getCabinetStats(cabId);
    els.btnBack.classList.remove('hidden');
    els.topbarTitle.textContent = `${cab.icon || '📦'} ${cab.name}`;
    els.topbarSubtitle.textContent = `${st.count} lô đồ${st.totalValue ? ' • ' + U.formatVND(st.totalValue) : ''}`;
    if (cab.lockEnabled && U.isValidPin(cab.pin)) {
      els.btnRelock.classList.remove('hidden');
    }
    els.fabAdd.classList.remove('hidden');
    els.fabLabel.textContent = 'Thêm đồ';

    const dupMap = getDuplicateCatalogMap();
    const allCabBatches = state.batches
      .filter((b) => b.cabinetId === cabId && Number(b.qty) > 0)
      .map((b) => {
        const cat = getCatalogById(b.catalogId);
        const exp = U.getBatchExpiryInfo(b, cat, state.settings);
        return { batch: b, catalog: cat, exp };
      })
      .filter((row) => row.catalog);

    // FEFO sorting: soonest effective expiry first, no-expiry last, then name
    allCabBatches.sort((a, b) => {
      const da = a.exp.effectiveDays === null ? 999999 : a.exp.effectiveDays;
      const db = b.exp.effectiveDays === null ? 999999 : b.exp.effectiveDays;
      if (da !== db) return da - db;
      return a.catalog.name.localeCompare(b.catalog.name, 'vi');
    });

    // Identify the earliest batch per catalogId across all stock for FEFO label
    const earliestBatchId = {};
    state.batches
      .filter((b) => Number(b.qty) > 0)
      .forEach((b) => {
        const cat = getCatalogById(b.catalogId);
        const exp = U.getBatchExpiryInfo(b, cat, state.settings);
        const d = exp.effectiveDays === null ? 999999 : exp.effectiveDays;
        if (!earliestBatchId[b.catalogId] || d < earliestBatchId[b.catalogId].d) {
          earliestBatchId[b.catalogId] = { id: b.id, d };
        }
      });

    // Apply search & filter
    const q = U.normalizeText(state.cabinetSearch);
    const filtered = allCabBatches.filter((row) => {
      if (
        q &&
        !U.normalizeText(row.catalog.name).includes(q) &&
        !U.normalizeText(row.catalog.subCategory || '').includes(q) &&
        !U.normalizeText(row.batch.note).includes(q)
      ) {
        return false;
      }
      if (state.cabinetFilter === 'soon') return row.exp.status === 'soon';
      if (state.cabinetFilter === 'expired') return row.exp.status === 'expired';
      if (state.cabinetFilter === 'opened') return !!row.batch.openedDate;
      return true;
    });

    // Count siblings per catalogId for duplicate notice
    const siblingCounts = {};
    state.batches.forEach((b) => {
      if (Number(b.qty) <= 0) return;
      siblingCounts[b.catalogId] = (siblingCounts[b.catalogId] || 0) + 1;
    });

    const listHtml = filtered.length
      ? filtered
          .map((row) =>
            renderBatchCard(row, {
              showCabinetTag: false,
              isDup: !!dupMap[row.catalog.id],
              siblingCount: siblingCounts[row.catalog.id] || 1,
              isFirstToUse: earliestBatchId[row.catalog.id] && earliestBatchId[row.catalog.id].id === row.batch.id
            })
          )
          .join('')
      : `
        <div class="empty-state">
          <div class="empty-emoji">${U.escapeHtml(cab.icon || '📦')}</div>
          <h3 class="empty-title">${allCabBatches.length ? 'Không tìm thấy món phù hợp' : 'Tủ này chưa có món nào'}</h3>
          <p class="empty-desc">${
            allCabBatches.length
              ? 'Thử xóa từ khóa hoặc đổi bộ lọc.'
              : 'Bấm nút "+ Thêm đồ" bên dưới để chọn từ danh mục hoặc khai báo món mới.'
          }</p>
          ${allCabBatches.length ? '' : `<button class="btn btn-primary" type="button" id="btnEmptyAdd">+ Thêm món đầu tiên</button>`}
        </div>
      `;

    els.mainContent.innerHTML = `
      <div class="toolbar">
        <div class="search-toolbar-row">
          <div class="search-box">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
            <input class="search-input" id="cabSearchInput" type="search" placeholder="Tìm trong ${U.escapeHtml(cab.name)}..." value="${U.escapeHtml(state.cabinetSearch)}">
          </div>
          <button class="ocr-quick-btn" type="button" id="btnCabOcr">🔎 Đọc HSD</button>
        </div>
        <div class="filter-row">
          <button class="chip-btn ${state.cabinetFilter === 'all' ? 'active' : ''}" data-cfilter="all" type="button">Tất cả (${allCabBatches.length})</button>
          <button class="chip-btn ${state.cabinetFilter === 'soon' ? 'active' : ''}" data-cfilter="soon" type="button">Cận date (${st.soon})</button>
          <button class="chip-btn ${state.cabinetFilter === 'expired' ? 'active' : ''}" data-cfilter="expired" type="button">Quá hạn (${st.expired})</button>
          <button class="chip-btn ${state.cabinetFilter === 'opened' ? 'active' : ''}" data-cfilter="opened" type="button">Đã mở nắp</button>
        </div>
      </div>

      <div class="item-list" id="cabinetBatchList">
        ${listHtml}
      </div>
    `;

    const searchInput = document.getElementById('cabSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.cabinetSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderCabinetDetailView(cabId);
        const newInput = document.getElementById('cabSearchInput');
        if (newInput) {
          newInput.focus();
          newInput.setSelectionRange(pos, pos);
        }
      });
    }

    els.mainContent.querySelectorAll('[data-cfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.cabinetFilter = btn.dataset.cfilter;
        renderCabinetDetailView(cabId);
      });
    });

    const btnEmptyAdd = document.getElementById('btnEmptyAdd');
    if (btnEmptyAdd) {
      btnEmptyAdd.addEventListener('click', () => openPickCatalogModal(cabId));
    }

    const btnCabOcr = document.getElementById('btnCabOcr');
    if (btnCabOcr) {
      btnCabOcr.addEventListener('click', () => openOcrScanModal(cabId));
    }

    bindBatchCardActions(els.mainContent);
  }

  function renderBatchCard(row, opts = {}) {
    const { batch, catalog, exp } = row;
    const cab = getCabinetById(batch.cabinetId);
    const thumb = catalog.imageData
      ? `<img src="${U.escapeHtml(catalog.imageData)}" alt="${U.escapeHtml(catalog.name)}" loading="lazy">`
      : U.escapeHtml(catalog.emoji || getCategoryMeta(catalog.category).emoji);

    const statusClass =
      exp.status === 'expired' ? 'status-expired' : exp.status === 'soon' ? 'status-soon' : '';

    const tags = [];
    if (opts.showCabinetTag && cab) {
      tags.push(`<span class="tag sky">${U.escapeHtml(cab.icon)} ${U.escapeHtml(cab.name)}</span>`);
    }
    if (catalog.subCategory) {
      tags.push(`<span class="tag sub">${U.escapeHtml(catalog.subCategory)}</span>`);
    }
    if (exp.hsdDate) {
      const hsdClass = exp.status === 'expired' && exp.source === 'hsd' ? 'expired' : exp.status === 'soon' && exp.source === 'hsd' ? 'soon' : 'ok';
      tags.push(`<span class="tag ${hsdClass}">HSD: ${U.formatDateVN(exp.hsdDate)}</span>`);
    } else if (!catalog.trackOpenDate) {
      tags.push(`<span class="tag neutral">Không đặt HSD</span>`);
    }

    if (exp.effectiveDays !== null) {
      const cdClass = exp.status === 'expired' ? 'expired' : exp.status === 'soon' ? 'soon' : 'ok';
      tags.push(`<span class="tag ${cdClass}">${exp.source === 'pao' ? 'Mở nắp: ' : ''}${U.escapeHtml(exp.label)}</span>`);
    }

    if (catalog.trackOpenDate) {
      if (batch.openedDate) {
        const paoMonths = Number(batch.paoMonths || catalog.paoMonths || 0);
        tags.push(
          `<span class="tag pink">Mở: ${U.formatDateVN(batch.openedDate)}${paoMonths ? ` (${paoMonths}T)` : ''}</span>`
        );
      } else {
        tags.push(`<span class="tag neutral">Chưa mở nắp</span>`);
      }
    }

    const fefoHtml = opts.isDup
      ? `<div class="fefo-note">${
          opts.isFirstToUse
            ? `⚡ <strong>Ưu tiên dùng trước!</strong> Đang có ${opts.siblingCount} lô cùng món với HSD khác nhau.`
            : `ℹ️ Món này có lô khác cận date hơn — nhớ dùng lô đó trước nhé.`
        }</div>`
      : '';

    const openBtnHtml =
      catalog.trackOpenDate && !batch.openedDate
        ? `<button class="btn btn-xs btn-pink" type="button" data-open-today="${U.escapeHtml(batch.id)}">Đã mở</button>`
        : '';

    const priceText = batch.price > 0 ? U.formatVND(batch.price) : '';

    return `
      <article class="item-card ${statusClass}">
        <div class="item-main">
          <div class="item-thumb">${thumb}</div>
          <div class="item-info">
            <div class="item-name-row">
              <h3 class="item-name">${U.escapeHtml(catalog.name)}</h3>
              ${priceText ? `<span class="item-price">${priceText}</span>` : ''}
            </div>
            <div class="item-tags">${tags.join('')}</div>
            ${batch.note ? `<div class="form-hint" style="margin-top:5px">${U.escapeHtml(batch.note)}</div>` : ''}
          </div>
        </div>
        ${fefoHtml}
        <div class="item-footer">
          <div class="qty-control">
            <button class="qty-btn minus" type="button" data-qty-delta="-1" data-batch-id="${U.escapeHtml(batch.id)}" aria-label="Giảm 1">−</button>
            <span class="qty-val">${U.formatQty(batch.qty)} ${U.escapeHtml(catalog.unit || 'món')}</span>
            <button class="qty-btn" type="button" data-qty-delta="1" data-batch-id="${U.escapeHtml(batch.id)}" aria-label="Tăng 1">+</button>
          </div>
          <div class="item-actions">
            ${openBtnHtml}
            <button class="btn btn-xs btn-sky" type="button" data-edit-batch="${U.escapeHtml(batch.id)}">Sửa</button>
          </div>
        </div>
      </article>
    `;
  }

  function bindBatchCardActions(root) {
    root.querySelectorAll('[data-qty-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adjustBatchQty(btn.dataset.batchId, Number(btn.dataset.qtyDelta));
      });
    });

    root.querySelectorAll('[data-open-today]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const batch = state.batches.find((b) => b.id === btn.dataset.openToday);
        if (!batch) return;
        const cat = getCatalogById(batch.catalogId);
        batch.openedDate = U.todayStr();
        if (!batch.paoMonths && cat && cat.paoMonths) {
          batch.paoMonths = cat.paoMonths;
        }
        batch.updatedAt = new Date().toISOString();
        addHistory({
          type: 'open',
          itemName: cat ? cat.name : 'Món đồ',
          cabinetName: (getCabinetById(batch.cabinetId) || {}).name || '',
          detail: 'Đánh dấu đã mở nắp hôm nay'
        });
        persist(true);
        showToast('Đã ghi nhận ngày mở nắp hôm nay!', 'ok');
        render();
      });
    });

    root.querySelectorAll('[data-edit-batch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const batch = state.batches.find((b) => b.id === btn.dataset.editBatch);
        if (!batch) return;
        openBatchFormModal({ batch, catalogId: batch.catalogId, cabinetId: batch.cabinetId });
      });
    });
  }

  function adjustBatchQty(batchId, delta) {
    const idx = state.batches.findIndex((b) => b.id === batchId);
    if (idx === -1) return;
    const batch = state.batches[idx];
    const cat = getCatalogById(batch.catalogId);
    const cab = getCabinetById(batch.cabinetId);
    const nextQty = Number(batch.qty) + delta;

    if (nextQty <= 0) {
      // Remove batch when used up, allow Undo via toast
      const backup = Object.assign({}, batch);
      state.batches.splice(idx, 1);
      state.undoBatch = backup;
      addHistory({
        type: 'used_up',
        itemName: cat ? cat.name : 'Món đồ',
        cabinetName: cab ? cab.name : '',
        detail: `Dùng hết (tổng còn lại trước đó: ${U.formatQty(backup.qty)} ${(cat && cat.unit) || 'món'})`
      });
      persist(true);
      showToast(
        `Đã dùng hết "${cat ? cat.name : 'món đồ'}" — đã cất khỏi tủ.`,
        'ok',
        {
          label: 'Hoàn tác',
          onClick: () => {
            if (!state.undoBatch) return;
            state.batches.push(state.undoBatch);
            state.undoBatch = null;
            persist(true);
            render();
          }
        }
      );
      render();
      return;
    }

    batch.qty = nextQty;
    batch.updatedAt = new Date().toISOString();
    persist(true);
    render();
  }

  /* -------------------------------------------------------------------------- */
  /* View: Alerts & FEFO                                                        */
  /* -------------------------------------------------------------------------- */
  function renderAlertsView() {
    const all = getAllAlerts();
    const visible = all.filter((row) => {
      if (state.settings.hideLockedInAlerts && isCabinetLocked(row.cabinet)) {
        return false;
      }
      return true;
    });
    const hiddenLockedCount = all.length - visible.length;

    const expiredList = visible.filter((r) => r.exp.status === 'expired');
    const soonList = visible.filter((r) => r.exp.status === 'soon');
    const dupList = visible.filter((r) => r.isDup);

    let showing = visible;
    if (state.alertFilter === 'expired') showing = expiredList;
    else if (state.alertFilter === 'soon') showing = soonList;
    else if (state.alertFilter === 'dup') showing = dupList;

    // Earliest per catalog for FEFO tag
    const earliestBatchId = {};
    state.batches
      .filter((b) => Number(b.qty) > 0)
      .forEach((b) => {
        const cat = getCatalogById(b.catalogId);
        const exp = U.getBatchExpiryInfo(b, cat, state.settings);
        const d = exp.effectiveDays === null ? 999999 : exp.effectiveDays;
        if (!earliestBatchId[b.catalogId] || d < earliestBatchId[b.catalogId].d) {
          earliestBatchId[b.catalogId] = { id: b.id, d };
        }
      });

    const siblingCounts = {};
    state.batches.forEach((b) => {
      if (Number(b.qty) <= 0) return;
      siblingCounts[b.catalogId] = (siblingCounts[b.catalogId] || 0) + 1;
    });

    const listHtml = showing.length
      ? showing
          .map((row) =>
            renderBatchCard(row, {
              showCabinetTag: true,
              isDup: row.isDup,
              siblingCount: siblingCounts[row.catalog.id] || 1,
              isFirstToUse: earliestBatchId[row.catalog.id] && earliestBatchId[row.catalog.id].id === row.batch.id
            })
          )
          .join('')
      : `
        <div class="empty-state">
          <div class="empty-emoji">🌸</div>
          <h3 class="empty-title">Mọi thứ đều ổn!</h3>
          <p class="empty-desc">Hiện không có món đồ nào cần cảnh báo theo bộ lọc này.</p>
        </div>
      `;

    els.mainContent.innerHTML = `
      ${
        hiddenLockedCount > 0
          ? `<div class="callout pink">🔒 Có <strong>${hiddenLockedCount}</strong> mục cảnh báo đang nằm trong tủ khóa. Mở khóa tủ ở tab <strong>Tủ</strong> (hoặc tắt ẩn trong <strong>Cấu hình</strong>) để xem.</div>`
          : ''
      }
      <div class="toolbar">
        <div class="filter-row">
          <button class="chip-btn ${state.alertFilter === 'all' ? 'active' : ''}" data-afilter="all" type="button">Tất cả (${visible.length})</button>
          <button class="chip-btn ${state.alertFilter === 'expired' ? 'active' : ''}" data-afilter="expired" type="button">Quá hạn (${expiredList.length})</button>
          <button class="chip-btn ${state.alertFilter === 'soon' ? 'active' : ''}" data-afilter="soon" type="button">Cận date (${soonList.length})</button>
          <button class="chip-btn ${state.alertFilter === 'dup' ? 'active' : ''}" data-afilter="dup" type="button">Trùng nhiều HSD (${dupList.length})</button>
        </div>
      </div>
      <div class="item-list">
        ${listHtml}
      </div>
    `;

    els.mainContent.querySelectorAll('[data-afilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.alertFilter = btn.dataset.afilter;
        renderAlertsView();
      });
    });

    bindBatchCardActions(els.mainContent);
  }

  /* -------------------------------------------------------------------------- */
  /* View: Catalog                                                              */
  /* -------------------------------------------------------------------------- */
  function renderCatalogView() {
    const q = U.normalizeText(state.catalogSearch);
    const filtered = state.catalog
      .filter((item) => {
        if (state.catalogFilter !== 'all' && item.category !== state.catalogFilter) return false;
        if (
          q &&
          !U.normalizeText(item.name).includes(q) &&
          !U.normalizeText(item.subCategory || '').includes(q) &&
          !U.normalizeText(item.note).includes(q)
        ) return false;
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    const stockQtyMap = {};
    state.batches.forEach((b) => {
      if (Number(b.qty) <= 0) return;
      stockQtyMap[b.catalogId] = (stockQtyMap[b.catalogId] || 0) + Number(b.qty);
    });

    const catChips = [
      `<button class="chip-btn ${state.catalogFilter === 'all' ? 'active' : ''}" data-catf="all" type="button">Tất cả (${state.catalog.length})</button>`
    ]
      .concat(
        D.DEFAULT_CATEGORIES.map(
          (c) =>
            `<button class="chip-btn ${state.catalogFilter === c.id ? 'active' : ''}" data-catf="${c.id}" type="button">${c.emoji} ${U.escapeHtml(c.label)}</button>`
        )
      )
      .join('');

    const listHtml = filtered.length
      ? filtered
          .map((item) => {
            const meta = getCategoryMeta(item.category);
            const cab = getCabinetById(item.defaultCabinetId);
            const totalQty = stockQtyMap[item.id] || 0;
            const thumb = item.imageData
              ? `<img src="${U.escapeHtml(item.imageData)}" alt="${U.escapeHtml(item.name)}" loading="lazy">`
              : U.escapeHtml(item.emoji || meta.emoji);
            return `
              <article class="item-card">
                <div class="item-main">
                  <div class="item-thumb">${thumb}</div>
                  <div class="item-info">
                    <div class="item-name-row">
                      <h3 class="item-name">${U.escapeHtml(item.name)}</h3>
                      ${item.defaultPrice ? `<span class="item-price">${U.formatVND(item.defaultPrice)}</span>` : ''}
                    </div>
                    <div class="item-tags">
                      <span class="tag sky">${meta.emoji} ${U.escapeHtml(meta.label)}</span>
                      ${item.subCategory ? `<span class="tag sub">${U.escapeHtml(item.subCategory)}</span>` : ''}
                      ${cab ? `<span class="tag neutral">${U.escapeHtml(cab.icon)} ${U.escapeHtml(cab.name)}</span>` : ''}
                      ${item.trackOpenDate ? `<span class="tag pink">Theo dõi ngày mở${item.paoMonths ? ` (${item.paoMonths}T)` : ''}</span>` : ''}
                      <span class="tag ${totalQty > 0 ? 'ok' : 'neutral'}">Tồn: ${U.formatQty(totalQty)} ${U.escapeHtml(item.unit || 'món')}</span>
                    </div>
                  </div>
                </div>
                <div class="item-footer">
                  <button class="btn btn-sm btn-primary" type="button" data-stock-in="${U.escapeHtml(item.id)}">+ Nhập vào tủ</button>
                  <div class="item-actions">
                    <button class="btn btn-xs btn-sky" type="button" data-edit-cat="${U.escapeHtml(item.id)}">Sửa</button>
                  </div>
                </div>
              </article>
            `;
          })
          .join('')
      : `
        <div class="empty-state">
          <div class="empty-emoji">🗂️</div>
          <h3 class="empty-title">${state.catalog.length ? 'Không thấy món nào khớp' : 'Danh mục đang trống'}</h3>
          <p class="empty-desc">Khai báo món đồ 1 lần để lần sau mua thêm chỉ cần chọn nhanh trong danh sách!</p>
          <button class="btn btn-primary" type="button" id="btnEmptyCatAdd">+ Khai báo món mới</button>
        </div>
      `;

    els.mainContent.innerHTML = `
      <div class="toolbar">
        <div class="search-toolbar-row">
          <div class="search-box">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
            <input class="search-input" id="catSearchInput" type="search" placeholder="Tìm món trong danh mục..." value="${U.escapeHtml(state.catalogSearch)}">
          </div>
          <button class="ocr-quick-btn" type="button" id="btnCatOcr">🔎 Đọc HSD</button>
        </div>
        <div class="filter-row">${catChips}</div>
      </div>
      <div class="item-list">${listHtml}</div>
    `;

    const searchInput = document.getElementById('catSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        state.catalogSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderCatalogView();
        const ni = document.getElementById('catSearchInput');
        if (ni) {
          ni.focus();
          ni.setSelectionRange(pos, pos);
        }
      });
    }

    els.mainContent.querySelectorAll('[data-catf]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.catalogFilter = btn.dataset.catf;
        renderCatalogView();
      });
    });

    els.mainContent.querySelectorAll('[data-stock-in]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = getCatalogById(btn.dataset.stockIn);
        if (!item) return;
        openBatchFormModal({ catalogId: item.id, cabinetId: item.defaultCabinetId || (state.cabinets[0] && state.cabinets[0].id) });
      });
    });

    els.mainContent.querySelectorAll('[data-edit-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = getCatalogById(btn.dataset.editCat);
        if (item) openCatalogFormModal(item);
      });
    });

    const emptyAdd = document.getElementById('btnEmptyCatAdd');
    if (emptyAdd) {
      emptyAdd.addEventListener('click', () => openCatalogFormModal(null));
    }

    const btnCatOcr = document.getElementById('btnCatOcr');
    if (btnCatOcr) {
      btnCatOcr.addEventListener('click', () => openOcrScanModal(null));
    }
  }

  /* -------------------------------------------------------------------------- */
  /* View: Settings (Tab Cấu hình — extensible!)                                */
  /* -------------------------------------------------------------------------- */
  function renderSettingsView() {
    const cabRows = state.cabinets
      .map((cab, idx) => {
        const hasPin = cab.lockEnabled && U.isValidPin(cab.pin);
        const desc = [
          hasPin ? 'Khóa 3 số: đã bật' : 'Không khóa',
          cab.trackExpiry === false ? 'HSD tùy chọn' : 'Theo dõi HSD'
        ].join(' • ');
        return `
          <div class="settings-item">
            <div class="settings-item-left">
              <div class="settings-icon">${U.escapeHtml(cab.icon || '📦')}</div>
              <div class="settings-text">
                <div class="settings-name">${U.escapeHtml(cab.name)}</div>
                <div class="settings-desc">${desc}</div>
              </div>
            </div>
            <div class="settings-actions">
              <button class="mini-btn" type="button" data-cab-move="up" data-cab-idx="${idx}" title="Lên" ${idx === 0 ? 'disabled' : ''}>↑</button>
              <button class="mini-btn" type="button" data-cab-move="down" data-cab-idx="${idx}" title="Xuống" ${idx === state.cabinets.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="mini-btn" type="button" data-cab-edit="${U.escapeHtml(cab.id)}" title="Sửa">✎</button>
            </div>
          </div>
        `;
      })
      .join('');

    const thresholdRows = D.DEFAULT_CATEGORIES.map((c) => {
      const val = (state.settings.categoryWarnDays && state.settings.categoryWarnDays[c.id]) || c.defaultWarnDays;
      return `
        <div class="threshold-label">${c.emoji} ${U.escapeHtml(c.label)}</div>
        <input class="form-control" style="height:36px;text-align:center" type="number" min="1" max="365" data-warn-cat="${c.id}" value="${val}">
      `;
    }).join('');

    const lastBackupText = state.settings.lastBackupAt
      ? U.formatDateTimeVN(state.settings.lastBackupAt)
      : 'Chưa từng sao lưu';
    const lastSyncText = state.settings.lastSyncAt
      ? U.formatDateTimeVN(state.settings.lastSyncAt)
      : 'Chưa đồng bộ';

    els.mainContent.innerHTML = `
      <!-- 1. Manage Cabinets -->
      <section class="panel">
        <div class="panel-title">
          <span>🗄️ Danh sách Tủ & Khóa 3 số</span>
          <button class="btn btn-xs btn-primary" type="button" id="btnAddCabSetting">+ Thêm tủ</button>
        </div>
        <p class="panel-sub">Tự do thêm tủ mới, đổi icon nhiều emoji (như 🥬 🍎 🥛) và bật/tắt mã khóa 3 chữ số cho từng tủ.</p>
        <div class="settings-list">${cabRows}</div>
      </section>

      <!-- 2. Alert Thresholds & Privacy -->
      <section class="panel">
        <div class="panel-title"><span>⏰ Ngưỡng cảnh báo cận date (ngày)</span></div>
        <div class="threshold-grid">${thresholdRows}</div>
        <div style="margin-top:12px" class="switch-row">
          <div>
            <div style="font-size:0.85rem;font-weight:700">Ẩn đồ của tủ đang khóa ở tab Cảnh báo</div>
            <div style="font-size:0.72rem;color:var(--ink-500)">Tránh người khác thấy tên món khi chưa mở khóa tủ</div>
          </div>
          <input type="checkbox" id="chkHideLocked" ${state.settings.hideLockedInAlerts ? 'checked' : ''}>
        </div>
      </section>

      <!-- 2b. Submenu Tags -->
      <section class="panel">
        <div class="panel-title"><span>🏷️ Nhóm con (Submenu)</span></div>
        <p class="panel-sub">Giúp phân loại chi tiết hơn (VD: <em>Đồ ăn nhanh</em> trong Tủ bếp) và tự động gợi ý khi đọc chữ bao bì/HSD.</p>
        <div class="submenu-chips" style="margin-bottom:10px">
          ${(state.settings.subCategories || []).map((sc, i) => `
            <span class="submenu-chip">${U.escapeHtml(sc)}<button type="button" data-del-sub="${i}" aria-label="Xóa ${U.escapeHtml(sc)}">×</button></span>
          `).join('')}
        </div>
        <div style="display:flex;gap:8px">
          <input class="form-control" id="inpNewSubCat" style="height:38px" type="text" placeholder="Thêm nhóm con mới (VD: Đồ ăn vặt)...">
          <button class="btn btn-sky btn-sm" style="height:38px" type="button" id="btnAddSubCat">+ Thêm</button>
        </div>
      </section>

      <!-- 3. Local Backup -->
      <section class="panel">
        <div class="panel-title"><span>💾 Sao lưu trên thiết bị & Drive</span></div>
        <p class="panel-sub">
          Sao lưu gần nhất: <strong>${lastBackupText}</strong><br>
          Thay đổi chưa sao lưu: <strong>${state.settings.dirtyCount || 0}</strong>
        </p>
        <div class="switch-row" style="margin-bottom:10px">
          <div>
            <div style="font-size:0.85rem;font-weight:700">Nhắc sao lưu cuối ngày</div>
            <div style="font-size:0.72rem;color:var(--ink-500)">Hiện thanh nhắc nhẹ khi có dữ liệu mới chưa lưu file</div>
          </div>
          <input type="checkbox" id="chkRemindBackup" ${state.settings.remindBackupDaily ? 'checked' : ''}>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary btn-sm" type="button" id="btnExportBackup">📤 Chia sẻ / Lưu Drive</button>
          <button class="btn btn-sky btn-sm" type="button" id="btnImportBackup">📥 Khôi phục JSON</button>
        </div>
      </section>

      <!-- 4. Google Sheets + GAS Auto Backup -->
      <section class="panel">
        <div class="panel-title"><span>☁️ Đồng bộ Google Sheets & Auto Backup Drive</span></div>
        <p class="panel-sub">
          Đồng bộ gần nhất: <strong>${lastSyncText}</strong><br>
          Gắn file <code>gas/Code.gs</code> để đồng bộ giữa Vivo 1906 ↔ V2507 và tự động chụp bản backup lên Google Drive mỗi tối (kể cả khi tắt máy!).
        </p>
        <div class="form-group">
          <label class="form-label" for="inpGasUrl">URL Google Apps Script Web App</label>
          <input class="form-control" id="inpGasUrl" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="${U.escapeHtml(state.settings.gasUrl || '')}">
        </div>
        <div class="form-group">
          <label class="form-label" for="inpGasToken">Mã bảo vệ gia đình (tùy chọn)</label>
          <input class="form-control" id="inpGasToken" type="password" placeholder="Khớp với SECRET_TOKEN trong Code.gs" value="${U.escapeHtml(state.settings.gasToken || '')}">
        </div>
        <div class="switch-row" style="margin-bottom:10px">
          <div>
            <div style="font-size:0.85rem;font-weight:700">Tự đồng bộ ngầm khi sửa dữ liệu</div>
            <div style="font-size:0.72rem;color:var(--ink-500)">Vẫn lưu IndexedDB trước nên dùng mượt cả khi mất mạng</div>
          </div>
          <input type="checkbox" id="chkAutoSync" ${state.settings.autoSyncGas ? 'checked' : ''}>
        </div>
        <div class="btn-row" style="margin-bottom:8px">
          <button class="btn btn-sky btn-sm" type="button" id="btnGasSaveTest">Lưu & Kiểm tra</button>
          <button class="btn btn-pink btn-sm" type="button" id="btnGasBackupNow">Backup Drive ngay</button>
        </div>
        <div class="btn-row" style="margin-bottom:10px">
          <button class="btn btn-outline btn-sm" type="button" id="btnGasPush">⬆ Đẩy lên Sheets</button>
          <button class="btn btn-outline btn-sm" type="button" id="btnGasPull">⬇ Kéo từ Sheets</button>
        </div>
        <div class="code-note">
          <strong>Cách gắn nhanh (5 phút):</strong>
          <ol>
            <li>Tạo 1 file Google Sheets mới → <em>Tiện ích mở rộng → Apps Script</em>.</li>
            <li>Dán toàn bộ nội dung file <code>gas/Code.gs</code> vào và Lưu.</li>
            <li><em>(Tùy chọn OCR chụp ảnh)</em> Ở cột trái Apps Script bấm <strong>Dịch vụ (+)</strong> → thêm <strong>Drive API</strong> để bật đọc chữ bao bì miễn phí.</li>
            <li>Bấm <em>Triển khai → Tùy chọn triển khai mới → Ứng dụng web</em> (Quyền truy cập: <strong>Bất kỳ ai</strong>) rồi copy URL dán vào ô trên.</li>
            <li>Chạy hàm <code>setupDailyBackupTrigger</code> 1 lần để Google tự backup lên Drive lúc 23:00 mỗi tối.</li>
          </ol>
        </div>
      </section>

      <!-- 5. Utilities -->
      <section class="panel">
        <div class="panel-title"><span>🧰 Tiện ích dữ liệu</span></div>
        <div class="btn-row" style="margin-bottom:8px">
          <button class="btn btn-sky btn-sm" type="button" id="btnViewHistory">📜 Lịch sử (${state.history.length})</button>
          <button class="btn btn-pink btn-sm" type="button" id="btnSeedDemo">✨ Nạp dữ liệu mẫu</button>
        </div>
        <button class="btn btn-outline btn-sm btn-block" style="margin-bottom:8px" type="button" id="btnShowInstallGuide">📲 Hướng dẫn cài thành app</button>
        <button class="btn btn-outline btn-sm btn-block" style="color:var(--danger-text);border-color:rgba(227,73,114,0.35)" type="button" id="btnResetAll">🗑️ Xóa toàn bộ dữ liệu trên máy</button>
      </section>
    `;

    // Bind settings events
    document.getElementById('btnAddCabSetting').addEventListener('click', () => openCabinetFormModal(null));

    els.mainContent.querySelectorAll('[data-cab-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cab = getCabinetById(btn.dataset.cabEdit);
        if (cab) openCabinetFormModal(cab);
      });
    });

    els.mainContent.querySelectorAll('[data-cab-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cabIdx);
        const dir = btn.dataset.cabMove === 'up' ? -1 : 1;
        const target = idx + dir;
        if (target < 0 || target >= state.cabinets.length) return;
        const tmp = state.cabinets[idx];
        state.cabinets[idx] = state.cabinets[target];
        state.cabinets[target] = tmp;
        state.cabinets.forEach((c, i) => {
          c.order = i + 1;
        });
        persist(true);
        renderSettingsView();
      });
    });

    els.mainContent.querySelectorAll('[data-warn-cat]').forEach((input) => {
      input.addEventListener('change', () => {
        const val = Math.max(1, Math.min(365, Number(input.value) || 30));
        input.value = val;
        state.settings.categoryWarnDays[input.dataset.warnCat] = val;
        persist(true);
        showToast('Đã cập nhật ngưỡng cảnh báo.', 'ok');
      });
    });

    document.getElementById('chkHideLocked').addEventListener('change', (e) => {
      state.settings.hideLockedInAlerts = e.target.checked;
      persist(false);
    });

    els.mainContent.querySelectorAll('[data-del-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.delSub);
        state.settings.subCategories.splice(idx, 1);
        persist(true);
        renderSettingsView();
      });
    });

    document.getElementById('btnAddSubCat').addEventListener('click', () => {
      const inp = document.getElementById('inpNewSubCat');
      const val = inp.value.trim();
      if (!val) return;
      if (!Array.isArray(state.settings.subCategories)) state.settings.subCategories = [];
      if (!state.settings.subCategories.some((s) => U.normalizeText(s) === U.normalizeText(val))) {
        state.settings.subCategories.push(val);
        persist(true);
        showToast(`Đã thêm nhóm con "${val}"!`, 'ok');
        renderSettingsView();
      } else {
        showToast('Nhóm con này đã có sẵn.', 'warn');
      }
    });

    document.getElementById('chkRemindBackup').addEventListener('change', (e) => {
      state.settings.remindBackupDaily = e.target.checked;
      persist(false);
    });

    document.getElementById('btnExportBackup').addEventListener('click', shareOrDownloadBackup);
    document.getElementById('btnImportBackup').addEventListener('click', () => {
      els.importJsonInput.value = '';
      els.importJsonInput.click();
    });

    const saveGasFields = () => {
      state.settings.gasUrl = document.getElementById('inpGasUrl').value.trim();
      state.settings.gasToken = document.getElementById('inpGasToken').value.trim();
      state.settings.autoSyncGas = document.getElementById('chkAutoSync').checked;
    };

    document.getElementById('chkAutoSync').addEventListener('change', () => {
      saveGasFields();
      persist(false);
    });

    document.getElementById('btnGasSaveTest').addEventListener('click', async () => {
      saveGasFields();
      await persist(false);
      if (!state.settings.gasUrl) {
        showToast('Đã xóa URL GAS (chuyển về chế độ Local).', 'ok');
        return;
      }
      try {
        await GasAPI.ping(state.settings.gasUrl, state.settings.gasToken);
        state.syncStatus = state.settings.dirtyCount ? 'dirty' : 'synced';
        updateSyncIndicator();
        showToast('Kết nối Google Apps Script thành công!', 'ok');
      } catch (err) {
        state.syncStatus = 'error';
        updateSyncIndicator();
        showToast(err.message, 'error');
      }
    });

    document.getElementById('btnGasPush').addEventListener('click', async () => {
      saveGasFields();
      await persist(false);
      syncPushToGas(false);
    });

    document.getElementById('btnGasPull').addEventListener('click', async () => {
      saveGasFields();
      await persist(false);
      if (confirm('Kéo dữ liệu từ Google Sheets sẽ thay thế dữ liệu hiện tại trên thiết bị này. Tiếp tục?')) {
        syncPullFromGas();
      }
    });

    document.getElementById('btnGasBackupNow').addEventListener('click', async () => {
      saveGasFields();
      await persist(false);
      try {
        const res = await GasAPI.triggerDriveBackup(state.settings.gasUrl, state.settings.gasToken);
        state.settings.lastBackupAt = new Date().toISOString();
        await LocalDB.saveAll(state);
        showToast(`Đã tạo backup Drive: ${res.fileName || 'OK'}`, 'ok');
        renderSettingsView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('btnViewHistory').addEventListener('click', openHistoryModal);
    document.getElementById('btnShowInstallGuide').addEventListener('click', () => openInstallGuideModal(false));

    document.getElementById('btnSeedDemo').addEventListener('click', () => {
      const sample = D.createSampleData();
      let addedCat = 0;
      let addedBat = 0;
      sample.catalog.forEach((sc) => {
        if (!state.catalog.some((c) => c.id === sc.id)) {
          state.catalog.push(sc);
          addedCat++;
        }
      });
      sample.batches.forEach((sb) => {
        if (!state.batches.some((b) => b.id === sb.id)) {
          state.batches.push(sb);
          addedBat++;
        }
      });
      if (addedCat === 0 && addedBat === 0) {
        showToast('Dữ liệu mẫu đã có sẵn rồi!', 'warn');
        return;
      }
      persist(true);
      showToast(`Đã nạp ${addedBat} lô mẫu (gồm ví dụ trùng HSD & ngày mở nắp)!`, 'ok');
      render();
    });

    document.getElementById('btnResetAll').addEventListener('click', async () => {
      if (!confirm('Bạn có chắc muốn xóa toàn bộ dữ liệu trên thiết bị này? (Nên sao lưu JSON trước!)')) return;
      if (!confirm('Xác nhận lần cuối: dữ liệu trên máy sẽ về mặc định 7 tủ trống.')) return;
      await LocalDB.clearAll();
      state.cabinets = D.DEFAULT_CABINETS.map((c) => Object.assign({}, c));
      state.catalog = [];
      state.batches = [];
      state.history = [];
      state.settings = D.createDefaultSettings();
      state.unlockedCabinetIds.clear();
      await LocalDB.saveAll(state);
      showToast('Đã đặt lại dữ liệu về mặc định.', 'ok');
      render();
    });
  }

  /* -------------------------------------------------------------------------- */
  /* Modals: PIN Keypad, Cabinet, Catalog, Batch, Pick Catalog, History         */
  /* -------------------------------------------------------------------------- */
  function openModal(title, bodyHtml) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = bodyHtml;
    els.modalBackdrop.classList.remove('hidden');
  }

  function closeModal() {
    els.modalBackdrop.classList.add('hidden');
    els.modalBody.innerHTML = '';
  }

  function openPinModal(cab, onSuccess) {
    let entered = '';
    openModal(
      `Khóa tủ: ${cab.name}`,
      `
        <div class="pin-wrap">
          <p class="pin-cabinet-label">Nhập mã 3 chữ số để mở <strong>${U.escapeHtml(cab.icon)} ${U.escapeHtml(cab.name)}</strong></p>
          <div class="pin-dots" id="pinDots">
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
            <span class="pin-dot"></span>
          </div>
          <div class="pin-error" id="pinError"></div>
          <div class="pin-pad">
            ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="pin-key" type="button" data-pin-key="${n}">${n}</button>`).join('')}
            <button class="pin-key muted" type="button" data-pin-clear="1">Xóa</button>
            <button class="pin-key" type="button" data-pin-key="0">0</button>
            <button class="pin-key muted" type="button" data-pin-back="1">⌫</button>
          </div>
        </div>
      `
    );

    const updateDots = () => {
      els.modalBody.querySelectorAll('.pin-dot').forEach((dot, i) => {
        dot.classList.toggle('filled', i < entered.length);
      });
    };

    const errEl = document.getElementById('pinError');

    els.modalBody.querySelectorAll('[data-pin-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (entered.length >= 3) return;
        entered += btn.dataset.pinKey;
        errEl.textContent = '';
        updateDots();
        if (entered.length === 3) {
          setTimeout(() => {
            if (entered === String(cab.pin)) {
              closeModal();
              onSuccess();
            } else {
              errEl.textContent = 'Sai mã khóa! Thử lại nhé.';
              entered = '';
              updateDots();
            }
          }, 120);
        }
      });
    });

    els.modalBody.querySelector('[data-pin-clear]').addEventListener('click', () => {
      entered = '';
      errEl.textContent = '';
      updateDots();
    });

    els.modalBody.querySelector('[data-pin-back]').addEventListener('click', () => {
      entered = entered.slice(0, -1);
      errEl.textContent = '';
      updateDots();
    });
  }

  function openCabinetFormModal(existingCab) {
    const isEdit = !!existingCab;
    const cab = existingCab || {
      id: U.uid('cab'),
      name: '',
      icon: '📦',
      pin: '',
      lockEnabled: false,
      defaultCategory: 'other',
      trackExpiry: true,
      order: state.cabinets.length + 1
    };

    const catOptions = D.DEFAULT_CATEGORIES.map(
      (c) => `<option value="${c.id}" ${cab.defaultCategory === c.id ? 'selected' : ''}>${c.emoji} ${U.escapeHtml(c.label)}</option>`
    ).join('');

    const emojiBtns = D.CABINET_EMOJI_SUGGESTIONS.map(
      (em) => `<button type="button" class="emoji-pick" data-add-emoji="${em}">${em}</button>`
    ).join('');

    openModal(
      isEdit ? 'Sửa thông tin tủ' : 'Thêm tủ mới',
      `
        <form id="cabForm">
          <div class="form-group">
            <label class="form-label" for="cabName">Tên tủ *</label>
            <input class="form-control" id="cabName" type="text" required placeholder="VD: Tủ lạnh (ngăn mát)" value="${U.escapeHtml(cab.name)}">
          </div>
          <div class="form-group">
            <label class="form-label" for="cabIcon">Icon (có thể ghép nhiều emoji, cách nhau bởi dấu cách)</label>
            <input class="form-control" id="cabIcon" type="text" placeholder="VD: 🥬 🍎 🥛" value="${U.escapeHtml(cab.icon)}">
            <div class="emoji-palette">${emojiBtns}</div>
          </div>
          <div class="form-group">
            <label class="form-label" for="cabDefCat">Nhóm đồ mặc định</label>
            <select class="form-control" id="cabDefCat">${catOptions}</select>
          </div>
          <div class="switch-row" style="margin-bottom:10px">
            <div>
              <div style="font-size:0.85rem;font-weight:700">Bật khóa 3 chữ số</div>
              <div style="font-size:0.72rem;color:var(--ink-500)">Hỏi mã 3 số mỗi khi mở tủ từ màn hình chính</div>
            </div>
            <input type="checkbox" id="cabLockEnabled" ${cab.lockEnabled ? 'checked' : ''}>
          </div>
          <div class="form-group ${cab.lockEnabled ? '' : 'hidden'}" id="cabPinWrap">
            <label class="form-label" for="cabPin">Mã khóa (đúng 3 chữ số)</label>
            <input class="form-control" id="cabPin" type="text" inputmode="numeric" maxlength="3" pattern="\\d{3}" placeholder="VD: 246" value="${U.escapeHtml(cab.pin || '')}">
          </div>
          <div class="switch-row" style="margin-bottom:14px">
            <div>
              <div style="font-size:0.85rem;font-weight:700">Theo dõi hạn sử dụng mặc định</div>
              <div style="font-size:0.72rem;color:var(--ink-500)">Tắt với tủ hồ sơ / tài liệu nếu ít khi cần HSD</div>
            </div>
            <input type="checkbox" id="cabTrackExpiry" ${cab.trackExpiry !== false ? 'checked' : ''}>
          </div>
          <div class="btn-row">
            ${isEdit ? `<button class="btn btn-outline" style="color:var(--danger-text)" type="button" id="btnDeleteCab">Xóa tủ</button>` : ''}
            <button class="btn btn-primary" type="submit">${isEdit ? 'Lưu thay đổi' : 'Tạo tủ'}</button>
          </div>
        </form>
      `
    );

    const iconInput = document.getElementById('cabIcon');
    els.modalBody.querySelectorAll('[data-add-emoji]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = iconInput.value.trim();
        iconInput.value = cur ? `${cur} ${btn.dataset.addEmoji}` : btn.dataset.addEmoji;
      });
    });

    const lockChk = document.getElementById('cabLockEnabled');
    const pinWrap = document.getElementById('cabPinWrap');
    lockChk.addEventListener('change', () => {
      pinWrap.classList.toggle('hidden', !lockChk.checked);
    });

    if (isEdit) {
      document.getElementById('btnDeleteCab').addEventListener('click', () => {
        const count = state.batches.filter((b) => b.cabinetId === cab.id && Number(b.qty) > 0).length;
        if (count > 0) {
          showToast(`Tủ đang có ${count} lô đồ. Hãy chuyển hoặc dùng hết trước khi xóa!`, 'warn');
          return;
        }
        if (!confirm(`Xóa tủ "${cab.name}"?`)) return;
        state.cabinets = state.cabinets.filter((c) => c.id !== cab.id);
        state.cabinets.forEach((c, i) => (c.order = i + 1));
        persist(true);
        closeModal();
        showToast('Đã xóa tủ.', 'ok');
        render();
      });
    }

    document.getElementById('cabForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('cabName').value.trim();
      const icon = document.getElementById('cabIcon').value.trim() || '📦';
      const defaultCategory = document.getElementById('cabDefCat').value;
      const lockEnabled = lockChk.checked;
      const pin = document.getElementById('cabPin').value.trim();
      const trackExpiry = document.getElementById('cabTrackExpiry').checked;

      if (!name) return;
      if (lockEnabled && !U.isValidPin(pin)) {
        showToast('Mã khóa cần đúng 3 chữ số (000–999).', 'warn');
        return;
      }

      if (isEdit) {
        Object.assign(existingCab, { name, icon, defaultCategory, lockEnabled, pin: lockEnabled ? pin : '', trackExpiry });
        if (lockEnabled) state.unlockedCabinetIds.delete(existingCab.id);
      } else {
        state.cabinets.push({
          id: cab.id,
          name,
          icon,
          defaultCategory,
          lockEnabled,
          pin: lockEnabled ? pin : '',
          trackExpiry,
          order: state.cabinets.length + 1
        });
      }

      persist(true);
      closeModal();
      showToast(isEdit ? 'Đã cập nhật tủ!' : 'Đã thêm tủ mới!', 'ok');
      render();
    });
  }

  function openPickCatalogModal(cabinetId) {
    const cab = getCabinetById(cabinetId);
    const items = state.catalog.slice().sort((a, b) => a.name.localeCompare(b.name, 'vi'));

    openModal(
      `Thêm đồ vào ${cab ? cab.name : 'tủ'}`,
      `
        <div class="search-box" style="margin-bottom:10px">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
          <input class="search-input" id="pickSearch" type="search" placeholder="Tìm trong danh mục đã khai báo...">
        </div>
        <div class="pick-list" id="pickList"></div>
        <div class="btn-row">
          <button class="btn btn-sky" type="button" id="btnOcrFromPick">🔎 Đọc chữ / HSD</button>
          <button class="btn btn-primary" type="button" id="btnNewCatalogFromPick">+ Khai báo mới</button>
        </div>
      `
    );

    const listEl = document.getElementById('pickList');
    const renderPick = (query = '') => {
      const q = U.normalizeText(query);
      const filtered = items.filter((it) => !q || U.normalizeText(it.name).includes(q));
      if (!filtered.length) {
        listEl.innerHTML = `<div class="form-hint" style="text-align:center;padding:18px 8px">Chưa có món phù hợp. Bấm nút bên dưới để khai báo món mới nhé!</div>`;
        return;
      }
      listEl.innerHTML = filtered
        .map((it) => {
          const meta = getCategoryMeta(it.category);
          const thumb = it.imageData
            ? `<img src="${U.escapeHtml(it.imageData)}" alt="" style="width:100%;height:100%;object-fit:cover">`
            : U.escapeHtml(it.emoji || meta.emoji);
          return `
            <button class="pick-item" type="button" data-pick-cat="${U.escapeHtml(it.id)}">
              <div class="item-thumb" style="width:42px;height:42px;font-size:1.3rem">${thumb}</div>
              <div style="flex:1;min-width:0">
                <div style="font-size:0.9rem;font-weight:700;color:var(--ink-900)">${U.escapeHtml(it.name)}</div>
                <div style="font-size:0.74rem;color:var(--ink-500)">${meta.emoji} ${U.escapeHtml(meta.label)}${it.trackOpenDate ? ' • Theo dõi ngày mở' : ''}</div>
              </div>
              <span style="color:var(--sky-700);font-weight:800;font-size:0.84rem">Chọn →</span>
            </button>
          `;
        })
        .join('');

      listEl.querySelectorAll('[data-pick-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openBatchFormModal({ catalogId: btn.dataset.pickCat, cabinetId });
        });
      });
    };

    renderPick('');
    document.getElementById('pickSearch').addEventListener('input', (e) => renderPick(e.target.value));
    document.getElementById('btnOcrFromPick').addEventListener('click', () => openOcrScanModal(cabinetId));
    document.getElementById('btnNewCatalogFromPick').addEventListener('click', () => {
      openCatalogFormModal(null, { defaultCabinetId: cabinetId, afterCreateGoToBatch: true });
    });
  }

  function openCatalogFormModal(existingItem, opts = {}) {
    const isEdit = !!existingItem;
    const pre = opts.prefill || {};
    const defCab = getCabinetById(pre.cabinetId || opts.defaultCabinetId) || state.cabinets[0];
    const item = existingItem || {
      id: U.uid('cat'),
      name: pre.name || '',
      category: pre.category || (defCab && defCab.defaultCategory) || 'pantry',
      subCategory: pre.subCategory || '',
      defaultCabinetId: (defCab && defCab.id) || '',
      unit: 'món',
      defaultPrice: '',
      emoji: pre.emoji || getCategoryMeta(pre.category || (defCab && defCab.defaultCategory) || 'pantry').emoji,
      imageData: pre.imageData || '',
      trackOpenDate: typeof pre.trackOpenDate === 'boolean' ? pre.trackOpenDate : false,
      paoMonths: pre.paoMonths || 6,
      warnDays: '',
      note: ''
    };
    const catMeta = getCategoryMeta(item.category);
    if (!isEdit && typeof pre.trackOpenDate !== 'boolean' && catMeta.defaultTrackOpen) {
      item.trackOpenDate = true;
      item.paoMonths = catMeta.defaultPaoMonths || 6;
    }

    let currentImageData = item.imageData || '';

    const catOptions = D.DEFAULT_CATEGORIES.map(
      (c) => `<option value="${c.id}" ${item.category === c.id ? 'selected' : ''}>${c.emoji} ${U.escapeHtml(c.label)}</option>`
    ).join('');

    const cabOptions = state.cabinets
      .map(
        (c) => `<option value="${U.escapeHtml(c.id)}" ${item.defaultCabinetId === c.id ? 'selected' : ''}>${U.escapeHtml(c.icon)} ${U.escapeHtml(c.name)}</option>`
      )
      .join('');

    const emojiBtns = D.ITEM_EMOJI_SUGGESTIONS.map(
      (em) => `<button type="button" class="emoji-pick" data-item-emoji="${em}">${em}</button>`
    ).join('');

    openModal(
      isEdit ? 'Sửa món trong danh mục' : 'Khai báo món mới',
      `
        <form id="catForm">
          <div class="form-group">
            <label class="form-label" for="catName">Tên món đồ *</label>
            <input class="form-control" id="catName" type="text" required placeholder="VD: Kem chống nắng, Sữa tươi, Hợp đồng..." value="${U.escapeHtml(item.name)}">
          </div>

          <div class="form-group">
            <label class="form-label">Hình ảnh (tự nén nhẹ cho Vivo)</label>
            <div class="photo-picker">
              <div class="photo-preview" id="catPhotoPreview">
                ${currentImageData ? `<img src="${U.escapeHtml(currentImageData)}" alt="">` : U.escapeHtml(item.emoji || '✨')}
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;flex:1">
                <label class="btn btn-sm btn-sky" style="cursor:pointer">
                  📷 Chọn / Chụp ảnh
                  <input type="file" id="catImageInput" accept="image/*" class="hidden">
                </label>
                <button class="btn btn-xs btn-outline ${currentImageData ? '' : 'hidden'}" type="button" id="btnRemovePhoto">Bỏ ảnh</button>
              </div>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="catEmoji">Hoặc chọn emoji đại diện</label>
            <input class="form-control" id="catEmoji" type="text" value="${U.escapeHtml(item.emoji || '')}">
            <div class="emoji-palette">${emojiBtns}</div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="catCategory">Nhóm hàng</label>
              <select class="form-control" id="catCategory">${catOptions}</select>
            </div>
            <div class="form-group">
              <label class="form-label" for="catCabinet">Tủ mặc định</label>
              <select class="form-control" id="catCabinet">${cabOptions}</select>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="catSubCategory">Nhóm con / Submenu (VD: Đồ ăn nhanh)</label>
            <input class="form-control" id="catSubCategory" list="subCatList" type="text" placeholder="Chọn hoặc gõ nhóm con..." value="${U.escapeHtml(item.subCategory || '')}">
            <datalist id="subCatList">
              ${(state.settings.subCategories || []).map((sc) => `<option value="${U.escapeHtml(sc)}"></option>`).join('')}
            </datalist>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="catUnit">Đơn vị tính</label>
              <input class="form-control" id="catUnit" type="text" placeholder="hộp, chai, lọ, bộ..." value="${U.escapeHtml(item.unit || 'món')}">
            </div>
            <div class="form-group">
              <label class="form-label" for="catPrice">Đơn giá tham khảo (đ)</label>
              <input class="form-control" id="catPrice" type="number" min="0" inputmode="numeric" placeholder="0" value="${item.defaultPrice || ''}">
            </div>
          </div>

          <div class="switch-row" style="margin-bottom:10px">
            <div>
              <div style="font-size:0.85rem;font-weight:700">Theo dõi Ngày mở nắp</div>
              <div style="font-size:0.72rem;color:var(--ink-500)">Bật cho mỹ phẩm, thuốc nhỏ mắt, thực phẩm cần dùng sau mở</div>
            </div>
            <input type="checkbox" id="catTrackOpen" ${item.trackOpenDate ? 'checked' : ''}>
          </div>

          <div class="form-row ${item.trackOpenDate ? '' : 'hidden'}" id="catPaoWrap">
            <div class="form-group">
              <label class="form-label" for="catPaoMonths">Hạn sau mở nắp (tháng)</label>
              <input class="form-control" id="catPaoMonths" type="number" min="1" max="60" value="${item.paoMonths || 6}">
            </div>
            <div class="form-group">
              <label class="form-label" for="catWarnDays">Cảnh báo trước (ngày)</label>
              <input class="form-control" id="catWarnDays" type="number" min="1" max="365" placeholder="Theo nhóm" value="${item.warnDays || ''}">
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="catNote">Ghi chú thêm</label>
            <textarea class="form-control" id="catNote" placeholder="Cách bảo quản, nơi mua...">${U.escapeHtml(item.note || '')}</textarea>
          </div>

          <div class="btn-row">
            ${isEdit ? `<button class="btn btn-outline" style="color:var(--danger-text)" type="button" id="btnDeleteCat">Xóa</button>` : ''}
            <button class="btn btn-primary" type="submit">${isEdit ? 'Lưu danh mục' : opts.afterCreateGoToBatch ? 'Lưu & Nhập vào tủ →' : 'Khai báo'}</button>
          </div>
        </form>
      `
    );

    const previewEl = document.getElementById('catPhotoPreview');
    const removeBtn = document.getElementById('btnRemovePhoto');
    const emojiInput = document.getElementById('catEmoji');
    const categorySel = document.getElementById('catCategory');
    const trackOpenChk = document.getElementById('catTrackOpen');
    const paoWrap = document.getElementById('catPaoWrap');

    const refreshPreview = () => {
      previewEl.innerHTML = currentImageData
        ? `<img src="${U.escapeHtml(currentImageData)}" alt="">`
        : U.escapeHtml(emojiInput.value.trim() || '✨');
      removeBtn.classList.toggle('hidden', !currentImageData);
    };

    document.getElementById('catImageInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        currentImageData = await U.compressImage(file, 480, 0.72);
        refreshPreview();
        showToast('Đã nén và đính kèm ảnh!', 'ok');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    removeBtn.addEventListener('click', () => {
      currentImageData = '';
      refreshPreview();
    });

    els.modalBody.querySelectorAll('[data-item-emoji]').forEach((btn) => {
      btn.addEventListener('click', () => {
        emojiInput.value = btn.dataset.itemEmoji;
        refreshPreview();
      });
    });

    categorySel.addEventListener('change', () => {
      const m = getCategoryMeta(categorySel.value);
      if (!isEdit) {
        emojiInput.value = m.emoji;
        if (m.defaultTrackOpen) {
          trackOpenChk.checked = true;
          document.getElementById('catPaoMonths').value = m.defaultPaoMonths || 6;
          paoWrap.classList.remove('hidden');
        }
        refreshPreview();
      }
    });

    trackOpenChk.addEventListener('change', () => {
      paoWrap.classList.toggle('hidden', !trackOpenChk.checked);
    });

    if (isEdit) {
      document.getElementById('btnDeleteCat').addEventListener('click', () => {
        const used = state.batches.filter((b) => b.catalogId === item.id && Number(b.qty) > 0).length;
        if (used > 0) {
          showToast(`Món này đang còn ${used} lô trong tủ. Hãy dùng hết trước khi xóa danh mục.`, 'warn');
          return;
        }
        if (!confirm(`Xóa "${item.name}" khỏi danh mục?`)) return;
        state.catalog = state.catalog.filter((c) => c.id !== item.id);
        persist(true);
        closeModal();
        showToast('Đã xóa khỏi danh mục.', 'ok');
        render();
      });
    }

    document.getElementById('catForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('catName').value.trim();
      if (!name) return;

      const subCategory = document.getElementById('catSubCategory').value.trim();
      if (subCategory && Array.isArray(state.settings.subCategories)) {
        if (!state.settings.subCategories.some((s) => U.normalizeText(s) === U.normalizeText(subCategory))) {
          state.settings.subCategories.push(subCategory);
        }
      }

      const updated = {
        id: item.id,
        name,
        category: categorySel.value,
        subCategory,
        defaultCabinetId: document.getElementById('catCabinet').value,
        unit: document.getElementById('catUnit').value.trim() || 'món',
        defaultPrice: Number(document.getElementById('catPrice').value) || 0,
        emoji: emojiInput.value.trim() || getCategoryMeta(categorySel.value).emoji,
        imageData: currentImageData,
        trackOpenDate: trackOpenChk.checked,
        paoMonths: trackOpenChk.checked ? Number(document.getElementById('catPaoMonths').value) || 6 : 0,
        warnDays: Number(document.getElementById('catWarnDays').value) || 0,
        note: document.getElementById('catNote').value.trim(),
        updatedAt: new Date().toISOString()
      };

      if (isEdit) {
        Object.assign(existingItem, updated);
        persist(true);
        closeModal();
        showToast('Đã cập nhật món trong danh mục!', 'ok');
        render();
      } else {
        state.catalog.push(updated);
        persist(true);
        showToast(`Đã khai báo "${name}"!`, 'ok');
        if (opts.afterCreateGoToBatch) {
          openBatchFormModal({
            catalogId: updated.id,
            cabinetId: opts.defaultCabinetId || updated.defaultCabinetId,
            prefillExpiryDate: pre.expiryDate || ''
          });
        } else {
          closeModal();
          render();
        }
      }
    });
  }

  function openBatchFormModal({ batch = null, catalogId, cabinetId, prefillExpiryDate = '' }) {
    const isEdit = !!batch;
    const catalog = getCatalogById(catalogId);
    if (!catalog) {
      showToast('Không tìm thấy thông tin danh mục.', 'error');
      return;
    }

    const cabId = (batch && batch.cabinetId) || cabinetId || catalog.defaultCabinetId || (state.cabinets[0] && state.cabinets[0].id);
    const cab = getCabinetById(cabId);

    const b = batch || {
      id: U.uid('bat'),
      catalogId: catalog.id,
      cabinetId: cabId,
      qty: 1,
      price: catalog.defaultPrice || '',
      expiryDate: prefillExpiryDate || '',
      openedDate: '',
      paoMonths: catalog.paoMonths || 0,
      note: ''
    };

    const cabOptions = state.cabinets
      .map(
        (c) => `<option value="${U.escapeHtml(c.id)}" ${b.cabinetId === c.id ? 'selected' : ''}>${U.escapeHtml(c.icon)} ${U.escapeHtml(c.name)}</option>`
      )
      .join('');

    const existingSiblings = state.batches.filter(
      (x) => x.catalogId === catalog.id && Number(x.qty) > 0 && (!isEdit || x.id !== b.id)
    );

    const hsdLabel = cab && cab.trackExpiry === false ? 'Hạn sử dụng / Ngày rà soát (tùy chọn)' : 'Hạn sử dụng (HSD)';

    openModal(
      isEdit ? `Sửa lô: ${catalog.name}` : `Nhập vào tủ: ${catalog.name}`,
      `
        <div id="dupWarningSlot"></div>
        <form id="batchForm">
          <div class="form-group">
            <label class="form-label" for="batCabinet">Đặt vào tủ</label>
            <select class="form-control" id="batCabinet">${cabOptions}</select>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="batQty">Số lượng (${U.escapeHtml(catalog.unit || 'món')}) *</label>
              <input class="form-control" id="batQty" type="number" step="0.5" min="0.5" required value="${U.escapeHtml(b.qty)}">
            </div>
            <div class="form-group">
              <label class="form-label" for="batPrice">Đơn giá (đ)</label>
              <input class="form-control" id="batPrice" type="number" min="0" inputmode="numeric" placeholder="0" value="${b.price || ''}">
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="batExpiry">${hsdLabel}</label>
            <input class="form-control" id="batExpiry" type="date" value="${U.escapeHtml(b.expiryDate || '')}">
          </div>

          ${
            catalog.trackOpenDate
              ? `
                <div class="form-row">
                  <div class="form-group">
                    <label class="form-label" for="batOpened">Ngày mở nắp (nếu đã mở)</label>
                    <input class="form-control" id="batOpened" type="date" value="${U.escapeHtml(b.openedDate || '')}">
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="batPao">Dùng sau mở (tháng)</label>
                    <input class="form-control" id="batPao" type="number" min="1" max="60" value="${b.paoMonths || catalog.paoMonths || 6}">
                  </div>
                </div>
              `
              : ''
          }

          <div class="form-group">
            <label class="form-label" for="batNote">Ghi chú lô này</label>
            <input class="form-control" id="batNote" type="text" placeholder="VD: Mua ở siêu thị, lốc mới..." value="${U.escapeHtml(b.note || '')}">
          </div>

          <div class="btn-row">
            ${isEdit ? `<button class="btn btn-outline" style="color:var(--danger-text)" type="button" id="btnRemoveBatch">Đã dùng hết</button>` : ''}
            <button class="btn btn-primary" type="submit">${isEdit ? 'Lưu thay đổi' : 'Thêm vào tủ'}</button>
          </div>
        </form>
      `
    );

    const dupSlot = document.getElementById('dupWarningSlot');
    const expInput = document.getElementById('batExpiry');

    const renderDupHint = () => {
      if (!existingSiblings.length) {
        dupSlot.innerHTML = '';
        return;
      }
      const newExp = expInput.value || '';
      const sorted = existingSiblings
        .slice()
        .sort((a, c) => String(a.expiryDate || '9999').localeCompare(String(c.expiryDate || '9999')));
      const earliest = sorted[0];
      const diffDates = sorted.some((s) => (s.expiryDate || '') !== newExp);

      const summary = sorted
        .map((s) => {
          const sc = getCabinetById(s.cabinetId);
          return `• ${U.formatQty(s.qty)} ${U.escapeHtml(catalog.unit || 'món')} ở ${sc ? U.escapeHtml(sc.name) : 'tủ'} (${s.expiryDate ? 'HSD ' + U.formatDateVN(s.expiryDate) : 'chưa đặt HSD'})`;
        })
        .join('<br>');

      if (newExp && earliest.expiryDate && newExp !== earliest.expiryDate) {
        const useFirstText =
          earliest.expiryDate < newExp
            ? `Lô cũ (HSD <strong>${U.formatDateVN(earliest.expiryDate)}</strong>) cận date hơn — nhớ dùng lô đó trước nhé!`
            : `Lô bạn đang nhập (HSD <strong>${U.formatDateVN(newExp)}</strong>) cận date hơn — nên ưu tiên dùng lô mới nhập này trước!`;
        dupSlot.innerHTML = `
          <div class="callout warn">
            <strong>⚠️ Cùng món đồ nhưng Hạn sử dụng khác nhau!</strong><br>
            ${summary}<br>
            <div style="margin-top:4px">${useFirstText}</div>
          </div>
        `;
      } else if (diffDates || existingSiblings.length > 0) {
        dupSlot.innerHTML = `
          <div class="callout info">
            <strong>ℹ️ Món này đang có sẵn trong nhà:</strong><br>${summary}
          </div>
        `;
      }
    };

    renderDupHint();
    expInput.addEventListener('change', renderDupHint);

    if (isEdit) {
      document.getElementById('btnRemoveBatch').addEventListener('click', () => {
        adjustBatchQty(b.id, -Number(b.qty));
        closeModal();
      });
    }

    document.getElementById('batchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const qty = Number(document.getElementById('batQty').value);
      if (!qty || qty <= 0) {
        showToast('Số lượng phải lớn hơn 0.', 'warn');
        return;
      }
      const nextCabId = document.getElementById('batCabinet').value;
      const price = Number(document.getElementById('batPrice').value) || 0;
      const expiryDate = expInput.value || '';
      const openedInput = document.getElementById('batOpened');
      const paoInput = document.getElementById('batPao');
      const openedDate = openedInput ? openedInput.value || '' : '';
      const paoMonths = paoInput ? Number(paoInput.value) || 0 : 0;
      const note = document.getElementById('batNote').value.trim();
      const nowIso = new Date().toISOString();

      if (isEdit) {
        Object.assign(batch, { cabinetId: nextCabId, qty, price, expiryDate, openedDate, paoMonths, note, updatedAt: nowIso });
        showToast('Đã cập nhật lô đồ!', 'ok');
      } else {
        state.batches.push({
          id: b.id,
          catalogId: catalog.id,
          cabinetId: nextCabId,
          qty,
          price,
          expiryDate,
          openedDate,
          paoMonths,
          note,
          createdAt: nowIso,
          updatedAt: nowIso
        });
        addHistory({
          type: 'add',
          itemName: catalog.name,
          cabinetName: (getCabinetById(nextCabId) || {}).name || '',
          detail: `Nhập +${U.formatQty(qty)} ${catalog.unit || 'món'}${expiryDate ? ' (HSD ' + U.formatDateVN(expiryDate) + ')' : ''}`
        });
        const hasDiffExp = existingSiblings.some((s) => (s.expiryDate || '') !== expiryDate);
        showToast(
          hasDiffExp
            ? `Đã thêm "${catalog.name}"! App đã xếp lô cận date lên đầu để dùng trước.`
            : `Đã thêm "${catalog.name}" vào tủ!`,
          hasDiffExp ? 'warn' : 'ok'
        );
      }

      persist(true);
      closeModal();
      render();
    });
  }

  function openOcrScanModal(defaultCabinetId) {
    const hasGas = !!state.settings.gasUrl;
    let lastParsed = null;
    let lastImageData = '';

    openModal(
      '🔎 Đọc chữ bao bì & HSD',
      `
        <div class="callout info" style="margin-bottom:10px">
          <strong>Chưa gắn Google vẫn dùng ngay được!</strong><br>
          Mở Google Lens / Camera Vivo → copy chữ trên bao bì (tên gói snack, dòng HSD...) rồi dán vào ô bên dưới để app tự điền tủ, nhóm con & hạn sử dụng.
        </div>

        <div class="form-group">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
            <label class="form-label" style="margin:0">Quét ảnh bằng Drive OCR (Phương án 2)</label>
            <label class="btn btn-xs ${hasGas ? 'btn-pink' : 'btn-outline'}" style="cursor:pointer">
              📸 Chụp ảnh OCR
              <input type="file" id="ocrImageInput" accept="image/*" capture="environment" class="hidden">
            </label>
          </div>
          <div class="form-hint">${
            hasGas
              ? 'Đã nối Google Apps Script — chọn ảnh rõ chữ, app tự gửi Drive OCR đọc tiếng Việt rồi điền vào ô dưới.'
              : 'Để quét thẳng từ ảnh, hãy dán gas/Code.gs vào Google Sheets, bật Dịch vụ "Drive API" và điền URL ở tab Cấu hình.'
          }</div>
          <div class="ocr-status hidden" id="ocrStatus"></div>
        </div>

        <div class="form-group">
          <label class="form-label" for="ocrTextInput">Nội dung chữ trên bao bì</label>
          <textarea class="form-control" id="ocrTextInput" style="min-height:96px" placeholder="Ví dụ:&#10;Snack khoai tây vị tôm cay&#10;HSD: 18/05/2027"></textarea>
        </div>

        <button class="btn btn-primary btn-block" type="button" id="btnRunOcrParse">Phân tích & Đề xuất</button>
        <div id="ocrResultSlot"></div>
      `
    );

    const statusEl = document.getElementById('ocrStatus');
    const textEl = document.getElementById('ocrTextInput');
    const resultSlot = document.getElementById('ocrResultSlot');

    const showParsed = () => {
      const text = textEl.value.trim();
      if (!text) {
        resultSlot.innerHTML = '';
        return;
      }
      lastParsed = Ocr.parse(text, state.cabinets, state.catalog);
      const cab = getCabinetById(lastParsed.cabinetId || defaultCabinetId);
      const catMeta = lastParsed.category ? getCategoryMeta(lastParsed.category) : null;

      resultSlot.innerHTML = `
        <div class="ocr-result-card">
          <div style="font-size:0.86rem;font-weight:800;color:var(--sky-700);margin-bottom:8px">
            ✨ Gợi ý tự động ${lastParsed.matchedCatalog ? '(Khớp món có sẵn trong danh mục!)' : ''}
          </div>
          <div class="ocr-result-grid">
            <div class="ocr-k">Tên món:</div>
            <div class="ocr-v">${U.escapeHtml(lastParsed.name || 'Chưa nhận diện — bạn sẽ tự nhập')}</div>
            <div class="ocr-k">Tủ đề xuất:</div>
            <div class="ocr-v">${cab ? `${U.escapeHtml(cab.icon)} ${U.escapeHtml(cab.name)}` : 'Chọn ở bước sau'}</div>
            <div class="ocr-k">Nhóm hàng:</div>
            <div class="ocr-v">${catMeta ? `${catMeta.emoji} ${U.escapeHtml(catMeta.label)}` : '—'}</div>
            <div class="ocr-k">Nhóm con:</div>
            <div class="ocr-v">${U.escapeHtml(lastParsed.subCategory || '—')}</div>
            <div class="ocr-k">Hạn sử dụng:</div>
            <div class="ocr-v">${lastParsed.expiryDate ? U.formatDateVN(lastParsed.expiryDate) : 'Chưa tìm thấy ngày HSD'}</div>
          </div>
          ${lastParsed.expiryNote ? `<div class="form-hint" style="margin-bottom:8px">ℹ️ ${U.escapeHtml(lastParsed.expiryNote)}</div>` : ''}
          ${lastParsed.trackOpenDate ? `<div class="form-hint" style="margin-bottom:8px;color:var(--pink-700)">🧴 Tự gợi ý bật <strong>Theo dõi Ngày mở nắp</strong>${lastParsed.paoMonths ? ` (${lastParsed.paoMonths} tháng)` : ''}.</div>` : ''}
          <button class="btn btn-primary btn-block" type="button" id="btnApplyOcr">Áp dụng & Mở form nhập tủ →</button>
        </div>
      `;

      document.getElementById('btnApplyOcr').addEventListener('click', () => {
        if (lastParsed.matchedCatalog) {
          openBatchFormModal({
            catalogId: lastParsed.matchedCatalog.id,
            cabinetId: defaultCabinetId || lastParsed.cabinetId || lastParsed.matchedCatalog.defaultCabinetId,
            prefillExpiryDate: lastParsed.expiryDate || ''
          });
        } else {
          openCatalogFormModal(null, {
            defaultCabinetId: defaultCabinetId || lastParsed.cabinetId,
            afterCreateGoToBatch: true,
            prefill: {
              name: lastParsed.name || '',
              category: lastParsed.category || '',
              subCategory: lastParsed.subCategory || '',
              cabinetId: defaultCabinetId || lastParsed.cabinetId || '',
              emoji: lastParsed.emoji || '',
              imageData: lastImageData,
              trackOpenDate: lastParsed.trackOpenDate,
              paoMonths: lastParsed.paoMonths || 6,
              expiryDate: lastParsed.expiryDate || ''
            }
          });
        }
      });
    };

    document.getElementById('btnRunOcrParse').addEventListener('click', showParsed);
    textEl.addEventListener('paste', () => setTimeout(showParsed, 80));

    document.getElementById('ocrImageInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (!hasGas) {
        showToast('Chưa gắn URL Google Apps Script. Bạn có thể dán chữ từ Google Lens vào ô dưới nhé!', 'warn');
        return;
      }
      statusEl.classList.remove('hidden');
      statusEl.textContent = 'Đang nén ảnh và gửi lên Google Drive OCR...';
      try {
        // Higher resolution for OCR legibility, while still staying lightweight
        const ocrImg = await U.compressImage(file, 1024, 0.78);
        // Keep a smaller thumbnail if user creates a new catalog item from this photo
        lastImageData = await U.compressImage(file, 480, 0.72);
        const res = await GasAPI.scanItemOcr(state.settings.gasUrl, state.settings.gasToken, ocrImg);
        if (!res.text) {
          statusEl.textContent = 'Drive OCR không đọc được chữ rõ trên ảnh. Thử chụp gần hơn hoặc dán thủ công.';
          return;
        }
        textEl.value = res.text;
        statusEl.textContent = 'Đã đọc xong chữ từ ảnh! Hãy kiểm tra gợi ý bên dưới.';
        showParsed();
      } catch (err) {
        statusEl.textContent = 'Lỗi OCR: ' + (err.message || err);
        showToast(err.message || 'Không chạy được Drive OCR.', 'error');
      }
    });
  }

  function openHistoryModal() {
    const html = state.history.length
      ? state.history
          .slice(0, 60)
          .map((h) => {
            const icon = h.type === 'used_up' ? '✅' : h.type === 'open' ? '🧴' : '➕';
            return `
              <div class="history-item">
                <div>
                  <div style="font-weight:700">${icon} ${U.escapeHtml(h.itemName || '')}</div>
                  <div style="font-size:0.74rem;color:var(--ink-500)">${U.escapeHtml(h.cabinetName || '')} • ${U.escapeHtml(h.detail || '')}</div>
                </div>
                <div style="font-size:0.71rem;color:var(--ink-400);white-space:nowrap">${U.formatDateTimeVN(h.at)}</div>
              </div>
            `;
          })
          .join('')
      : `<div class="form-hint" style="text-align:center;padding:20px">Chưa có lịch sử hoạt động.</div>`;

    openModal('Lịch sử nhập / dùng hết', html);
  }

  /* -------------------------------------------------------------------------- */
  /* Backup Export / Import (Web Share API for Android -> Save to Drive)        */
  /* -------------------------------------------------------------------------- */
  function buildBackupPayload() {
    const safeSettings = Object.assign({}, state.settings);
    delete safeSettings.gasToken; // Don't export secret token in plain JSON backup
    return {
      app: 'Tủ Gia Đình',
      version: 1,
      exportedAt: new Date().toISOString(),
      cabinets: state.cabinets,
      catalog: state.catalog,
      batches: state.batches,
      history: state.history,
      settings: safeSettings
    };
  }

  async function shareOrDownloadBackup() {
    const data = buildBackupPayload();
    const json = JSON.stringify(data, null, 2);
    const stamp = U.todayStr();
    const fileName = `tu-gia-dinh-backup-${stamp}.json`;
    const blob = new Blob([json], { type: 'application/json' });

    let shared = false;
    try {
      const file = new File([blob], fileName, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Sao lưu Tủ Gia Đình',
          text: `Bản sao lưu Tủ Gia Đình ngày ${U.formatDateVN(stamp)}`,
          files: [file]
        });
        shared = true;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return; // User canceled share sheet
    }

    if (!shared) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast(`Đã tải file ${fileName}. Bạn có thể lưu lên Google Drive!`, 'ok');
    } else {
      showToast('Đã chia sẻ bản sao lưu!', 'ok');
    }

    state.settings.lastBackupAt = new Date().toISOString();
    state.settings.dirtyCount = 0;
    await LocalDB.saveAll(state);
    updateBackupBanner();
    if (state.activeTab === 'settings') renderSettingsView();
  }

  function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (!Array.isArray(parsed.cabinets) || !Array.isArray(parsed.catalog) || !Array.isArray(parsed.batches)) {
          throw new Error('File JSON không đúng định dạng sao lưu của Tủ Gia Đình.');
        }
        if (!confirm(`Khôi phục ${parsed.cabinets.length} tủ, ${parsed.catalog.length} danh mục, ${parsed.batches.length} lô đồ?\nDữ liệu hiện tại trên thiết bị sẽ được thay thế.`)) {
          return;
        }
        state.cabinets = parsed.cabinets.sort((a, b) => (a.order || 0) - (b.order || 0));
        state.catalog = parsed.catalog;
        state.batches = parsed.batches;
        state.history = parsed.history || [];
        const keepGas = {
          gasUrl: state.settings.gasUrl,
          gasToken: state.settings.gasToken,
          autoSyncGas: state.settings.autoSyncGas
        };
        state.settings = Object.assign(D.createDefaultSettings(), parsed.settings || {}, keepGas, {
          lastBackupAt: new Date().toISOString(),
          dirtyCount: 0
        });
        await LocalDB.saveAll(state);
        showToast('Đã khôi phục dữ liệu thành công!', 'ok');
        render();
      } catch (err) {
        showToast(err.message || 'Không đọc được file sao lưu.', 'error');
      }
    };
    reader.readAsText(file);
  }

  /* -------------------------------------------------------------------------- */
  /* Toast                                                                      */
  /* -------------------------------------------------------------------------- */
  function showToast(message, type = 'info', action = null) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span>${U.escapeHtml(message)}</span>`;
    if (action && action.label) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo';
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        action.onClick();
        el.remove();
      });
      el.appendChild(btn);
    }
    els.toastWrap.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, action ? 4800 : 3200);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
