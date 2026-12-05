window.GSTApp = window.GSTApp || {};

GSTApp.gstr2b = {
  years: [],
  currentBundle: null,
  currentPeriod: '',
  mainTab: 'summary',
  sumSubTab: 'itc_available',
  allSubTab: 'invoices',
  isFullScreen: false,
  selectedSupplier: null,
  supPage: 1,
  docPage: 1,
  pageSize: 10,
  filterSection: 'ALL',
  filterQuery: '',
  rateCache: {},

  populateDropdown(dd) {
    const ddData = dd?.data || {};
    this.years = ddData.Years || ddData.raw_years || [];
    const badge = document.getElementById('gstr2bFreqBadge');
    if (badge) {
      const label = ddData.filing_pref_label;
      if (label) {
        badge.textContent = `Filing Mode: ${label}`;
        badge.className = 'pill ' + (ddData.filing_pref === 'Q' ? 'warn' : 'ok');
      } else {
        badge.classList.add('hidden');
      }
    }
    const fySel = document.getElementById('fy2bSelect');
    if (!fySel) return;
    fySel.innerHTML = '';
    let firstValidIdx = -1;
    this.years.forEach((y, idx) => {
      const opt = document.createElement('option');
      opt.value = y.year || '';
      const count = (y.months || []).length;
      opt.textContent = count ? (y.year || 'N/A') : `${y.year || 'N/A'} (No GSTR-2B due)`;
      fySel.appendChild(opt);
      if (firstValidIdx === -1 && count > 0) firstValidIdx = idx;
    });
    if (firstValidIdx > 0) fySel.selectedIndex = firstValidIdx;
    this.onFyChange();
    this.populateBulkMonths();
  },

  onFyChange() {
    const fy = document.getElementById('fy2bSelect')?.value || '';
    const pSel = document.getElementById('period2bSelect');
    if (!pSel) return;
    pSel.innerHTML = '';
    const match = this.years.find(y => y.year === fy);
    const months = match?.months || [];
    if (!months.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No GSTR-2B period available';
      pSel.appendChild(opt);
      return;
    }
    for (const m of months) {
      const opt = document.createElement('option');
      opt.value = m.value || '';
      const label = m.display_month || m.month || 'N/A';
      opt.textContent = `${label} (${m.value || 'N/A'})`;
      pSel.appendChild(opt);
    }
  },

  populateBulkMonths() {
    const years = this.years || [];
    const fromFy = document.getElementById('bulk2bFromFySelect');
    const toFy = document.getElementById('bulk2bToFySelect');
    const fromSel = document.getElementById('bulk2bFromSelect');
    const toSel = document.getElementById('bulk2bToSelect');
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

      const allChrono = [];
      for (const y of years) {
        for (const m of (y.months || [])) {
          if (m.value && /^\d{6}$/.test(m.value)) {
            allChrono.push({ year: y.year, value: m.value, sortKey: Number(m.value.slice(2) + m.value.slice(0, 2)) });
          }
        }
      }
      allChrono.sort((a, b) => a.sortKey - b.sortKey);

      document.querySelectorAll('[data-bulk2b-preset]').forEach(btn => {
        btn.onclick = () => {
          const p = btn.dataset.bulk2bPreset;
          if (!years.length || !allChrono.length) return;
          if (p === 'curr_fy') {
            fromFy.value = years[0].year;
            toFy.value = years[0].year;
            fillMonthsForFy(fromFy.value, fromSel, false);
            fillMonthsForFy(toFy.value, toSel, true);
          } else if (p === 'prev_fy' && years.length > 1) {
            fromFy.value = years[1].year;
            toFy.value = years[1].year;
            fillMonthsForFy(fromFy.value, fromSel, false);
            fillMonthsForFy(toFy.value, toSel, true);
          } else if (p === 'last_3' || p === 'last_6') {
            const cnt = p === 'last_3' ? 3 : 6;
            const start = allChrono[Math.max(0, allChrono.length - cnt)];
            const end = allChrono[allChrono.length - 1];
            fromFy.value = start.year;
            toFy.value = end.year;
            fillMonthsForFy(fromFy.value, fromSel, false);
            fillMonthsForFy(toFy.value, toSel, true);
            fromSel.value = start.value;
            toSel.value = end.value;
          }
        };
      });
    }
  },

  selectedPeriod() {
    return document.getElementById('period2bSelect')?.value || this.currentPeriod;
  },

  amtHtml(val, prefix = '₹') {
    const num = Number(val || 0);
    const cls = Math.abs(num) > 0.0001 ? 'amt-nonzero' : 'amt-zero';
    return `<span class="${cls}">${prefix}${GSTApp.fmtInr(num)}</span>`;
  },

  _bundleCache: {},

  async fetchReturn() {
    const prd = this.selectedPeriod();
    if (!/^(0[1-9]|1[0-2])\d{4}$/.test(prd)) {
      GSTApp.setAlert('gstr2bAlert', 'Select a valid Return Period.', false);
      return;
    }
    if (this._bundleCache[prd]) {
      const data = this._bundleCache[prd];
      this.currentPeriod = prd;
      this.currentBundle = data;
      GSTApp.setAlert('gstr2bAlert', `Loaded GSTR-2B for ${prd} (${(data.invoices || []).length} documents).`, true);
      this.renderSheet(data);
      ['download2bPdfBtn', 'download2bExcelBtn', 'download2bJsonBtn'].forEach(id => {
        document.getElementById(id).disabled = false;
      });
      return;
    }
    document.getElementById('gstr2bSkeleton').classList.remove('hidden');
    document.getElementById('gstr2bContentCard').classList.add('hidden');
    try {
      const data = await GSTApp.api.fetchGstr2b(prd);
      this._bundleCache[prd] = data;
      this.currentPeriod = prd;
      this.currentBundle = data;
      this.rateCache = {};
      GSTApp.setAlert('gstr2bAlert', `Fetched GSTR-2B for ${prd} (${(data.invoices || []).length} documents).`, true);
      GSTApp.toast('GSTR-2B loaded for ' + prd, 'ok');
      this.renderSheet(data);
      ['download2bPdfBtn', 'download2bExcelBtn', 'download2bJsonBtn'].forEach(id => {
        document.getElementById(id).disabled = false;
      });
    } catch (err) {
      GSTApp.setAlert('gstr2bAlert', err.message || 'Failed to fetch GSTR-2B.', false);
      GSTApp.toast('GSTR-2B fetch failed', 'err');
    } finally {
      document.getElementById('gstr2bSkeleton').classList.add('hidden');
      document.getElementById('gstr2bContentCard').classList.remove('hidden');
    }
  },

  _pulseBtn(id) {
    const b = document.getElementById(id);
    if (!b) return;
    b.classList.add('is-loading');
    setTimeout(() => b.classList.remove('is-loading'), 1400);
  },

  downloadPdf() {
    const prd = this.selectedPeriod();
    if (!prd) return;
    this._pulseBtn('download2bPdfBtn');
    window.location.href = '/api/gstr2b/pdf?rtn_prd=' + encodeURIComponent(prd);
  },

  downloadExcel() {
    const prd = this.selectedPeriod();
    if (!prd) return;
    this._pulseBtn('download2bExcelBtn');
    this._pulseBtn('inline2bExcelBtn');
    window.location.href = '/api/gstr2b/excel?rtn_prd=' + encodeURIComponent(prd);
  },

  downloadJson() {
    const prd = this.selectedPeriod();
    if (!prd) return;
    this._pulseBtn('download2bJsonBtn');
    window.location.href = '/api/gstr2b/json?rtn_prd=' + encodeURIComponent(prd);
  },

  cancelBulkDownload() {
    this._bulkCancelRequested = true;
    if (this._bulkAbortCtrl) {
      try { this._bulkAbortCtrl.abort(); } catch (_e) {}
    }
    GSTApp.setAlert('bulk2bAlert', 'Stopping bulk download...', false);
  },

  _setBulkProgress(show, text = '', pct = 0) {
    const wrap = document.getElementById('bulk2bProgressWrap');
    const txt = document.getElementById('bulk2bProgressText');
    const pctEl = document.getElementById('bulk2bProgressPct');
    const fill = document.getElementById('bulk2bProgressFill');
    if (!wrap) return;
    if (!show) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    if (txt) txt.textContent = text;
    const p = Math.max(0, Math.min(100, Math.round(pct)));
    if (pctEl) pctEl.textContent = `${p}%`;
    if (fill) fill.style.width = `${p}%`;
  },

  async bulkDownload() {
    const fromPrd = document.getElementById('bulk2bFromSelect').value;
    const toPrd = document.getElementById('bulk2bToSelect').value;
    const fmt = document.getElementById('bulk2bFormatSelect').value;
    if (!fromPrd || !toPrd) {
      GSTApp.setAlert('bulk2bAlert', 'Please sign in first to load available months.', false);
      return;
    }
    const btn = document.getElementById('bulk2bDownloadBtn');
    const cancelBtn = document.getElementById('cancelBulk2bModalBtn');
    this._bulkCancelRequested = false;
    this._bulkAbortCtrl = new AbortController();
    btn.disabled = true;
    if (cancelBtn) cancelBtn.textContent = 'Stop Download';
    try {
      const { periods } = await GSTApp.api.bulk2bRange(fromPrd, toPrd);

      if (typeof window.showDirectoryPicker === 'function') {
        let dirHandle;
        try {
          dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        } catch (pickErr) {
          if (pickErr.name === 'AbortError') {
            GSTApp.setAlert('bulk2bAlert', 'Bulk download cancelled (no folder selected).', false);
            return;
          }
          throw pickErr;
        }
        const t0 = performance.now();
        let done = 0;
        let okCount = 0;
        const errors = [];
        const total = periods.length;
        this._setBulkProgress(true, `0/${total} periods (parallel x6)...`, 0);

        const queue = periods.slice();
        const worker = async () => {
          while (queue.length && !this._bulkCancelRequested) {
            const prd = queue.shift();
            if (!prd) break;
            try {
              if (fmt === 'excel' || fmt === 'both') {
                const { blob, filename } = await GSTApp.api.fetch2bFileBlob('/api/gstr2b/excel?rtn_prd=' + encodeURIComponent(prd), `GSTR2B_${prd}.xlsx`, this._bulkAbortCtrl.signal);
                if (this._bulkCancelRequested) break;
                const fh = await dirHandle.getFileHandle(filename, { create: true });
                const w = await fh.createWritable();
                await w.write(blob);
                await w.close();
                okCount++;
              }
              if (!this._bulkCancelRequested && (fmt === 'pdf' || fmt === 'both')) {
                const { blob, filename } = await GSTApp.api.fetch2bFileBlob('/api/gstr2b/pdf?rtn_prd=' + encodeURIComponent(prd), `GSTR2B_${prd}.pdf`, this._bulkAbortCtrl.signal);
                if (this._bulkCancelRequested) break;
                const fh = await dirHandle.getFileHandle(filename, { create: true });
                const w = await fh.createWritable();
                await w.write(blob);
                await w.close();
                okCount++;
              }
            } catch (err) {
              if (err.name === 'AbortError' || this._bulkCancelRequested) break;
              errors.push(`${prd}: ${err.message}`);
            } finally {
              done++;
              const sec = ((performance.now() - t0) / 1000).toFixed(1);
              this._setBulkProgress(true, `${done}/${total} periods (${okCount} saved, ${sec}s)`, (done / Math.max(1, total)) * 100);
            }
          }
        };

        const workers = Array.from({ length: Math.min(6, Math.max(1, total)) }, () => worker());
        await Promise.all(workers);

        const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
        if (this._bulkCancelRequested) {
          GSTApp.setAlert('bulk2bAlert', `Stopped. Saved ${okCount} file(s) into "${dirHandle.name}" in ${elapsed}s.`, false);
          GSTApp.toast('GSTR-2B bulk download stopped', 'err');
        } else {
          GSTApp.setAlert('bulk2bAlert', `Saved ${okCount} GSTR-2B file(s) into "${dirHandle.name}" in ${elapsed}s.` + (errors.length ? ' Errors: ' + errors.join('; ') : ''), errors.length === 0);
          GSTApp.toast(`GSTR-2B bulk download finished (${okCount} in ${elapsed}s)`, errors.length ? 'err' : 'ok');
        }
      } else {
        const pick = await GSTApp.api.chooseFolder();
        if (pick.cancelled || !pick.folder) {
          GSTApp.setAlert('bulk2bAlert', 'Bulk download cancelled (no folder selected).', false);
          return;
        }
        GSTApp.setAlert('bulk2bAlert', `Downloading ${periods.length} period(s) into ${pick.folder}...`, true);
        const res = await GSTApp.api.bulk2bSave(fromPrd, toPrd, pick.folder, fmt);
        const savedCount = (res.saved || []).length;
        const errCount = (res.errors || []).length;
        GSTApp.setAlert('bulk2bAlert', `Saved ${savedCount} file(s) into ${res.folder}.` + (errCount ? ` ${errCount} failed.` : ''), errCount === 0);
        GSTApp.toast(`GSTR-2B bulk download finished (${savedCount})`, errCount ? 'err' : 'ok');
      }
    } catch (err) {
      GSTApp.setAlert('bulk2bAlert', err.message || 'Bulk download failed.', false);
      GSTApp.toast('GSTR-2B bulk download failed', 'err');
    } finally {
      btn.disabled = false;
      if (cancelBtn) cancelBtn.textContent = 'Cancel';
    }
  },

  clearSheet() {
    this.currentBundle = null;
    this.currentPeriod = '';
    this.rateCache = {};
    const empty = document.getElementById('gstr2bEmpty');
    const wrap = document.getElementById('gstr2bSheetWrap');
    if (empty) empty.classList.remove('hidden');
    if (wrap) {
      wrap.classList.add('hidden');
      wrap.innerHTML = '';
    }
    ['download2bPdfBtn', 'download2bExcelBtn', 'download2bJsonBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = true;
    });
  },

  renderSheet(bundle) {
    document.getElementById('gstr2bEmpty').classList.add('hidden');
    const wrap = document.getElementById('gstr2bSheetWrap');
    wrap.classList.remove('hidden');
    const esc = GSTApp.esc;

    const invoices = bundle.invoices || [];
    const suppliers = bundle.suppliers || [];

    wrap.innerHTML = `
      <div class="table-wrap" style="margin-bottom:16px;">
        <table>
          <tr><th>GSTIN</th><td>${esc(bundle.gstin)}</td><th>Return Period</th><td>${esc(bundle.fm)} (${esc(bundle.rtn_prd)}) — FY ${esc(bundle.fy)}</td></tr>
          <tr><th>Legal Name</th><td>${esc(bundle.lglnm)}</td><th>Trade Name</th><td>${esc(bundle.trdnm)}</td></tr>
          <tr><th>Generation Date</th><td>${esc(bundle.gendt || 'N/A')}</td><th>Total Documents / Suppliers</th><td>${invoices.length} documents / ${suppliers.length} suppliers</td></tr>
        </table>
      </div>

      <div class="gstr2b-tabs">
        <button class="gstr2b-tab ${this.mainTab === 'summary' ? 'active' : ''}" type="button" data-2b-main="summary">SUMMARY</button>
        <button class="gstr2b-tab ${this.mainTab === 'all' ? 'active' : ''}" type="button" data-2b-main="all">ALL TABLES (${invoices.length} Invoices)</button>
      </div>

      <div id="gstr2bMainBody"></div>
    `;

    wrap.querySelectorAll('[data-2b-main]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.mainTab = btn.dataset['2bMain'];
        this.renderSheet(bundle);
      });
    });

    if (this.mainTab === 'summary') {
      this.isFullScreen = false;
      this._renderSummaryTab(bundle);
    } else {
      this._renderAllTablesTab(bundle);
    }
  },

  _renderSummaryTab(bundle) {
    const body = document.getElementById('gstr2bMainBody');
    const esc = GSTApp.esc;
    const sum = bundle.summary || {};
    const tabs = [
      ['itc_available', 'ITC available'],
      ['itc_not_available', 'ITC Not Available'],
      ['itc_reversal', 'ITC Reversal'],
      ['itc_rejected', 'ITC Rejected'],
    ];
    const rows = sum[this.sumSubTab] || [];

    body.innerHTML = `
      <div class="gstr2b-subtabs">
        ${tabs.map(([k, lbl]) => `<button class="gstr2b-subtab ${this.sumSubTab === k ? 'active' : ''}" type="button" data-2b-sum="${k}">${esc(lbl)}</button>`).join('')}
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Part</th><th>S.NO.</th><th>Heading</th><th>GSTR-3B Table</th>
              <th class="num">Integrated Tax (₹)</th><th class="num">Central Tax (₹)</th>
              <th class="num">State/UT Tax (₹)</th><th class="num">Cess (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map(r => `
              <tr>
                <td>${esc(r.part)}</td>
                <td><strong>${esc(r.sr_no)}</strong></td>
                <td>${esc(r.heading)}</td>
                <td><code>${esc(r.gstr3b_table)}</code></td>
                <td class="num">${this.amtHtml(r.igst, '')}</td>
                <td class="num">${this.amtHtml(r.cgst, '')}</td>
                <td class="num">${this.amtHtml(r.sgst, '')}</td>
                <td class="num">${this.amtHtml(r.cess, '')}</td>
              </tr>
            `).join('') : '<tr><td colspan="8" class="muted">No records in this section.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;

    body.querySelectorAll('[data-2b-sum]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.sumSubTab = btn.dataset['2bSum'];
        this._renderSummaryTab(bundle);
      });
    });
  },

  _renderAllTablesTab(bundle) {
    const body = document.getElementById('gstr2bMainBody');
    const esc = GSTApp.esc;
    const invoices = bundle.invoices || [];
    const suppliers = bundle.suppliers || [];
    const sections = ['ALL', ...Array.from(new Set(invoices.map(i => i.section)))];
    if (!sections.includes(this.filterSection)) this.filterSection = 'ALL';

    const chipHtml = (this.allSubTab === 'invoices' && this.selectedSupplier) ? `
      <div class="gstr2b-filter-chips">
        <span class="gstr2b-chip">
          <code>${esc(this.selectedSupplier.ctin)}</code>
          <button id="clearSupplierFilterBtn" class="gstr2b-chip-close" type="button" title="Clear supplier filter">&times;</button>
        </span>
        ${this.selectedSupplier.trdnm ? `<span class="gstr2b-chip">${esc(this.selectedSupplier.trdnm)}</span>` : ''}
      </div>
    ` : '';

    body.classList.toggle('gstr2b-fullscreen', Boolean(this.isFullScreen));
    body.innerHTML = `
      <div class="gstr2b-subtabs" style="justify-content:space-between; align-items:center;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="gstr2b-subtab ${this.allSubTab === 'suppliers' ? 'active' : ''}" type="button" data-2b-all="suppliers">Supplier wise details (${suppliers.length})</button>
          <button class="gstr2b-subtab ${this.allSubTab === 'invoices' ? 'active' : ''}" type="button" data-2b-all="invoices">Document details (${invoices.length})</button>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${this.allSubTab === 'invoices' ? '<button id="expandAllRatesBtn" class="btn sec" type="button">Expand All Rates</button>' : ''}
          <button id="inline2bExcelBtn" class="btn sec" type="button">Download Excel</button>
          <button id="toggle2bFullscreenBtn" class="btn sec" type="button">${this.isFullScreen ? '&times; Exit Full Screen' : '&#9974; Full Screen'}</button>
        </div>
      </div>

      <div class="form-grid" style="margin-bottom:12px;">
        <div>
          <label for="gstr2bFilterSection">Section</label>
          <select id="gstr2bFilterSection">
            ${sections.map(s => `<option value="${esc(s)}" ${s === this.filterSection ? 'selected' : ''}>${esc(s)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="gstr2bPageSize">Records Per Page</label>
          <select id="gstr2bPageSize">
            ${[10, 25, 50, 100, 99999].map(v => `<option value="${v}" ${Number(this.pageSize) === v ? 'selected' : ''}>${v === 99999 ? 'All' : v}</option>`).join('')}
          </select>
        </div>
        <div>
          <label for="gstr2bFilterSearch">Search GSTIN / Trade Name / Invoice No.</label>
          <input id="gstr2bFilterSearch" type="search" value="${String(this.filterQuery || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" placeholder="Search invoices or suppliers...">
        </div>
      </div>

      ${chipHtml}
      <div id="gstr2bAllTableWrap" class="table-wrap gstr2b-table-scroll"></div>
    `;
    if (GSTApp.enhanceSelects) GSTApp.enhanceSelects(body);

    body.querySelectorAll('[data-2b-all]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.allSubTab = btn.dataset['2bAll'];
        this._renderAllTablesTab(bundle);
      });
    });
    const clearSupBtn = document.getElementById('clearSupplierFilterBtn');
    if (clearSupBtn) {
      clearSupBtn.addEventListener('click', () => {
        this.selectedSupplier = null;
        this.docPage = 1;
        this._renderAllTablesTab(bundle);
      });
    }
    document.getElementById('inline2bExcelBtn').addEventListener('click', () => this.downloadExcel());
    const fsBtn = document.getElementById('toggle2bFullscreenBtn');
    if (fsBtn) {
      fsBtn.addEventListener('click', () => {
        this.isFullScreen = !this.isFullScreen;
        body.classList.toggle('gstr2b-fullscreen', this.isFullScreen);
        fsBtn.innerHTML = this.isFullScreen ? '&times; Exit Full Screen' : '&#9974; Full Screen';
      });
    }
    if (!this._fsEscBound) {
      this._fsEscBound = true;
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && this.isFullScreen) {
          this.isFullScreen = false;
          const b = document.getElementById('gstr2bMainBody');
          if (b) b.classList.remove('gstr2b-fullscreen');
          const fb = document.getElementById('toggle2bFullscreenBtn');
          if (fb) fb.innerHTML = '&#9974; Full Screen';
        }
      });
    }
    const expBtn = document.getElementById('expandAllRatesBtn');
    if (expBtn) expBtn.addEventListener('click', () => this.expandAllVisibleRates(bundle));
    const secSel = document.getElementById('gstr2bFilterSection');
    const sizeSel = document.getElementById('gstr2bPageSize');
    const qInp = document.getElementById('gstr2bFilterSearch');
    const redraw = () => {
      this.filterSection = secSel.value;
      this.pageSize = Number(sizeSel.value || 10);
      this.filterQuery = qInp.value;
      this.supPage = 1;
      this.docPage = 1;
      this._drawAllTableRows(bundle, this.filterSection, this.filterQuery, this.pageSize);
    };
    secSel.addEventListener('change', redraw);
    sizeSel.addEventListener('change', redraw);
    qInp.addEventListener('input', redraw);
    this._drawAllTableRows(bundle, this.filterSection, this.filterQuery, this.pageSize);
  },

  _renderPaginationHtml(totalItems, pageSize, currentPage, kind) {
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    if (totalPages <= 1) return '';
    const btns = [];
    btns.push(`<button class="gstr2b-page-btn" type="button" data-page-kind="${kind}" data-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''}>&laquo; Previous</button>`);
    for (let p = 1; p <= totalPages; p++) {
      if (totalPages > 9 && p > 2 && p < totalPages - 1 && Math.abs(p - currentPage) > 2) {
        if (p === 3 || p === totalPages - 2) btns.push('<span class="muted" style="padding:0 4px;">...</span>');
        continue;
      }
      btns.push(`<button class="gstr2b-page-btn ${p === currentPage ? 'active' : ''}" type="button" data-page-kind="${kind}" data-page="${p}">${p}</button>`);
    }
    btns.push(`<button class="gstr2b-page-btn" type="button" data-page-kind="${kind}" data-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''}>Next &raquo;</button>`);
    return `<div class="gstr2b-pagination">${btns.join('')}</div>`;
  },

  _bindPagination(wrap, bundle, section, query, limit) {
    wrap.querySelectorAll('[data-page-kind]').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = Number(btn.dataset.page);
        if (btn.dataset.pageKind === 'sup') this.supPage = p;
        else this.docPage = p;
        this._drawAllTableRows(bundle, section, query, limit);
      });
    });
  },

  _drawAllTableRows(bundle, section, query, limit = 10) {
    const wrap = document.getElementById('gstr2bAllTableWrap');
    const esc = GSTApp.esc;
    const q = (query || '').trim().toLowerCase();

    if (this.allSubTab === 'suppliers') {
      const allSup = (bundle.suppliers || []).filter(s => {
        if (section !== 'ALL' && s.section !== section) return false;
        if (!q) return true;
        return (`${s.ctin} ${s.trdnm} ${s.section}`).toLowerCase().includes(q);
      });
      const totalPages = Math.max(1, Math.ceil(allSup.length / limit));
      if (this.supPage > totalPages) this.supPage = totalPages;
      const startIdx = (this.supPage - 1) * limit;
      const rows = allSup.slice(startIdx, startIdx + limit);

      wrap.innerHTML = `
        <table class="gstr2b-data-table">
          <thead>
            <tr>
              <th>S.NO.</th>
              <th>GSTIN of supplier</th>
              <th>Trade/legal name</th>
              <th class="num">Number of records</th>
              <th class="num">Taxable Value (₹)</th>
              <th class="num">Integrated Tax (₹)</th>
              <th class="num">Central Tax (₹)</th>
              <th class="num">State/UT Tax (₹)</th>
              <th class="num">Cess (₹)</th>
              <th>GSTR-1/IFF/GSTR-1A/GSTR-5 Period</th>
              <th>GSTR-1/IFF/GSTR-1A/GSTR-5 Filing Date</th>
              <th>Section</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map((s, idx) => `
              <tr>
                <td>${startIdx + idx + 1}</td>
                <td><button class="supplier-gstin-link" type="button" data-sup-ctin="${esc(s.ctin)}" data-sup-name="${esc(s.trdnm || '')}" data-sup-sec="${esc(s.section || '')}">${esc(s.ctin)}</button></td>
                <td class="gstr2b-col-name">${esc(s.trdnm || 'N/A')}</td>
                <td class="num">${esc(s.ttldocs)}</td>
                <td class="num">${this.amtHtml(s.txval, '')}</td>
                <td class="num">${this.amtHtml(s.igst, '')}</td>
                <td class="num">${this.amtHtml(s.cgst, '')}</td>
                <td class="num">${this.amtHtml(s.sgst, '')}</td>
                <td class="num">${this.amtHtml(s.cess, '')}</td>
                <td>${esc(s.supprd)}</td>
                <td>${esc(s.supfildt)}</td>
                <td>${esc(s.section)}</td>
              </tr>
            `).join('') : '<tr><td colspan="12" class="muted">No matching suppliers.</td></tr>'}
          </tbody>
        </table>
        ${this._renderPaginationHtml(allSup.length, limit, this.supPage, 'sup')}
      `;

      wrap.querySelectorAll('[data-sup-ctin]').forEach(btn => {
        btn.addEventListener('click', () => {
          this.selectedSupplier = {
            ctin: btn.dataset.supCtin,
            trdnm: btn.dataset.supName || '',
            section: btn.dataset.supSec || 'ALL',
          };
          this.allSubTab = 'invoices';
          this.docPage = 1;
          this._renderAllTablesTab(bundle);
        });
      });
      this._bindPagination(wrap, bundle, section, query, limit);
      return;
    }

    const allRows = (bundle.invoices || []).filter(inv => {
      if (this.selectedSupplier && inv.ctin !== this.selectedSupplier.ctin) return false;
      if (section !== 'ALL' && inv.section !== section) return false;
      if (!q) return true;
      return (`${inv.ctin} ${inv.trdnm} ${inv.docnum} ${inv.section}`).toLowerCase().includes(q);
    });
    const totalPages = Math.max(1, Math.ceil(allRows.length / limit));
    if (this.docPage > totalPages) this.docPage = totalPages;
    const startIdx = (this.docPage - 1) * limit;
    const rows = allRows.slice(startIdx, startIdx + limit);

    wrap.innerHTML = `
      <table class="gstr2b-data-table">
        <thead>
          <tr>
            <th>S.NO.</th><th>GSTIN of supplier</th><th>Trade/legal name</th>
            <th>Invoice number</th><th>Invoice type</th><th>Invoice Date</th>
            <th class="num">Invoice Value (₹)</th><th>Place of supply</th><th>Reverse charge</th>
            <th class="num">Taxable Value (₹)</th><th class="num">Integrated Tax (₹)</th>
            <th class="num">Central Tax (₹)</th><th class="num">State/UT Tax (₹)</th>
            <th class="num">Cess (₹)</th><th>Section</th><th>ITC</th><th>Filing Date</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length ? rows.map((inv, idx) => `
            <tr>
              <td>${startIdx + idx + 1}</td>
              <td><code>${esc(inv.ctin)}</code></td>
              <td class="gstr2b-col-name">${esc(inv.trdnm || '')}</td>
              <td><button class="inv-expand-btn" type="button" data-inv-idx="${idx}">${esc(inv.docnum)} &#9662;</button></td>
              <td>${esc(inv.doc_type === 'R' ? 'Regular' : inv.doc_type)}</td>
              <td>${esc(inv.dt)}</td>
              <td class="num">${this.amtHtml(inv.val, '')}</td>
              <td>${esc(inv.pos)}</td>
              <td>${esc(inv.rev)}</td>
              <td class="num">${this.amtHtml(inv.txval, '')}</td>
              <td class="num">${this.amtHtml(inv.igst, '')}</td>
              <td class="num">${this.amtHtml(inv.cgst, '')}</td>
              <td class="num">${this.amtHtml(inv.sgst, '')}</td>
              <td class="num">${this.amtHtml(inv.cess, '')}</td>
              <td>${esc(inv.section)}</td>
              <td>${esc(inv.itcavl)}</td>
              <td>${esc(inv.supfildt)}</td>
            </tr>
            <tr id="invRateRow-${idx}" class="inv-rate-row hidden">
              <td colspan="17" id="invRateCell-${idx}">Loading tax rate breakup...</td>
            </tr>
          `).join('') : '<tr><td colspan="17" class="muted">No matching invoices.</td></tr>'}
        </tbody>
      </table>
      ${this._renderPaginationHtml(allRows.length, limit, this.docPage, 'doc')}
    `;

    this._bindPagination(wrap, bundle, section, query, limit);

    wrap.querySelectorAll('[data-inv-idx]').forEach(btn => {
      btn.addEventListener('click', () => this.toggleInvoiceRates(rows[Number(btn.dataset.invIdx)], Number(btn.dataset.invIdx), bundle.rtn_prd));
    });
    this._visibleRows = rows;
  },

  async expandAllVisibleRates(bundle) {
    const btn = document.getElementById('expandAllRatesBtn');
    if (btn) btn.disabled = true;
    try {
      const rows = this._visibleRows || [];
      for (let idx = 0; idx < rows.length; idx++) {
        const row = document.getElementById(`invRateRow-${idx}`);
        if (row && row.classList.contains('hidden')) {
          await this.toggleInvoiceRates(rows[idx], idx, bundle.rtn_prd);
        }
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  async toggleInvoiceRates(inv, idx, rtnPrd) {
    const row = document.getElementById(`invRateRow-${idx}`);
    const cell = document.getElementById(`invRateCell-${idx}`);
    if (!row || !cell) return;
    if (!row.classList.contains('hidden')) {
      row.classList.add('hidden');
      return;
    }
    row.classList.remove('hidden');
    const key = `${inv.section}|${inv.ctin}|${inv.docnum}|${inv.dt}`;
    let rates = this.rateCache[key];
    if (!rates) {
      cell.textContent = 'Loading tax rate breakup from GST Portal...';
      try {
        const res = await GSTApp.api.fetchGstr2bInvRate(rtnPrd, inv.ctin, inv.docnum, inv.dt, inv.section, inv.srctyp || '');
        rates = res.rates || [];
        this.rateCache[key] = rates;
      } catch (err) {
        cell.textContent = err.message || 'Could not load invoice rate breakup.';
        return;
      }
    }
    if (!rates.length) {
      cell.innerHTML = `<div class="muted">No separate rate breakup returned for ${GSTApp.esc(inv.docnum)}.${inv.irn ? ` IRN: <code>${GSTApp.esc(inv.irn)}</code>` : ''}</div>`;
      return;
    }
    cell.innerHTML = `
      <table class="inv-rate-table">
        <thead>
          <tr><th>Tax Rate (%)</th><th class="num">Taxable Value (₹)</th><th class="num">Integrated Tax (₹)</th><th class="num">Central Tax (₹)</th><th class="num">State/UT Tax (₹)</th><th class="num">Cess (₹)</th></tr>
        </thead>
        <tbody>
          ${rates.map(r => `
            <tr>
              <td>${GSTApp.esc(r.rt)}</td>
              <td class="num">${GSTApp.fmtInr(r.txval || 0)}</td>
              <td class="num">${GSTApp.fmtInr(r.igst || 0)}</td>
              <td class="num">${GSTApp.fmtInr(r.cgst || 0)}</td>
              <td class="num">${GSTApp.fmtInr(r.sgst || 0)}</td>
              <td class="num">${GSTApp.fmtInr(r.cess || 0)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      ${inv.irn ? `<div class="muted" style="margin-top:6px; font-size:11.5px;">IRN: <code>${GSTApp.esc(inv.irn)}</code> (${GSTApp.esc(inv.irngendate || '')})</div>` : ''}
    `;
  },
};
