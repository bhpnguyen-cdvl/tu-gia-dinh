/* Google Apps Script (GAS) Web App Adapter for Tủ Gia Đình
 * Uses text/plain POST body to avoid CORS preflight failures on GAS Web Apps.
 */
(function (global) {
  function validateUrl(gasUrl) {
    const clean = String(gasUrl || '').trim();
    if (!clean) {
      throw new Error('Chưa nhập URL Google Apps Script Web App.');
    }
    if (!clean.startsWith('https://script.google.com/')) {
      throw new Error('URL cần bắt đầu bằng https://script.google.com/');
    }
    return clean;
  }

  async function callGas(gasUrl, gasToken, action, payload) {
    const url = validateUrl(gasUrl);
    const body = JSON.stringify({
      action,
      token: String(gasToken || '').trim(),
      payload: payload || {},
      clientAt: new Date().toISOString()
    });

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body,
      redirect: 'follow'
    });

    if (!res.ok) {
      throw new Error(`Lỗi kết nối máy chủ (${res.status}).`);
    }

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (_) {
      throw new Error('Phản hồi từ GAS không phải JSON hợp lệ. Hãy kiểm tra quyền triển khai "Bất kỳ ai".');
    }

    if (!json.ok) {
      throw new Error(json.error || 'Google Apps Script trả về lỗi.');
    }
    return json;
  }

  async function ping(gasUrl, gasToken) {
    return callGas(gasUrl, gasToken, 'ping');
  }

  async function pullAll(gasUrl, gasToken) {
    const res = await callGas(gasUrl, gasToken, 'pull');
    return res.data;
  }

  async function pushAll(gasUrl, gasToken, state) {
    // Strip device-only fields like gasUrl/gasToken before storing in Sheets
    const safeSettings = Object.assign({}, state.settings);
    delete safeSettings.gasUrl;
    delete safeSettings.gasToken;
    delete safeSettings.autoSyncGas;
    delete safeSettings.dirtyCount;

    return callGas(gasUrl, gasToken, 'pushAll', {
      cabinets: state.cabinets,
      catalog: state.catalog,
      batches: state.batches,
      history: (state.history || []).slice(0, 200),
      settings: safeSettings
    });
  }

  async function triggerDriveBackup(gasUrl, gasToken) {
    return callGas(gasUrl, gasToken, 'backupNow');
  }

  async function scanItemOcr(gasUrl, gasToken, imageData) {
    return callGas(gasUrl, gasToken, 'scanItemOcr', { imageData });
  }

  global.GasAdapter = {
    ping,
    pullAll,
    pushAll,
    triggerDriveBackup,
    scanItemOcr
  };
})(window);
