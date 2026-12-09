window.GSTApp = window.GSTApp || {};

GSTApp.gstr1 = {
  years: [],
  currentBundle: null,
  currentPeriod: '',
  mainTab: 'summary',
  allSubTab: 'suppliers',
  isFullScreen: false,
  selectedCounterparty: null,
  supPage: 1,
  docPage: 1,
  pageSize: 10,
  filterSection: 'ALL',
  filterQuery: '',
  rateCache: {},
  lastRecipientGstin: '',

  populateDropdown(dd) {
    const ddData = dd?.data || {};
    this.years = ddData.raw_years || ddData.Years || [];
    const badge = document.getElementById('gstr1FreqBadge');
    if (badge) {
      const label = ddData.filing_pref_label;
      if (label) {
        badge.textContent = `Filing Mode: ${label}`;
        badge.className = 'pill ' + (ddData.filing_pref === 'Q' ? 'warn' : 'ok');
      } else {
        badge.classList.add('hidden');
      }
    }
    const fySel = document.getElementById('fy1Select');
    if (!fySel) return;
    fySel.innerHTML = '';
    for (const y of this.years) {
      const opt = document.createElement('option');
      opt.value = y.year || '';
      opt.textContent = y.year || 'N/A';
      fySel.appendChild(opt);
    }
    this.onFyChange();
    this.populateBulkMonths();
  },

  onFyChange() {
    const fy = document.getElementById('fy1Select')?.value || '';
    const pSel = document.getElementById('period1Select');
    if (!pSel) return;
    pSel.innerHTML = '';
    const match = this.years.find(y => y.year === fy);
    for (const m of (match?.months || [])) {
      const opt = document.createElement('option');
      opt.value = m.value || '';
      const label = m.gstr1_label || (m.freq === 'Q' ? `${m.month || 'N/A'} [Q]` : (m.month || 'N/A'));
      opt.textContent = `${label} (${m.value || 'N/A'})`;
      pSel.appendChild(opt);
    }
  },

  populateBulkMonths() {
    const years = this.years || [];
    const fromFy = document.getElementById('bulk1FromFySelect');
    const toFy = document.getElementById('bulk1ToFySelect');
    const fromSel = document.getElementById('bulk1FromSelect');
    const toSel = document.getElementById('bulk1ToSelect');
    if (!fromSel || !toSel) return;

    const fillMonthsForFy = (fyVal, sel, pickLast = false) => {
      sel.innerHTML = '';
      const match = years.find(y => y.year === fyVal);
      for (const m of (match?.months || [])) {
        if (m.value && /^\d{6}$/.test(m.value)) {
          const opt = document.createElement('option');
          opt.value = m.value;
          opt.textContent = `${m.month || m.value} (${m.value})`;
          sel.appendChild(opt);
        }
      }
      if (sel.options.length) sel.selectedIndex = pickLast ? sel.options.length - 1 : 0;
    };

    if (fromFy && toFy) {
      fromFy.innerHTML = '';
      toFy.innerHTML = '';
      for (const y of years) {
        const o1 = document.createElement('option');
        o1.value = y.year || '';
        o1.textContent = y.year || 'N/A';
        fromFy.appendChild(o1);
        const o2 = document.createElement('option');
        o2.value = y.year || '';
        o2.textContent = y.year || 'N/A';
        toFy.appendChild(o2);
      }
      if (years.length) {
        fromFy.selectedIndex = 0;
        toFy.selectedIndex = 0;
        fillMonthsForFy(fromFy.value, fromSel, false);
        fillMonthsForFy(toFy.value, toSel, true);
      }
      fromFy.onchange = () => fillMonthsForFy(fromFy.value, fromSel, false);
      toFy.onchange = () => fillMonthsForFy(toFy.value, toSel, true);
    }
  },

  applyBulkPreset(preset) {
    const years = this.years || [];
    if (!years.length) return;
    const fromFy = document.getElementById('bulk1FromFySelect');
    const toFy = document.getElementById('bulk1ToFySelect');
    const fromSel = document.getElementById('bulk1FromSelect');
    const toSel = document.getElementById('bulk1ToSelect');
    if (!fromFy || !toFy || !fromSel || !toSel) return;

    const setFyPair = (fIdx, tIdx) => {
      fromFy.selectedIndex = fIdx;
      toFy.selectedIndex = tIdx;
      fromFy.onchange();
      toFy.onchange();
    };

    if (preset === 'curr_fy') {
      setFyPair(0, 0);
    } else if (preset === 'prev_fy' && years.length > 1) {
      setFyPair(1, 1);
    } else {
      const flat = [];
      for (const y of years) {
        for (const m of (y.months || [])) {
          if (m.value && /^\d{6}$/.test(m.value)) flat.push({ fy: y.year, prd: m.value });
        }
      }
      if (!flat.length) return;
      const count = preset === 'last_3' ? 3 : 6;
      const slice = flat.slice(-count);
      fromFy.value = slice[0].fy;
      fromFy.onchange();
      fromSel.value = slice[0].prd;
      toFy.value = slice[slice.length - 1].fy;
      toFy.onchange();
      toSel.value = slice[slice.length - 1].prd;
    }
  },

  fmt(n) {
    const num = Number(n || 0);
    return (isNaN(num) ? 0 : num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  numCell(n, highlight = true) {
    const val = Number(n || 0);
    const cls = highlight && Math.abs(val) > 0.0001 ? 'gstr1-num-pos' : 'gstr1-num-zero';
    return `<td class="num ${cls}">${this.fmt(val)}</td>`;
  },

  esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  clearSheet() {
    this.currentBundle = null;
    this.currentPeriod = '';
    this.selectedCounterparty = null;
    this.drilldownFromSuppliers = false;
    this.isFullScreen = false;
    this.filterSection = 'ALL';
    this.filterQuery = '';
    this.supPage = 1;
    this.docPage = 1;
    this.rateCache = {};
    this.lastRecipientGstin = '';
    const wrap = document.getElementById('gstr1SheetWrap');
    const empty = document.getElementById('gstr1Empty');
    const alertBox = document.getElementById('gstr1Alert');
    const skel = document.getElementById('gstr1Skeleton');
    if (wrap) { wrap.innerHTML = ''; wrap.classList.add('hidden'); }
    if (empty) empty.classList.remove('hidden');
    if (skel) skel.classList.add('hidden');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    ['download1PdfBtn', 'download1ExcelBtn', 'download1JsonBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = true;
    });
  },

  async fetchReturn() {
    const period = document.getElementById('period1Select')?.value || '';
    if (!period) return;
    const alertBox = document.getElementById('gstr1Alert');
    const skel = document.getElementById('gstr1Skeleton');
    const empty = document.getElementById('gstr1Empty');
    const wrap = document.getElementById('gstr1SheetWrap');
    const pdfBtn = document.getElementById('download1PdfBtn');
    const xlsBtn = document.getElementById('download1ExcelBtn');
    const jsonBtn = document.getElementById('download1JsonBtn');

    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (empty) empty.classList.add('hidden');
    if (wrap) wrap.classList.add('hidden');
    if (skel) skel.classList.remove('hidden');
    if (pdfBtn) pdfBtn.disabled = true;
    if (xlsBtn) xlsBtn.disabled = true;
    if (jsonBtn) jsonBtn.disabled = true;

    try {
      const data = await GSTApp.api.getGstr1(period);
      this.currentBundle = data;
      this.currentPeriod = period;
      this.selectedCounterparty = null;
      this.filterSection = 'ALL';
      this.filterQuery = '';
      this.supPage = 1;
      this.docPage = 1;
      this.rateCache = {};
      if (skel) skel.classList.add('hidden');
      this.renderSheet(data);
      if (pdfBtn) pdfBtn.disabled = false;
      if (xlsBtn) xlsBtn.disabled = false;
      if (jsonBtn) jsonBtn.disabled = false;
    } catch (err) {
      if (skel) skel.classList.add('hidden');
      if (empty) empty.classList.remove('hidden');
      if (alertBox) {
        alertBox.className = 'alert err';
        alertBox.textContent = err.message || 'Failed to load GSTR-1 details.';
      }
      GSTApp.toast(err.message || 'Failed to load GSTR-1 details.', 'err');
    }
  },

  _getFilteredSuppliers() {
    const sups = this.currentBundle?.suppliers || [];
    const q = this.filterQuery.trim().toLowerCase();
    return sups.filter(s => {
      if (this.filterSection !== 'ALL' && s.section !== this.filterSection) return false;
      if (!q) return true;
      return (s.ctin || '').toLowerCase().includes(q) || (s.trdnm || '').toLowerCase().includes(q);
    });
  },

  _getFilteredInvoices() {
    const invs = this.currentBundle?.invoices || [];
    const q = this.filterQuery.trim().toLowerCase();
    return invs.filter(i => {
      if (this.selectedCounterparty && i.ctin !== this.selectedCounterparty) return false;
      if (this.filterSection !== 'ALL' && i.section !== this.filterSection) return false;
      if (!q) return true;
      return (i.ctin || '').toLowerCase().includes(q) || (i.trdnm || '').toLowerCase().includes(q) || (i.inum || '').toLowerCase().includes(q);
    });
  },

  renderSheet(bundle) {
    const wrap = document.getElementById('gstr1SheetWrap');
    const empty = document.getElementById('gstr1Empty');
    if (!wrap) return;
    if (!bundle) {
      wrap.classList.add('hidden');
      if (empty) empty.classList.remove('hidden');
      return;
    }
    if (empty) empty.classList.add('hidden');
    wrap.classList.remove('hidden');

    const bif = bundle.bifurcation || {};
    const totals = bundle.totals || {};
    const badgeCls = bif.is_composition ? 'comp' : (bif.is_qrmp ? 'qrmp' : 'regular');
    const statusLabel = bif.filing_status === 'FIL' ? 'Filed' : (bif.filing_status === 'NF' ? 'Not Filed' : (bif.filing_status || 'N/A'));
    const totTax = (totals.igst || 0) + (totals.cgst || 0) + (totals.sgst || 0) + (totals.cess || 0);

    let html = `
      <div class="gstr1-regime-bar">
        <span class="gstr1-badge ${badgeCls}">${this.esc(bif.filing_mode || 'Regular • GSTR-1')}</span>
        <span class="gstr1-badge">Form: ${this.esc(bif.return_form || 'GSTR-1')}</span>
        <span class="gstr1-badge">Status: ${this.esc(statusLabel)}</span>
        ${bif.due_dt ? `<span class="gstr1-badge">Due: ${this.esc(bif.due_dt)}</span>` : ''}
        ${bif.fil_dt ? `<span class="gstr1-badge">Filed: ${this.esc(bif.fil_dt)}</span>` : ''}
        ${bif.arn ? `<span class="gstr1-badge">ARN: ${this.esc(bif.arn)}</span>` : ''}
      </div>
      <div class="gstr1-meta-grid">
        <div class="gstr1-meta-item"><span class="muted">GSTIN</span><strong>${this.esc(bundle.gstin || 'N/A')}</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Legal Name</span><strong>${this.esc(bundle.lglnm || 'N/A')}</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Trade Name</span><strong>${this.esc(bundle.trdnm || 'N/A')}</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Period</span><strong>${this.esc(bundle.fm || '')} (${this.esc(bundle.rtn_prd || '')})</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Taxable Value</span><strong class="gstr1-num-pos">₹${this.fmt(totals.txval)}</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Total Tax</span><strong class="gstr1-num-pos">₹${this.fmt(totTax)}</strong></div>
      </div>`;

    if (bif.is_composition) {
      html += `
        <div class="alert warn" style="display:block; margin-top:12px;">
          This taxpayer is registered under the <strong>Composition Scheme (Quarterly CMP-08 / GSTR-4)</strong> and does not file GSTR-1.
        </div>`;
      wrap.innerHTML = html;
      return;
    }

    const invs = bundle.invoices || [];
    html += `
      <div class="gstr2b-tabs" style="margin-top:14px;">
        <button class="gstr2b-tab ${this.mainTab === 'summary' ? 'active' : ''}" data-g1-tab="summary" type="button">SUMMARY</button>
        <button class="gstr2b-tab ${this.mainTab === 'all' ? 'active' : ''}" data-g1-tab="all" type="button">ALL TABLES (${invs.length} Records)</button>
      </div>`;

    if (this.mainTab === 'summary') {
      const secs = bundle.summary_sections || [];
      const cntBySec = {};
      secs.forEach(s => { cntBySec[String(s.sec_name || '').toUpperCase()] = Number(s.ttl_rec || 0); });
      const isIff = Boolean(bundle.bifurcation?.is_iff || String(bundle.bifurcation?.return_form || '').toUpperCase() === 'IFF');
      const allAddTiles = [
        { sec: 'B2B', label: '4A, 4B, 6B, 6C - B2B, SEZ, DE Invoices', cnt: (cntBySec.B2B || 0) + (cntBySec.SEZWP || 0) + (cntBySec.SEZWOP || 0) + (cntBySec.DE || 0) },
        { sec: 'B2CL', label: '5 - B2C (Large) Invoices', cnt: cntBySec.B2CL || 0 },
        { sec: 'EXP', label: '6A - Exports Invoices', cnt: cntBySec.EXP || 0 },
        { sec: 'B2CS', label: '7 - B2C (Others)', cnt: cntBySec.B2CS || 0 },
        { sec: 'NIL', label: '8A, 8B, 8C, 8D - Nil Rated Supplies', cnt: cntBySec.NIL || 0 },
        { sec: 'CDNR', label: '9B - Credit / Debit Notes (Registered)', cnt: cntBySec.CDNR || 0 },
        { sec: 'CDNUR', label: '9B - Credit / Debit Notes (Unregistered)', cnt: cntBySec.CDNUR || 0 },
        { sec: 'AT', label: '11A(1), 11A(2) - Tax Liability (Advances Received)', cnt: cntBySec.AT || 0 },
        { sec: 'TXPD', label: '11B(1), 11B(2) - Adjustment of Advances', cnt: cntBySec.TXPD || 0 },
        { sec: 'HSN', label: '12 - HSN-wise summary of outward supplies', cnt: cntBySec.HSN || 0 },
        { sec: 'DOC', label: '13 - Documents Issued', cnt: cntBySec.DOC || 0 },
        { sec: 'SUPECOM', label: '14 - Supplies made through ECO', cnt: cntBySec.SUPECOM || 0 },
        { sec: 'ECOM', label: '15 - Supplies U/s 9(5)', cnt: cntBySec.ECOM || 0 },
      ];
      const addTiles = isIff ? allAddTiles.filter(t => ['B2B', 'CDNR', 'ECOM'].includes(t.sec)) : allAddTiles;
      const allAmendTiles = [
        { sec: 'B2BA', label: '9A - Amended B2B Invoices', cnt: cntBySec.B2BA || 0 },
        { sec: 'B2CLA', label: '9A - Amended B2C (Large) Invoices', cnt: cntBySec.B2CLA || 0 },
        { sec: 'EXPA', label: '9A - Amended Exports Invoices', cnt: cntBySec.EXPA || 0 },
        { sec: 'CDNRA', label: '9C - Amended Credit/Debit Notes (Reg)', cnt: cntBySec.CDNRA || 0 },
        { sec: 'CDNURA', label: '9C - Amended Credit/Debit Notes (Unreg)', cnt: cntBySec.CDNURA || 0 },
        { sec: 'B2CSA', label: '10 - Amended B2C (Others)', cnt: cntBySec.B2CSA || 0 },
        { sec: 'ATA', label: '11A - Amended Tax Liability (Advances)', cnt: cntBySec.ATA || 0 },
        { sec: 'TXPDA', label: '11B - Amended Adjustment of Advances', cnt: cntBySec.TXPDA || 0 },
      ];
      const amendTiles = isIff ? allAmendTiles.filter(t => ['B2BA', 'CDNRA'].includes(t.sec)) : allAmendTiles;
      const totalAddCnt = addTiles.reduce((a, t) => a + t.cnt, 0);
      const isFiledLockedSum = String(bundle.bifurcation?.status || '').toUpperCase().includes('FILED');
      html += `
        <div class="g1-portal-section">
          <button type="button" class="g1-portal-bar" id="g1ToggleAddTiles">
            <span>ADD RECORD DETAILS</span>
            <span>${this._showAmendTiles === false ? '▾' : '▴'}</span>
          </button>
          <div class="g1-tile-grid" id="g1AddTilesGrid">
            ${addTiles.map(t => `
              <div class="g1-tile" data-g1-tile="${t.sec}" title="Open ${this.esc(t.label)}">
                <div class="g1-tile-head">${this.esc(t.label)}</div>
                <div class="g1-tile-body">
                  <span class="g1-tile-dot ${t.cnt ? '' : 'zero'}">✓</span>
                  <span>${t.cnt}</span>
                </div>
              </div>`).join('')}
          </div>
        </div>
        <div class="g1-portal-section">
          <button type="button" class="g1-portal-bar" id="g1ToggleAmendTiles">
            <span>AMEND RECORD DETAILS</span>
            <span>${this._showAmendTiles ? '▴' : '▾'}</span>
          </button>
          <div class="g1-tile-grid ${this._showAmendTiles ? '' : 'hidden'}" id="g1AmendTilesGrid">
            ${amendTiles.map(t => `
              <div class="g1-tile" data-g1-tile="${t.sec}">
                <div class="g1-tile-head">${this.esc(t.label)}</div>
                <div class="g1-tile-body">
                  <span class="g1-tile-dot ${t.cnt ? '' : 'zero'}">✓</span>
                  <span>${t.cnt}</span>
                </div>
              </div>`).join('')}
          </div>
        </div>
        <div class="actions no-top" style="margin-bottom:14px; gap:10px; flex-wrap:wrap; align-items:center;">
          ${this._renderActionButtons(isFiledLockedSum, 'g1Sum')}
          <span class="muted" style="margin-left:auto; font-size:12px;">Nil Return Eligible: <strong>${totalAddCnt === 0 && !isFiledLockedSum ? 'Yes' : 'No'}</strong></span>
        </div>
        <div class="gstr2b-table-scroll">
          <table class="gstr2b-data-table">
            <thead>
              <tr>
                <th>Section / Table</th>
                <th class="num">Records</th>
                <th class="num">Errors</th>
                <th class="num">Pending</th>
                <th class="num">Invoice Value (₹)</th>
                <th class="num">Taxable Value (₹)</th>
                <th class="num">IGST (₹)</th>
                <th class="num">CGST (₹)</th>
                <th class="num">SGST (₹)</th>
                <th class="num">Cess (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${secs.map(s => `
                <tr>
                  <td><strong>${this.esc(s.label || s.sec_name)}</strong></td>
                  <td class="num ${s.ttl_rec ? 'gstr1-num-pos' : 'gstr1-num-zero'}">${s.ttl_rec || 0}</td>
                  <td class="num ${s.err_cnt ? 'gstr1-num-pos' : 'gstr1-num-zero'}">${s.err_cnt || 0}</td>
                  <td class="num ${s.pen_cnt ? 'gstr1-num-pos' : 'gstr1-num-zero'}">${s.pen_cnt || 0}</td>
                  ${this.numCell(s.ttl_val)}
                  ${this.numCell(s.ttl_tax)}
                  ${this.numCell(s.ttl_igst)}
                  ${this.numCell(s.ttl_cgst)}
                  ${this.numCell(s.ttl_sgst)}
                  ${this.numCell(s.ttl_cess)}
                </tr>`).join('')}
              <tr style="font-weight:700; background:var(--panel);">
                <td>Total</td>
                <td class="num gstr1-num-pos">${totals.records || 0}</td>
                <td class="num gstr1-num-zero">-</td>
                <td class="num gstr1-num-zero">-</td>
                ${this.numCell(totals.val)}
                ${this.numCell(totals.txval)}
                ${this.numCell(totals.igst)}
                ${this.numCell(totals.cgst)}
                ${this.numCell(totals.sgst)}
                ${this.numCell(totals.cess)}
              </tr>
            </tbody>
          </table>
        </div>`;
      wrap.innerHTML = html;
      this._bindMainTabs();
      document.getElementById('g1ToggleAddTiles')?.addEventListener('click', () => {
        document.getElementById('g1AddTilesGrid')?.classList.toggle('hidden');
      });
      document.getElementById('g1ToggleAmendTiles')?.addEventListener('click', () => {
        this._showAmendTiles = !this._showAmendTiles;
        document.getElementById('g1AmendTilesGrid')?.classList.toggle('hidden');
      });
      document.querySelectorAll('[data-g1-tile]').forEach(tile => {
        tile.onclick = () => {
          const sec = tile.dataset.g1Tile;
          this.mainTab = 'all';
          this.allSubTab = sec === 'B2B' ? 'suppliers' : 'invoices';
          this.filterSection = sec || 'ALL';
          this.selectedCounterparty = null;
          this.docPage = 1;
          this.supPage = 1;
          this.renderSheet(this.currentBundle);
        };
      });
      const bindBtn = (id, fn) => { const b = document.getElementById(id); if (b) b.onclick = fn; };
      bindBtn('g1SumAddBtn', () => this.openAddModal(''));
      bindBtn('g1SumHsnBtn', () => this.openHsnModal());
      bindBtn('g1SumDocBtn', () => this.openDocModal());
      bindBtn('g1SumBulkBtn', () => this.openBulkImportModal());
      return;
    }

    const sups = bundle.suppliers || [];
    const secOpts = ['ALL', ...new Set(invs.map(i => i.section).filter(Boolean))];
    const filteredInvCount = this._getFilteredInvoices().length;
    const filteredSupCount = this._getFilteredSuppliers().length;

    html += `
      <div id="gstr1MainBody" class="${this.isFullScreen ? 'gstr2b-fullscreen' : ''}">
        <div class="gstr2b-subtabs">
          <button class="gstr2b-subtab ${this.allSubTab === 'suppliers' ? 'active' : ''}" data-g1-sub="suppliers" type="button">Counterparty wise (${filteredSupCount})</button>
          <button class="gstr2b-subtab ${this.allSubTab === 'invoices' ? 'active' : ''}" data-g1-sub="invoices" type="button">Document details (${filteredInvCount}${this.selectedCounterparty || this.filterQuery || this.filterSection !== 'ALL' ? ` / ${invs.length}` : ''})</button>
          <button class="gstr1-fs-btn" id="gstr1FsBtn" type="button">${this.isFullScreen ? '✕ Exit Full Screen' : '⛶ Full Screen'}</button>
        </div>
        ${this.selectedCounterparty ? `
          <div class="gstr2b-filter-chips">
            <span class="gstr2b-chip">
              Counterparty: ${this.esc(this.selectedCounterparty)}
              <button class="gstr2b-chip-close" id="g1ClearCptyBtn" type="button" title="Clear filter">&times;</button>
            </span>
          </div>` : ''}
        <div class="form-grid" style="margin-bottom:10px;">
          <div>
            <label for="g1FilterSection">Section</label>
            <select id="g1FilterSection">
              ${secOpts.map(s => `<option value="${this.esc(s)}" ${this.filterSection === s ? 'selected' : ''}>${this.esc(s)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="g1PageSize">Records Per Page</label>
            <select id="g1PageSize">
              ${[10, 25, 50, 100].map(sz => `<option value="${sz}" ${this.pageSize === sz ? 'selected' : ''}>${sz}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="g1SearchInput">Search GSTIN / Name / Invoice</label>
            <input id="g1SearchInput" type="text" value="${this.esc(this.filterQuery)}" placeholder="Filter rows...">
          </div>
        </div>
        <div id="gstr1TableWrap"></div>
      </div>`;

    wrap.innerHTML = html;
    if (GSTApp.enhanceSelects) GSTApp.enhanceSelects(wrap);
    this._bindMainTabs();
    this._bindAllControls();
    this._renderAllTable();
  },

  _renderAllTable() {
    const tableWrap = document.getElementById('gstr1TableWrap');
    if (!tableWrap || !this.currentBundle) return;

    const invs = this.currentBundle.invoices || [];
    const filteredSup = this._getFilteredSuppliers();
    const filteredInv = this._getFilteredInvoices();

    // Update subtab counts live without destroying input focus
    const supBtn = document.querySelector('[data-g1-sub="suppliers"]');
    if (supBtn) supBtn.textContent = `Counterparty wise (${filteredSup.length})`;
    const docBtn = document.querySelector('[data-g1-sub="invoices"]');
    if (docBtn) {
      const hasFilter = this.selectedCounterparty || this.filterQuery || this.filterSection !== 'ALL';
      docBtn.textContent = `Document details (${filteredInv.length}${hasFilter ? ` / ${invs.length}` : ''})`;
    }

    const isFiledLocked = ((this.currentBundle.bifurcation || {}).filing_status === 'FIL');

    if (this.allSubTab === 'suppliers') {
      const totalPages = Math.max(1, Math.ceil(filteredSup.length / this.pageSize));
      this.supPage = Math.min(this.supPage, totalPages);
      const start = (this.supPage - 1) * this.pageSize;
      const pageRows = filteredSup.slice(start, start + this.pageSize);
      tableWrap.innerHTML = `
        <div class="gstr2b-table-scroll">
          <table class="gstr2b-data-table">
            <thead>
              <tr>
                <th>S.NO.</th><th>Section</th><th>Recipient GSTIN</th><th>Trade/Legal Name</th>
                <th class="num">Invoices</th><th class="num">Invoice Value (₹)</th><th class="num">Taxable Value (₹)</th>
                <th class="num">IGST (₹)</th><th class="num">CGST (₹)</th><th class="num">SGST (₹)</th><th class="num">Cess (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${pageRows.length ? pageRows.map((s, idx) => `
                <tr>
                  <td>${start + idx + 1}</td>
                  <td>${this.esc(s.section)}</td>
                  <td><button class="supplier-gstin-link" data-g1-ctin="${this.esc(s.ctin)}" type="button">${this.esc(s.ctin)}</button></td>
                  <td class="gstr2b-col-name">${this.esc(s.trdnm)}</td>
                  <td class="num gstr1-num-pos">${s.proc_cnt}</td>
                  ${this.numCell(s.val)}
                  ${this.numCell(s.txval)}
                  ${this.numCell(s.igst)}
                  ${this.numCell(s.cgst)}
                  ${this.numCell(s.sgst)}
                  ${this.numCell(s.cess)}
                </tr>`).join('') : `<tr><td colspan="11" class="muted" style="text-align:center;">No counterparty records found.</td></tr>`}
            </tbody>
          </table>
        </div>
        <div class="gstr7-bottom-bar">
          <div class="gstr2b-pagination" style="border-top:0; padding:0;">
            <button class="gstr2b-page-btn" id="g1SupPrev" type="button" ${this.supPage <= 1 ? 'disabled' : ''}>Prev</button>
            <span class="muted">Page ${this.supPage} of ${totalPages} (${filteredSup.length} recipients)</span>
            <button class="gstr2b-page-btn" id="g1SupNext" type="button" ${this.supPage >= totalPages ? 'disabled' : ''}>Next</button>
          </div>
          <div class="actions no-top" style="gap:10px; flex-wrap:wrap;">
            ${this._renderActionButtons(isFiledLocked, 'g1Bottom')}
          </div>
        </div>`;
    } else {
      const totalPages = Math.max(1, Math.ceil(filteredInv.length / this.pageSize));
      this.docPage = Math.min(this.docPage, totalPages);
      const start = (this.docPage - 1) * this.pageSize;
      const pageRows = filteredInv.slice(start, start + this.pageSize);
      tableWrap.innerHTML = `
        <div class="gstr2b-table-scroll">
          <table class="gstr2b-data-table">
            <thead>
              <tr>
                <th>S.NO.</th><th>Section</th><th>GSTIN / Ref</th><th>Trade Name / Detail</th>
                <th>Invoice / Note No.</th><th>Date / Info</th><th>Type</th><th>POS</th><th>RCM</th>
                <th class="num">Invoice Value (₹)</th><th class="num">Taxable Value (₹)</th>
                <th class="num">IGST (₹)</th><th class="num">CGST (₹)</th><th class="num">SGST (₹)</th><th class="num">Cess (₹)</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${pageRows.length ? pageRows.map((inv, idx) => {
                const key = `${inv.section}|${inv.ctin}|${inv.inum}`;
                const rates = this.rateCache[key];
                const canRate = (inv.section === 'B2B' || inv.section === 'CDNR') && inv.ctin && inv.inum;
                const canEditDel = ['B2B', 'HSN', 'DOC'].includes(String(inv.section || '').toUpperCase());
                const absIdx = start + idx;
                return `
                  <tr>
                    <td>${absIdx + 1}</td>
                    <td>${this.esc(inv.section)}</td>
                    <td>${this.esc(inv.ctin)}</td>
                    <td class="gstr2b-col-name">${this.esc(inv.trdnm)}</td>
                    <td>${canRate ? `<button class="inv-expand-btn" data-g1-rate="${this.esc(key)}" type="button">${this.esc(inv.inum)} ▾</button>` : this.esc(inv.inum)}</td>
                    <td>${this.esc(inv.idt)}</td>
                    <td>${this.esc(inv.inv_typ)}</td>
                    <td>${this.esc(inv.pos)}</td>
                    <td>${this.esc(inv.rchrg)}</td>
                    ${this.numCell(inv.val)}
                    ${this.numCell(inv.txval)}
                    ${this.numCell(inv.igst)}
                    ${this.numCell(inv.cgst)}
                    ${this.numCell(inv.sgst)}
                    ${this.numCell(inv.cess)}
                    <td>
                      ${canEditDel ? `
                        <div class="g1-act-wrap">
                          <button type="button" class="g1-act-btn" data-g1-edit="${absIdx}" ${isFiledLocked ? 'disabled title="GSTR-1 is filed — locked"' : 'title="Edit record"'}>${isFiledLocked ? '🔒' : '✏️'}</button>
                          <button type="button" class="g1-act-btn danger" data-g1-del="${absIdx}" ${isFiledLocked ? 'disabled title="GSTR-1 is filed — locked"' : 'title="Delete record"'}>${isFiledLocked ? '🔒' : '🗑️'}</button>
                        </div>` : '<span class="muted">-</span>'}
                    </td>
                  </tr>
                  ${rates ? `
                    <tr class="inv-rate-row">
                      <td colspan="16">
                        <table class="inv-rate-table">
                          <thead><tr><th>Tax Rate (%)</th><th class="num">Taxable Value (₹)</th><th class="num">IGST (₹)</th><th class="num">CGST (₹)</th><th class="num">SGST (₹)</th><th class="num">Cess (₹)</th></tr></thead>
                          <tbody>${rates.map(r => `<tr><td>${r.rt}%</td>${this.numCell(r.txval)}${this.numCell(r.igst)}${this.numCell(r.cgst)}${this.numCell(r.sgst)}${this.numCell(r.cess)}</tr>`).join('')}</tbody>
                        </table>
                      </td>
                    </tr>` : ''}`;
              }).join('') : `<tr><td colspan="16" class="muted" style="text-align:center;">No document records found.</td></tr>`}
            </tbody>
          </table>
        </div>
        <div class="gstr7-bottom-bar">
          <div class="gstr2b-pagination" style="border-top:0; padding:0;">
            <button class="gstr2b-page-btn" id="g1DocPrev" type="button" ${this.docPage <= 1 ? 'disabled' : ''}>Prev</button>
            <span class="muted">Page ${this.docPage} of ${totalPages} (${filteredInv.length} documents)</span>
            <button class="gstr2b-page-btn" id="g1DocNext" type="button" ${this.docPage >= totalPages ? 'disabled' : ''}>Next</button>
          </div>
          <div class="actions no-top" style="gap:10px; flex-wrap:wrap;">
            ${this._renderActionButtons(isFiledLocked, 'g1Bottom')}
          </div>
        </div>`;
    }
    this._bindTableEvents();
  },

  _renderActionButtons(isFiledLocked, prefix = 'g1Bottom') {
    const bif = this.currentBundle?.bifurcation || {};
    const isComp = Boolean(bif.is_composition);
    if (isComp) return '';
    const isIff = Boolean(bif.is_iff || String(bif.return_form || '').toUpperCase() === 'IFF');
    const addId = prefix === 'g1Sum' ? 'g1SumAddBtn' : 'g1BottomAddBtn';
    const hsnId = prefix === 'g1Sum' ? 'g1SumHsnBtn' : 'g1BottomHsnBtn';
    const docId = prefix === 'g1Sum' ? 'g1SumDocBtn' : 'g1BottomDocBtn';
    const blkId = prefix === 'g1Sum' ? 'g1SumBulkBtn' : 'g1BottomBulkBtn';
    const lockAttr = isFiledLocked ? 'disabled title="GSTR-1 is filed — locked"' : '';
    return `
      <button class="btn" id="${addId}" type="button" ${lockAttr}>${isFiledLocked ? '🔒 Add B2B Invoice (Filed)' : '+ ADD B2B INVOICE'}</button>
      ${isIff ? '' : `<button class="btn secondary" id="${hsnId}" type="button" ${lockAttr}>${isFiledLocked ? '🔒 HSN Summary (Filed)' : '+ ADD HSN SUMMARY (12)'}</button>`}
      ${isIff ? '' : `<button class="btn secondary" id="${docId}" type="button" ${lockAttr}>${isFiledLocked ? '🔒 Documents Issued (Filed)' : '+ ADD DOC ISSUED (13)'}</button>`}
      <button class="btn secondary" id="${blkId}" type="button" ${lockAttr}>${isFiledLocked ? '🔒 Bulk Import (Filed)' : '⬆ BULK IMPORT (CSV / EXCEL)'}</button>`;
  },

  _bindMainTabs() {
    document.querySelectorAll('[data-g1-tab]').forEach(btn => {
      btn.onclick = () => {
        this.mainTab = btn.dataset.g1Tab;
        if (this.mainTab !== 'all') this.isFullScreen = false;
        this.renderSheet(this.currentBundle);
      };
    });
  },

  _bindAllControls() {
    document.querySelectorAll('[data-g1-sub]').forEach(btn => {
      btn.onclick = () => {
        this.allSubTab = btn.dataset.g1Sub;
        this.renderSheet(this.currentBundle);
      };
    });
    const fsBtn = document.getElementById('gstr1FsBtn');
    if (fsBtn) {
      fsBtn.onclick = () => {
        this.isFullScreen = !this.isFullScreen;
        this.mainTab = 'all';
        this.renderSheet(this.currentBundle);
      };
    }
    const clrBtn = document.getElementById('g1ClearCptyBtn');
    if (clrBtn) {
      clrBtn.onclick = () => {
        this.selectedCounterparty = null;
        this.docPage = 1;
        if (this.drilldownFromSuppliers) {
          this.allSubTab = 'suppliers';
          this.drilldownFromSuppliers = false;
        }
        this.renderSheet(this.currentBundle);
      };
    }
    const secSel = document.getElementById('g1FilterSection');
    if (secSel) {
      secSel.onchange = () => {
        this.filterSection = secSel.value;
        this.supPage = 1;
        this.docPage = 1;
        this._renderAllTable();
      };
    }
    const szSel = document.getElementById('g1PageSize');
    if (szSel) {
      szSel.onchange = () => {
        this.pageSize = Number(szSel.value) || 10;
        this.supPage = 1;
        this.docPage = 1;
        this._renderAllTable();
      };
    }
    const srch = document.getElementById('g1SearchInput');
    if (srch) {
      srch.oninput = () => {
        this.filterQuery = srch.value;
        this.supPage = 1;
        this.docPage = 1;
        this._renderAllTable();
      };
    }
  },

  _bindTableEvents() {
    document.querySelectorAll('[data-g1-ctin]').forEach(btn => {
      btn.onclick = () => {
        this.selectedCounterparty = btn.dataset.g1Ctin;
        this.drilldownFromSuppliers = true;
        this.allSubTab = 'invoices';
        this.docPage = 1;
        this.renderSheet(this.currentBundle);
      };
    });
    document.querySelectorAll('[data-g1-rate]').forEach(btn => {
      btn.onclick = async () => {
        const key = btn.dataset.g1Rate;
        if (this.rateCache[key]) {
          delete this.rateCache[key];
          this._renderAllTable();
          return;
        }
        const [sec, ctin, inum] = key.split('|');
        try {
          const res = await GSTApp.api.getGstr1InvRate(this.currentPeriod, ctin, inum, sec);
          this.rateCache[key] = res.rates || [];
          this._renderAllTable();
        } catch (err) {
          GSTApp.toast(err.message || 'Failed to load item rates.', 'err');
        }
      };
    });
    const sp = document.getElementById('g1SupPrev');
    if (sp) sp.onclick = () => { if (this.supPage > 1) { this.supPage--; this._renderAllTable(); } };
    const sn = document.getElementById('g1SupNext');
    if (sn) sn.onclick = () => { this.supPage++; this._renderAllTable(); };
    const dp = document.getElementById('g1DocPrev');
    if (dp) dp.onclick = () => { if (this.docPage > 1) { this.docPage--; this._renderAllTable(); } };
    const dn = document.getElementById('g1DocNext');
    if (dn) dn.onclick = () => { this.docPage++; this._renderAllTable(); };
    const bottomAdd = document.getElementById('g1BottomAddBtn');
    if (bottomAdd) {
      bottomAdd.onclick = () => this.openAddModal(this.selectedCounterparty || '');
    }
    const bottomHsn = document.getElementById('g1BottomHsnBtn');
    if (bottomHsn) {
      bottomHsn.onclick = () => this.openHsnModal();
    }
    const bottomDoc = document.getElementById('g1BottomDocBtn');
    if (bottomDoc) {
      bottomDoc.onclick = () => this.openDocModal();
    }
    const bottomBulk = document.getElementById('g1BottomBulkBtn');
    if (bottomBulk) {
      bottomBulk.onclick = () => this.openBulkImportModal();
    }
    const filteredList = this._getFilteredInvoices();
    document.querySelectorAll('[data-g1-edit]').forEach(btn => {
      btn.onclick = () => {
        const inv = filteredList[Number(btn.dataset.g1Edit)];
        if (inv) this.editRecord(inv);
      };
    });
    document.querySelectorAll('[data-g1-del]').forEach(btn => {
      btn.onclick = () => {
        const inv = filteredList[Number(btn.dataset.g1Del)];
        if (inv) this.deleteRecord(inv);
      };
    });
  },

  async editRecord(inv) {
    const sec = String(inv.section || '').toUpperCase();
    if (sec === 'HSN') {
      this.openHsnModal(inv);
      return;
    }
    if (sec === 'DOC') {
      this.openDocModal(inv);
      return;
    }
    if (sec === 'B2B') {
      await this.openAddModal(inv.ctin || '', inv);
    }
  },

  async deleteRecord(inv) {
    const period = document.getElementById('period1Select')?.value || this.currentPeriod || '';
    const sec = String(inv.section || '').toUpperCase();
    const label = sec === 'B2B' ? `${inv.ctin} / ${inv.inum}` : (sec === 'HSN' ? `HSN ${inv.hsn_sc || inv.inum}` : `${inv.from || ''} → ${inv.to || ''}`);
    const einvWarn = (inv.srctyp || inv.irn || inv.irngendate)
      ? '\n\nNote: You are about to delete a document with details auto-populated from e-invoices.'
      : '';
    if (!confirm(`Delete ${sec} record (${label}) from GST Portal?${einvWarn}`)) return;
    try {
      if (sec === 'B2B') {
        await GSTApp.api.deleteGstr1B2BInvoice({ rtn_prd: period, ctin: inv.ctin, inum: inv.inum, idt: inv.idt, section: 'B2B' });
      } else if (sec === 'HSN') {
        const sk = String(inv.hsn_type || inv.inv_typ || '').toLowerCase().includes('b2c') ? 'B2C' : 'B2B';
        await GSTApp.api.deleteGstr1Hsn({ rtn_prd: period, supply_kind: sk, hsn_sc: inv.hsn_sc || inv.inum, uqc: inv.uqc || '', rt: inv.rt || 0 });
      } else if (sec === 'DOC') {
        await GSTApp.api.deleteGstr1Doc({ rtn_prd: period, doc_num: inv.doc_num || 1, from: inv.from || '', to: inv.to || '' });
      }
      GSTApp.toast(`${sec} record deleted from GST Portal.`, 'ok');
      await this.fetchReturn();
    } catch (err) {
      GSTApp.toast(err.message || `Failed to delete ${sec} record.`, 'err');
    }
  },

  async openAddModal(ctin = '', editInv = null) {
    const modal = document.getElementById('add1Modal');
    if (!modal) return;
    this._editingB2B = editInv ? { ctin: editInv.ctin, inum: editInv.inum } : null;
    this._recipientUserType = '';
    const titleEl = document.getElementById('add1Title');
    if (titleEl) titleEl.textContent = editInv ? `GSTR-1 — Edit B2B Invoice (${editInv.inum})` : 'GSTR-1 — Add B2B Invoice (Table 4A)';
    const saveBtn = document.getElementById('saveAdd1Btn');
    if (saveBtn) saveBtn.textContent = editInv ? 'Update B2B Invoice' : 'Save B2B Invoice';

    const initCtin = ((editInv ? editInv.ctin : ctin) || this.lastRecipientGstin || '').trim().toUpperCase();
    const ctinEl = document.getElementById('add1Ctin');
    const inumEl = document.getElementById('add1Inum');
    if (ctinEl) { ctinEl.value = initCtin; ctinEl.readOnly = Boolean(editInv); }
    document.getElementById('add1Name').value = editInv?.trdnm || '';
    document.getElementById('add1CtinSuggest')?.classList.add('hidden');
    if (inumEl) { inumEl.value = editInv?.inum || ''; inumEl.readOnly = Boolean(editInv); }
    document.getElementById('add1Idt').value = editInv?.idt || '';
    document.getElementById('add1IdtPicker').value = '';
    const posEl = document.getElementById('add1Pos');
    if (posEl) {
      posEl.value = editInv?.pos ? String(editInv.pos).padStart(2, '0') : (initCtin.length >= 2 ? initCtin.slice(0, 2) : (this.currentBundle?.gstin?.slice(0, 2) || '24'));
      posEl.dispatchEvent(new Event('change'));
    }
    const typ = String(editInv?.inv_typ || 'R').toUpperCase();
    ['add1ChkDe', 'add1ChkSewp', 'add1ChkSewop', 'add1ChkRchrg', 'add1ChkCbw'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.checked = false; el.disabled = (id === 'add1ChkCbw'); }
    });
    if (editInv) {
      if (typ === 'DE') document.getElementById('add1ChkDe').checked = true;
      if (typ === 'SEWP') document.getElementById('add1ChkSewp').checked = true;
      if (typ === 'SEWOP') document.getElementById('add1ChkSewop').checked = true;
      if (String(editInv.rchrg || 'N').toUpperCase() === 'Y') document.getElementById('add1ChkRchrg').checked = true;
      if (typ === 'CBW') document.getElementById('add1ChkCbw').checked = true;
    }
    document.getElementById('add1Val').value = editInv ? Number(editInv.val || 0).toFixed(2) : '0.00';
    const tbody = document.getElementById('add1ItemsBody');
    if (tbody) tbody.innerHTML = '';

    if (editInv) {
      let rates = [];
      try {
        const res = await GSTApp.api.getGstr1InvRate(this.currentPeriod, editInv.ctin, editInv.inum, 'B2B');
        rates = res.rates || [];
      } catch (_) {}
      if (rates.length) {
        rates.forEach(r => {
          this.addRateRow(Number(r.rt || 18));
          const tr = tbody.lastElementChild;
          if (tr) {
            tr.querySelector('.g1-txval').value = Number(r.txval || 0).toFixed(2);
            tr.querySelector('.g1-igst').value = Number(r.igst || 0).toFixed(2);
            tr.querySelector('.g1-cgst').value = Number(r.cgst || 0).toFixed(2);
            tr.querySelector('.g1-sgst').value = Number(r.sgst || 0).toFixed(2);
            tr.querySelector('.g1-cess').value = Number(r.cess || 0).toFixed(2);
          }
        });
      } else {
        this.addRateRow(18);
      }
    } else {
      const defaultRates = this._getDefaultRatesForNewInvoice();
      defaultRates.forEach(rt => this.addRateRow(rt));
    }

    this.syncInvoiceRules();
    const alertBox = document.getElementById('add1Alert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    modal.classList.add('open');
    if (initCtin.length === 15 && !editInv?.trdnm) this.lookupRecipientName();
  },

  onFlagChange(changedId, checked) {
    if (changedId === 'add1ChkDe' && checked) {
      document.getElementById('add1ChkSewp').checked = false;
      document.getElementById('add1ChkSewop').checked = false;
    } else if (changedId === 'add1ChkSewp' && checked) {
      document.getElementById('add1ChkDe').checked = false;
      document.getElementById('add1ChkSewop').checked = false;
    } else if (changedId === 'add1ChkSewop' && checked) {
      document.getElementById('add1ChkDe').checked = false;
      document.getElementById('add1ChkSewp').checked = false;
    }
    this.syncInvoiceRules();
  },

  getInvoiceTypeAndRchrg() {
    const de = document.getElementById('add1ChkDe')?.checked;
    const sewp = document.getElementById('add1ChkSewp')?.checked;
    const sewop = document.getElementById('add1ChkSewop')?.checked;
    const rchrg = document.getElementById('add1ChkRchrg')?.checked;
    const cbw = document.getElementById('add1ChkCbw')?.checked;
    let inv_typ = 'R';
    if (sewp) inv_typ = 'SEWP';
    else if (sewop) inv_typ = 'SEWOP';
    else if (de) inv_typ = 'DE';
    else if (cbw && rchrg) inv_typ = 'CBW';
    return { inv_typ, rchrg: rchrg ? 'Y' : 'N' };
  },

  syncInvoiceRules() {
    const chkDe = document.getElementById('add1ChkDe');
    const chkSewp = document.getElementById('add1ChkSewp');
    const chkSewop = document.getElementById('add1ChkSewop');
    const chkRchrg = document.getElementById('add1ChkRchrg');
    const chkCbw = document.getElementById('add1ChkCbw');
    const ut = (this._recipientUserType || '').toUpperCase();

    // Disable DE for UN, NR, TD, TS, SEZ
    if (chkDe) chkDe.disabled = ['UN', 'NR', 'TD', 'TS', 'SEZ'].includes(ut);
    const isSpecialInv = Boolean(chkDe?.checked || chkSewp?.checked || chkSewop?.checked);
    if (chkRchrg) {
      chkRchrg.disabled = isSpecialInv || ut === 'SEZ';
      if (chkRchrg.disabled) chkRchrg.checked = false;
    }
    if (chkCbw) {
      chkCbw.disabled = !chkRchrg?.checked;
      if (chkCbw.disabled) chkCbw.checked = false;
    }

    const mySt = (this.currentBundle?.gstin || GSTApp.state.ustatus?.gstin || '').slice(0, 2);
    const pos = (document.getElementById('add1Pos')?.value || '').trim().padStart(2, '0');
    const isInter = Boolean(chkSewp?.checked || chkSewop?.checked || (mySt && pos && mySt !== pos));
    const supTypEl = document.getElementById('add1SupplyTyp');
    if (supTypEl) supTypEl.value = isInter ? 'Inter-State' : 'Intra-State';

    document.querySelectorAll('#add1ItemsBody tr').forEach(tr => {
      const ig = tr.querySelector('.g1-igst');
      const cg = tr.querySelector('.g1-cgst');
      const sg = tr.querySelector('.g1-sgst');
      if (ig && cg && sg) {
        ig.disabled = !isInter;
        cg.disabled = isInter;
        sg.disabled = isInter;
        if (isInter) { cg.value = '0.00'; sg.value = '0.00'; }
        else { ig.value = '0.00'; }
      }
      const txEl = tr.querySelector('.g1-txval');
      if (txEl && parseFloat(txEl.value || 0) > 0 && typeof tr._recalc === 'function') tr._recalc();
    });
    this.recalcInvoiceTotal();
  },

  _getClientRateUsageKey() {
    const gstin = (this.currentBundle?.gstin || GSTApp.state.ustatus?.gstin || '').trim().toUpperCase();
    return gstin ? `gst1_rate_usage_${gstin}` : '';
  },

  _getDefaultRatesForNewInvoice() {
    const key = this._getClientRateUsageKey();
    if (!key) return [18];
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [18];
      const counts = JSON.parse(raw) || {};
      const sorted = Object.entries(counts)
        .map(([rt, cnt]) => [parseFloat(rt), Number(cnt) || 0])
        .filter(([rt, cnt]) => !isNaN(rt) && cnt > 0)
        .sort((a, b) => b[1] - a[1]);
      if (sorted.length >= 2 && sorted[1][1] >= 2) {
        return [sorted[0][0], sorted[1][0]];
      }
      if (sorted.length >= 1) {
        return [sorted[0][0]];
      }
    } catch (_e) {}
    return [18];
  },

  _recordClientRateUsage(items) {
    const key = this._getClientRateUsageKey();
    if (!key || !Array.isArray(items) || !items.length) return;
    try {
      const counts = JSON.parse(localStorage.getItem(key) || '{}') || {};
      items.forEach(it => {
        const rt = String(Number(it.rt));
        counts[rt] = (Number(counts[rt]) || 0) + 1;
      });
      localStorage.setItem(key, JSON.stringify(counts));
    } catch (_e) {}
  },

  _syncRateDropdownOptions() {
    const selects = Array.from(document.querySelectorAll('#add1ItemsBody .g1-rt-sel'));
    const chosen = selects.map(s => String(s.value));
    selects.forEach((sel, idx) => {
      const myVal = chosen[idx];
      Array.from(sel.options).forEach(opt => {
        const usedElsewhere = chosen.some((v, i) => i !== idx && v === opt.value);
        opt.disabled = usedElsewhere && opt.value !== myVal;
      });
    });
    const addBtn = document.getElementById('add1AddRateBtn');
    if (addBtn) addBtn.disabled = selects.length >= 13;
  },

  addRateRow(defaultRt = null) {
    const tbody = document.getElementById('add1ItemsBody');
    if (!tbody) return;
    const rates = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
    const used = new Set(Array.from(tbody.querySelectorAll('.g1-rt-sel')).map(s => String(s.value)));
    let chosenRt = defaultRt;
    if (chosenRt === null || chosenRt === undefined || used.has(String(chosenRt))) {
      const preferredOrder = [18, 12, 5, 28, 0, 3, 1, 0.1, 0.25, 1.5, 6, 7.5, 40];
      const nextUnused = preferredOrder.find(r => !used.has(String(r)));
      if (nextUnused === undefined) {
        GSTApp.toast('All tax rates are already added.', 'err');
        return;
      }
      chosenRt = nextUnused;
    }
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <select class="g1-rt-sel">
          ${rates.map(r => `<option value="${r}" ${r === chosenRt ? 'selected' : ''}>${r}%</option>`).join('')}
        </select>
      </td>
      <td><input type="text" inputmode="decimal" class="g1-txval" value="0.00" style="min-width:105px; text-align:right;"></td>
      <td><input type="text" inputmode="decimal" class="g1-igst" value="0.00" style="min-width:90px; text-align:right;"></td>
      <td><input type="text" inputmode="decimal" class="g1-cgst" value="0.00" style="min-width:90px; text-align:right;"></td>
      <td><input type="text" inputmode="decimal" class="g1-sgst" value="0.00" style="min-width:90px; text-align:right;"></td>
      <td><input type="text" inputmode="decimal" class="g1-cess" value="0.00" style="min-width:80px; text-align:right;"></td>
      <td><button type="button" class="gstr7-act-btn danger g1-rm-row" title="Remove row">&times;</button></td>`;
    tbody.appendChild(tr);

    const rtSel = tr.querySelector('.g1-rt-sel');
    const txEl = tr.querySelector('.g1-txval');
    const igEl = tr.querySelector('.g1-igst');
    const cgEl = tr.querySelector('.g1-cgst');
    const sgEl = tr.querySelector('.g1-sgst');
    const csEl = tr.querySelector('.g1-cess');

    const autoTax = () => {
      const rt = parseFloat(rtSel.value || 0);
      const tx = parseFloat(txEl.value || 0) || 0;
      const isInter = (document.getElementById('add1SupplyTyp')?.value === 'Inter-State');
      const totalTax = (tx * rt) / 100;
      if (isInter) {
        igEl.value = totalTax.toFixed(2);
        cgEl.value = '0.00';
        sgEl.value = '0.00';
      } else {
        const half = (totalTax / 2).toFixed(2);
        igEl.value = '0.00';
        cgEl.value = half;
        sgEl.value = half;
      }
      this.recalcInvoiceTotal();
    };
    tr._recalc = autoTax;

    rtSel.onchange = () => { this._syncRateDropdownOptions(); autoTax(); };
    txEl.oninput = autoTax;
    cgEl.oninput = () => { sgEl.value = cgEl.value; this.recalcInvoiceTotal(); };
    sgEl.oninput = () => { cgEl.value = sgEl.value; this.recalcInvoiceTotal(); };
    igEl.oninput = () => this.recalcInvoiceTotal();
    csEl.oninput = () => this.recalcInvoiceTotal();
    [txEl, igEl, cgEl, sgEl, csEl].forEach(el => {
      el.onblur = () => { this.formatMoneyInput(el); this.recalcInvoiceTotal(); };
    });
    tr.querySelector('.g1-rm-row').onclick = () => {
      if (tbody.querySelectorAll('tr').length > 1) {
        tr.remove();
        this._syncRateDropdownOptions();
        this.recalcInvoiceTotal();
      }
    };
    this._syncRateDropdownOptions();
  },

  recalcInvoiceTotal() {
    const tbody = document.getElementById('add1ItemsBody');
    if (!tbody) return;
    let sum = 0;
    tbody.querySelectorAll('tr').forEach(tr => {
      sum += (parseFloat(tr.querySelector('.g1-txval')?.value || 0) || 0)
        + (parseFloat(tr.querySelector('.g1-igst')?.value || 0) || 0)
        + (parseFloat(tr.querySelector('.g1-cgst')?.value || 0) || 0)
        + (parseFloat(tr.querySelector('.g1-sgst')?.value || 0) || 0)
        + (parseFloat(tr.querySelector('.g1-cess')?.value || 0) || 0);
    });
    const valEl = document.getElementById('add1Val');
    if (valEl) valEl.value = sum.toFixed(2);
  },

  formatDateInput(el) {
    const digits = (el.value || '').replace(/\D/g, '').slice(0, 8);
    let out = digits;
    if (digits.length >= 2 && digits.length <= 4) out = digits.slice(0, 2) + '-' + digits.slice(2);
    else if (digits.length > 4) out = digits.slice(0, 2) + '-' + digits.slice(2, 4) + '-' + digits.slice(4);
    el.value = out;
  },

  formatMoneyInput(el) {
    const raw = String(el.value || '').replace(/[^0-9.]/g, '');
    const num = parseFloat(raw);
    el.value = (!isNaN(num) && isFinite(num)) ? num.toFixed(2) : '0.00';
  },

  async onCtinInput() {
    const inp = document.getElementById('add1Ctin');
    const menu = document.getElementById('add1CtinSuggest');
    if (!inp || !menu) return;
    inp.value = (inp.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
    if (inp.value.length >= 2) {
      const posEl = document.getElementById('add1Pos');
      if (posEl && /^\d{2}$/.test(inp.value.slice(0, 2))) {
        posEl.value = inp.value.slice(0, 2);
        posEl.dispatchEvent(new Event('change'));
      }
    }
    try {
      const res = await GSTApp.api.suggestGstr1Recipients(inp.value);
      const items = res.items || [];
      if (!items.length) {
        menu.classList.add('hidden');
        menu.innerHTML = '';
        return;
      }
      menu.innerHTML = items.map(it => `
        <button type="button" class="gstr7-suggest-item" data-g1-suggest-ctin="${this.esc(it.ctin)}">
          <span class="gstr7-suggest-gstin">${this.esc(it.ctin)}</span>
          <span class="gstr7-suggest-name">${this.esc(it.name || 'Saved Recipient')}</span>
        </button>`).join('');
      menu.classList.remove('hidden');
      menu.querySelectorAll('[data-g1-suggest-ctin]').forEach(btn => {
        btn.onmousedown = e => {
          e.preventDefault();
          inp.value = btn.dataset.g1SuggestCtin;
          document.getElementById('add1Name').value = '';
          const posEl = document.getElementById('add1Pos');
          if (posEl && /^\d{2}$/.test(inp.value.slice(0, 2))) posEl.value = inp.value.slice(0, 2);
          menu.classList.add('hidden');
          this.lookupRecipientName();
        };
      });
    } catch (_e) {
      menu.classList.add('hidden');
    }
  },

  async lookupRecipientName() {
    const ctin = (document.getElementById('add1Ctin')?.value || '').trim().toUpperCase();
    const myGstin = (this.currentBundle?.gstin || GSTApp.state.ustatus?.gstin || '').trim().toUpperCase();
    const alertBox = document.getElementById('add1Alert');
    if (ctin.length === 15 && myGstin && ctin === myGstin && alertBox) {
      alertBox.className = 'alert err';
      alertBox.textContent = 'Recipient GSTIN cannot be the same as Supplier GSTIN.';
      return;
    }
    if (ctin.length !== 15) return;
    try {
      const res = await GSTApp.api.getGstr1Recipient(ctin);
      const r = res.recipient || {};
      this._recipientUserType = r.userType || '';
      const name = r.regName || '';
      const ut = r.userType ? ` (${r.userType === 'CO' ? 'Composition' : r.userType})` : '';
      if (name) document.getElementById('add1Name').value = `${name}${ut}`;
      this.syncInvoiceRules();
    } catch (_e) { /* non-fatal */ }
  },

  async checkDuplicateInum() {
    const period = document.getElementById('period1Select')?.value || '';
    const inum = (document.getElementById('add1Inum')?.value || '').trim();
    const alertBox = document.getElementById('add1Alert');
    if (!period || !inum || !alertBox) return;
    try {
      const res = await GSTApp.api.checkGstr1Invoice(period, inum, 'B2B');
      if (!res.available) {
        alertBox.className = 'alert err';
        alertBox.textContent = res.message || `Invoice ${inum} already exists for ${period}.`;
      } else if (alertBox.classList.contains('err')) {
        alertBox.className = 'alert';
        alertBox.textContent = '';
      }
    } catch (_e) { /* non-fatal */ }
  },

  async saveB2BInvoice() {
    const period = document.getElementById('period1Select')?.value || '';
    const alertBox = document.getElementById('add1Alert');
    const btn = document.getElementById('saveAdd1Btn');
    const items = [];
    document.querySelectorAll('#add1ItemsBody tr').forEach(tr => {
      const txval = parseFloat(tr.querySelector('.g1-txval')?.value || 0) || 0;
      if (txval > 0) {
        items.push({
          rt: parseFloat(tr.querySelector('.g1-rt-sel')?.value || 0),
          txval,
          iamt: parseFloat(tr.querySelector('.g1-igst')?.value || 0) || 0,
          camt: parseFloat(tr.querySelector('.g1-cgst')?.value || 0) || 0,
          samt: parseFloat(tr.querySelector('.g1-sgst')?.value || 0) || 0,
          csamt: parseFloat(tr.querySelector('.g1-cess')?.value || 0) || 0,
        });
      }
    });
    const ctin = (document.getElementById('add1Ctin')?.value || '').trim().toUpperCase();
    const recNameRaw = (document.getElementById('add1Name')?.value || '').replace(/\s*\([^)]+\)\s*$/, '').trim();
    const flags = this.getInvoiceTypeAndRchrg();
    const payload = {
      rtn_prd: period,
      ctin,
      recipient_name: recNameRaw,
      inum: (document.getElementById('add1Inum')?.value || '').trim(),
      idt: (document.getElementById('add1Idt')?.value || '').trim(),
      pos: (document.getElementById('add1Pos')?.value || '').trim(),
      inv_typ: flags.inv_typ,
      rchrg: flags.rchrg,
      val: document.getElementById('add1Val')?.value || 0,
      items,
    };
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) btn.disabled = true;
    try {
      if (this._editingB2B) {
        await GSTApp.api.editGstr1B2BInvoice(payload);
        GSTApp.toast('GSTR-1 B2B invoice updated on GST Portal.', 'ok');
      } else {
        await GSTApp.api.addGstr1B2BInvoice(payload);
        GSTApp.toast('GSTR-1 B2B invoice uploaded to GST Portal.', 'ok');
      }
      this._recordClientRateUsage(items);
      this._editingB2B = null;
      if (ctin) this.lastRecipientGstin = ctin;
      document.getElementById('add1Modal').classList.remove('open');
      await this.fetchReturn();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to add GSTR-1 invoice.'; }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  openHsnModal(editRow = null) {
    const modal = document.getElementById('add1HsnModal');
    if (!modal) return;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const sk = editRow && String(editRow.hsn_type || editRow.inv_typ || '').toLowerCase().includes('b2c') ? 'B2C' : 'B2B';
    setVal('hsn1Kind', sk);
    setVal('hsn1Code', editRow?.hsn_sc || editRow?.inum || '');
    setVal('hsn1Desc', editRow?.trdnm || '');
    setVal('hsn1UserDesc', editRow?.user_desc || editRow?.trdnm || '');
    setVal('hsn1Uqc', (editRow?.uqc || 'NOS').split('-')[0].trim().toUpperCase());
    setVal('hsn1Rt', String(editRow?.rt ?? 18));
    ['hsn1Kind', 'hsn1Uqc', 'hsn1Rt'].forEach(id => {
      document.getElementById(id)?.dispatchEvent(new Event('change'));
    });
    setVal('hsn1Qty', editRow ? Number(editRow.qty || 0).toFixed(2) : '1.00');
    setVal('hsn1Txval', editRow ? Number(editRow.txval || 0).toFixed(2) : '0.00');
    setVal('hsn1Igst', editRow ? Number(editRow.igst || 0).toFixed(2) : '0.00');
    setVal('hsn1Cgst', editRow ? Number(editRow.cgst || 0).toFixed(2) : '0.00');
    setVal('hsn1Sgst', editRow ? Number(editRow.sgst || 0).toFixed(2) : '0.00');
    setVal('hsn1Cess', editRow ? Number(editRow.cess || 0).toFixed(2) : '0.00');
    const alertBox = document.getElementById('add1HsnAlert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    modal.classList.add('open');
  },

  async lookupHsnCode() {
    const code = (document.getElementById('hsn1Code')?.value || '').trim();
    const portalDesc = document.getElementById('hsn1Desc');
    const userDesc = document.getElementById('hsn1UserDesc');
    if (!code || code.length < 2) return;
    try {
      const res = await GSTApp.api.lookupGstr1Hsn(code);
      const name = res.items?.[0]?.desc || '';
      if (portalDesc) portalDesc.value = name || 'Not found on portal';
      if (userDesc && !userDesc.value.trim() && name) userDesc.value = name;
    } catch (_) {
      if (portalDesc) portalDesc.value = '';
    }
  },

  async saveHsnSummary() {
    const period = document.getElementById('period1Select')?.value || '';
    const alertBox = document.getElementById('add1HsnAlert');
    const btn = document.getElementById('saveAdd1HsnBtn');
    const hsn_sc = (document.getElementById('hsn1Code')?.value || '').trim();
    if (!period || !hsn_sc) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Select a return period and enter a valid HSN/SAC code.'; }
      return;
    }
    const supplyKind = document.getElementById('hsn1Kind')?.value || 'B2B';
    const portalDesc = (document.getElementById('hsn1Desc')?.value || '').trim();
    const userDesc = (document.getElementById('hsn1UserDesc')?.value || '').trim();
    const payload = {
      rtn_prd: period,
      supply_kind: supplyKind,
      hsn_sc,
      desc: portalDesc || userDesc,
      user_desc: userDesc || portalDesc,
      uqc: document.getElementById('hsn1Uqc')?.value || 'NOS',
      rt: parseFloat(document.getElementById('hsn1Rt')?.value || 0) || 0,
      qty: parseFloat(document.getElementById('hsn1Qty')?.value || 0) || 0,
      txval: parseFloat(document.getElementById('hsn1Txval')?.value || 0) || 0,
      iamt: parseFloat(document.getElementById('hsn1Igst')?.value || 0) || 0,
      camt: parseFloat(document.getElementById('hsn1Cgst')?.value || 0) || 0,
      samt: parseFloat(document.getElementById('hsn1Sgst')?.value || 0) || 0,
      csamt: parseFloat(document.getElementById('hsn1Cess')?.value || 0) || 0,
    };
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) btn.disabled = true;
    try {
      await GSTApp.api.saveGstr1Hsn(payload);
      GSTApp.toast('GSTR-1 Table 12 HSN Summary saved to GST Portal.', 'ok');
      document.getElementById('add1HsnModal').classList.remove('open');
      await this.fetchReturn();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to save HSN Summary.'; }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  openDocModal(editRow = null) {
    const modal = document.getElementById('add1DocModal');
    if (!modal) return;
    const docNum = document.getElementById('doc1Type');
    if (docNum) { docNum.value = String(editRow?.doc_num || 1); docNum.dispatchEvent(new Event('change')); }
    document.getElementById('doc1From').value = editRow?.from || '';
    document.getElementById('doc1To').value = editRow?.to || '';
    document.getElementById('doc1Tot').value = String(editRow?.totnum ?? 0);
    document.getElementById('doc1Cancel').value = String(editRow?.cancel ?? 0);
    this.recalcDocNet();
    const alertBox = document.getElementById('add1DocAlert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    modal.classList.add('open');
  },

  recalcDocNet() {
    const tot = Math.max(0, parseInt(document.getElementById('doc1Tot')?.value || '0', 10) || 0);
    const cancel = Math.max(0, parseInt(document.getElementById('doc1Cancel')?.value || '0', 10) || 0);
    const netEl = document.getElementById('doc1Net');
    if (netEl) netEl.value = String(Math.max(0, tot - cancel));
  },

  async saveDocIssued() {
    const period = document.getElementById('period1Select')?.value || '';
    const alertBox = document.getElementById('add1DocAlert');
    const btn = document.getElementById('saveAdd1DocBtn');
    const from = (document.getElementById('doc1From')?.value || '').trim();
    const to = (document.getElementById('doc1To')?.value || '').trim();
    if (!period || !from || !to) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Select a return period and enter Sr. No. From and To.'; }
      return;
    }
    const payload = {
      rtn_prd: period,
      doc_num: parseInt(document.getElementById('doc1Type')?.value || '1', 10) || 1,
      from,
      to,
      totnum: parseInt(document.getElementById('doc1Tot')?.value || '0', 10) || 0,
      cancel: parseInt(document.getElementById('doc1Cancel')?.value || '0', 10) || 0,
    };
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) btn.disabled = true;
    try {
      await GSTApp.api.saveGstr1Doc(payload);
      GSTApp.toast('GSTR-1 Table 13 Documents Issued saved to GST Portal.', 'ok');
      document.getElementById('add1DocModal').classList.remove('open');
      await this.fetchReturn();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to save Documents Issued.'; }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  _bulkData: null,
  _bulkRunning: false,
  _bulkStopRequested: false,

  openBulkImportModal() {
    const modal = document.getElementById('bulkImport1Modal');
    if (!modal) return;
    this._bulkData = null;
    this._bulkRunning = false;
    this._bulkStopRequested = false;
    const f = document.getElementById('bulk1File');
    if (f) f.value = '';
    document.getElementById('bulk1SummaryBar')?.classList.add('hidden');
    document.getElementById('bulk1TableWrap')?.classList.add('hidden');
    document.getElementById('bulk1ProgressWrap')?.classList.add('hidden');
    document.getElementById('stopBulk1Btn')?.classList.add('hidden');
    const startBtn = document.getElementById('startBulk1Btn');
    if (startBtn) startBtn.disabled = true;
    const bif = this.currentBundle?.bifurcation || {};
    const isIff = Boolean(bif.is_iff || String(bif.return_form || '').toUpperCase() === 'IFF');
    const fB2b = document.getElementById('bulk1FilterB2b');
    const fHsn = document.getElementById('bulk1FilterHsn');
    const fDoc = document.getElementById('bulk1FilterDoc');
    if (fB2b) { fB2b.checked = true; fB2b.disabled = false; }
    if (fHsn) { fHsn.checked = !isIff; fHsn.disabled = isIff; }
    if (fDoc) { fDoc.checked = !isIff; fDoc.disabled = isIff; }
    const alertBox = document.getElementById('bulk1Alert');
    if (alertBox) {
      alertBox.className = isIff ? 'alert' : 'alert';
      alertBox.textContent = isIff ? 'IFF Period detected: Only B2B / SEZ / DE invoices apply (HSN & Documents Issued are filed in Q3).' : '';
    }
    modal.classList.add('open');
  },

  async analyzeBulkImport() {
    const period = document.getElementById('period1Select')?.value || '';
    const file = document.getElementById('bulk1File')?.files?.[0];
    const alertBox = document.getElementById('bulk1Alert');
    const btn = document.getElementById('analyzeBulk1Btn');
    if (!period) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Select a return period first.'; }
      return;
    }
    if (!file) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Choose a .csv or .xlsx GSTR-1 file to analyze.'; }
      return;
    }
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) { btn.disabled = true; btn.textContent = 'Checking GST Portal...'; }
    try {
      const res = await GSTApp.api.previewGstr1BulkImport(period, file);
      const items = [
        ...(res.b2b || []).map((r, i) => ({ ...r, _uid: `b2b_${i}`, _checked: r.status === 'ready', _importState: r.status === 'duplicate' ? 'Skipped (Duplicate)' : (r.status === 'invalid' ? 'Invalid' : 'Pending') })),
        ...(res.hsn || []).map((r, i) => ({ ...r, _uid: `hsn_${i}`, _checked: r.status === 'ready', _importState: r.status === 'duplicate' ? 'Skipped (Duplicate)' : (r.status === 'invalid' ? 'Invalid' : 'Pending') })),
        ...(res.doc || []).map((r, i) => ({ ...r, _uid: `doc_${i}`, _checked: r.status === 'ready', _importState: r.status === 'duplicate' ? 'Skipped (Duplicate)' : (r.status === 'invalid' ? 'Invalid' : 'Pending') })),
      ];
      this._bulkData = { period: res.rtn_prd, summary: res.summary, items };
      this.renderBulkPreview();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to parse file.'; }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Analyze & Check Portal Duplicates'; }
    }
  },

  _visibleBulkItems() {
    if (!this._bulkData) return [];
    const showB2b = document.getElementById('bulk1FilterB2b')?.checked !== false;
    const showHsn = document.getElementById('bulk1FilterHsn')?.checked !== false;
    const showDoc = document.getElementById('bulk1FilterDoc')?.checked !== false;
    return this._bulkData.items.filter(it =>
      (it.category === 'B2B' && showB2b)
      || (it.category === 'HSN' && showHsn)
      || (it.category === 'DOC' && showDoc)
    );
  },

  toggleAllBulkReady(checked) {
    for (const it of this._visibleBulkItems()) {
      if (it.status === 'ready') it._checked = Boolean(checked);
    }
    this.renderBulkPreview();
  },

  renderBulkPreview() {
    if (!this._bulkData) return;
    const s = this._bulkData.summary || {};
    const sumBar = document.getElementById('bulk1SummaryBar');
    const sumText = document.getElementById('bulk1SummaryText');
    const wrap = document.getElementById('bulk1TableWrap');
    const tbody = document.getElementById('bulk1PreviewBody');
    const startBtn = document.getElementById('startBulk1Btn');
    if (sumBar) sumBar.classList.remove('hidden');
    if (wrap) wrap.classList.remove('hidden');
    if (sumText) {
      sumText.innerHTML = `
        <strong>B2B/SEZ/DE:</strong> ${s.b2b?.ready || 0} Ready / ${s.b2b?.duplicate || 0} Duplicate &nbsp;|&nbsp;
        <strong>HSN (12):</strong> ${s.hsn?.ready || 0} Ready / ${s.hsn?.duplicate || 0} Duplicate &nbsp;|&nbsp;
        <strong>Docs (13):</strong> ${s.doc?.ready || 0} Ready / ${s.doc?.duplicate || 0} Duplicate`;
    }
    const visible = this._visibleBulkItems();
    if (tbody) {
      tbody.innerHTML = visible.length ? visible.map(it => {
        let ref = '';
        let detail = '';
        let amt = '0.00';
        if (it.category === 'B2B') {
          ref = `${this.esc(it.ctin)} • <strong>${this.esc(it.inum)}</strong>`;
          detail = `${this.esc(it.idt)} • ${this.esc(it.recipient_name || '')} (${this.esc(it.inv_typ)})`;
          amt = this.fmt(it.txval);
        } else if (it.category === 'HSN') {
          ref = `HSN <strong>${this.esc(it.hsn_sc)}</strong> (${this.esc(it.supply_kind)})`;
          detail = `${this.esc(it.uqc)} • Qty ${this.fmt(it.qty)} • ${it.rt}% • ${this.esc(it.desc)}`;
          amt = this.fmt(it.txval);
        } else {
          ref = `Doc #${it.doc_num}: <strong>${this.esc(it.from)} → ${this.esc(it.to)}</strong>`;
          detail = `${this.esc(it.doc_typ)} • Total ${it.totnum}, Cancelled ${it.cancel}, Net ${it.net_issue}`;
          amt = `${it.net_issue} Net`;
        }
        const badgeCls = it.status === 'ready' ? 'ok' : (it.status === 'duplicate' ? 'warn' : 'err');
        const badgeTxt = it.status === 'ready' ? 'Ready' : (it.status === 'duplicate' ? 'On Portal' : 'Invalid');
        return `
          <tr data-bulk-uid="${this.esc(it._uid)}">
            <td><input type="checkbox" class="bulk1-row-chk" data-uid="${this.esc(it._uid)}" ${it._checked ? 'checked' : ''} ${it.status !== 'ready' || this._bulkRunning ? 'disabled' : ''}></td>
            <td><span class="badge">${this.esc(it.category)}</span></td>
            <td>${ref}</td>
            <td>${detail}</td>
            <td class="num">${amt}</td>
            <td><span class="badge ${badgeCls}" title="${this.esc(it.reason)}">${badgeTxt}</span></td>
            <td class="bulk1-state">${this.esc(it._importState)}</td>
          </tr>`;
      }).join('') : '<tr><td colspan="7" class="muted" style="text-align:center;">No records match selected sections.</td></tr>';
      tbody.querySelectorAll('.bulk1-row-chk').forEach(chk => {
        chk.onchange = () => {
          const item = this._bulkData.items.find(x => x._uid === chk.dataset.uid);
          if (item) item._checked = chk.checked;
          this._updateBulkStartBtn();
        };
      });
    }
    this._updateBulkStartBtn();
  },

  _updateBulkStartBtn() {
    const startBtn = document.getElementById('startBulk1Btn');
    if (!startBtn || !this._bulkData) return;
    const readyCount = this._visibleBulkItems().filter(x => x._checked && x.status === 'ready').length;
    startBtn.disabled = this._bulkRunning || readyCount === 0;
    startBtn.textContent = readyCount > 0 ? `Start One-by-One Import (${readyCount})` : 'Start One-by-One Import';
  },

  stopBulkImport() {
    this._bulkStopRequested = true;
  },

  async startBulkImport() {
    if (!this._bulkData || this._bulkRunning) return;
    const queue = this._visibleBulkItems().filter(x => x._checked && x.status === 'ready');
    if (!queue.length) return;

    this._bulkRunning = true;
    this._bulkStopRequested = false;
    const period = this._bulkData.period;
    const progWrap = document.getElementById('bulk1ProgressWrap');
    const progLbl = document.getElementById('bulk1ProgressLabel');
    const progPct = document.getElementById('bulk1ProgressPct');
    const progBar = document.getElementById('bulk1ProgressBar');
    const stopBtn = document.getElementById('stopBulk1Btn');
    const alertBox = document.getElementById('bulk1Alert');
    if (progWrap) progWrap.classList.remove('hidden');
    if (stopBtn) stopBtn.classList.remove('hidden');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    this.renderBulkPreview();

    let imported = 0;
    let skipped = 0;
    let failed = 0;

    for (let idx = 0; idx < queue.length; idx++) {
      if (this._bulkStopRequested) break;
      const item = queue[idx];
      item._importState = 'Checking & Uploading...';
      this._patchBulkRowState(item._uid, item._importState);
      const pct = Math.round(((idx) / queue.length) * 100);
      if (progLbl) progLbl.textContent = `Importing ${idx + 1} of ${queue.length} (${item.category})...`;
      if (progPct) progPct.textContent = `${pct}%`;
      if (progBar) progBar.style.width = `${pct}%`;

      try {
        let res;
        if (item.category === 'B2B') {
          res = await GSTApp.api.addGstr1B2BInvoice({
            rtn_prd: period,
            ctin: item.ctin,
            recipient_name: item.recipient_name || '',
            inum: item.inum,
            idt: item.idt,
            pos: item.pos,
            inv_typ: item.inv_typ,
            rchrg: item.rchrg,
            val: item.val,
            items: item.items,
            skip_if_exists: true,
          });
        } else if (item.category === 'HSN') {
          res = await GSTApp.api.saveGstr1Hsn({
            rtn_prd: period,
            supply_kind: item.supply_kind,
            hsn_sc: item.hsn_sc,
            desc: item.desc,
            user_desc: item.user_desc,
            uqc: item.uqc,
            rt: item.rt,
            qty: item.qty,
            txval: item.txval,
            iamt: item.iamt,
            camt: item.camt,
            samt: item.samt,
            csamt: item.csamt,
            skip_if_exists: true,
          });
        } else {
          res = await GSTApp.api.saveGstr1Doc({
            rtn_prd: period,
            doc_num: item.doc_num,
            doc_typ: item.doc_typ,
            from: item.from,
            to: item.to,
            totnum: item.totnum,
            cancel: item.cancel,
            skip_if_exists: true,
          });
        }

        if (res && res.skipped) {
          skipped++;
          item._importState = 'Skipped (Already on Portal)';
          item.status = 'duplicate';
          item._checked = false;
        } else {
          imported++;
          item._importState = 'Imported ✓';
          item._checked = false;
        }
      } catch (err) {
        failed++;
        item._importState = `Error: ${err.message || 'Failed'}`;
      }
      this._patchBulkRowState(item._uid, item._importState);
    }

    const donePct = this._bulkStopRequested ? Math.round(((imported + skipped + failed) / queue.length) * 100) : 100;
    if (progLbl) progLbl.textContent = this._bulkStopRequested
      ? `Stopped (${imported} imported, ${skipped} skipped, ${failed} failed)`
      : `Completed (${imported} imported, ${skipped} skipped, ${failed} failed)`;
    if (progPct) progPct.textContent = `${donePct}%`;
    if (progBar) progBar.style.width = `${donePct}%`;

    this._bulkRunning = false;
    if (stopBtn) stopBtn.classList.add('hidden');
    this.renderBulkPreview();
    if (alertBox) {
      alertBox.className = failed ? 'alert err' : 'alert ok';
      alertBox.textContent = `Bulk import finished: ${imported} imported, ${skipped} skipped (duplicate), ${failed} failed.`;
    }
    if (imported > 0) {
      GSTApp.toast(`Imported ${imported} GSTR-1 record(s) one by one.`, 'ok');
      await this.fetchReturn();
    } else if (skipped > 0 && !failed) {
      GSTApp.toast(`All ${skipped} selected record(s) already existed on GST Portal.`, 'ok');
    }
    if (!failed && !this._bulkStopRequested) {
      const fileEl = document.getElementById('bulk1File');
      if (fileEl) fileEl.value = '';
      this._bulkData = null;
      document.getElementById('bulkImport1Modal')?.classList.remove('open');
    }
  },

  _patchBulkRowState(uid, text) {
    const tr = document.querySelector(`tr[data-bulk-uid="${CSS.escape(uid)}"]`);
    const cell = tr?.querySelector('.bulk1-state');
    if (cell) cell.textContent = text;
  },

  downloadPdf() {
    const p = document.getElementById('period1Select')?.value || '';
    if (p) window.location.href = `/api/gstr1/pdf?rtn_prd=${encodeURIComponent(p)}`;
  },

  downloadExcel() {
    const p = document.getElementById('period1Select')?.value || '';
    if (p) window.location.href = `/api/gstr1/excel?rtn_prd=${encodeURIComponent(p)}`;
  },

  downloadJson() {
    const p = document.getElementById('period1Select')?.value || '';
    if (p) window.location.href = `/api/gstr1/json?rtn_prd=${encodeURIComponent(p)}`;
  },

  cancelBulkDownload() {
    if (this._bulkAbort) {
      this._bulkAbort.abort();
      this._bulkAbort = null;
    }
  },

  async bulkDownload() {
    const fromPrd = document.getElementById('bulk1FromSelect')?.value || '';
    const toPrd = document.getElementById('bulk1ToSelect')?.value || '';
    const fmt = document.getElementById('bulk1FormatSelect')?.value || 'excel';
    const btn = document.getElementById('bulk1DownloadBtn');
    const alertBox = document.getElementById('bulk1Alert');
    const progWrap = document.getElementById('bulk1ProgressWrap');
    const progText = document.getElementById('bulk1ProgressText');
    const progPct = document.getElementById('bulk1ProgressPct');
    const progFill = document.getElementById('bulk1ProgressFill');

    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    let folder = '';
    try {
      const pick = await GSTApp.api.chooseFolder();
      if (!pick || !pick.folder) return;
      folder = pick.folder;
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Folder selection cancelled.'; }
      return;
    }

    if (btn) btn.disabled = true;
    if (progWrap) progWrap.classList.remove('hidden');
    if (progText) progText.textContent = 'Downloading GSTR-1 files...';
    if (progPct) progPct.textContent = '50%';
    if (progFill) progFill.style.width = '50%';

    try {
      const res = await GSTApp.api.bulkGstr1Save({ from_prd: fromPrd, to_prd: toPrd, format: fmt, folder });
      if (progPct) progPct.textContent = '100%';
      if (progFill) progFill.style.width = '100%';
      const savedCnt = (res.saved || []).length;
      const errCnt = (res.errors || []).length;
      if (progText) progText.textContent = `Saved ${savedCnt} file(s) to ${res.folder}`;
      if (alertBox) {
        alertBox.className = errCnt ? 'alert warn' : 'alert ok';
        alertBox.textContent = `Saved ${savedCnt} file(s)${errCnt ? ` (${errCnt} period(s) failed)` : ''}.`;
      }
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Bulk download failed.'; }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  openHsnModal(editRow = null) {
    const modal = document.getElementById('add1HsnModal');
    if (!modal) return;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const sk = editRow && String(editRow.hsn_type || editRow.inv_typ || '').toLowerCase().includes('b2c') ? 'B2C' : 'B2B';
    setVal('hsn1Kind', sk);
    setVal('hsn1Code', editRow?.hsn_sc || editRow?.inum || '');
    setVal('hsn1Desc', editRow?.trdnm || '');
    setVal('hsn1UserDesc', editRow?.user_desc || editRow?.trdnm || '');
    setVal('hsn1Uqc', (editRow?.uqc || 'NOS').split('-')[0].trim().toUpperCase());
    setVal('hsn1Rt', String(editRow?.rt ?? 18));
    ['hsn1Kind', 'hsn1Uqc', 'hsn1Rt'].forEach(id => {
      document.getElementById(id)?.dispatchEvent(new Event('change'));
    });
    setVal('hsn1Qty', editRow ? Number(editRow.qty || 0).toFixed(2) : '1.00');
    setVal('hsn1Txval', editRow ? Number(editRow.txval || 0).toFixed(2) : '0.00');
    setVal('hsn1Igst', editRow ? Number(editRow.igst || 0).toFixed(2) : '0.00');
    setVal('hsn1Cgst', editRow ? Number(editRow.cgst || 0).toFixed(2) : '0.00');
    setVal('hsn1Sgst', editRow ? Number(editRow.sgst || 0).toFixed(2) : '0.00');
    setVal('hsn1Cess', editRow ? Number(editRow.cess || 0).toFixed(2) : '0.00');
    const alertBox = document.getElementById('add1HsnAlert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    modal.classList.add('open');
  },

  async lookupHsnCode() {
    const code = (document.getElementById('hsn1Code')?.value || '').trim();
    const portalDesc = document.getElementById('hsn1Desc');
    const userDesc = document.getElementById('hsn1UserDesc');
    if (!code || code.length < 2) return;
    try {
      const res = await GSTApp.api.lookupGstr1Hsn(code);
      const name = res.items?.[0]?.desc || '';
      if (portalDesc) portalDesc.value = name || 'Not found on portal';
      if (userDesc && !userDesc.value.trim() && name) userDesc.value = name;
    } catch (_) {
      if (portalDesc) portalDesc.value = '';
    }
  },

  async saveHsnSummary() {
    const period = document.getElementById('period1Select')?.value || '';
    const alertBox = document.getElementById('add1HsnAlert');
    const btn = document.getElementById('saveAdd1HsnBtn');
    const hsn_sc = (document.getElementById('hsn1Code')?.value || '').trim();
    if (!period || !hsn_sc) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Select a return period and enter a valid HSN/SAC code.'; }
      return;
    }
    const supplyKind = document.getElementById('hsn1Kind')?.value || 'B2B';
    const portalDesc = (document.getElementById('hsn1Desc')?.value || '').trim();
    const userDesc = (document.getElementById('hsn1UserDesc')?.value || '').trim();
    const payload = {
      rtn_prd: period,
      supply_kind: supplyKind,
      hsn_sc,
      desc: portalDesc || userDesc,
      user_desc: userDesc || portalDesc,
      uqc: document.getElementById('hsn1Uqc')?.value || 'NOS',
      rt: parseFloat(document.getElementById('hsn1Rt')?.value || 0) || 0,
      qty: parseFloat(document.getElementById('hsn1Qty')?.value || 0) || 0,
      txval: parseFloat(document.getElementById('hsn1Txval')?.value || 0) || 0,
      iamt: parseFloat(document.getElementById('hsn1Igst')?.value || 0) || 0,
      camt: parseFloat(document.getElementById('hsn1Cgst')?.value || 0) || 0,
      samt: parseFloat(document.getElementById('hsn1Sgst')?.value || 0) || 0,
      csamt: parseFloat(document.getElementById('hsn1Cess')?.value || 0) || 0,
    };
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) btn.disabled = true;
    try {
      await GSTApp.api.saveGstr1Hsn(payload);
      GSTApp.toast('GSTR-1 Table 12 HSN Summary saved to GST Portal.', 'ok');
      document.getElementById('add1HsnModal').classList.remove('open');
      await this.fetchReturn();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to save HSN Summary.'; }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  openDocModal(editRow = null) {
    const modal = document.getElementById('add1DocModal');
    if (!modal) return;
    const docNum = document.getElementById('doc1Type');
    if (docNum) { docNum.value = String(editRow?.doc_num || 1); docNum.dispatchEvent(new Event('change')); }
    document.getElementById('doc1From').value = editRow?.from || '';
    document.getElementById('doc1To').value = editRow?.to || '';
    document.getElementById('doc1Tot').value = String(editRow?.totnum ?? 0);
    document.getElementById('doc1Cancel').value = String(editRow?.cancel ?? 0);
    this.recalcDocNet();
    const alertBox = document.getElementById('add1DocAlert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    modal.classList.add('open');
  },

  recalcDocNet() {
    const tot = Math.max(0, parseInt(document.getElementById('doc1Tot')?.value || '0', 10) || 0);
    const cancel = Math.max(0, parseInt(document.getElementById('doc1Cancel')?.value || '0', 10) || 0);
    const netEl = document.getElementById('doc1Net');
    if (netEl) netEl.value = String(Math.max(0, tot - cancel));
  },

  async saveDocIssued() {
    const period = document.getElementById('period1Select')?.value || '';
    const alertBox = document.getElementById('add1DocAlert');
    const btn = document.getElementById('saveAdd1DocBtn');
    const from = (document.getElementById('doc1From')?.value || '').trim();
    const to = (document.getElementById('doc1To')?.value || '').trim();
    if (!period || !from || !to) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Select a return period and enter Sr. No. From and To.'; }
      return;
    }
    const payload = {
      rtn_prd: period,
      doc_num: parseInt(document.getElementById('doc1Type')?.value || '1', 10) || 1,
      from,
      to,
      totnum: parseInt(document.getElementById('doc1Tot')?.value || '0', 10) || 0,
      cancel: parseInt(document.getElementById('doc1Cancel')?.value || '0', 10) || 0,
    };
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) btn.disabled = true;
    try {
      await GSTApp.api.saveGstr1Doc(payload);
      GSTApp.toast('GSTR-1 Table 13 Documents Issued saved to GST Portal.', 'ok');
      document.getElementById('add1DocModal').classList.remove('open');
      await this.fetchReturn();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to save Documents Issued.'; }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  _bulkData: null,
  _bulkRunning: false,
  _bulkStopRequested: false,

  openBulkImportModal() {
    const modal = document.getElementById('bulkImport1Modal');
    if (!modal) return;
    this._bulkData = null;
    this._bulkRunning = false;
    this._bulkStopRequested = false;
    const f = document.getElementById('bulk1File');
    if (f) f.value = '';
    document.getElementById('bulk1SummaryBar')?.classList.add('hidden');
    document.getElementById('bulk1TableWrap')?.classList.add('hidden');
    document.getElementById('bulk1ProgressWrap')?.classList.add('hidden');
    document.getElementById('stopBulk1Btn')?.classList.add('hidden');
    const startBtn = document.getElementById('startBulk1Btn');
    if (startBtn) startBtn.disabled = true;
    const bif = this.currentBundle?.bifurcation || {};
    const isIff = Boolean(bif.is_iff || String(bif.return_form || '').toUpperCase() === 'IFF');
    const fB2b = document.getElementById('bulk1FilterB2b');
    const fHsn = document.getElementById('bulk1FilterHsn');
    const fDoc = document.getElementById('bulk1FilterDoc');
    if (fB2b) { fB2b.checked = true; fB2b.disabled = false; }
    if (fHsn) { fHsn.checked = !isIff; fHsn.disabled = isIff; }
    if (fDoc) { fDoc.checked = !isIff; fDoc.disabled = isIff; }
    const alertBox = document.getElementById('bulk1Alert');
    if (alertBox) {
      alertBox.className = isIff ? 'alert' : 'alert';
      alertBox.textContent = isIff ? 'IFF Period detected: Only B2B / SEZ / DE invoices apply (HSN & Documents Issued are filed in Q3).' : '';
    }
    modal.classList.add('open');
  },

  async analyzeBulkImport() {
    const period = document.getElementById('period1Select')?.value || '';
    const file = document.getElementById('bulk1File')?.files?.[0];
    const alertBox = document.getElementById('bulk1Alert');
    const btn = document.getElementById('analyzeBulk1Btn');
    if (!period) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Select a return period first.'; }
      return;
    }
    if (!file) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = 'Choose a .csv or .xlsx GSTR-1 file to analyze.'; }
      return;
    }
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) { btn.disabled = true; btn.textContent = 'Checking GST Portal...'; }
    try {
      const res = await GSTApp.api.previewGstr1BulkImport(period, file);
      const items = [
        ...(res.b2b || []).map((r, i) => ({ ...r, _uid: `b2b_${i}`, _checked: r.status === 'ready', _importState: r.status === 'duplicate' ? 'Skipped (Duplicate)' : (r.status === 'invalid' ? 'Invalid' : 'Pending') })),
        ...(res.hsn || []).map((r, i) => ({ ...r, _uid: `hsn_${i}`, _checked: r.status === 'ready', _importState: r.status === 'duplicate' ? 'Skipped (Duplicate)' : (r.status === 'invalid' ? 'Invalid' : 'Pending') })),
        ...(res.doc || []).map((r, i) => ({ ...r, _uid: `doc_${i}`, _checked: r.status === 'ready', _importState: r.status === 'duplicate' ? 'Skipped (Duplicate)' : (r.status === 'invalid' ? 'Invalid' : 'Pending') })),
      ];
      this._bulkData = { period: res.rtn_prd, summary: res.summary, items };
      this.renderBulkPreview();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to parse file.'; }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Analyze & Check Portal Duplicates'; }
    }
  },

  _visibleBulkItems() {
    if (!this._bulkData) return [];
    const showB2b = document.getElementById('bulk1FilterB2b')?.checked !== false;
    const showHsn = document.getElementById('bulk1FilterHsn')?.checked !== false;
    const showDoc = document.getElementById('bulk1FilterDoc')?.checked !== false;
    return this._bulkData.items.filter(it =>
      (it.category === 'B2B' && showB2b)
      || (it.category === 'HSN' && showHsn)
      || (it.category === 'DOC' && showDoc)
    );
  },

  toggleAllBulkReady(checked) {
    for (const it of this._visibleBulkItems()) {
      if (it.status === 'ready') it._checked = Boolean(checked);
    }
    this.renderBulkPreview();
  },

  renderBulkPreview() {
    if (!this._bulkData) return;
    const s = this._bulkData.summary || {};
    const sumBar = document.getElementById('bulk1SummaryBar');
    const sumText = document.getElementById('bulk1SummaryText');
    const wrap = document.getElementById('bulk1TableWrap');
    const tbody = document.getElementById('bulk1PreviewBody');
    const startBtn = document.getElementById('startBulk1Btn');
    if (sumBar) sumBar.classList.remove('hidden');
    if (wrap) wrap.classList.remove('hidden');
    if (sumText) {
      sumText.innerHTML = `
        <strong>B2B/SEZ/DE:</strong> ${s.b2b?.ready || 0} Ready / ${s.b2b?.duplicate || 0} Duplicate &nbsp;|&nbsp;
        <strong>HSN (12):</strong> ${s.hsn?.ready || 0} Ready / ${s.hsn?.duplicate || 0} Duplicate &nbsp;|&nbsp;
        <strong>Docs (13):</strong> ${s.doc?.ready || 0} Ready / ${s.doc?.duplicate || 0} Duplicate`;
    }
    const visible = this._visibleBulkItems();
    if (tbody) {
      tbody.innerHTML = visible.length ? visible.map(it => {
        let ref = '';
        let detail = '';
        let amt = '0.00';
        if (it.category === 'B2B') {
          ref = `${this.esc(it.ctin)} • <strong>${this.esc(it.inum)}</strong>`;
          detail = `${this.esc(it.idt)} • ${this.esc(it.recipient_name || '')} (${this.esc(it.inv_typ)})`;
          amt = this.fmt(it.txval);
        } else if (it.category === 'HSN') {
          ref = `HSN <strong>${this.esc(it.hsn_sc)}</strong> (${this.esc(it.supply_kind)})`;
          detail = `${this.esc(it.uqc)} • Qty ${this.fmt(it.qty)} • ${it.rt}% • ${this.esc(it.desc)}`;
          amt = this.fmt(it.txval);
        } else {
          ref = `Doc #${it.doc_num}: <strong>${this.esc(it.from)} → ${this.esc(it.to)}</strong>`;
          detail = `${this.esc(it.doc_typ)} • Total ${it.totnum}, Cancelled ${it.cancel}, Net ${it.net_issue}`;
          amt = `${it.net_issue} Net`;
        }
        const badgeCls = it.status === 'ready' ? 'ok' : (it.status === 'duplicate' ? 'warn' : 'err');
        const badgeTxt = it.status === 'ready' ? 'Ready' : (it.status === 'duplicate' ? 'On Portal' : 'Invalid');
        return `
          <tr data-bulk-uid="${this.esc(it._uid)}">
            <td><input type="checkbox" class="bulk1-row-chk" data-uid="${this.esc(it._uid)}" ${it._checked ? 'checked' : ''} ${it.status !== 'ready' || this._bulkRunning ? 'disabled' : ''}></td>
            <td><span class="badge">${this.esc(it.category)}</span></td>
            <td>${ref}</td>
            <td>${detail}</td>
            <td class="num">${amt}</td>
            <td><span class="badge ${badgeCls}" title="${this.esc(it.reason)}">${badgeTxt}</span></td>
            <td class="bulk1-state">${this.esc(it._importState)}</td>
          </tr>`;
      }).join('') : '<tr><td colspan="7" class="muted" style="text-align:center;">No records match selected sections.</td></tr>';
      tbody.querySelectorAll('.bulk1-row-chk').forEach(chk => {
        chk.onchange = () => {
          const item = this._bulkData.items.find(x => x._uid === chk.dataset.uid);
          if (item) item._checked = chk.checked;
          this._updateBulkStartBtn();
        };
      });
    }
    this._updateBulkStartBtn();
  },

  _updateBulkStartBtn() {
    const startBtn = document.getElementById('startBulk1Btn');
    if (!startBtn || !this._bulkData) return;
    const readyCount = this._visibleBulkItems().filter(x => x._checked && x.status === 'ready').length;
    startBtn.disabled = this._bulkRunning || readyCount === 0;
    startBtn.textContent = readyCount > 0 ? `Start One-by-One Import (${readyCount})` : 'Start One-by-One Import';
  },

  stopBulkImport() {
    this._bulkStopRequested = true;
  },

  async startBulkImport() {
    if (!this._bulkData || this._bulkRunning) return;
    const queue = this._visibleBulkItems().filter(x => x._checked && x.status === 'ready');
    if (!queue.length) return;

    this._bulkRunning = true;
    this._bulkStopRequested = false;
    const period = this._bulkData.period;
    const progWrap = document.getElementById('bulk1ProgressWrap');
    const progLbl = document.getElementById('bulk1ProgressLabel');
    const progPct = document.getElementById('bulk1ProgressPct');
    const progBar = document.getElementById('bulk1ProgressBar');
    const stopBtn = document.getElementById('stopBulk1Btn');
    const alertBox = document.getElementById('bulk1Alert');
    if (progWrap) progWrap.classList.remove('hidden');
    if (stopBtn) stopBtn.classList.remove('hidden');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    this.renderBulkPreview();

    let imported = 0;
    let skipped = 0;
    let failed = 0;

    for (let idx = 0; idx < queue.length; idx++) {
      if (this._bulkStopRequested) break;
      const item = queue[idx];
      item._importState = 'Checking & Uploading...';
      this._patchBulkRowState(item._uid, item._importState);
      const pct = Math.round(((idx) / queue.length) * 100);
      if (progLbl) progLbl.textContent = `Importing ${idx + 1} of ${queue.length} (${item.category})...`;
      if (progPct) progPct.textContent = `${pct}%`;
      if (progBar) progBar.style.width = `${pct}%`;

      try {
        let res;
        if (item.category === 'B2B') {
          res = await GSTApp.api.addGstr1B2BInvoice({
            rtn_prd: period,
            ctin: item.ctin,
            recipient_name: item.recipient_name || '',
            inum: item.inum,
            idt: item.idt,
            pos: item.pos,
            inv_typ: item.inv_typ,
            rchrg: item.rchrg,
            val: item.val,
            items: item.items,
            skip_if_exists: true,
          });
        } else if (item.category === 'HSN') {
          res = await GSTApp.api.saveGstr1Hsn({
            rtn_prd: period,
            supply_kind: item.supply_kind,
            hsn_sc: item.hsn_sc,
            desc: item.desc,
            user_desc: item.user_desc,
            uqc: item.uqc,
            rt: item.rt,
            qty: item.qty,
            txval: item.txval,
            iamt: item.iamt,
            camt: item.camt,
            samt: item.samt,
            csamt: item.csamt,
            skip_if_exists: true,
          });
        } else {
          res = await GSTApp.api.saveGstr1Doc({
            rtn_prd: period,
            doc_num: item.doc_num,
            doc_typ: item.doc_typ,
            from: item.from,
            to: item.to,
            totnum: item.totnum,
            cancel: item.cancel,
            skip_if_exists: true,
          });
        }

        if (res && res.skipped) {
          skipped++;
          item._importState = 'Skipped (Already on Portal)';
          item.status = 'duplicate';
          item._checked = false;
        } else {
          imported++;
          item._importState = 'Imported ✓';
          item._checked = false;
        }
      } catch (err) {
        failed++;
        item._importState = `Error: ${err.message || 'Failed'}`;
      }
      this._patchBulkRowState(item._uid, item._importState);
    }

    const donePct = this._bulkStopRequested ? Math.round(((imported + skipped + failed) / queue.length) * 100) : 100;
    if (progLbl) progLbl.textContent = this._bulkStopRequested
      ? `Stopped (${imported} imported, ${skipped} skipped, ${failed} failed)`
      : `Completed (${imported} imported, ${skipped} skipped, ${failed} failed)`;
    if (progPct) progPct.textContent = `${donePct}%`;
    if (progBar) progBar.style.width = `${donePct}%`;

    this._bulkRunning = false;
    if (stopBtn) stopBtn.classList.add('hidden');
    this.renderBulkPreview();
    if (alertBox) {
      alertBox.className = failed ? 'alert err' : 'alert ok';
      alertBox.textContent = `Bulk import finished: ${imported} imported, ${skipped} skipped (duplicate), ${failed} failed.`;
    }
    if (imported > 0) {
      GSTApp.toast(`Imported ${imported} GSTR-1 record(s) one by one.`, 'ok');
      await this.fetchReturn();
    } else if (skipped > 0 && !failed) {
      GSTApp.toast(`All ${skipped} selected record(s) already existed on GST Portal.`, 'ok');
    }
    if (!failed && !this._bulkStopRequested) {
      const fileEl = document.getElementById('bulk1File');
      if (fileEl) fileEl.value = '';
      this._bulkData = null;
      document.getElementById('bulkImport1Modal')?.classList.remove('open');
    }
  },

  _patchBulkRowState(uid, text) {
    const tr = document.querySelector(`tr[data-bulk-uid="${CSS.escape(uid)}"]`);
    const cell = tr?.querySelector('.bulk1-state');
    if (cell) cell.textContent = text;
  },
};
