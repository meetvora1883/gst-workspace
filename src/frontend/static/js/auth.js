window.GSTApp = window.GSTApp || {};

GSTApp.auth = {
  _loginBusy: false,

  async appLogin() {
    const username = document.getElementById('appUsername').value.trim();
    const password = document.getElementById('appPassword').value;
    if (!username || !password) {
      GSTApp.setAlert('appAuthAlert', 'Please enter application username and password.', false);
      return;
    }
    const btn = document.getElementById('appLoginBtn');
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      await GSTApp.api.appLogin(username, password);
      document.getElementById('appPassword').value = '';
      document.getElementById('appAuthAlert').className = 'alert';
      GSTApp.toast('Signed in to GST Workspace', 'ok');
      await GSTApp.syncAuthAndRoute('/clients');
    } catch (err) {
      GSTApp.setAlert('appAuthAlert', err.message || 'Invalid application credentials.', false);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In to Workspace';
    }
  },

  async appLogout() {
    await GSTApp.api.appLogout().catch(() => {});
    GSTApp.state.appAuthenticated = false;
    GSTApp.state.appUser = null;
    GSTApp.state.activeClient = null;
    this.clearLocalGstState();
    GSTApp.applyPermissions();
    GSTApp.switchView('app-login');
    GSTApp.toast('Signed out of GST Workspace', 'ok');
  },

  async changeAdminCredentials() {
    const cur = document.getElementById('curAdminPwd').value;
    const newUser = document.getElementById('newAdminUser').value.trim();
    const newPwd = document.getElementById('newAdminPwd').value;
    const btn = document.getElementById('changeAdminCredBtn');
    btn.disabled = true;
    try {
      const res = await GSTApp.api.changeCredentials(cur, newUser, newPwd);
      GSTApp.state.appUser = res.user;
      document.getElementById('curAdminPwd').value = '';
      document.getElementById('newAdminPwd').value = '';
      GSTApp.setAlert('adminCredAlert', `Updated credentials for ${res.user.username}.`, true);
      GSTApp.dashboard.updateMeta(GSTApp.state);
      GSTApp.toast('Administrator credentials updated', 'ok');
    } catch (err) {
      GSTApp.setAlert('adminCredAlert', err.message || 'Failed to update credentials.', false);
    } finally {
      btn.disabled = false;
    }
  },

  renderSelectedClient() {
    const c = GSTApp.state.activeClient;
    const banner = document.getElementById('selectedClientBanner');
    const manualBox = document.getElementById('manualLoginDetails');
    const loginBtn = document.getElementById('loginBtn');

    if (c) {
      banner.classList.remove('hidden');
      document.getElementById('selClientName').textContent = c.client_name || 'N/A';
      document.getElementById('selClientGstin').textContent = c.gstin || 'N/A';
      document.getElementById('selClientUser').textContent = c.gst_username_masked || c.gst_username || 'N/A';
      if (manualBox) manualBox.open = false;
      if (loginBtn) loginBtn.textContent = 'Verify CAPTCHA & Login to GST';
    } else {
      banner.classList.add('hidden');
      if (manualBox) manualBox.open = true;
      if (loginBtn) loginBtn.textContent = 'Sign In to GST Portal';
    }
  },

  clearLocalGstState() {
    const state = GSTApp.state;
    state.gstAuthenticated = false;
    state.loggedIn = false;
    state.ustatus = null;
    state.dropdownYears = [];
    state.filingPref = '';
    state.filingPrefLabel = 'N/A';
    state.currentPeriod = '';
    state.currentBundle = null;
    if (state._loaded) {
      state._loaded.dashboard = false;
      state._loaded.periods = false;
    }

    document.getElementById('authFormWrap').classList.remove('hidden');
    document.getElementById('authActiveWrap').classList.add('hidden');
    document.getElementById('snapshotContainer').innerHTML = '<div class="empty">Sign in via GST Account to load your filing snapshot.</div>';
    document.getElementById('gstrEmpty').classList.remove('hidden');
    document.getElementById('gstrSheetWrap').classList.add('hidden');
    document.getElementById('gstrSheetWrap').innerHTML = '';
    ['downloadGstr3bBtn', 'quickJsonBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = true;
    });
    ['gstrFreqBadge', 'gstr2bFreqBadge', 'gstr1FreqBadge'].forEach(id => {
      const b = document.getElementById(id);
      if (b) {
        b.classList.add('hidden');
        b.textContent = 'Filing Mode: N/A';
      }
    });
    if (GSTApp.gstr2b && typeof GSTApp.gstr2b.clearSheet === 'function') {
      GSTApp.gstr2b.clearSheet();
    }
    if (GSTApp.gstr1 && typeof GSTApp.gstr1.clearSheet === 'function') {
      GSTApp.gstr1.clearSheet();
    }
    if (GSTApp.gstr7 && typeof GSTApp.gstr7.clearSheet === 'function') {
      GSTApp.gstr7.clearSheet();
    }
    GSTApp.state.userType = '';
    GSTApp.applyPermissions();
    GSTApp.dashboard.updateMeta(state);
  },

  async loadCaptcha() {
    const img = document.getElementById('captchaImg');
    const skel = document.getElementById('captchaSkeleton');
    const btn = document.getElementById('refreshCaptchaBtn');
    if (!img || !GSTApp.state.appAuthenticated) return;
    if (skel) skel.classList.remove('hidden');
    img.classList.add('hidden');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Loading...';
    }
    try {
      const res = await GSTApp.api.fetchCaptcha();
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'HTTP ' + res.status }));
        GSTApp.setAlert('authAlert', 'CAPTCHA fetch failed: ' + (err.error || res.status), false);
        return;
      }
      const blob = await res.blob();
      if (img.dataset.objUrl) URL.revokeObjectURL(img.dataset.objUrl);
      const url = URL.createObjectURL(blob);
      img.dataset.objUrl = url;
      img.onload = () => {
        if (skel) skel.classList.add('hidden');
        img.classList.remove('hidden');
      };
      img.src = url;
      document.getElementById('captchaInput').value = '';
    } catch (err) {
      GSTApp.setAlert('authAlert', 'CAPTCHA network error: ' + err.message, false);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Refresh CAPTCHA';
      }
    }
  },

  togglePassword() {
    const inp = document.getElementById('password');
    const btn = document.getElementById('togglePwdBtn');
    if (inp.type === 'password') {
      inp.type = 'text';
      btn.textContent = 'Hide';
    } else {
      inp.type = 'password';
      btn.textContent = 'Show';
    }
  },

  applySuccess(data) {
    const state = GSTApp.state;
    state.gstAuthenticated = true;
    state.loggedIn = true;
    state.ustatus = data.ustatus || {};
    if (data.active_client !== undefined) {
      state.activeClient = data.active_client;
    }
    state.filingPref = data.dropdown?.data?.filing_pref || '';
    state.filingPrefLabel = data.dropdown?.data?.filing_pref_label || data.filingsnapshot?.data?.currFilingPref || 'N/A';
    state.userType = data.dropdown?.data?.user_type || state.ustatus?.utype || state.ustatus?.regType || '';

    document.getElementById('authFormWrap').classList.add('hidden');
    document.getElementById('authActiveWrap').classList.remove('hidden');
    document.getElementById('authActiveSummary').textContent =
      `Authenticated as ${state.ustatus.bname || 'Taxpayer'} (GSTIN: ${state.ustatus.gstin || 'N/A'}).`;

    GSTApp.applyPermissions();
    GSTApp.dashboard.renderSnapshot(data.filingsnapshot);
    GSTApp.gstr3b.populateDropdown(data.dropdown);
    if (GSTApp.gstr2b && typeof GSTApp.gstr2b.populateDropdown === 'function') {
      if (GSTApp.gstr2b.currentBundle?.gstin && GSTApp.gstr2b.currentBundle.gstin !== state.ustatus?.gstin && typeof GSTApp.gstr2b.clearSheet === 'function') {
        GSTApp.gstr2b.clearSheet();
      }
      GSTApp.gstr2b.populateDropdown(data.dropdown);
    }
    if (GSTApp.gstr1 && typeof GSTApp.gstr1.populateDropdown === 'function') {
      if (GSTApp.gstr1.currentBundle?.gstin && GSTApp.gstr1.currentBundle.gstin !== state.ustatus?.gstin && typeof GSTApp.gstr1.clearSheet === 'function') {
        GSTApp.gstr1.clearSheet();
      }
      GSTApp.gstr1.populateDropdown(data.dropdown);
    }
    if (GSTApp.gstr7 && typeof GSTApp.gstr7.populateDropdown === 'function') {
      if (GSTApp.gstr7.currentBundle?.gstin && GSTApp.gstr7.currentBundle.gstin !== state.ustatus?.gstin && typeof GSTApp.gstr7.clearSheet === 'function') {
        GSTApp.gstr7.clearSheet();
      }
      GSTApp.gstr7.populateDropdown(data.dropdown);
    }
    this.renderSelectedClient();
    GSTApp.dashboard.updateMeta(state);
  },

  async login() {
    if (this._loginBusy) return;
    const captcha = document.getElementById('captchaInput').value.trim();
    const client = GSTApp.state.activeClient;

    if (!captcha) {
      GSTApp.setAlert('authAlert', 'Please enter the CAPTCHA.', false);
      return;
    }

    const btn = document.getElementById('loginBtn');
    const pwdBtn = document.getElementById('updateClientPwdBtn');
    if (pwdBtn) pwdBtn.classList.add('hidden');
    this._loginBusy = true;
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      let data;
      if (client && client.id) {
        data = await GSTApp.api.loginWithClient(client.id, captcha);
      } else {
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;
        if (!username || !password) {
          GSTApp.setAlert('authAlert', 'Select a saved client or enter manual username and password.', false);
          return;
        }
        data = await GSTApp.api.login(username, password, captcha);
        document.getElementById('password').value = '';
      }

      GSTApp.setAlert('authAlert', 'Authenticated successfully.', true);
      GSTApp.toast('Connected to GST Portal', 'ok');
      this.applySuccess(data);
      GSTApp.switchView('dashboard');
    } catch (err) {
      const msg = err.payload?.error || (err.payload?.auth ? JSON.stringify(err.payload.auth) : err.message);
      GSTApp.setAlert('authAlert', msg, false);
      if (pwdBtn && client && client.id && err.payload?.error_code === 'AUTH_9002') {
        pwdBtn.classList.remove('hidden');
        pwdBtn.onclick = () => {
          if (GSTApp.clients && typeof GSTApp.clients.openEditModal === 'function') {
            GSTApp.clients.openEditModal(client.id);
          }
        };
      }
      GSTApp.toast('GST login failed', 'err');
      await this.loadCaptcha();
    } finally {
      this._loginBusy = false;
      btn.disabled = false;
      this.renderSelectedClient();
    }
  },

  async importCookies() {
    const cookie = document.getElementById('cookieHeader').value.trim();
    if (!cookie) {
      GSTApp.setAlert('authAlert', 'Please paste a Cookie header.', false);
      return;
    }
    const btn = document.getElementById('cookieBtn');
    btn.disabled = true;
    try {
      const data = await GSTApp.api.importCookies(cookie);
      document.getElementById('cookieHeader').value = '';
      GSTApp.setAlert('authAlert', 'Chrome session validated.', true);
      GSTApp.toast('Session connected via cookies', 'ok');
      this.applySuccess(data);
      GSTApp.switchView('dashboard');
    } catch (err) {
      GSTApp.setAlert('authAlert', err.message || 'Session validation failed.', false);
    } finally {
      btn.disabled = false;
    }
  },

  async refreshSession() {
    try {
      const data = await GSTApp.api.refreshSession();
      this.applySuccess(data);
      GSTApp.toast('Session is active', 'ok');
    } catch (err) {
      GSTApp.setAlert('authAlert', err.message, false);
      GSTApp.toast('Session validation failed', 'err');
    }
  },

  async logout() {
    await GSTApp.api.logout().catch(() => {});
    this.clearLocalGstState();
    this.renderSelectedClient();
    GSTApp.switchView('auth');
    GSTApp.toast('Logged out of GST Portal', 'ok');
    await this.loadCaptcha();
  },
};
