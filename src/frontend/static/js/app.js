window.GSTApp = window.GSTApp || {};

GSTApp.state = {
  appAuthenticated: false,
  appUser: null,
  gstAuthenticated: false,
  loggedIn: false,
  activeClient: null,
  permissions: {},
  ustatus: null,
  dropdownYears: [],
  filingPref: '',
  filingPrefLabel: 'N/A',
  currentPeriod: '',
  currentBundle: null,
  _loaded: { dashboard: false, periods: false, clients: false, backups: false },
};

GSTApp.ROUTES = {
  'app-login': '/login',
  auth: '/gst-login',
  clients: '/clients',
  dashboard: '/dashboard',
  gstr3b: '/gstr3b',
  gstr2b: '/gstr2b',
  gstr1: '/gstr1',
  gstr7: '/gstr7',
  settings: '/settings',
};

GSTApp.routeToView = function routeToView(pathname) {
  const p = (pathname || '/').replace(/\/+$/, '') || '/';
  if (p === '/login') return 'app-login';
  if (p === '/gst-login') return 'auth';
  if (p === '/clients') return 'clients';
  if (p === '/dashboard') return 'dashboard';
  if (p === '/gstr3b') return 'gstr3b';
  if (p === '/gstr2b') return 'gstr2b';
  if (p === '/gstr1') return 'gstr1';
  if (p === '/gstr7') return 'gstr7';
  if (p === '/gstr2b') return 'gstr2b';
  if (p === '/settings') return 'settings';
  return '';
};

GSTApp.isTaxDeductor = function isTaxDeductor() {
  const u = GSTApp.state.ustatus || {};
  const ut = String(u.utype || u.regType || '').toUpperCase();
  const ddUt = String(GSTApp.state.userType || '').toUpperCase();
  return ut === 'TD' || ddUt === 'TD';
};

GSTApp.resolveAllowedView = function resolveAllowedView(requestedView) {
  const s = GSTApp.state;
  if (!s.appAuthenticated) return 'app-login';
  if (!s.gstAuthenticated) {
    if (requestedView === 'clients' || requestedView === 'settings' || requestedView === 'auth') {
      return requestedView;
    }
    return 'auth';
  }
  if (!requestedView || requestedView === 'app-login') return 'dashboard';
  const isTd = GSTApp.isTaxDeductor();
  if (isTd && (requestedView === 'gstr3b' || requestedView === 'gstr2b' || requestedView === 'gstr1')) return 'gstr7';
  if (!isTd && requestedView === 'gstr7') return 'dashboard';
  return GSTApp.ROUTES[requestedView] ? requestedView : 'dashboard';
};

GSTApp.applyPermissions = function applyPermissions() {
  const s = GSTApp.state;
  const gstOk = Boolean(s.appAuthenticated && s.gstAuthenticated);
  const isTd = GSTApp.isTaxDeductor();
  document.querySelectorAll('.app-only').forEach(el => el.classList.toggle('hidden', !s.appAuthenticated));
  document.querySelectorAll('.gst-only').forEach(el => el.classList.toggle('hidden', !gstOk));
  document.querySelectorAll('.tp-only').forEach(el => el.classList.toggle('hidden', !(gstOk && !isTd)));
  document.querySelectorAll('.tds-only').forEach(el => el.classList.toggle('hidden', !(gstOk && isTd)));
};

GSTApp.switchView = function switchView(view, updateHistory = true) {
  const allowed = GSTApp.resolveAllowedView(view);
  if (allowed !== view && (view === 'dashboard' || view === 'gstr3b' || view === 'gstr2b') && !GSTApp.state.gstAuthenticated && GSTApp.state.appAuthenticated) {
    GSTApp.toast('GST Portal login is required first', 'err');
  }

  document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
  document.querySelectorAll('.view').forEach(v => {
    v.classList.remove('active');
    v.classList.remove('view-anim');
  });
  const target = document.getElementById('view-' + allowed);
  if (target) {
    target.classList.add('active');
    if (updateHistory) target.classList.add('view-anim');
  }
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === allowed));

  const titles = {
    'app-login': 'Workspace Sign In',
    auth: 'GST Portal Login',
    clients: 'Client Management',
    dashboard: 'Dashboard',
    gstr3b: 'GSTR-3B Workspace',
    gstr2b: 'GSTR-2B Workspace',
    gstr1: 'GSTR-1 Workspace',
    gstr7: 'GSTR-7 Workspace',
    settings: 'Settings',
  };
  document.getElementById('pageTitle').textContent = titles[allowed] || 'GST Workspace';
  document.getElementById('sidebar').classList.remove('mobile-open');

  if (updateHistory) {
    const nextPath = GSTApp.ROUTES[allowed] || '/';
    if (window.location.pathname !== nextPath) {
      history.pushState({ view: allowed }, '', nextPath);
    }
  }

  if (allowed === 'clients' && GSTApp.state.appAuthenticated) {
    if (!GSTApp.state._loaded.clients) {
      GSTApp.state._loaded.clients = true;
      GSTApp.clients.load(document.getElementById('clientSearchInput')?.value || '');
    }
  } else if (allowed === 'settings' && GSTApp.state.appAuthenticated) {
    if (!GSTApp.state._loaded.backups) {
      GSTApp.state._loaded.backups = true;
      GSTApp.clients.loadBackups();
    }
  } else if (allowed === 'dashboard' && GSTApp.state.gstAuthenticated) {
    if (!GSTApp.state._loaded.dashboard) {
      GSTApp.state._loaded.dashboard = true;
      GSTApp.lazyLoadDashboard();
    }
  } else if ((allowed === 'gstr3b' || allowed === 'gstr2b' || allowed === 'gstr1' || allowed === 'gstr7') && GSTApp.state.gstAuthenticated) {
    if (!GSTApp.state._loaded.periods) {
      GSTApp.state._loaded.periods = true;
      GSTApp.lazyLoadPeriods();
    } else {
      GSTApp.syncActiveReturnView(allowed);
    }
  } else if (allowed === 'auth' && GSTApp.state.appAuthenticated && !GSTApp.state.gstAuthenticated) {
    const img = document.getElementById('captchaImg');
    if (img && !img.getAttribute('src')) {
      GSTApp.auth.loadCaptcha();
    }
  }
};

GSTApp.lazyLoadDashboard = async function lazyLoadDashboard() {
  try {
    const dash = await GSTApp.api.getDashboard();
    GSTApp.auth.applySuccess(dash);
    if (dash.last_gstr3b) {
      GSTApp.state.currentPeriod = dash.last_gstr3b.rtn_prd || '';
      GSTApp.state.currentBundle = dash.last_gstr3b;
      GSTApp.gstr3b.renderSheet(dash.last_gstr3b);
      document.getElementById('downloadGstr3bBtn').disabled = false;
      document.getElementById('quickJsonBtn').disabled = false;
    }
  } catch (_e) {
    GSTApp.state._loaded.dashboard = false;
  }
};

GSTApp._restoreSelectPair = function _restoreSelectPair(fyId, prdId, fyKey, prdKey, onFyChangeFn) {
  const gstin = GSTApp.state.ustatus?.gstin || '';
  if (!gstin) return;
  const savedFy = sessionStorage.getItem(`${fyKey}_${gstin}`);
  const savedPrd = sessionStorage.getItem(`${prdKey}_${gstin}`);
  const fySel = document.getElementById(fyId);
  const pSel = document.getElementById(prdId);
  if (savedFy && fySel && [...fySel.options].some(o => o.value === savedFy)) {
    fySel.value = savedFy;
    if (typeof onFyChangeFn === 'function') onFyChangeFn();
  }
  if (savedPrd && pSel && [...pSel.options].some(o => o.value === savedPrd)) {
    pSel.value = savedPrd;
  }
};

GSTApp.restoreSavedPeriods = function restoreSavedPeriods() {
  if (GSTApp.gstr3b) {
    GSTApp._restoreSelectPair('fySelect', 'periodSelect', 'gst_fy', 'gst_prd', () => GSTApp.gstr3b.onFyChange());
  }
  if (GSTApp.gstr2b) {
    GSTApp._restoreSelectPair('fy2bSelect', 'period2bSelect', 'gst2b_fy', 'gst2b_prd', () => GSTApp.gstr2b.onFyChange());
  }
  if (GSTApp.gstr1) {
    GSTApp._restoreSelectPair('fy1Select', 'period1Select', 'gst1_fy', 'gst1_prd', () => GSTApp.gstr1.onFyChange());
  }
  if (GSTApp.gstr7) {
    GSTApp._restoreSelectPair('fy7Select', 'period7Select', 'gst7_fy', 'gst7_prd', () => GSTApp.gstr7.onFyChange());
  }
};

GSTApp.syncActiveReturnView = function syncActiveReturnView(viewName) {
  if (!GSTApp.state.gstAuthenticated) return;
  if (viewName === 'gstr2b' && GSTApp.gstr2b) {
    const pSel = document.getElementById('period2bSelect');
    if (pSel?.value && GSTApp.gstr2b.currentPeriod !== pSel.value) {
      GSTApp.gstr2b.fetchReturn();
    }
  } else if (viewName === 'gstr3b' && GSTApp.gstr3b) {
    const pSel = document.getElementById('periodSelect');
    if (pSel?.value && GSTApp.gstr3b.currentPeriod !== pSel.value) {
      GSTApp.gstr3b.fetchReturn();
    }
  } else if (viewName === 'gstr1' && GSTApp.gstr1) {
    const pSel = document.getElementById('period1Select');
    if (pSel?.value && GSTApp.gstr1.currentPeriod !== pSel.value) {
      GSTApp.gstr1.fetchReturn();
    }
  } else if (viewName === 'gstr7' && GSTApp.gstr7) {
    const pSel = document.getElementById('period7Select');
    if (pSel?.value && GSTApp.gstr7.currentPeriod !== pSel.value) {
      GSTApp.gstr7.fetchReturn();
    }
  }
};

GSTApp.lazyLoadPeriods = async function lazyLoadPeriods() {
  try {
    const res = await GSTApp.api.getPeriods();
    GSTApp.gstr3b.populateDropdown(res.dropdown);
    if (GSTApp.gstr2b) GSTApp.gstr2b.populateDropdown(res.dropdown);
    if (GSTApp.gstr1) GSTApp.gstr1.populateDropdown(res.dropdown);
    if (GSTApp.gstr7) GSTApp.gstr7.populateDropdown(res.dropdown);
    GSTApp.restoreSavedPeriods();
    GSTApp.syncActiveReturnView(GSTApp.state.activeView);
  } catch (_e) {
    GSTApp.state._loaded.periods = false;
  }
};

GSTApp.handleAuthExpiry = function handleAuthExpiry(kind) {
  if (kind === 'app') {
    GSTApp.state.appAuthenticated = false;
    GSTApp.state.appUser = null;
    GSTApp.state.activeClient = null;
    GSTApp.auth.clearLocalGstState();
    GSTApp.switchView('app-login');
    GSTApp.toast('Application session expired. Please sign in again.', 'err');
  } else if (kind === 'gst') {
    GSTApp.auth.clearLocalGstState();
    GSTApp.auth.renderSelectedClient();
    GSTApp.switchView('auth');
    GSTApp.setAlert('authAlert', 'Your GST Portal session has expired. Please enter the CAPTCHA to sign in again.', false);
    GSTApp.auth.loadCaptcha();
    GSTApp.toast('GST session expired — redirected to GST Login', 'err');
  }
};

GSTApp.syncAuthAndRoute = async function syncAuthAndRoute(preferredPath) {
  const status = await GSTApp.api.getAuthStatus();
  const s = GSTApp.state;
  s.appAuthenticated = Boolean(status.app_authenticated);
  s.appUser = status.app_user || null;
  s.gstAuthenticated = Boolean(status.gst_authenticated);
  s.loggedIn = s.gstAuthenticated;
  s.activeClient = status.active_client || null;
  s.permissions = status.permissions || {};

  if (s.gstAuthenticated) {
    GSTApp.auth.applySuccess(status);
    if (status.last_gstr3b) {
      s.currentPeriod = status.last_gstr3b.rtn_prd || '';
      s.currentBundle = status.last_gstr3b;
      GSTApp.gstr3b.renderSheet(status.last_gstr3b);
      document.getElementById('downloadGstr3bBtn').disabled = false;
      document.getElementById('quickJsonBtn').disabled = false;
    }
    if (status.last_gstr2b && GSTApp.gstr2b) {
      GSTApp.gstr2b.currentPeriod = status.last_gstr2b.rtn_prd || '';
      GSTApp.gstr2b.currentBundle = status.last_gstr2b;
      GSTApp.gstr2b.renderSheet(status.last_gstr2b);
      ['download2bPdfBtn', 'download2bExcelBtn', 'download2bJsonBtn'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = false;
      });
    }
    // Restore saved FY/Period filters for the active GSTIN
    GSTApp.restoreSavedPeriods();
  } else {
    GSTApp.auth.clearLocalGstState();
    GSTApp.auth.renderSelectedClient();
  }

  GSTApp.applyPermissions();
  GSTApp.dashboard.updateMeta(s);

  const reqView = GSTApp.routeToView(preferredPath || window.location.pathname);
  const resolved = GSTApp.resolveAllowedView(reqView);
  const targetPath = GSTApp.ROUTES[resolved] || '/';
  if (window.location.pathname !== targetPath) {
    history.replaceState({ view: resolved }, '', targetPath);
  }
  GSTApp.switchView(resolved, false);
};

GSTApp.toggleSidebar = function toggleSidebar() {
  const sb = document.getElementById('sidebar');
  if (window.innerWidth <= 820) {
    sb.classList.toggle('mobile-open');
  } else {
    const collapsed = document.documentElement.getAttribute('data-sidebar') !== 'collapsed';
    if (collapsed) {
      document.documentElement.setAttribute('data-sidebar', 'collapsed');
      sb.classList.add('collapsed');
      localStorage.setItem('gst_sidebar_collapsed', '1');
    } else {
      document.documentElement.removeAttribute('data-sidebar');
      sb.classList.remove('collapsed');
      localStorage.setItem('gst_sidebar_collapsed', '0');
    }
  }
};

GSTApp.toggleTheme = function toggleTheme() {
  const root = document.documentElement;
  const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  root.setAttribute('data-theme', next);
  localStorage.setItem('gst_theme', next);
  const label = document.getElementById('settingsThemeVal');
  if (label) label.textContent = next === 'dark' ? 'Dark' : 'Light';
};

GSTApp.initButtonSpinners = function initButtonSpinners() {
  if (GSTApp._btnSpinInit) return;
  GSTApp._btnSpinInit = true;
  let lastClickedBtn = null;
  document.addEventListener('click', e => {
    const b = e.target.closest('.btn, .inv-expand-btn');
    if (b) {
      lastClickedBtn = b;
      setTimeout(() => {
        if (b.disabled && !b.classList.contains('is-loading')) {
          b.classList.add('is-loading');
        }
      }, 0);
    }
  }, true);
  const mo = new MutationObserver(muts => {
    for (const m of muts) {
      if (m.type === 'attributes' && m.attributeName === 'disabled') {
        const t = m.target;
        if (!t.classList || !t.classList.contains('btn')) continue;
        if (t.disabled) {
          if (t === lastClickedBtn || /loading|saving|signing|deleting|downloading|fetching|restoring|updating/i.test(t.textContent || '')) {
            t.classList.add('is-loading');
          }
        } else {
          t.classList.remove('is-loading');
        }
      }
    }
  });
  mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['disabled'] });
};

GSTApp.enhanceSelects = function enhanceSelects(root = document) {
  if (!GSTApp._selectDocBound) {
    GSTApp._selectDocBound = true;
    document.addEventListener('click', e => {
      document.querySelectorAll('.custom-select.open').forEach(cs => {
        if (!cs.contains(e.target)) cs.classList.remove('open');
      });
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.custom-select.open').forEach(cs => cs.classList.remove('open'));
      }
    });
  }
  (root || document).querySelectorAll('select:not([data-custom-enhanced])').forEach(sel => {
    sel.dataset.customEnhanced = '1';
    sel.classList.add('native-select-hidden');
    const wrap = document.createElement('div');
    wrap.className = 'custom-select';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';
    trigger.innerHTML = '<span class="custom-select-label"></span><svg class="custom-select-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg>';
    const menu = document.createElement('div');
    menu.className = 'custom-select-menu';
    sel.parentNode.insertBefore(wrap, sel.nextSibling);
    wrap.appendChild(trigger);
    wrap.appendChild(menu);

    const sync = () => {
      const opts = Array.from(sel.options || []);
      const cur = opts.find(o => o.value === sel.value) || opts[0];
      trigger.querySelector('.custom-select-label').textContent = cur ? cur.textContent : '';
      trigger.disabled = sel.disabled;
      menu.innerHTML = '';
      opts.forEach(o => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'custom-select-option' + (o.value === sel.value ? ' selected' : '');
        btn.textContent = o.textContent;
        btn.disabled = o.disabled;
        btn.addEventListener('click', () => {
          sel.value = o.value;
          wrap.classList.remove('open');
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          sync();
        });
        menu.appendChild(btn);
      });
    };

    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const wasOpen = wrap.classList.contains('open');
      document.querySelectorAll('.custom-select.open').forEach(cs => cs.classList.remove('open'));
      if (!wasOpen) {
        sync();
        wrap.classList.add('open');
      }
    });

    sel.addEventListener('change', sync);
    const mo = new MutationObserver(sync);
    mo.observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    sync();
  });
};

(async function bootstrap() {
  const savedTheme = localStorage.getItem('gst_theme');
  if (savedTheme === 'light' || savedTheme === 'dark') {
    document.documentElement.setAttribute('data-theme', savedTheme);
    const label = document.getElementById('settingsThemeVal');
    if (label) label.textContent = savedTheme === 'dark' ? 'Dark' : 'Light';
  }
  if (localStorage.getItem('gst_sidebar_collapsed') === '1' && window.innerWidth > 820) {
    document.documentElement.setAttribute('data-sidebar', 'collapsed');
    document.getElementById('sidebar').classList.add('collapsed');
  }

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => GSTApp.switchView(btn.dataset.view));
  });
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => GSTApp.switchView(btn.dataset.nav));
  });
  window.addEventListener('popstate', () => {
    const v = GSTApp.routeToView(window.location.pathname);
    GSTApp.switchView(v, false);
  });

  document.getElementById('sidebarToggleBtn').addEventListener('click', GSTApp.toggleSidebar);
  document.getElementById('themeToggleBtn').addEventListener('click', GSTApp.toggleTheme);
  document.getElementById('settingsThemeBtn').addEventListener('click', GSTApp.toggleTheme);
  document.getElementById('settingsSidebarBtn').addEventListener('click', GSTApp.toggleSidebar);
  GSTApp.enhanceSelects(document);
  GSTApp.initButtonSpinners();

  // App auth controls
  document.getElementById('appLoginBtn').addEventListener('click', () => GSTApp.auth.appLogin());
  document.getElementById('appPassword').addEventListener('keydown', e => {
    if (e.key === 'Enter') GSTApp.auth.appLogin();
  });
  document.getElementById('appLogoutBtn').addEventListener('click', () => GSTApp.auth.appLogout());
  document.getElementById('changeAdminCredBtn').addEventListener('click', () => GSTApp.auth.changeAdminCredentials());

  // Client Management controls
  document.getElementById('addClientBtn').addEventListener('click', () => GSTApp.clients.openAddModal());
  document.getElementById('closeClientModalBtn').addEventListener('click', () => GSTApp.clients.closeModal());
  document.getElementById('cancelClientModalBtn').addEventListener('click', () => GSTApp.clients.closeModal());
  document.getElementById('saveClientBtn').addEventListener('click', () => GSTApp.clients.saveModal());
  document.getElementById('cancelDeleteClientBtn').addEventListener('click', () => GSTApp.clients.closeDeleteModal());
  document.getElementById('confirmDeleteClientBtn').addEventListener('click', () => GSTApp.clients.confirmDelete());
  document.getElementById('clientSearchInput').addEventListener('input', e => GSTApp.clients.load(e.target.value));
  document.getElementById('clientsBackupBtn').addEventListener('click', () => GSTApp.clients.createBackup());
  document.getElementById('settingsBackupBtn').addEventListener('click', () => GSTApp.clients.createBackup());

  // GST auth controls
  document.getElementById('togglePwdBtn').addEventListener('click', () => GSTApp.auth.togglePassword());
  document.getElementById('refreshCaptchaBtn').addEventListener('click', () => GSTApp.auth.loadCaptcha());
  document.getElementById('loginBtn').addEventListener('click', () => GSTApp.auth.login());
  document.getElementById('captchaInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') GSTApp.auth.login();
  });
  document.getElementById('changeClientBtn').addEventListener('click', () => GSTApp.switchView('clients'));
  document.getElementById('cookieBtn').addEventListener('click', () => GSTApp.auth.importCookies());
  document.getElementById('refreshSessionBtn').addEventListener('click', () => GSTApp.auth.refreshSession());

  const openModal = () => document.getElementById('logoutModal').classList.add('open');
  const closeModal = () => document.getElementById('logoutModal').classList.remove('open');
  document.getElementById('sidebarLogoutBtn').addEventListener('click', openModal);
  document.getElementById('authLogoutBtn').addEventListener('click', openModal);
  document.getElementById('cancelLogoutBtn').addEventListener('click', closeModal);
  document.getElementById('confirmLogoutBtn').addEventListener('click', async () => {
    closeModal();
    await GSTApp.auth.logout();
  });

  // GSTR-3B controls + persist selected FY/Period per GSTIN + auto-fetch
  document.getElementById('fySelect').addEventListener('change', () => {
    GSTApp.gstr3b.onFyChange();
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) {
      sessionStorage.setItem(`gst_fy_${g}`, document.getElementById('fySelect').value);
      sessionStorage.setItem(`gst_prd_${g}`, document.getElementById('periodSelect').value);
    }
    GSTApp.gstr3b.fetchReturn();
  });
  document.getElementById('periodSelect').addEventListener('change', () => {
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) sessionStorage.setItem(`gst_prd_${g}`, document.getElementById('periodSelect').value);
    GSTApp.gstr3b.fetchReturn();
  });
  document.getElementById('downloadGstr3bBtn').addEventListener('click', () => GSTApp.gstr3b.downloadSinglePdf());
  document.getElementById('quickJsonBtn').addEventListener('click', () => GSTApp.gstr3b.downloadJson());

  const bulkModal = document.getElementById('bulkModal');
  const openBulkModal = () => {
    GSTApp.gstr3b.populateBulkMonths();
    const alertBox = document.getElementById('bulkAlert');
    if (alertBox) {
      alertBox.className = 'alert';
      alertBox.textContent = '';
    }
    bulkModal.classList.add('open');
  };
  const closeBulkModal = () => {
    if (document.getElementById('bulkDownloadBtn').disabled) {
      if (GSTApp.gstr3b && typeof GSTApp.gstr3b.cancelBulkDownload === 'function') {
        GSTApp.gstr3b.cancelBulkDownload();
      }
      return;
    }
    bulkModal.classList.remove('open');
  };
  document.getElementById('openBulkModalBtn').addEventListener('click', openBulkModal);
  document.getElementById('closeBulkModalBtn').addEventListener('click', closeBulkModal);
  document.getElementById('cancelBulkModalBtn').addEventListener('click', closeBulkModal);
  bulkModal.addEventListener('click', e => {
    if (e.target === bulkModal) closeBulkModal();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && bulkModal.classList.contains('open')) closeBulkModal();
  });
  document.getElementById('bulkDownloadBtn').addEventListener('click', () => GSTApp.gstr3b.bulkDownload());

  // GSTR-2B controls + persist selected FY/Period per GSTIN + auto-fetch
  document.getElementById('fy2bSelect').addEventListener('change', () => {
    GSTApp.gstr2b.onFyChange();
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) {
      sessionStorage.setItem(`gst2b_fy_${g}`, document.getElementById('fy2bSelect').value);
      sessionStorage.setItem(`gst2b_prd_${g}`, document.getElementById('period2bSelect').value);
    }
    GSTApp.gstr2b.fetchReturn();
  });
  document.getElementById('period2bSelect').addEventListener('change', () => {
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) sessionStorage.setItem(`gst2b_prd_${g}`, document.getElementById('period2bSelect').value);
    GSTApp.gstr2b.fetchReturn();
  });
  document.getElementById('download2bPdfBtn').addEventListener('click', () => GSTApp.gstr2b.downloadPdf());
  document.getElementById('download2bExcelBtn').addEventListener('click', () => GSTApp.gstr2b.downloadExcel());
  document.getElementById('download2bJsonBtn').addEventListener('click', () => GSTApp.gstr2b.downloadJson());

  const bulk2bModal = document.getElementById('bulk2bModal');
  const openBulk2bModal = () => {
    GSTApp.gstr2b.populateBulkMonths();
    const alertBox = document.getElementById('bulk2bAlert');
    if (alertBox) {
      alertBox.className = 'alert';
      alertBox.textContent = '';
    }
    bulk2bModal.classList.add('open');
  };
  const closeBulk2bModal = () => {
    if (document.getElementById('bulk2bDownloadBtn').disabled) {
      if (GSTApp.gstr2b && typeof GSTApp.gstr2b.cancelBulkDownload === 'function') {
        GSTApp.gstr2b.cancelBulkDownload();
      }
      return;
    }
    bulk2bModal.classList.remove('open');
  };
  document.getElementById('openBulk2bModalBtn').addEventListener('click', openBulk2bModal);
  document.getElementById('closeBulk2bModalBtn').addEventListener('click', closeBulk2bModal);
  document.getElementById('cancelBulk2bModalBtn').addEventListener('click', closeBulk2bModal);
  bulk2bModal.addEventListener('click', e => {
    if (e.target === bulk2bModal) closeBulk2bModal();
  });
  document.getElementById('bulk2bDownloadBtn').addEventListener('click', () => GSTApp.gstr2b.bulkDownload());

  // GSTR-1 controls + persist selected FY/Period per GSTIN + auto-fetch
  document.getElementById('fy1Select').addEventListener('change', () => {
    GSTApp.gstr1.onFyChange();
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) {
      sessionStorage.setItem(`gst1_fy_${g}`, document.getElementById('fy1Select').value);
      sessionStorage.setItem(`gst1_prd_${g}`, document.getElementById('period1Select').value);
    }
    GSTApp.gstr1.fetchReturn();
  });
  document.getElementById('period1Select').addEventListener('change', () => {
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) sessionStorage.setItem(`gst1_prd_${g}`, document.getElementById('period1Select').value);
    GSTApp.gstr1.fetchReturn();
  });
  document.getElementById('download1PdfBtn').addEventListener('click', () => GSTApp.gstr1.downloadPdf());
  document.getElementById('download1ExcelBtn').addEventListener('click', () => GSTApp.gstr1.downloadExcel());
  document.getElementById('download1JsonBtn').addEventListener('click', () => GSTApp.gstr1.downloadJson());

  const bulk1Modal = document.getElementById('bulk1Modal');
  const openBulk1Modal = () => {
    GSTApp.gstr1.populateBulkMonths();
    const alertBox = document.getElementById('bulk1Alert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    bulk1Modal.classList.add('open');
  };
  const closeBulk1Modal = () => {
    if (document.getElementById('bulk1DownloadBtn').disabled) {
      if (GSTApp.gstr1 && typeof GSTApp.gstr1.cancelBulkDownload === 'function') GSTApp.gstr1.cancelBulkDownload();
      return;
    }
    bulk1Modal.classList.remove('open');
  };
  document.getElementById('openBulk1ModalBtn').addEventListener('click', openBulk1Modal);
  document.getElementById('closeBulk1ModalBtn').addEventListener('click', closeBulk1Modal);
  document.getElementById('cancelBulk1ModalBtn').addEventListener('click', closeBulk1Modal);
  bulk1Modal.addEventListener('click', e => { if (e.target === bulk1Modal) closeBulk1Modal(); });
  document.querySelectorAll('[data-bulk1-preset]').forEach(btn => {
    btn.addEventListener('click', () => GSTApp.gstr1.applyBulkPreset(btn.dataset.bulk1Preset));
  });
  document.getElementById('bulk1DownloadBtn').addEventListener('click', () => GSTApp.gstr1.bulkDownload());

  // GSTR-1 Add B2B Invoice modal (do NOT close on outside backdrop click)
  const add1Modal = document.getElementById('add1Modal');
  const closeAdd1 = () => { if (!document.getElementById('saveAdd1Btn').disabled) add1Modal.classList.remove('open'); };
  document.getElementById('closeAdd1ModalBtn').addEventListener('click', closeAdd1);
  document.getElementById('cancelAdd1ModalBtn').addEventListener('click', closeAdd1);
  document.getElementById('add1Ctin').addEventListener('input', () => GSTApp.gstr1.onCtinInput());
  document.getElementById('add1Ctin').addEventListener('focus', () => GSTApp.gstr1.onCtinInput());
  document.getElementById('add1Ctin').addEventListener('blur', () => {
    setTimeout(() => {
      document.getElementById('add1CtinSuggest')?.classList.add('hidden');
      GSTApp.gstr1.lookupRecipientName();
    }, 150);
  });
  document.getElementById('add1Inum').addEventListener('blur', () => GSTApp.gstr1.checkDuplicateInum());
  document.getElementById('add1Idt').addEventListener('input', e => GSTApp.gstr1.formatDateInput(e.target));
  document.getElementById('add1IdtCalBtn').addEventListener('click', () => {
    const pk = document.getElementById('add1IdtPicker');
    if (pk && typeof pk.showPicker === 'function') pk.showPicker();
    else if (pk) pk.click();
  });
  document.getElementById('add1IdtPicker').addEventListener('change', e => {
    const v = e.target.value || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split('-');
      document.getElementById('add1Idt').value = `${d}-${m}-${y}`;
    }
  });
  document.getElementById('add1Val').addEventListener('blur', e => GSTApp.gstr1.formatMoneyInput(e.target));
  document.getElementById('add1Pos').addEventListener('change', () => GSTApp.gstr1.syncInvoiceRules());
  ['add1ChkDe', 'add1ChkSewp', 'add1ChkSewop', 'add1ChkRchrg', 'add1ChkCbw'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', e => GSTApp.gstr1.onFlagChange(id, e.target.checked));
  });
  document.getElementById('add1RateRowBtn').addEventListener('click', () => GSTApp.gstr1.addRateRow());
  document.getElementById('saveAdd1Btn').addEventListener('click', () => GSTApp.gstr1.saveB2BInvoice());

  // GSTR-1 Add HSN Summary modal (backdrop-locked)
  const add1HsnModal = document.getElementById('add1HsnModal');
  const closeAdd1Hsn = () => { if (!document.getElementById('saveAdd1HsnBtn').disabled) add1HsnModal.classList.remove('open'); };
  document.getElementById('closeAdd1HsnBtn').addEventListener('click', closeAdd1Hsn);
  document.getElementById('cancelAdd1HsnBtn').addEventListener('click', closeAdd1Hsn);
  document.getElementById('hsn1Code').addEventListener('blur', () => GSTApp.gstr1.lookupHsnCode());
  ['hsn1Qty', 'hsn1Txval', 'hsn1Igst', 'hsn1Cgst', 'hsn1Sgst', 'hsn1Cess'].forEach(id => {
    document.getElementById(id)?.addEventListener('blur', e => GSTApp.gstr1.formatMoneyInput(e.target));
  });
  document.getElementById('hsn1Cgst').addEventListener('input', e => { document.getElementById('hsn1Sgst').value = e.target.value; });
  document.getElementById('hsn1Sgst').addEventListener('input', e => { document.getElementById('hsn1Cgst').value = e.target.value; });
  document.getElementById('saveAdd1HsnBtn').addEventListener('click', () => GSTApp.gstr1.saveHsnSummary());

  // GSTR-1 Add Document Issued modal (backdrop-locked)
  const add1DocModal = document.getElementById('add1DocModal');
  const closeAdd1Doc = () => { if (!document.getElementById('saveAdd1DocBtn').disabled) add1DocModal.classList.remove('open'); };
  document.getElementById('closeAdd1DocBtn').addEventListener('click', closeAdd1Doc);
  document.getElementById('cancelAdd1DocBtn').addEventListener('click', closeAdd1Doc);
  ['doc1From', 'doc1To', 'doc1Tot', 'doc1Cancel'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => GSTApp.gstr1.recalcDocNet());
  });
  document.getElementById('saveAdd1DocBtn').addEventListener('click', () => GSTApp.gstr1.saveDocIssued());

  // GSTR-1 Bulk Import modal (backdrop-locked)
  const bulkImport1Modal = document.getElementById('bulkImport1Modal');
  const closeBulk1 = () => { if (!GSTApp.gstr1._bulkRunning) bulkImport1Modal.classList.remove('open'); };
  document.getElementById('closeBulk1Btn').addEventListener('click', closeBulk1);
  document.getElementById('cancelBulk1Btn').addEventListener('click', closeBulk1);
  document.getElementById('analyzeBulk1Btn').addEventListener('click', () => GSTApp.gstr1.analyzeBulkImport());
  document.getElementById('startBulk1Btn').addEventListener('click', () => GSTApp.gstr1.startBulkImport());
  document.getElementById('stopBulk1Btn').addEventListener('click', () => GSTApp.gstr1.stopBulkImport());
  ['bulk1FilterB2b', 'bulk1FilterHsn', 'bulk1FilterDoc'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => GSTApp.gstr1.renderBulkPreview());
  });
  document.getElementById('bulk1CheckAll')?.addEventListener('change', e => {
    GSTApp.gstr1.toggleAllBulkReady(e.target.checked);
  });

  // GSTR-7 controls + persist selected FY/Period per GSTIN + auto-fetch
  document.getElementById('fy7Select').addEventListener('change', () => {
    GSTApp.gstr7.onFyChange();
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) {
      sessionStorage.setItem(`gst7_fy_${g}`, document.getElementById('fy7Select').value);
      sessionStorage.setItem(`gst7_prd_${g}`, document.getElementById('period7Select').value);
    }
    GSTApp.gstr7.fetchReturn();
  });
  document.getElementById('period7Select').addEventListener('change', () => {
    const g = GSTApp.state.ustatus?.gstin || '';
    if (g) sessionStorage.setItem(`gst7_prd_${g}`, document.getElementById('period7Select').value);
    GSTApp.gstr7.fetchReturn();
  });
  document.getElementById('download7PdfBtn').addEventListener('click', () => GSTApp.gstr7.downloadPdf());
  document.getElementById('download7ExcelBtn').addEventListener('click', () => GSTApp.gstr7.downloadExcel());
  document.getElementById('download7JsonBtn').addEventListener('click', () => GSTApp.gstr7.downloadJson());
  const bulk7Modal = document.getElementById('bulk7Modal');
  const closeBulk7 = () => { if (!document.getElementById('bulk7DownloadBtn').disabled) bulk7Modal.classList.remove('open'); };
  document.getElementById('openBulk7ModalBtn').addEventListener('click', () => {
    GSTApp.gstr7.populateBulkMonths();
    const a = document.getElementById('bulk7Alert');
    if (a) { a.className = 'alert'; a.textContent = ''; }
    bulk7Modal.classList.add('open');
  });
  document.getElementById('closeBulk7ModalBtn').addEventListener('click', closeBulk7);
  document.getElementById('cancelBulk7ModalBtn').addEventListener('click', closeBulk7);
  bulk7Modal.addEventListener('click', e => { if (e.target === bulk7Modal) closeBulk7(); });
  document.getElementById('bulk7DownloadBtn').addEventListener('click', () => GSTApp.gstr7.bulkDownload());

  // GSTR-7 Add TDS Voucher modal (do NOT close on outside backdrop click)
  const add7Modal = document.getElementById('add7Modal');
  const closeAdd7 = () => { if (!document.getElementById('saveAdd7Btn').disabled) add7Modal.classList.remove('open'); };
  document.getElementById('closeAdd7ModalBtn').addEventListener('click', closeAdd7);
  document.getElementById('cancelAdd7ModalBtn').addEventListener('click', closeAdd7);
  document.getElementById('add7LookupBtn').addEventListener('click', () => GSTApp.gstr7.lookupDeducteeName());
  document.getElementById('add7Ctin').addEventListener('input', () => GSTApp.gstr7.onCtinInput());
  document.getElementById('add7Ctin').addEventListener('focus', () => GSTApp.gstr7.onCtinInput());
  document.getElementById('add7Ctin').addEventListener('blur', () => {
    setTimeout(() => {
      document.getElementById('add7CtinSuggest')?.classList.add('hidden');
      GSTApp.gstr7.lookupDeducteeName();
    }, 150);
  });
  document.getElementById('add7Idt').addEventListener('input', e => GSTApp.gstr7.formatDateInput(e.target));
  document.getElementById('add7IdtCalBtn').addEventListener('click', () => {
    const pk = document.getElementById('add7IdtPicker');
    if (pk && typeof pk.showPicker === 'function') pk.showPicker();
    else if (pk) pk.click();
  });
  document.getElementById('add7IdtPicker').addEventListener('change', e => {
    const v = e.target.value || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split('-');
      document.getElementById('add7Idt').value = `${d}-${m}-${y}`;
    }
  });
  ['add7Ival', 'add7AmtDed', 'add7Igst', 'add7Cgst', 'add7Sgst'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('blur', () => GSTApp.gstr7.formatMoneyInput(el));
  });
  document.getElementById('add7AutoTdsBtn').addEventListener('click', () => GSTApp.gstr7.autoCalcTds());
  document.getElementById('add7Cgst').addEventListener('input', e => {
    document.getElementById('add7Sgst').value = e.target.value;
  });
  document.getElementById('add7Sgst').addEventListener('input', e => {
    document.getElementById('add7Cgst').value = e.target.value;
  });
  document.getElementById('saveAdd7Btn').addEventListener('click', () => GSTApp.gstr7.saveVoucher());

  try {
    const init = window.__INITIAL_AUTH__;
    if (init && typeof init === 'object') {
      const s = GSTApp.state;
      s.appAuthenticated = Boolean(init.app_authenticated);
      s.appUser = init.app_user || null;
      s.gstAuthenticated = Boolean(init.gst_authenticated);
      s.loggedIn = s.gstAuthenticated;
      s.activeClient = init.active_client || null;
      s.ustatus = init.ustatus || null;
      const formWrap = document.getElementById('authFormWrap');
      const activeWrap = document.getElementById('authActiveWrap');
      const activeSum = document.getElementById('authActiveSummary');
      if (s.gstAuthenticated) {
        if (formWrap) formWrap.classList.add('hidden');
        if (activeWrap) activeWrap.classList.remove('hidden');
        if (activeSum) {
          activeSum.textContent = `Authenticated as ${s.ustatus?.bname || 'Taxpayer'} (GSTIN: ${s.ustatus?.gstin || 'N/A'}).`;
        }
      } else {
        if (formWrap) formWrap.classList.remove('hidden');
        if (activeWrap) activeWrap.classList.add('hidden');
      }
      GSTApp.applyPermissions();
      GSTApp.auth.renderSelectedClient();
      GSTApp.dashboard.updateMeta(s);
      if (s.gstAuthenticated && init.dropdown) {
        s.userType = init.dropdown?.data?.user_type || s.ustatus?.utype || '';
        if (GSTApp.gstr3b) GSTApp.gstr3b.populateDropdown(init.dropdown);
        if (GSTApp.gstr2b) GSTApp.gstr2b.populateDropdown(init.dropdown);
        if (GSTApp.gstr1) GSTApp.gstr1.populateDropdown(init.dropdown);
        if (GSTApp.gstr7) GSTApp.gstr7.populateDropdown(init.dropdown);
        GSTApp.restoreSavedPeriods();
        s._loaded.periods = true;
      }
      GSTApp.switchView(init.initial_view || 'app-login', false);
    } else {
      await GSTApp.syncAuthAndRoute();
    }
  } catch (_err) {
    GSTApp.applyPermissions();
    GSTApp.switchView('app-login', false);
  } finally {
    requestAnimationFrame(() => document.documentElement.removeAttribute('data-preload'));
  }
})();
