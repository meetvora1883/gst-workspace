window.GSTApp = window.GSTApp || {};

GSTApp.gstr7 = {
  years: [],
  currentBundle: null,
  currentPeriod: '',
  mainTab: 'summary',
  allSubTab: 'deductees',
  isFullScreen: false,
  selectedDeductee: null,
  drilldownFromDeductees: false,
  filterSection: 'ALL',
  filterQuery: '',
  dedPage: 1,
  docPage: 1,
  pageSize: 10,
  editMode: false,
  lastDeducteeGstin: '',

  populateDropdown(dd) {
    const ddData = dd?.data || {};
    this.years = ddData.raw_years || ddData.Years || [];
    const badge = document.getElementById('gstr7FreqBadge');
    if (badge) {
      const label = ddData.filing_pref_label || 'Monthly (TDS • GSTR-7)';
      badge.textContent = `Filing Mode: ${label}`;
      badge.className = 'pill ok';
    }
    const fySel = document.getElementById('fy7Select');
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
    const fy = document.getElementById('fy7Select')?.value || '';
    const pSel = document.getElementById('period7Select');
    if (!pSel) return;
    pSel.innerHTML = '';
    const match = this.years.find(y => y.year === fy);
    for (const m of (match?.months || [])) {
      const opt = document.createElement('option');
      opt.value = m.value || '';
      opt.textContent = `${m.month || 'N/A'} (${m.value || 'N/A'})`;
      pSel.appendChild(opt);
    }
  },

  populateBulkMonths() {
    const years = this.years || [];
    const fromFy = document.getElementById('bulk7FromFySelect');
    const toFy = document.getElementById('bulk7ToFySelect');
    const fromSel = document.getElementById('bulk7FromSelect');
    const toSel = document.getElementById('bulk7ToSelect');
    if (!fromSel || !toSel) return;

    const fillMonths = (fyVal, sel, pickLast = false) => {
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
        fillMonths(fromFy.value, fromSel, false);
        fillMonths(toFy.value, toSel, true);
      }
      fromFy.onchange = () => fillMonths(fromFy.value, fromSel, false);
      toFy.onchange = () => fillMonths(toFy.value, toSel, true);
    }
  },

  clearSheet() {
    this.currentBundle = null;
    this.currentPeriod = '';
    this.selectedDeductee = null;
    this.drilldownFromDeductees = false;
    this.isFullScreen = false;
    this.filterSection = 'ALL';
    this.filterQuery = '';
    this.dedPage = 1;
    this.docPage = 1;
    this.lastDeducteeGstin = '';
    const wrap = document.getElementById('gstr7SheetWrap');
    const empty = document.getElementById('gstr7Empty');
    const alertBox = document.getElementById('gstr7Alert');
    const skel = document.getElementById('gstr7Skeleton');
    if (wrap) { wrap.innerHTML = ''; wrap.classList.add('hidden'); }
    if (empty) empty.classList.remove('hidden');
    if (skel) skel.classList.add('hidden');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    const addBtn = document.getElementById('openAdd7ModalBtn');
    if (addBtn) addBtn.disabled = false;
    ['download7PdfBtn', 'download7ExcelBtn', 'download7JsonBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = true;
    });
  },

  fmt(n) {
    const num = Number(n || 0);
    return (isNaN(num) ? 0 : num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  numCell(n) {
    const val = Number(n || 0);
    const cls = Math.abs(val) > 0.0001 ? 'gstr1-num-pos' : 'gstr1-num-zero';
    return `<td class="num ${cls}">${this.fmt(val)}</td>`;
  },

  esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  async fetchReturn() {
    const period = document.getElementById('period7Select')?.value || '';
    if (!period) return;
    const alertBox = document.getElementById('gstr7Alert');
    const skel = document.getElementById('gstr7Skeleton');
    const empty = document.getElementById('gstr7Empty');
    const wrap = document.getElementById('gstr7SheetWrap');
    const pdfBtn = document.getElementById('download7PdfBtn');
    const xlsBtn = document.getElementById('download7ExcelBtn');
    const jsonBtn = document.getElementById('download7JsonBtn');

    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (empty) empty.classList.add('hidden');
    if (wrap) wrap.classList.add('hidden');
    if (skel) skel.classList.remove('hidden');
    if (pdfBtn) pdfBtn.disabled = true;
    if (xlsBtn) xlsBtn.disabled = true;
    if (jsonBtn) jsonBtn.disabled = true;

    try {
      const data = await GSTApp.api.getGstr7(period);
      this.currentBundle = data;
      this.currentPeriod = period;
      this.selectedDeductee = null;
      this.drilldownFromDeductees = false;
      this.dedPage = 1;
      this.docPage = 1;
      if (skel) skel.classList.add('hidden');
      this.renderSheet(data);
      if (pdfBtn) pdfBtn.disabled = false;
      if (xlsBtn) xlsBtn.disabled = false;
      if (jsonBtn) jsonBtn.disabled = false;
    } catch (err) {
      if (skel) skel.classList.add('hidden');
      if (empty) empty.classList.remove('hidden');
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to load GSTR-7 details.'; }
      GSTApp.toast(err.message || 'Failed to load GSTR-7 details.', 'err');
    }
  },

  _getFilteredDeductees() {
    const deds = this.currentBundle?.deductees || [];
    const q = this.filterQuery.trim().toLowerCase();
    return deds.filter(d => !q || (d.gstin_ded || '').toLowerCase().includes(q) || (d.trdnm || '').toLowerCase().includes(q));
  },

  _getFilteredRecords() {
    const recs = this.currentBundle?.records || [];
    const q = this.filterQuery.trim().toLowerCase();
    return recs.filter(r => {
      if (this.selectedDeductee && r.gstin_ded !== this.selectedDeductee) return false;
      if (this.filterSection !== 'ALL' && r.section !== this.filterSection) return false;
      if (!q) return true;
      return (r.gstin_ded || '').toLowerCase().includes(q) || (r.trdnm || '').toLowerCase().includes(q) || (r.inum || '').toLowerCase().includes(q);
    });
  },

  renderSheet(bundle) {
    const wrap = document.getElementById('gstr7SheetWrap');
    const empty = document.getElementById('gstr7Empty');
    if (!wrap) return;
    if (!bundle) {
      wrap.classList.add('hidden');
      if (empty) empty.classList.remove('hidden');
      return;
    }
    if (empty) empty.classList.add('hidden');
    wrap.classList.remove('hidden');

    const isLocked = Boolean(bundle.is_locked || bundle.status === 'FIL');
    const addBtn = document.getElementById('openAdd7ModalBtn');
    if (addBtn) {
      addBtn.disabled = isLocked;
      addBtn.title = isLocked ? 'Return is filed — Add/Edit/Delete is locked' : 'Add new Table 3 TDS voucher';
    }

    const totals = bundle.totals || {};
    const statusLabel = bundle.status === 'FIL' ? 'Filed (Locked)' : (bundle.status === 'NF' ? 'Not Filed (Editable)' : (bundle.status || 'N/A'));
    const secs = bundle.summary_sections || [];
    const tdsSec = secs.find(s => s.section === 'TDS') || {};
    const tdsaSec = secs.find(s => s.section === 'TDSA') || {};
    const payCard = bundle.payment_card || {};
    const cashCard = bundle.cash_ledger_card || {};
    const recs = bundle.records || [];

    let html = `
      <div class="gstr1-regime-bar">
        <span class="gstr1-badge regular">Monthly (TDS • GSTR-7)</span>
        <span class="gstr1-badge ${isLocked ? 'comp' : 'regular'}">${isLocked ? '🔒' : '🔓'} Status: ${this.esc(statusLabel)}</span>
        ${bundle.due_dt ? `<span class="gstr1-badge">Due: ${this.esc(bundle.due_dt)}</span>` : ''}
        ${bundle.fil_dt ? `<span class="gstr1-badge">Filed: ${this.esc(bundle.fil_dt)}</span>` : ''}
        ${bundle.arn ? `<span class="gstr1-badge">ARN: ${this.esc(bundle.arn)}</span>` : ''}
      </div>
      <div class="gstr1-meta-grid">
        <div class="gstr1-meta-item"><span class="muted">GSTIN (Tax Deductor)</span><strong>${this.esc(bundle.gstin || 'N/A')}</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Deductor Name</span><strong>${this.esc(bundle.lglnm || 'N/A')}</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Return Period</span><strong>${this.esc(bundle.fm || '')} (${this.esc(bundle.rtn_prd || '')})</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Total Deducted Base</span><strong class="gstr1-num-pos">₹${this.fmt(totals.amt_ded)}</strong></div>
        <div class="gstr1-meta-item"><span class="muted">Total TDS (IGST+CGST+SGST)</span><strong class="gstr1-num-pos">₹${this.fmt((totals.igst || 0) + (totals.cgst || 0) + (totals.sgst || 0))}</strong></div>
      </div>
      <div class="gstr2b-tabs" style="margin-top:14px;">
        <button class="gstr2b-tab ${this.mainTab === 'summary' ? 'active' : ''}" data-g7-tab="summary" type="button">GSTR-7 DASHBOARD (4 TILES)</button>
        <button class="gstr2b-tab ${this.mainTab === 'records' ? 'active' : ''}" data-g7-tab="records" type="button">TDS DETAILS &amp; VOUCHERS (${recs.length})</button>
      </div>`;

    if (this.mainTab === 'summary') {
      html += `
        <div class="gstr7-cards-grid">
          <div class="gstr7-portal-card clickable" id="g7Card3">
            <div class="gstr7-card-hdr">
              <span>3. Details of the tax deducted at source</span>
              <span class="gstr7-card-cnt">No. of records: ${tdsSec.no_rec || 0}</span>
            </div>
            <div class="gstr7-card-body">
              <div class="gstr7-kv"><span>Integrated Tax</span><strong>₹${this.fmt(tdsSec.ttl_igst)}</strong></div>
              <div class="gstr7-kv"><span>Central Tax</span><strong class="gstr1-num-pos">₹${this.fmt(tdsSec.ttl_cgst)}</strong></div>
              <div class="gstr7-kv"><span>State/UT Tax</span><strong class="gstr1-num-pos">₹${this.fmt(tdsSec.ttl_sgst)}</strong></div>
              <div class="gstr7-kv"><span>Total Amount Paid to Deductee</span><strong class="gstr1-num-pos">₹${this.fmt(tdsSec.ttl_amtDed)}</strong></div>
            </div>
          </div>

          <div class="gstr7-portal-card clickable" id="g7Card4">
            <div class="gstr7-card-hdr">
              <span>4. Amendments to TDS Details</span>
              <span class="gstr7-card-cnt">No. of records: ${tdsaSec.no_rec || 0}</span>
            </div>
            <div class="gstr7-card-body">
              <div class="gstr7-kv"><span>Integrated Tax</span><strong>₹${this.fmt(tdsaSec.ttl_igst)}</strong></div>
              <div class="gstr7-kv"><span>Central Tax</span><strong>₹${this.fmt(tdsaSec.ttl_cgst)}</strong></div>
              <div class="gstr7-kv"><span>State/UT Tax</span><strong>₹${this.fmt(tdsaSec.ttl_sgst)}</strong></div>
              <div class="gstr7-kv"><span>Total Amount Paid to Deductee</span><strong>₹${this.fmt(tdsaSec.ttl_amtDed)}</strong></div>
            </div>
          </div>

          <div class="gstr7-portal-card">
            <div class="gstr7-card-hdr">
              <span>5&amp;6. Payment of tax</span>
              <span class="gstr7-card-cnt">${isLocked ? 'Paid' : 'Pending'}</span>
            </div>
            <div class="gstr7-card-body">
              <div class="gstr7-kv"><span>Tax payable</span><strong class="gstr1-num-pos">₹${this.fmt(payCard.tax_payable)}</strong></div>
              <div class="gstr7-kv"><span>Interest payable</span><strong>₹${this.fmt(payCard.interest_payable)}</strong></div>
              <div class="gstr7-kv"><span>Late fee payable</span><strong>₹${this.fmt(payCard.late_fee_payable)}</strong></div>
              <div class="gstr7-kv"><span>Total amount paid</span><strong class="gstr1-num-pos">₹${this.fmt(payCard.total_amount_paid)}</strong></div>
            </div>
          </div>

          <div class="gstr7-portal-card">
            <div class="gstr7-card-hdr">
              <span>8. Debit entries in electronic cash ledger for TDS/interest payment</span>
              <span class="gstr7-card-cnt">${(cashCard.debit_ids || []).length ? this.esc(cashCard.debit_ids[0]) : 'Cash Ledger'}</span>
            </div>
            <div class="gstr7-card-body">
              <div class="gstr7-kv"><span>Tax to be paid</span><strong class="gstr1-num-pos">₹${this.fmt(cashCard.tax_to_be_paid)}</strong></div>
              <div class="gstr7-kv"><span>Interest</span><strong>₹${this.fmt(cashCard.interest)}</strong></div>
              <div class="gstr7-kv"><span>Late Fees</span><strong>₹${this.fmt(cashCard.late_fees)}</strong></div>
            </div>
          </div>
        </div>`;
      wrap.innerHTML = html;
      this._bindMainTabs();
      const c3 = document.getElementById('g7Card3');
      if (c3) c3.onclick = () => { this.mainTab = 'records'; this.allSubTab = 'deductees'; this.filterSection = 'ALL'; this.renderSheet(this.currentBundle); };
      const c4 = document.getElementById('g7Card4');
      if (c4) c4.onclick = () => { this.mainTab = 'records'; this.allSubTab = 'vouchers'; this.filterSection = 'TDSA'; this.renderSheet(this.currentBundle); };
      return;
    }

    const filteredDed = this._getFilteredDeductees();
    const filteredRec = this._getFilteredRecords();
    const hasFilter = this.selectedDeductee || this.filterQuery || this.filterSection !== 'ALL';

    html += `
      <div id="gstr7MainBody" class="${this.isFullScreen ? 'gstr2b-fullscreen' : ''}">
        <div class="gstr2b-subtabs">
          <button class="gstr2b-subtab ${this.allSubTab === 'deductees' ? 'active' : ''}" data-g7-sub="deductees" type="button">Deductee wise (${filteredDed.length})</button>
          <button class="gstr2b-subtab ${this.allSubTab === 'vouchers' ? 'active' : ''}" data-g7-sub="vouchers" type="button">Document wise Vouchers (${filteredRec.length}${hasFilter ? ` / ${recs.length}` : ''})</button>
          <button class="gstr1-fs-btn" id="gstr7FsBtn" type="button">${this.isFullScreen ? '✕ Exit Full Screen' : '⛶ Full Screen'}</button>
        </div>
        ${this.selectedDeductee ? `
          <div class="gstr2b-filter-chips">
            <span class="gstr2b-chip">
              Deductee: ${this.esc(this.selectedDeductee)}
              <button class="gstr2b-chip-close" id="g7ClearDedBtn" type="button" title="Back to Deductee list">&times;</button>
            </span>
          </div>` : ''}
        <div class="form-grid" style="margin-bottom:10px;">
          <div>
            <label for="g7FilterSection">Section</label>
            <select id="g7FilterSection">
              <option value="ALL" ${this.filterSection === 'ALL' ? 'selected' : ''}>ALL</option>
              <option value="TDS" ${this.filterSection === 'TDS' ? 'selected' : ''}>TDS (Table 3)</option>
              <option value="TDSA" ${this.filterSection === 'TDSA' ? 'selected' : ''}>TDSA (Table 4)</option>
            </select>
          </div>
          <div>
            <label for="g7PageSize">Records Per Page</label>
            <select id="g7PageSize">
              ${[10, 25, 50, 100].map(sz => `<option value="${sz}" ${this.pageSize === sz ? 'selected' : ''}>${sz}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="g7SearchInput">Search Deductee GSTIN / Name / Invoice</label>
            <input id="g7SearchInput" type="text" value="${this.esc(this.filterQuery)}" placeholder="Filter rows...">
          </div>
        </div>
        <div id="gstr7TableWrap"></div>
      </div>`;

    wrap.innerHTML = html;
    if (GSTApp.enhanceSelects) GSTApp.enhanceSelects(wrap);
    this._bindMainTabs();
    this._bindAllControls();
    this._renderAllTable();
  },

  _renderAllTable() {
    const tableWrap = document.getElementById('gstr7TableWrap');
    if (!tableWrap || !this.currentBundle) return;

    const isLocked = Boolean(this.currentBundle.is_locked || this.currentBundle.status === 'FIL');
    const recs = this.currentBundle.records || [];
    const filteredDed = this._getFilteredDeductees();
    const filteredRec = this._getFilteredRecords();

    const dedBtn = document.querySelector('[data-g7-sub="deductees"]');
    if (dedBtn) dedBtn.textContent = `Deductee wise (${filteredDed.length})`;
    const docBtn = document.querySelector('[data-g7-sub="vouchers"]');
    if (docBtn) {
      const hasFilter = this.selectedDeductee || this.filterQuery || this.filterSection !== 'ALL';
      docBtn.textContent = `Document wise Vouchers (${filteredRec.length}${hasFilter ? ` / ${recs.length}` : ''})`;
    }

    if (this.allSubTab === 'deductees') {
      const totalPages = Math.max(1, Math.ceil(filteredDed.length / this.pageSize));
      this.dedPage = Math.min(this.dedPage, totalPages);
      const start = (this.dedPage - 1) * this.pageSize;
      const pageRows = filteredDed.slice(start, start + this.pageSize);
      tableWrap.innerHTML = `
        <div class="gstr7-portal-section">
          <div class="gstr7-portal-banner">
            <span>TDS DETAILS — TDS Record Details</span>
            <span style="font-size:12px; opacity:0.9;">Table 3 • Deductee Summary</span>
          </div>
          <div class="gstr7-portal-inner">
            <div class="gstr2b-table-scroll">
              <table class="gstr2b-data-table">
                <thead>
                  <tr>
                    <th>S.NO.</th><th>GSTIN of Deductee</th><th>Trade name/Legal name of Deductee</th>
                    <th class="num">Processed Records</th><th class="num">Pending/Errored Invoices</th>
                    <th class="num">Invoice Value (₹)</th><th class="num">Amount Paid Base (₹)</th>
                    <th class="num">IGST (₹)</th><th class="num">CGST (₹)</th><th class="num">SGST (₹)</th><th>Add Invoice</th>
                  </tr>
                </thead>
                <tbody>
                  ${pageRows.length ? pageRows.map((d, idx) => `
                    <tr>
                      <td>${start + idx + 1}</td>
                      <td><button class="supplier-gstin-link" data-g7-ctin="${this.esc(d.gstin_ded)}" type="button">${this.esc(d.gstin_ded)}</button></td>
                      <td class="gstr2b-col-name">${this.esc(d.trdnm || 'N/A')}</td>
                      <td class="num"><button class="inv-expand-btn" data-g7-ctin="${this.esc(d.gstin_ded)}" type="button">${d.proc_cnt || 0}</button></td>
                      <td class="num ${(d.pen_cnt + d.err_cnt) ? 'gstr1-num-pos' : 'gstr1-num-zero'}">${(d.pen_cnt || 0) + (d.err_cnt || 0)}</td>
                      ${this.numCell(d.ival)}
                      ${this.numCell(d.amt_ded)}
                      ${this.numCell(d.igst)}
                      ${this.numCell(d.cgst)}
                      ${this.numCell(d.sgst)}
                      <td><button class="gstr7-act-btn" data-g7-add="${this.esc(d.gstin_ded)}" data-g7-name="${this.esc(d.trdnm)}" type="button" ${isLocked ? 'disabled title="Return is filed (locked)"' : ''}>${isLocked ? '🔒' : '⊕ Add'}</button></td>
                    </tr>`).join('') : `<tr><td colspan="11" class="muted" style="text-align:center;">No deductees found for this return period.</td></tr>`}
                </tbody>
              </table>
            </div>
            <div class="gstr7-bottom-bar">
              <div class="gstr2b-pagination" style="border-top:0; padding:0;">
                <button class="gstr2b-page-btn" id="g7DedPrev" type="button" ${this.dedPage <= 1 ? 'disabled' : ''}>Prev</button>
                <span class="muted">Page ${this.dedPage} of ${totalPages} (${filteredDed.length} deductees)</span>
                <button class="gstr2b-page-btn" id="g7DedNext" type="button" ${this.dedPage >= totalPages ? 'disabled' : ''}>Next</button>
              </div>
              <div class="actions no-top">
                <button class="btn" id="g7BottomAddBtn" type="button" ${isLocked ? 'disabled title="Return is filed — locked"' : ''}>${isLocked ? '🔒 Add TDS Voucher (Locked)' : '+ ADD TDS VOUCHER'}</button>
                <button class="btn sec" id="g7BackDashBtn" type="button">BACK TO GSTR-7 DASHBOARD</button>
              </div>
            </div>
          </div>
        </div>`;
    } else {
      const totalPages = Math.max(1, Math.ceil(filteredRec.length / this.pageSize));
      this.docPage = Math.min(this.docPage, totalPages);
      const start = (this.docPage - 1) * this.pageSize;
      const pageRows = filteredRec.slice(start, start + this.pageSize);
      const selName = this.selectedDeductee ? ((this.currentBundle.deductees || []).find(d => d.gstin_ded === this.selectedDeductee)?.trdnm || '') : '';
      tableWrap.innerHTML = `
        <div class="gstr7-portal-section">
          <div class="gstr7-portal-banner">
            <span>TDS - Document wise details</span>
            <span style="font-size:12px; opacity:0.9;">Processed Records (${filteredRec.length})</span>
          </div>
          <div class="gstr7-portal-inner">
            ${this.selectedDeductee ? `
              <div class="gstr7-ded-pills">
                <span class="gstr7-ded-pill">${this.esc(this.selectedDeductee)}</span>
                ${selName ? `<span class="gstr7-ded-pill">${this.esc(selName)}</span>` : ''}
              </div>` : ''}
            <div class="gstr2b-table-scroll">
              <table class="gstr2b-data-table">
                <thead>
                  <tr>
                    <th>S.NO.</th><th>Section</th><th>GSTIN of Deductee</th><th>Trade / Legal Name</th>
                    <th>Invoice no.</th><th>Invoice Date</th>
                    <th class="num">Total invoice value (₹)</th><th class="num">Amount paid to deductee (₹)</th>
                    <th class="num">Integrated tax (₹)</th><th class="num">Central tax (₹)</th><th class="num">State/UT tax (₹)</th><th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${pageRows.length ? pageRows.map((r, idx) => {
                    const rowDisabled = isLocked || Boolean(r.edit_delete_disabled);
                    const lockTitle = isLocked ? 'Return is filed — Edit/Delete locked' : (r.edit_delete_disabled ? 'Summary-level record cannot be edited/deleted' : '');
                    const globalIdx = recs.indexOf(r);
                    return `
                    <tr>
                      <td>${start + idx + 1}</td>
                      <td>${this.esc(r.section)}</td>
                      <td>${this.esc(r.gstin_ded)}</td>
                      <td class="gstr2b-col-name">${this.esc(r.trdnm)}</td>
                      <td><strong>${this.esc(r.inum || '-')}</strong></td>
                      <td>${this.esc(r.idt || '-')}</td>
                      ${this.numCell(r.ival)}
                      ${this.numCell(r.amt_ded)}
                      ${this.numCell(r.igst)}
                      ${this.numCell(r.cgst)}
                      ${this.numCell(r.sgst)}
                      <td style="white-space:nowrap;">
                        <button class="gstr7-act-btn" data-g7-edit="${globalIdx}" type="button" ${rowDisabled ? `disabled title="${this.esc(lockTitle)}"` : 'title="Edit voucher"'}>${rowDisabled ? '🔒' : '✎'} Edit</button>
                        <button class="gstr7-act-btn danger" data-g7-del="${globalIdx}" type="button" ${rowDisabled ? `disabled title="${this.esc(lockTitle)}"` : 'title="Delete voucher"'}>🗑 Del</button>
                      </td>
                    </tr>`;
                  }).join('') : `<tr><td colspan="12" class="muted" style="text-align:center;">No TDS vouchers found for this return period.</td></tr>`}
                </tbody>
              </table>
            </div>
            <div class="gstr7-bottom-bar">
              <div class="gstr2b-pagination" style="border-top:0; padding:0;">
                <button class="gstr2b-page-btn" id="g7DocPrev" type="button" ${this.docPage <= 1 ? 'disabled' : ''}>Prev</button>
                <span class="muted">Page ${this.docPage} of ${totalPages} (${filteredRec.length} vouchers)</span>
                <button class="gstr2b-page-btn" id="g7DocNext" type="button" ${this.docPage >= totalPages ? 'disabled' : ''}>Next</button>
              </div>
              <div class="actions no-top">
                <button class="btn" id="g7BottomAddBtn" type="button" ${isLocked ? 'disabled title="Return is filed — locked"' : ''}>${isLocked ? '🔒 Add Invoice (Locked)' : '+ ADD INVOICE'}</button>
                <button class="btn sec" id="g7BackDashBtn" type="button">${this.drilldownFromDeductees ? 'BACK' : 'BACK TO GSTR-7 DASHBOARD'}</button>
              </div>
            </div>
          </div>
        </div>`;
    }
    this._bindTableEvents();
  },

  _bindMainTabs() {
    document.querySelectorAll('[data-g7-tab]').forEach(btn => {
      btn.onclick = () => {
        this.mainTab = btn.dataset.g7Tab;
        if (this.mainTab !== 'records') this.isFullScreen = false;
        this.renderSheet(this.currentBundle);
      };
    });
  },

  _bindAllControls() {
    document.querySelectorAll('[data-g7-sub]').forEach(btn => {
      btn.onclick = () => { this.allSubTab = btn.dataset.g7Sub; this.renderSheet(this.currentBundle); };
    });
    const fsBtn = document.getElementById('gstr7FsBtn');
    if (fsBtn) fsBtn.onclick = () => { this.isFullScreen = !this.isFullScreen; this.mainTab = 'records'; this.renderSheet(this.currentBundle); };
    const clrBtn = document.getElementById('g7ClearDedBtn');
    if (clrBtn) {
      clrBtn.onclick = () => {
        this.selectedDeductee = null;
        this.docPage = 1;
        if (this.drilldownFromDeductees) {
          this.allSubTab = 'deductees';
          this.drilldownFromDeductees = false;
        }
        this.renderSheet(this.currentBundle);
      };
    }
    const secSel = document.getElementById('g7FilterSection');
    if (secSel) secSel.onchange = () => { this.filterSection = secSel.value; this.docPage = 1; this._renderAllTable(); };
    const szSel = document.getElementById('g7PageSize');
    if (szSel) szSel.onchange = () => { this.pageSize = Number(szSel.value) || 10; this.dedPage = 1; this.docPage = 1; this._renderAllTable(); };
    const srch = document.getElementById('g7SearchInput');
    if (srch) srch.oninput = () => { this.filterQuery = srch.value; this.dedPage = 1; this.docPage = 1; this._renderAllTable(); };
  },

  _bindTableEvents() {
    document.querySelectorAll('[data-g7-ctin]').forEach(btn => {
      btn.onclick = () => {
        this.selectedDeductee = btn.dataset.g7Ctin;
        this.drilldownFromDeductees = true;
        this.allSubTab = 'vouchers';
        this.docPage = 1;
        this.renderSheet(this.currentBundle);
      };
    });
    document.querySelectorAll('[data-g7-add]').forEach(btn => {
      btn.onclick = () => this.openAddModal(btn.dataset.g7Add, btn.dataset.g7Name);
    });
    document.querySelectorAll('[data-g7-edit]').forEach(btn => {
      btn.onclick = () => this.openEditModal(Number(btn.dataset.g7Edit));
    });
    document.querySelectorAll('[data-g7-del]').forEach(btn => {
      btn.onclick = () => this.deleteVoucher(Number(btn.dataset.g7Del));
    });
    const bottomAdd = document.getElementById('g7BottomAddBtn');
    if (bottomAdd) {
      bottomAdd.onclick = () => {
        const ctin = this.selectedDeductee || '';
        const name = ctin ? ((this.currentBundle?.deductees || []).find(d => d.gstin_ded === ctin)?.trdnm || '') : '';
        this.openAddModal(ctin, name);
      };
    }
    const backBtn = document.getElementById('g7BackDashBtn');
    if (backBtn) {
      backBtn.onclick = () => {
        if (this.allSubTab === 'vouchers' && this.drilldownFromDeductees) {
          this.selectedDeductee = null;
          this.drilldownFromDeductees = false;
          this.allSubTab = 'deductees';
          this.docPage = 1;
        } else {
          this.mainTab = 'summary';
          this.isFullScreen = false;
        }
        this.renderSheet(this.currentBundle);
      };
    }
    const dp = document.getElementById('g7DedPrev');
    if (dp) dp.onclick = () => { if (this.dedPage > 1) { this.dedPage--; this._renderAllTable(); } };
    const dn = document.getElementById('g7DedNext');
    if (dn) dn.onclick = () => { this.dedPage++; this._renderAllTable(); };
    const vp = document.getElementById('g7DocPrev');
    if (vp) vp.onclick = () => { if (this.docPage > 1) { this.docPage--; this._renderAllTable(); } };
    const vn = document.getElementById('g7DocNext');
    if (vn) vn.onclick = () => { this.docPage++; this._renderAllTable(); };
  },

  openAddModal(ctin = '', name = '') {
    const modal = document.getElementById('add7Modal');
    if (!modal) return;
    this.editMode = false;
    document.getElementById('add7ModalTitle').textContent = 'GSTR-7 TDS Details — Add Voucher';
    document.getElementById('saveAdd7Btn').textContent = 'Save TDS Voucher';
    const ctinEl = document.getElementById('add7Ctin');
    const inumEl = document.getElementById('add7Inum');
    ctinEl.readOnly = false;
    inumEl.readOnly = false;
    const initCtin = (ctin || this.lastDeducteeGstin || '').trim().toUpperCase();
    ctinEl.value = initCtin;
    document.getElementById('add7Name').value = name || '';
    document.getElementById('add7CtinSuggest')?.classList.add('hidden');
    inumEl.value = '';
    document.getElementById('add7Idt').value = '';
    document.getElementById('add7IdtPicker').value = '';
    document.getElementById('add7Ival').value = '0.00';
    document.getElementById('add7AmtDed').value = '0.00';
    document.getElementById('add7Igst').value = '0.00';
    document.getElementById('add7Cgst').value = '0.00';
    document.getElementById('add7Sgst').value = '0.00';
    const alertBox = document.getElementById('add7Alert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    modal.classList.add('open');
    if (initCtin && !name) this.lookupDeducteeName();
  },

  formatDateInput(el) {
    const digits = (el.value || '').replace(/\D/g, '').slice(0, 8);
    let out = digits;
    if (digits.length >= 2 && digits.length <= 4) {
      out = digits.slice(0, 2) + '-' + digits.slice(2);
    } else if (digits.length > 4) {
      out = digits.slice(0, 2) + '-' + digits.slice(2, 4) + '-' + digits.slice(4);
    }
    el.value = out;
  },

  formatMoneyInput(el) {
    const raw = String(el.value || '').replace(/[^0-9.]/g, '');
    const num = parseFloat(raw);
    el.value = (!isNaN(num) && isFinite(num)) ? num.toFixed(2) : '0.00';
  },

  async onCtinInput() {
    if (this.editMode) return;
    const inp = document.getElementById('add7Ctin');
    const menu = document.getElementById('add7CtinSuggest');
    if (!inp || !menu) return;
    inp.value = (inp.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 15);
    const q = inp.value;
    try {
      const res = await GSTApp.api.suggestGstr7Deductees(q);
      const items = res.items || [];
      if (!items.length) {
        menu.classList.add('hidden');
        menu.innerHTML = '';
        return;
      }
      menu.innerHTML = items.map(it => `
        <button type="button" class="gstr7-suggest-item" data-suggest-ctin="${this.esc(it.gstin_ded)}">
          <span class="gstr7-suggest-gstin">${this.esc(it.gstin_ded)}</span>
          <span class="gstr7-suggest-name">${this.esc(it.name || 'Saved Deductee')}</span>
        </button>`).join('');
      menu.classList.remove('hidden');
      menu.querySelectorAll('[data-suggest-ctin]').forEach(btn => {
        btn.onmousedown = e => {
          e.preventDefault();
          inp.value = btn.dataset.suggestCtin;
          document.getElementById('add7Name').value = '';
          menu.classList.add('hidden');
          this.lookupDeducteeName();
        };
      });
    } catch (_e) {
      menu.classList.add('hidden');
    }
  },

  openEditModal(idx) {
    const r = (this.currentBundle?.records || [])[idx];
    if (!r) return;
    const modal = document.getElementById('add7Modal');
    if (!modal) return;
    this.editMode = true;
    document.getElementById('add7ModalTitle').textContent = `Edit TDS Voucher — ${r.inum}`;
    document.getElementById('saveAdd7Btn').textContent = 'Update TDS Voucher';
    const ctinEl = document.getElementById('add7Ctin');
    const inumEl = document.getElementById('add7Inum');
    ctinEl.value = r.gstin_ded || '';
    ctinEl.readOnly = true;
    document.getElementById('add7Name').value = r.trdnm || '';
    inumEl.value = r.inum || '';
    inumEl.readOnly = true;
    document.getElementById('add7Idt').value = r.idt || '';
    document.getElementById('add7Ival').value = Number(r.ival || 0).toFixed(2);
    document.getElementById('add7AmtDed').value = Number(r.amt_ded || 0).toFixed(2);
    document.getElementById('add7Igst').value = Number(r.igst || 0).toFixed(2);
    document.getElementById('add7Cgst').value = Number(r.cgst || 0).toFixed(2);
    document.getElementById('add7Sgst').value = Number(r.sgst || 0).toFixed(2);
    const alertBox = document.getElementById('add7Alert');
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    modal.classList.add('open');
  },

  async lookupDeducteeName() {
    if (this.editMode) return;
    const ctin = (document.getElementById('add7Ctin')?.value || '').trim().toUpperCase();
    if (ctin.length !== 15) return;
    try {
      const res = await GSTApp.api.getGstr7Deductee(ctin);
      const d = res.deductee || {};
      const name = d.tradeName || d.legalName || '';
      if (name) document.getElementById('add7Name').value = name;
    } catch (_e) { /* non-fatal */ }
  },

  autoCalcTds() {
    const ctin = (document.getElementById('add7Ctin')?.value || '').trim().toUpperCase();
    const myGstin = (this.currentBundle?.gstin || GSTApp.state.ustatus?.gstin || '').trim().toUpperCase();
    const base = Number(document.getElementById('add7AmtDed')?.value || 0);
    if (!base || base <= 0) return;
    const sameState = ctin.length >= 2 && myGstin.length >= 2 && ctin.slice(0, 2) === myGstin.slice(0, 2);
    if (sameState) {
      const half = (base * 0.01).toFixed(2);
      document.getElementById('add7Igst').value = '0.00';
      document.getElementById('add7Cgst').value = half;
      document.getElementById('add7Sgst').value = half;
    } else {
      document.getElementById('add7Igst').value = (base * 0.02).toFixed(2);
      document.getElementById('add7Cgst').value = '0.00';
      document.getElementById('add7Sgst').value = '0.00';
    }
  },

  async saveVoucher() {
    const period = document.getElementById('period7Select')?.value || '';
    const alertBox = document.getElementById('add7Alert');
    const btn = document.getElementById('saveAdd7Btn');
    const payload = {
      rtn_prd: period,
      gstin_ded: (document.getElementById('add7Ctin')?.value || '').trim().toUpperCase(),
      deductee_name: (document.getElementById('add7Name')?.value || '').trim(),
      inum: (document.getElementById('add7Inum')?.value || '').trim(),
      idt: (document.getElementById('add7Idt')?.value || '').trim(),
      ival: document.getElementById('add7Ival')?.value || 0,
      amt_ded: document.getElementById('add7AmtDed')?.value || 0,
      iamt: document.getElementById('add7Igst')?.value || 0,
      camt: document.getElementById('add7Cgst')?.value || 0,
      samt: document.getElementById('add7Sgst')?.value || 0,
      flag: this.editMode ? 'E' : 'N',
    };
    if (alertBox) { alertBox.className = 'alert'; alertBox.textContent = ''; }
    if (btn) btn.disabled = true;
    try {
      await GSTApp.api.saveGstr7Voucher(payload);
      if (payload.gstin_ded) this.lastDeducteeGstin = payload.gstin_ded;
      GSTApp.toast(this.editMode ? 'GSTR-7 TDS voucher updated.' : 'GSTR-7 TDS voucher saved to GST Portal.', 'ok');
      document.getElementById('add7Modal').classList.remove('open');
      await this.fetchReturn();
    } catch (err) {
      if (alertBox) { alertBox.className = 'alert err'; alertBox.textContent = err.message || 'Failed to save TDS voucher.'; }
    } finally {
      if (btn) btn.disabled = false;
    }
  },

  async deleteVoucher(idx) {
    const r = (this.currentBundle?.records || [])[idx];
    if (!r) return;
    if (!window.confirm(`Delete TDS voucher ${r.inum} (${r.gstin_ded}) from GST Portal?`)) return;
    try {
      await GSTApp.api.deleteGstr7Voucher({
        rtn_prd: this.currentPeriod,
        gstin_ded: r.gstin_ded,
        deductee_name: r.trdnm,
        inum: r.inum,
        idt: r.idt,
        ival: r.ival,
        amt_ded: r.amt_ded,
        iamt: r.igst,
        camt: r.cgst,
        samt: r.sgst,
      });
      GSTApp.toast(`Deleted voucher ${r.inum}.`, 'ok');
      await this.fetchReturn();
    } catch (err) {
      GSTApp.toast(err.message || 'Failed to delete TDS voucher.', 'err');
    }
  },

  downloadPdf() {
    const p = document.getElementById('period7Select')?.value || '';
    if (p) window.location.href = `/api/gstr7/pdf?rtn_prd=${encodeURIComponent(p)}`;
  },

  downloadExcel() {
    const p = document.getElementById('period7Select')?.value || '';
    if (p) window.location.href = `/api/gstr7/excel?rtn_prd=${encodeURIComponent(p)}`;
  },

  downloadJson() {
    const p = document.getElementById('period7Select')?.value || '';
    if (p) window.location.href = `/api/gstr7/json?rtn_prd=${encodeURIComponent(p)}`;
  },

  async bulkDownload() {
    const fromPrd = document.getElementById('bulk7FromSelect')?.value || '';
    const toPrd = document.getElementById('bulk7ToSelect')?.value || '';
    const fmt = document.getElementById('bulk7FormatSelect')?.value || 'excel';
    const btn = document.getElementById('bulk7DownloadBtn');
    const alertBox = document.getElementById('bulk7Alert');
    const progWrap = document.getElementById('bulk7ProgressWrap');
    const progText = document.getElementById('bulk7ProgressText');
    const progPct = document.getElementById('bulk7ProgressPct');
    const progFill = document.getElementById('bulk7ProgressFill');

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
    if (progText) progText.textContent = 'Downloading GSTR-7 files...';
    if (progPct) progPct.textContent = '50%';
    if (progFill) progFill.style.width = '50%';

    try {
      const res = await GSTApp.api.bulkGstr7Save({ from_prd: fromPrd, to_prd: toPrd, format: fmt, folder });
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
};
