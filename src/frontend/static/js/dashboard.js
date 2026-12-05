window.GSTApp = window.GSTApp || {};

GSTApp.dashboard = {
  updateMeta(state) {
    const u = state.ustatus || {};
    const ep = state.currentBundle?.endpoints || {};
    const form = ep.formdetails?.data || {};
    const gen = ep.getgenpdf?.data || {};
    const c = state.activeClient || null;

    document.getElementById('stat-gstin').textContent = u.gstin || c?.gstin || 'N/A';
    document.getElementById('stat-legal').textContent = gen.lglnm || form.ln || u.bname || c?.client_name || 'N/A';
    document.getElementById('stat-trade').textContent = gen.trdnm || form.tn || c?.gst_trade_name || 'N/A';
    document.getElementById('stat-session').textContent = state.loggedIn ? 'Active' : 'Not Connected';
    document.getElementById('stat-lastlogin').textContent = u.Llogin || 'N/A';
    const freqEl = document.getElementById('stat-freq');
    if (freqEl) freqEl.textContent = state.loggedIn ? (state.filingPrefLabel || 'N/A') : 'N/A';

    const fySel = document.getElementById('fySelect')?.value || form.fy;
    const prd = state.currentPeriod || form.fp;
    document.getElementById('stat-period').textContent = (fySel || prd) ? `${fySel || 'N/A'} / ${prd || 'N/A'}` : 'N/A';
    document.getElementById('stat-filing').textContent = form.status || 'N/A';
    const arn = gen.arn || form.arn;
    const fdt = gen.arnDt || form.fil_dt;
    document.getElementById('stat-arn').textContent = arn ? `${arn} (${fdt || 'N/A'})` : 'N/A';

    const pill = document.getElementById('sessionPill');
    const nextPillCls = 'pill ' + (state.loggedIn ? 'ok' : 'warn') + ' app-only' + (state.appAuthenticated ? '' : ' hidden');
    if (pill && pill.className !== nextPillCls) pill.className = nextPillCls;

    const pillText = document.getElementById('sessionPillText');
    const nextPillText = state.loggedIn ? 'GST Connected' : 'GST Disconnected';
    if (pillText && pillText.textContent !== nextPillText) pillText.textContent = nextPillText;

    const gstinPill = document.getElementById('gstinPill');
    const nextGstinText = 'GSTIN: ' + (u.gstin || c?.gstin || 'N/A');
    if (gstinPill && gstinPill.textContent !== nextGstinText) gstinPill.textContent = nextGstinText;

    const clientPill = document.getElementById('activeClientPill');
    if (clientPill) {
      if (c) {
        const trade = c.gst_trade_name ? ` • ${c.gst_trade_name}` : '';
        const nextClientText = `Client: ${c.client_name}${trade}`;
        if (clientPill.textContent !== nextClientText) clientPill.textContent = nextClientText;
        clientPill.classList.remove('hidden');
      } else {
        clientPill.classList.add('hidden');
      }
    }

    const appUserEl = document.getElementById('appAdminLabel');
    if (appUserEl) {
      appUserEl.textContent = state.appUser ? `Admin: ${state.appUser.username}` : '';
    }
  },

  renderSnapshot(snap) {
    const box = document.getElementById('snapshotContainer');
    const forms = snap?.data?.formNames;
    if (!Array.isArray(forms) || !forms.length) {
      box.innerHTML = '<div class="empty">No filing snapshot returned by the portal.</div>';
      return;
    }
    const esc = GSTApp.esc;
    let html = '';
    for (const f of forms) {
      html += `<h3 style="margin-top:12px;">${esc(f.formName)}</h3><div class="table-wrap"><table><thead><tr><th>Period</th><th>Status</th><th>Filing Date</th></tr></thead><tbody>`;
      for (const p of (f.retPrds || [])) {
        html += `<tr><td>${esc(p.monthYearName)}</td><td>${esc(p.filingStatus || p.status)}</td><td>${esc(p.filingDate)}</td></tr>`;
      }
      html += '</tbody></table></div>';
    }
    box.innerHTML = html;
  },
};
