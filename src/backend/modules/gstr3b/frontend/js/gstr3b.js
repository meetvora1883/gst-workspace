window.GSTApp = window.GSTApp || {};

GSTApp.gstr3b = {
  populateDropdown(dd) {
    const ddData = dd?.data || {};
    GSTApp.state.dropdownYears = ddData.Years || [];
    if (ddData.filing_pref_label) {
      GSTApp.state.filingPref = ddData.filing_pref || '';
      GSTApp.state.filingPrefLabel = ddData.filing_pref_label;
    }

    const badge = document.getElementById('gstrFreqBadge');
    if (badge) {
      const label = ddData.filing_pref_label;
      if (label) {
        badge.textContent = `Filing Mode: ${label}`;
        badge.className = 'pill ' + (ddData.filing_pref === 'Q' ? 'warn' : 'ok');
      } else {
        badge.classList.add('hidden');
      }
    }

    const fySel = document.getElementById('fySelect');
    fySel.innerHTML = '';
    let firstValidIdx = -1;
    GSTApp.state.dropdownYears.forEach((y, idx) => {
      const opt = document.createElement('option');
      opt.value = y.year || '';
      const count = (y.months || []).length;
      opt.textContent = count ? (y.year || 'N/A') : `${y.year || 'N/A'} (No GSTR-3B due)`;
      fySel.appendChild(opt);
      if (firstValidIdx === -1 && count > 0) firstValidIdx = idx;
    });
    if (firstValidIdx > 0) fySel.selectedIndex = firstValidIdx;
    this.onFyChange();
    this.populateBulkMonths();
  },

  onFyChange() {
    const fy = document.getElementById('fySelect').value;
    const pSel = document.getElementById('periodSelect');
    pSel.innerHTML = '';
    const match = GSTApp.state.dropdownYears.find(y => y.year === fy);
    const months = match?.months || [];
    if (!months.length) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No quarter-end GSTR-3B return period due yet';
      opt.disabled = true;
      opt.selected = true;
      pSel.appendChild(opt);
      return;
    }
    for (const m of months) {
      const opt = document.createElement('option');
      opt.value = m.value || '';
      const title = m.display_month || m.month || 'N/A';
      const st = m.gstr3b_status === 'FIL' ? ' — Filed' : (m.gstr3b_status === 'NF' ? ' — Not Filed' : '');
      opt.textContent = `${title} (${m.value || 'N/A'})${st}`;
      pSel.appendChild(opt);
    }
  },

  populateBulkMonths() {
    const isQuarterly = GSTApp.state.filingPref === 'Q';
    const sub = document.getElementById('bulkModalSubtitle');
    const lblFrom = document.getElementById('bulkFromLabel');
    const lblTo = document.getElementById('bulkToLabel');
    if (sub) {
      sub.textContent = isQuarterly
        ? 'Quarterly (QRMP) account detected — select From and To Quarter (skips M1/M2 months automatically; asks for destination folder every time)'
        : 'Select a From Period and To Period range — asks for your destination folder every time before saving PDFs';
    }
    if (lblFrom) lblFrom.textContent = isQuarterly ? 'From Quarter' : 'From Month';
    if (lblTo) lblTo.textContent = isQuarterly ? 'To Quarter' : 'To Month';

    const years = GSTApp.state.dropdownYears || [];
    const fromFy = document.getElementById('bulkFromFySelect');
    const toFy = document.getElementById('bulkToFySelect');
    const fromSel = document.getElementById('bulkFromSelect');
    const toSel = document.getElementById('bulkToSelect');
    if (!fromSel || !toSel) return;

    const fillMonthsForFy = (fyVal, sel, pickLast = false) => {
      sel.innerHTML = '';
      const match = years.find(y => y.year === fyVal);
      for (const m of (match?.months || [])) {
        if (m.value && /^\d{6}$/.test(m.value)) {
          const title = m.display_month || m.month || m.value;
          const opt = document.createElement('option');
          opt.value = m.value;
          opt.textContent = `${title} (${m.value})`;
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

      document.querySelectorAll('[data-bulk3b-preset]').forEach(btn => {
        btn.onclick = () => {
          const p = btn.dataset.bulk3bPreset;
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
    return document.getElementById('periodSelect').value || GSTApp.state.currentPeriod;
  },

  epData(ep, key) {
    const o = ep[key];
    if (!o || o.status === 0 || typeof o.data !== 'object') return null;
    return o.data;
  },

  amtHtml(val, prefix = '₹') {
    if (val === null || val === undefined || val === '') return '<span class="amt-zero">N/A</span>';
    if (val === '-') return '<span class="amt-zero">-</span>';
    const num = Number(val);
    if (Number.isNaN(num)) return '<span class="amt-zero">N/A</span>';
    const formatted = GSTApp.fmtInr(num);
    const cls = Math.abs(num) > 0.0001 ? 'amt-nonzero' : 'amt-zero';
    return `<span class="${cls}">${prefix}${formatted}</span>`;
  },

  _bundleCache: {},

  async fetchReturn() {
    const prd = this.selectedPeriod();
    if (!/^(0[1-9]|1[0-2])\d{4}$/.test(prd)) {
      GSTApp.setAlert('gstrAlert', 'Select a valid Return Period from the dropdown.', false);
      return;
    }
    if (this._bundleCache[prd]) {
      const data = this._bundleCache[prd];
      GSTApp.state.currentPeriod = prd;
      GSTApp.state.currentBundle = data;
      GSTApp.setAlert('gstrAlert', `Loaded GSTR-3B data for ${prd}.`, true);
      this.renderSheet(data);
      GSTApp.dashboard.updateMeta(GSTApp.state);
      document.getElementById('downloadGstr3bBtn').disabled = false;
      document.getElementById('quickJsonBtn').disabled = false;
      return;
    }
    document.getElementById('gstrSkeleton').classList.remove('hidden');
    document.getElementById('gstrContentCard').classList.add('hidden');
    try {
      const data = await GSTApp.api.fetchGstr3b(prd);
      this._bundleCache[prd] = data;
      GSTApp.state.currentPeriod = prd;
      GSTApp.state.currentBundle = data;
      GSTApp.setAlert('gstrAlert', `Fetched GSTR-3B data for ${prd}.`, true);
      GSTApp.toast('GSTR-3B loaded for ' + prd, 'ok');
      this.renderSheet(data);
      GSTApp.dashboard.updateMeta(GSTApp.state);
      document.getElementById('downloadGstr3bBtn').disabled = false;
      document.getElementById('quickJsonBtn').disabled = false;
    } catch (err) {
      GSTApp.setAlert('gstrAlert', err.message || 'Failed to fetch GSTR-3B.', false);
      GSTApp.toast('GSTR-3B fetch failed', 'err');
    } finally {
      document.getElementById('gstrSkeleton').classList.add('hidden');
      document.getElementById('gstrContentCard').classList.remove('hidden');
    }
  },

  downloadSinglePdf() {
    const prd = this.selectedPeriod();
    if (!prd) return;
    const b = document.getElementById('downloadGstr3bBtn');
    if (b) {
      b.classList.add('is-loading');
      setTimeout(() => b.classList.remove('is-loading'), 1400);
    }
    window.location.href = '/api/gstr3b/filed-pdf?rtn_prd=' + encodeURIComponent(prd);
  },

  downloadJson() {
    const prd = this.selectedPeriod();
    if (!prd) return;
    const b = document.getElementById('quickJsonBtn');
    if (b) {
      b.classList.add('is-loading');
      setTimeout(() => b.classList.remove('is-loading'), 1000);
    }
    window.location.href = '/api/gstr3b/download?rtn_prd=' + encodeURIComponent(prd) + '&format=json';
  },

  cancelBulkDownload() {
    this._bulkCancelRequested = true;
    if (this._bulkAbortCtrl) {
      try { this._bulkAbortCtrl.abort(); } catch (_e) {}
    }
    GSTApp.setAlert('bulkAlert', 'Stopping bulk download...', false);
  },

  _setBulkProgress(show, text = '', pct = 0) {
    const wrap = document.getElementById('bulkProgressWrap');
    const txt = document.getElementById('bulkProgressText');
    const pctEl = document.getElementById('bulkProgressPct');
    const fill = document.getElementById('bulkProgressFill');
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
    const fromPrd = document.getElementById('bulkFromSelect').value;
    const toPrd = document.getElementById('bulkToSelect').value;
    if (!fromPrd || !toPrd) {
      GSTApp.setAlert('bulkAlert', 'Please sign in first to load available months.', false);
      return;
    }
    const btn = document.getElementById('bulkDownloadBtn');
    const cancelBtn = document.getElementById('cancelBulkModalBtn');
    this._bulkCancelRequested = false;
    this._bulkAbortCtrl = new AbortController();
    btn.disabled = true;
    if (cancelBtn) cancelBtn.textContent = 'Stop Download';
    try {
      const { periods } = await GSTApp.api.bulkRange(fromPrd, toPrd);

      // Always ask for destination folder before bulk downloading
      if (typeof window.showDirectoryPicker === 'function') {
        let dirHandle;
        try {
          dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        } catch (pickErr) {
          if (pickErr.name === 'AbortError') {
            GSTApp.setAlert('bulkAlert', 'Bulk download cancelled (no folder selected).', false);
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
              const { blob, filename } = await GSTApp.api.fetchPdfBlob(prd, this._bulkAbortCtrl.signal);
              if (this._bulkCancelRequested) break;
              const fh = await dirHandle.getFileHandle(filename, { create: true });
              const writable = await fh.createWritable();
              await writable.write(blob);
              await writable.close();
              okCount++;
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
          GSTApp.setAlert('bulkAlert', `Stopped. Saved ${okCount} PDF(s) into "${dirHandle.name}" in ${elapsed}s.`, false);
          GSTApp.toast('Bulk download stopped', 'err');
        } else {
          const msg = `Saved ${okCount}/${total} GSTR-3B PDF(s) into "${dirHandle.name}" in ${elapsed}s.` + (errors.length ? ' Errors: ' + errors.join('; ') : '');
          GSTApp.setAlert('bulkAlert', msg, errors.length === 0);
          GSTApp.toast(`Bulk download finished (${okCount}/${total} in ${elapsed}s)`, errors.length ? 'err' : 'ok');
        }
      } else {
        const pick = await GSTApp.api.chooseFolder();
        if (pick.cancelled || !pick.folder) {
          GSTApp.setAlert('bulkAlert', 'Bulk download cancelled (no folder selected).', false);
          return;
        }
        GSTApp.setAlert('bulkAlert', `Downloading ${periods.length} period(s) into ${pick.folder}...`, true);
        const res = await GSTApp.api.bulkSave(fromPrd, toPrd, pick.folder);
        const savedCount = (res.saved || []).length;
        const errCount = (res.errors || []).length;
        GSTApp.setAlert('bulkAlert', `Saved ${savedCount} PDF(s) into ${res.folder}.` + (errCount ? ` ${errCount} failed.` : ''), errCount === 0);
        GSTApp.toast(`Bulk download finished (${savedCount})`, errCount ? 'err' : 'ok');
      }
    } catch (err) {
      GSTApp.setAlert('bulkAlert', err.message || 'Bulk download failed.', false);
      GSTApp.toast('Bulk download failed', 'err');
    } finally {
      btn.disabled = false;
      if (cancelBtn) cancelBtn.textContent = 'Cancel';
    }
  },

  renderSheet(bundle) {
    document.getElementById('gstrEmpty').classList.add('hidden');
    const wrap = document.getElementById('gstrSheetWrap');
    wrap.classList.remove('hidden');

    const esc = GSTApp.esc;
    const amt = (v, p = '₹') => this.amtHtml(v, p);
    const cellAmt = (v) => `<td class="num">${this.amtHtml(v, '')}</td>`;
    const ep = bundle.endpoints || {};
    const form = this.epData(ep, 'formdetails') || {};
    const gen = this.epData(ep, 'getgenpdf') || {};
    const r3b = gen.r3b || {};
    const sup = r3b.sup_details || {};
    const eco = r3b.eco_dtls || {};
    const inter = r3b.inter_sup || {};
    const itc = r3b.itc_elg || {};
    const inw = r3b.inward_sup || {};
    const intr = r3b.intr_ltfee || {};
    const tt = r3b.tt_val || {};
    const sysint = this.epData(ep, 'sysint');
    const taxpay = this.epData(ep, 'taxpayble');

    const sumKey = (objs, k) => {
      const valid = objs.filter(Boolean);
      if (!valid.length) return null;
      return valid.reduce((acc, o) => acc + Number(o[k] || 0), 0);
    };

    const t31i = sumKey([sup.osup_det, sup.osup_zero, sup.isup_rev], 'iamt');
    const t31c = sumKey([sup.osup_det, sup.isup_rev], 'camt');
    const t31s = sumKey([sup.osup_det, sup.isup_rev], 'samt');
    const t31cs = sumKey([sup.osup_det, sup.osup_zero, sup.isup_rev], 'csamt');

    const ecoSup = eco.eco_sup || null;
    const sumArr = (arr, k) => !Array.isArray(arr) ? null : arr.reduce((a, b) => a + Number(b[k] || 0), 0);
    const interTx = (inter.unreg_details || inter.comp_details || inter.uin_details)
      ? (sumArr(inter.unreg_details || [], 'txval') + sumArr(inter.comp_details || [], 'txval') + sumArr(inter.uin_details || [], 'txval'))
      : null;
    const interIg = (inter.unreg_details || inter.comp_details || inter.uin_details)
      ? (sumArr(inter.unreg_details || [], 'iamt') + sumArr(inter.comp_details || [], 'iamt') + sumArr(inter.uin_details || [], 'iamt'))
      : null;

    const itcNet = itc.itc_net || null;
    const isup = inw.isup_details || [];
    const inwInter = Array.isArray(inw.isup_details) ? isup.reduce((a, b) => a + Number(b.inter || 0), 0) : null;
    const inwIntra = Array.isArray(inw.isup_details) ? isup.reduce((a, b) => a + Number(b.intra || 0), 0) : null;

    const intrDet = intr.intr_details || null;
    const ltDet = intr.ltfee_details || null;
    const t51i = intrDet ? Number(intrDet.iamt || 0) : null;
    const t51c = (intrDet || ltDet) ? Number(intrDet?.camt || 0) + Number(ltDet?.camt || 0) : null;
    const t51s = (intrDet || ltDet) ? Number(intrDet?.samt || 0) + Number(ltDet?.samt || 0) : null;
    const t51cs = intrDet ? Number(intrDet.csamt || 0) : null;

    const tile = (title, items) => `
      <div class="gstr-tile">
        <div class="gstr-tile-head">${esc(title)}</div>
        <div class="gstr-tile-body">
          ${items.map(([k, v]) => `<div><div class="gstr-kv-label">${esc(k)}</div><div class="gstr-kv-val">${amt(v)}</div></div>`).join('')}
        </div>
      </div>`;

    const supRow = (lbl, obj) =>
      `<tr><td>${esc(lbl)}</td>${cellAmt(obj?.txval)}${cellAmt(obj?.iamt)}${cellAmt(obj?.camt)}${cellAmt(obj?.samt)}${cellAmt(obj?.csamt)}</tr>`;
    const byTy = (arr) => Object.fromEntries((arr || []).map(x => [x.ty, x]));
    const avl = byTy(itc.itc_avl), rev = byTy(itc.itc_rev), inelg = byTy(itc.itc_inelg);
    const itcRow = (lbl, o) =>
      `<tr><td>${esc(lbl)}</td>${cellAmt(o?.iamt)}${cellAmt(o?.camt)}${cellAmt(o?.samt)}${cellAmt(o?.csamt)}</tr>`;

    const tpList = taxpay?.returnsDbCdredList?.tax_pay || [];
    const cashPaid = taxpay?.returnsDbCdredList?.tax_paid?.pd_by_cash || [];
    const itcPaid = taxpay?.returnsDbCdredList?.tax_paid?.pd_by_itc || [];
    const nlsPaid = taxpay?.returnsDbCdredList?.tax_paid?.pd_by_nls || [];
    const brk = r3b.liab_breakup || sysint?.interestbreakup || [];
    const rolePref = ep.rolestatus?.data?.userPref;
    const freqLabel = rolePref === 'Q' ? 'Quarterly (QRMP)' : (rolePref === 'M' ? 'Monthly' : (GSTApp.state.filingPrefLabel || 'N/A'));

    wrap.innerHTML = `
      <div class="table-wrap" style="margin-bottom:18px;">
        <table>
          <tr><th>GSTIN</th><td>${esc(bundle.gstin)}</td><th>Return Period</th><td>${esc(bundle.rtn_prd)} (${esc(form.fm)} ${esc(form.fy)}) — ${esc(freqLabel)}</td></tr>
          <tr><th>Legal Name</th><td>${esc(gen.lglnm || form.ln)}</td><th>Trade Name</th><td>${esc(gen.trdnm || form.tn)}</td></tr>
          <tr><th>ARN</th><td>${esc(gen.arn || form.arn)}</td><th>Filing Status / Date</th><td>${esc(form.status)} / ${esc(gen.arnDt || form.fil_dt)}</td></tr>
        </table>
      </div>

      <div class="gstr-tiles-grid">
        ${tile('3.1 Tax on outward and reverse charge inward supplies', [
          ['Integrated Tax', t31i], ['Central Tax', t31c], ['State/UT Tax', t31s], ['CESS (₹)', t31cs]
        ])}
        ${tile('3.1.1 Supplies notified under section 9(5) of the CGST Act, 2017', [
          ['Integrated Tax', ecoSup?.iamt], ['Central Tax', ecoSup?.camt], ['State/UT Tax', ecoSup?.samt], ['CESS (₹)', ecoSup?.csamt]
        ])}
        ${tile('3.2 Inter-state supplies', [
          ['Taxable Value', interTx], ['Integrated Tax', interIg]
        ])}
        ${tile('4. Eligible ITC', [
          ['Integrated Tax', itcNet?.iamt], ['Central Tax', itcNet?.camt], ['State/UT Tax', itcNet?.samt], ['CESS (₹)', itcNet?.csamt]
        ])}
        ${tile('5. Exempt, nil and Non GST inward supplies', [
          ['Inter-state supplies', inwInter], ['Intra-state supplies', inwIntra]
        ])}
        ${tile('5.1 Interest and Late fee', [
          ['Integrated Tax', t51i], ['Central Tax', t51c], ['State/UT Tax', t51s], ['CESS (₹)', t51cs]
        ])}
        ${tile('6.1 Payment of tax', [
          ['Balance Liability', tt.tt_pay], ['Paid through Cash', tt.tt_csh_pd], ['Paid through Credit', tt.tt_itc_pd]
        ])}
      </div>

      <div class="sheet-section">
        <h3>3.1 Details of Outward &amp; Reverse Charge Supplies</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Nature of Supplies</th><th class="num">Taxable Value</th><th class="num">IGST</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Cess</th></tr></thead>
          <tbody>
            ${supRow('(a) Outward taxable supplies', sup.osup_det)}
            ${supRow('(b) Outward zero rated supplies', sup.osup_zero)}
            ${supRow('(c) Nil rated / exempted', sup.osup_nil_exmp)}
            ${supRow('(d) Inward supplies (reverse charge)', sup.isup_rev)}
            ${supRow('(e) Non-GST outward supplies', sup.osup_nongst)}
          </tbody>
        </table></div>
      </div>

      <div class="sheet-section">
        <h3>4. Eligible ITC</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Details</th><th class="num">IGST</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Cess</th></tr></thead>
          <tbody>
            ${itcRow('A(1) Import of goods', avl.IMPG)}
            ${itcRow('A(2) Import of services', avl.IMPS)}
            ${itcRow('A(3) Inward supplies (reverse charge)', avl.ISRC)}
            ${itcRow('A(4) Inward supplies from ISD', avl.ISD)}
            ${itcRow('A(5) All other ITC', avl.OTH)}
            ${itcRow('B(1) Reversed u/r 38,42,43 & sec 17(5)', rev.RUL)}
            ${itcRow('B(2) Reversed (Others)', rev.OTH)}
            ${itcRow('C. Net ITC Available (A - B)', itc.itc_net)}
            ${itcRow('D(1) Reclaimed ITC', inelg.RUL)}
            ${itcRow('D(2) Ineligible ITC u/s 16(4) / PoS', inelg.OTH)}
          </tbody>
        </table></div>
      </div>

      <div class="sheet-section">
        <h3>6.1 Payment of Tax &amp; Liability Breakup</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Transaction</th><th>Date</th><th class="num">IGST</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Cess</th></tr></thead>
          <tbody>
            ${tpList.length ? tpList.map(r => `<tr><td>Tax Payable (trancd ${esc(r.trancd)})</td><td>${esc(r.trandate)}</td>${cellAmt(r.igst?.tot)}${cellAmt(r.cgst?.tot)}${cellAmt(r.sgst?.tot)}${cellAmt(r.cess?.tot)}</tr>`).join('') : '<tr><td colspan="6">Tax payable data: N/A</td></tr>'}
            ${nlsPaid.map(r => `<tr><td>Negative Liability Adj (trancd ${esc(r.trancd)})</td><td>${esc(r.trandate)}</td>${cellAmt(r.igst?.tx)}${cellAmt(r.cgst?.tx)}${cellAmt(r.sgst?.tx)}${cellAmt(r.cess?.tx)}</tr>`).join('')}
            ${cashPaid.map(r => `<tr><td>Paid in Cash (${esc(r.debit_id)})</td><td>${esc(r.trandate)}</td>${cellAmt(r.igst?.tot)}${cellAmt(r.cgst?.tot)}${cellAmt(r.sgst?.tot)}${cellAmt(r.cess?.tot)}</tr>`).join('')}
            ${itcPaid.map(r => `<tr><td>Paid via ITC (${esc(r.debit_id)})</td><td>${esc(r.trandate)}</td>${cellAmt(Number(r.igst_igst_amt||0)+Number(r.cgst_igst_amt||0)+Number(r.sgst_igst_amt||0))}${cellAmt(Number(r.igst_cgst_amt||0)+Number(r.cgst_cgst_amt||0))}${cellAmt(Number(r.igst_sgst_amt||0)+Number(r.sgst_sgst_amt||0))}${cellAmt(r.cess_cess_amt)}</tr>`).join('')}
          </tbody>
        </table></div>
        ${brk.length ? `<div class="table-wrap" style="margin-top:10px;"><table>
          <thead><tr><th>Breakup Period</th><th class="num">IGST</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Cess</th></tr></thead>
          <tbody>${brk.map(b => `<tr><td>${esc(b.ret_period)}</td>${cellAmt((b.liability||b.txpay_declared||b.txpay)?.iamt)}${cellAmt((b.liability||b.txpay_declared||b.txpay)?.camt)}${cellAmt((b.liability||b.txpay_declared||b.txpay)?.samt)}${cellAmt((b.liability||b.txpay_declared||b.txpay)?.csamt)}</tr>`).join('')}</tbody>
        </table></div>` : ''}
      </div>

      <details style="margin-top:16px;">
        <summary class="muted" style="cursor:pointer;">Raw JSON Payload</summary>
        <pre id="rawJsonPre"></pre>
      </details>
    `;
    const pre = document.getElementById('rawJsonPre');
    if (pre) pre.textContent = JSON.stringify(bundle, null, 2);
  },
};
