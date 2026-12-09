window.GSTApp = window.GSTApp || {};

GSTApp.api = {
  async json(url, options = {}) {
    const res = await fetch(url, { credentials: 'same-origin', ...options });
    const data = await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }));
    if (!res.ok) {
      const err = new Error(data.error || ('HTTP ' + res.status));
      err.payload = data;
      err.status = res.status;
      if (res.status === 401 && data.code === 'APP_AUTH_REQUIRED' && typeof GSTApp.handleAuthExpiry === 'function') {
        GSTApp.handleAuthExpiry('app');
      } else if (res.status === 401 && (data.code === 'GST_AUTH_REQUIRED' || (data.code === 'UNAUTHORIZED' && GSTApp.state?.appAuthenticated)) && typeof GSTApp.handleAuthExpiry === 'function') {
        GSTApp.handleAuthExpiry('gst');
      }
      throw err;
    }
    return data;
  },

  getAuthStatus() {
    return this.json('/api/auth/status');
  },

  appLogin(username, password) {
    return this.json('/api/app-auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  },

  appLogout() {
    return this.json('/api/app-auth/logout', { method: 'POST' });
  },

  changeCredentials(current_password, new_username, new_password) {
    return this.json('/api/app-auth/change-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password, new_username, new_password }),
    });
  },

  listClients(q = '') {
    const qs = q ? '?q=' + encodeURIComponent(q) : '';
    return this.json('/api/clients' + qs);
  },

  createClient(payload) {
    return this.json('/api/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  updateClient(id, payload) {
    return this.json('/api/clients/' + encodeURIComponent(id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteClient(id) {
    return this.json('/api/clients/' + encodeURIComponent(id), { method: 'DELETE' });
  },

  selectClient(id) {
    return this.json('/api/clients/' + encodeURIComponent(id) + '/select', { method: 'POST' });
  },

  listBackups() {
    return this.json('/api/clients/backups');
  },

  createBackup() {
    return this.json('/api/clients/backup', { method: 'POST' });
  },

  restoreBackup(filename) {
    return this.json('/api/clients/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename }),
    });
  },

  fetchCaptcha() {
    return fetch('/api/captcha?t=' + Date.now(), { credentials: 'same-origin' });
  },

  loginWithClient(clientId, captcha) {
    return this.json('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, captcha }),
    });
  },

  login(username, password, captcha) {
    return this.json('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, captcha }),
    });
  },

  importCookies(cookie) {
    return this.json('/api/set-cookies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cookie }),
    });
  },

  logout() {
    return this.json('/api/logout', { method: 'POST' });
  },

  refreshSession() {
    return this.json('/api/gst/refresh-session', { method: 'POST' });
  },

  getDashboard() {
    return this.json('/api/dashboard');
  },

  getPeriods() {
    return this.json('/api/gst/periods');
  },

  getSnapshot() {
    return this.json('/api/gst/snapshot');
  },

  fetchGstr3b(rtnPrd) {
    return this.json('/api/gstr3b?rtn_prd=' + encodeURIComponent(rtnPrd));
  },

  bulkRange(fromPrd, toPrd) {
    return this.json('/api/gstr3b/bulk-range', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_prd: fromPrd, to_prd: toPrd }),
    });
  },

  chooseFolder() {
    return this.json('/api/gstr3b/choose-folder', { method: 'POST' });
  },

  bulkSave(fromPrd, toPrd, folder) {
    return this.json('/api/gstr3b/bulk-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_prd: fromPrd, to_prd: toPrd, folder }),
    });
  },

  async fetchPdfBlob(rtnPrd, signal = undefined) {
    const res = await fetch('/api/gstr3b/filed-pdf?rtn_prd=' + encodeURIComponent(rtnPrd), {
      credentials: 'same-origin',
      signal,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'HTTP ' + res.status }));
      throw new Error(err.error || ('HTTP ' + res.status));
    }
    const cd = res.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename="([^"]+)"/i);
    const filename = m ? m[1] : `GSTR3B_${rtnPrd}.pdf`;
    return { blob: await res.blob(), filename };
  },

  fetchGstr2b(rtnPrd) {
    return this.json('/api/gstr2b?rtn_prd=' + encodeURIComponent(rtnPrd));
  },

  fetchGstr2bInvRate(rtnPrd, ctin, docnum, docdt, section = 'B2B', formTyp = '') {
    const qs = new URLSearchParams({
      rtn_prd: rtnPrd,
      ctin: ctin,
      docnum: docnum,
      docdt: docdt,
      section: section,
      form_typ: formTyp,
    });
    return this.json('/api/gstr2b/inv-rate?' + qs.toString());
  },

  bulk2bRange(fromPrd, toPrd) {
    return this.json('/api/gstr2b/bulk-range', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_prd: fromPrd, to_prd: toPrd }),
    });
  },

  bulk2bSave(fromPrd, toPrd, folder, format = 'excel') {
    return this.json('/api/gstr2b/bulk-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_prd: fromPrd, to_prd: toPrd, folder, format }),
    });
  },

  async fetch2bFileBlob(url, fallbackName, signal = undefined) {
    const res = await fetch(url, { credentials: 'same-origin', signal });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'HTTP ' + res.status }));
      throw new Error(err.error || ('HTTP ' + res.status));
    }
    const cd = res.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename="([^"]+)"/i);
    return { blob: await res.blob(), filename: m ? m[1] : fallbackName };
  },

  getGstr1(rtnPrd) {
    return this.json('/api/gstr1?rtn_prd=' + encodeURIComponent(rtnPrd));
  },

  getGstr1InvRate(rtnPrd, ctin, inum, section = 'B2B') {
    const qs = new URLSearchParams({ rtn_prd: rtnPrd, ctin, inum, section });
    return this.json('/api/gstr1/inv-rate?' + qs.toString());
  },

  getGstr1Recipient(ctin) {
    return this.json('/api/gstr1/recipient?ctin=' + encodeURIComponent(ctin));
  },

  suggestGstr1Recipients(q = '') {
    return this.json('/api/gstr1/recipients/suggest?q=' + encodeURIComponent(q));
  },

  checkGstr1Invoice(rtnPrd, inum, section = 'B2B') {
    const qs = new URLSearchParams({ rtn_prd: rtnPrd, inum, section });
    return this.json('/api/gstr1/invoice/check?' + qs.toString());
  },

  addGstr1B2BInvoice(payload) {
    return this.json('/api/gstr1/invoice/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  editGstr1B2BInvoice(payload) {
    return this.json('/api/gstr1/invoice/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteGstr1B2BInvoice(payload) {
    return this.json('/api/gstr1/invoice/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteGstr1Hsn(payload) {
    return this.json('/api/gstr1/hsn/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteGstr1Doc(payload) {
    return this.json('/api/gstr1/doc/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  lookupGstr1Hsn(code) {
    return this.json('/api/gstr1/hsn/lookup?code=' + encodeURIComponent(code));
  },

  saveGstr1Hsn(payload) {
    return this.json('/api/gstr1/hsn/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  saveGstr1Doc(payload) {
    return this.json('/api/gstr1/doc/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async previewGstr1BulkImport(rtnPrd, file) {
    const fd = new FormData();
    fd.append('rtn_prd', rtnPrd);
    fd.append('file', file);
    const res = await fetch('/api/gstr1/bulk-import/preview', {
      method: 'POST',
      credentials: 'same-origin',
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || ('HTTP ' + res.status));
    }
    return data;
  },

  bulkGstr1Range(fromPrd, toPrd) {
    return this.json('/api/gstr1/bulk-range', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_prd: fromPrd, to_prd: toPrd }),
    });
  },

  bulkGstr1Save(payload) {
    return this.json('/api/gstr1/bulk-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getGstr7(rtnPrd) {
    return this.json('/api/gstr7?rtn_prd=' + encodeURIComponent(rtnPrd));
  },

  getGstr7Deductee(ctin) {
    return this.json('/api/gstr7/deductee?ctin=' + encodeURIComponent(ctin));
  },

  suggestGstr7Deductees(q = '') {
    return this.json('/api/gstr7/deductees/suggest?q=' + encodeURIComponent(q));
  },

  saveGstr7Voucher(payload) {
    return this.json('/api/gstr7/tds/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  deleteGstr7Voucher(payload) {
    return this.json('/api/gstr7/tds/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  bulkGstr7Save(payload) {
    return this.json('/api/gstr7/bulk-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
};
