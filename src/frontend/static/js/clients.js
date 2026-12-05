window.GSTApp = window.GSTApp || {};

GSTApp.clients = {
  items: [],
  editingId: null,
  deletingId: null,

  async load(query = '') {
    const tbody = document.getElementById('clientsTableBody');
    const empty = document.getElementById('clientsEmpty');
    const wrap = document.getElementById('clientsTableWrap');
    const skel = document.getElementById('clientsSkeleton');
    if (!tbody) return;
    if (skel) skel.classList.remove('hidden');
    if (empty) empty.classList.add('hidden');
    if (wrap) wrap.classList.add('hidden');
    try {
      const res = await GSTApp.api.listClients(query);
      this.items = res.clients || [];
      if (res.active_client) {
        GSTApp.state.activeClient = res.active_client;
        GSTApp.dashboard.updateMeta(GSTApp.state);
      }
      this.render();
    } catch (err) {
      if (empty) {
        empty.textContent = err.message || 'Could not load clients.';
        empty.classList.remove('hidden');
      }
      if (wrap) wrap.classList.add('hidden');
    } finally {
      if (skel) skel.classList.add('hidden');
    }
  },

  render() {
    const tbody = document.getElementById('clientsTableBody');
    const empty = document.getElementById('clientsEmpty');
    const wrap = document.getElementById('clientsTableWrap');
    const esc = GSTApp.esc;
    const activeId = GSTApp.state.activeClient?.id;

    if (!this.items.length) {
      tbody.innerHTML = '';
      empty.classList.remove('hidden');
      wrap.classList.add('hidden');
      return;
    }
    empty.classList.add('hidden');
    wrap.classList.remove('hidden');

    tbody.innerHTML = this.items.map(c => {
      const isActive = activeId && Number(activeId) === Number(c.id);
      const isInactive = c.status !== 'Active';
      const statusPill = isInactive
        ? '<span class="pill warn"><span class="dot"></span>Inactive</span>'
        : '<span class="pill ok"><span class="dot"></span>Active</span>';
      const activeBadge = isActive
        ? `<span class="pill ok" style="margin-left:6px;">${GSTApp.state.gstAuthenticated ? 'GST Connected' : 'Selected'}</span>`
        : '';
      const created = (c.created_at || '').slice(0, 10) || 'N/A';

      return `
        <tr class="${isActive ? 'client-row-active' : ''}">
          <td><strong>${esc(c.sr_no)}</strong></td>
          <td><strong>${esc(c.client_name)}</strong>${activeBadge}</td>
          <td>${esc(c.gst_trade_name || 'Pending Login')}</td>
          <td>${c.gstin ? `<code>${esc(c.gstin)}</code>` : '<span class="muted">Auto-loads on login</span>'}</td>
          <td>${esc(c.gst_username_masked || c.gst_username)}</td>
          <td>${statusPill}</td>
          <td>${esc(created)}</td>
          <td>
            <div class="actions no-top" style="gap:6px;">
              <button class="btn" type="button" data-client-login="${c.id}" ${isInactive ? 'disabled title="Activate client first"' : ''}>Login</button>
              <button class="btn sec" type="button" data-client-edit="${c.id}">Edit</button>
              <button class="btn danger" type="button" data-client-delete="${c.id}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-client-login]').forEach(btn => {
      btn.addEventListener('click', () => this.startLogin(Number(btn.dataset.clientLogin)));
    });
    tbody.querySelectorAll('[data-client-edit]').forEach(btn => {
      btn.addEventListener('click', () => this.openEditModal(Number(btn.dataset.clientEdit)));
    });
    tbody.querySelectorAll('[data-client-delete]').forEach(btn => {
      btn.addEventListener('click', () => this.openDeleteModal(Number(btn.dataset.clientDelete)));
    });
  },

  openAddModal() {
    this.editingId = null;
    document.getElementById('clientModalTitle').textContent = 'Add GST Client';
    document.getElementById('clientNameInput').value = '';
    document.getElementById('clientTradeInput').value = '';
    document.getElementById('clientGstinInput').value = '';
    document.getElementById('clientTradeWrap').classList.add('hidden');
    document.getElementById('clientGstinWrap').classList.add('hidden');
    document.getElementById('clientUserInput').value = '';
    document.getElementById('clientPwdInput').value = '';
    document.getElementById('clientPwdInput').placeholder = 'Enter GST Portal password';
    document.getElementById('clientPwdHint').textContent = 'Enter GST Username & Password. GSTIN and Trade Name load automatically after GST login.';
    document.getElementById('clientStatusSelect').value = 'Active';
    document.getElementById('clientModalAlert').className = 'alert';
    document.getElementById('clientModalAlert').textContent = '';
    document.getElementById('clientModal').classList.add('open');
  },

  openEditModal(id) {
    const c = this.items.find(x => Number(x.id) === Number(id));
    if (!c) return;
    this.editingId = c.id;
    document.getElementById('clientModalTitle').textContent = `Edit Client (Sr. No. ${c.sr_no})`;
    document.getElementById('clientTradeWrap').classList.remove('hidden');
    document.getElementById('clientGstinWrap').classList.remove('hidden');
    document.getElementById('clientNameInput').value = c.client_name || '';
    document.getElementById('clientTradeInput').value = c.gst_trade_name || '';
    document.getElementById('clientGstinInput').value = c.gstin || '';
    document.getElementById('clientUserInput').value = c.gst_username || '';
    document.getElementById('clientPwdInput').value = '';
    document.getElementById('clientPwdInput').placeholder = 'Leave blank to keep existing password';
    document.getElementById('clientPwdHint').textContent = 'Existing password is never displayed. Enter a new one only if changing it.';
    document.getElementById('clientStatusSelect').value = c.status || 'Active';
    document.getElementById('clientModalAlert').className = 'alert';
    document.getElementById('clientModalAlert').textContent = '';
    document.getElementById('clientModal').classList.add('open');
  },

  closeModal() {
    document.getElementById('clientModal').classList.remove('open');
  },

  async saveModal() {
    const payload = {
      client_name: document.getElementById('clientNameInput').value.trim(),
      gst_trade_name: document.getElementById('clientTradeInput').value.trim(),
      gstin: document.getElementById('clientGstinInput').value.trim().toUpperCase(),
      gst_username: document.getElementById('clientUserInput').value.trim(),
      gst_password: document.getElementById('clientPwdInput').value,
      status: document.getElementById('clientStatusSelect').value,
    };
    const btn = document.getElementById('saveClientBtn');
    btn.disabled = true;
    try {
      if (this.editingId) {
        await GSTApp.api.updateClient(this.editingId, payload);
        GSTApp.toast('Client updated successfully', 'ok');
      } else {
        await GSTApp.api.createClient(payload);
        GSTApp.toast('Client added successfully', 'ok');
      }
      this.closeModal();
      await this.load(document.getElementById('clientSearchInput').value);
    } catch (err) {
      GSTApp.setAlert('clientModalAlert', err.message || 'Could not save client.', false);
    } finally {
      btn.disabled = false;
    }
  },

  openDeleteModal(id) {
    const c = this.items.find(x => Number(x.id) === Number(id));
    if (!c) return;
    this.deletingId = c.id;
    document.getElementById('deleteClientSummary').textContent =
      `Delete Sr. No. ${c.sr_no} — ${c.client_name} (${c.gstin})? This permanently removes the saved client and encrypted credentials.`;
    document.getElementById('deleteClientModal').classList.add('open');
  },

  closeDeleteModal() {
    this.deletingId = null;
    document.getElementById('deleteClientModal').classList.remove('open');
  },

  async confirmDelete() {
    if (!this.deletingId) return;
    const id = this.deletingId;
    const btn = document.getElementById('confirmDeleteClientBtn');
    btn.disabled = true;
    try {
      const wasActive = GSTApp.state.activeClient && Number(GSTApp.state.activeClient.id) === Number(id);
      await GSTApp.api.deleteClient(id);
      this.closeDeleteModal();
      if (wasActive) {
        GSTApp.auth.clearLocalGstState();
      }
      GSTApp.toast('Client deleted', 'ok');
      await this.load(document.getElementById('clientSearchInput').value);
    } catch (err) {
      GSTApp.toast(err.message || 'Delete failed', 'err');
    } finally {
      btn.disabled = false;
    }
  },

  async startLogin(id) {
    try {
      const res = await GSTApp.api.selectClient(id);
      GSTApp.auth.clearLocalGstState();
      GSTApp.state.activeClient = res.client;
      GSTApp.auth.renderSelectedClient();
      GSTApp.dashboard.updateMeta(GSTApp.state);
      GSTApp.switchView('auth');
      await GSTApp.auth.loadCaptcha();
      const cap = document.getElementById('captchaInput');
      if (cap) cap.focus();
    } catch (err) {
      GSTApp.toast(err.message || 'Could not select client', 'err');
    }
  },

  async loadBackups() {
    const list = document.getElementById('backupList');
    if (!list) return;
    try {
      const res = await GSTApp.api.listBackups();
      const backups = res.backups || [];
      if (!backups.length) {
        list.innerHTML = '<div class="muted">No backups created yet.</div>';
        return;
      }
      const esc = GSTApp.esc;
      list.innerHTML = backups.map(b => `
        <div class="backup-row">
          <div>
            <strong>${esc(b.filename)}</strong>
            <span class="muted"> (${Math.round((b.size_bytes || 0) / 1024)} KB)</span>
          </div>
          <div class="actions no-top" style="gap:8px;">
            <a class="btn sec" href="/api/clients/backups/${encodeURIComponent(b.filename)}">Download</a>
            <button class="btn danger" type="button" data-restore-backup="${esc(b.filename)}">Restore</button>
          </div>
        </div>
      `).join('');
      list.querySelectorAll('[data-restore-backup]').forEach(btn => {
        btn.addEventListener('click', () => this.restoreBackup(btn.dataset.restoreBackup));
      });
    } catch (err) {
      list.innerHTML = `<div class="muted">${GSTApp.esc(err.message)}</div>`;
    }
  },

  async createBackup() {
    try {
      const res = await GSTApp.api.createBackup();
      GSTApp.toast(`Backup created: ${res.filename}`, 'ok');
      await this.loadBackups();
    } catch (err) {
      GSTApp.toast(err.message || 'Backup failed', 'err');
    }
  },

  async restoreBackup(filename) {
    if (!window.confirm(`Restore database and encryption key from ${filename}? Active GST session will be closed.`)) {
      return;
    }
    try {
      await GSTApp.api.restoreBackup(filename);
      GSTApp.auth.clearLocalGstState();
      GSTApp.toast('Backup restored successfully', 'ok');
      await this.load();
      await this.loadBackups();
    } catch (err) {
      GSTApp.toast(err.message || 'Restore failed', 'err');
    }
  },
};
