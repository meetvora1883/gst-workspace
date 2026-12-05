"""Form GSTR-3B HTML/PDF renderer matching GST Portal's gstr3bctrl.js createGstPdf() layout."""

from __future__ import annotations

import base64
import html
import json
import shutil
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Any

from src.backend.modules.gstr3b.models.gstr3b import endpoint_data, is_filing_verified
from src.backend.utils.browser import find_headless_browser
from src.backend.utils.formatters import esc_html, period_labels
from src.backend.utils.security import sanitize_filename_part
from src.config import EXPORTS_DIR, PDFMAKE_DIR, TEMP_DIR, ensure_resource_dirs


def _pdf_num(val: Any) -> str:
    """Format numeric values using exact pdfMake toFixed(2) style (no commas), or N/A."""
    if val is None or val == "":
        return "N/A"
    if val == "-":
        return "-"
    try:
        return f"{float(val):.2f}"
    except (TypeError, ValueError):
        return "N/A"


def _num_val(obj: Any, key: str, default: float = 0.0) -> float:
    if not isinstance(obj, dict):
        return default
    raw = obj.get(key)
    if raw is None or raw == "":
        return default
    try:
        return float(str(raw).replace("₹", ""))
    except (TypeError, ValueError):
        return default


def _extract_table61_gstr3bctrl(taxpay_data: dict[str, Any], trancd: int) -> dict[str, dict[str, str]]:
    """Build Table 6.1 rows matching gstr3bctrl.js lines 2943-3143 & 6311-6766."""
    db = taxpay_data.get("returnsDbCdredList")
    has_db = isinstance(db, dict)
    tax_pay_list = (db.get("tax_pay") or []) if has_db else []
    tax_paid = (db.get("tax_paid") or {}) if has_db else {}
    cash_list = tax_paid.get("pd_by_cash") or []
    itc_list = tax_paid.get("pd_by_itc") or []
    nls_list = tax_paid.get("pd_by_nls") or []
    net_list = (db.get("net_tax_pay") or []) if has_db else []

    tax_pay_row = next((r for r in tax_pay_list if r.get("trancd") == trancd), None)
    cash_row = next((r for r in cash_list if r.get("trancd") == trancd), None)
    itc_row = next((r for r in itc_list if r.get("trancd") == trancd), None)
    nls_row = next((r for r in nls_list if r.get("trancd") == trancd), None)
    net_row = next((r for r in net_list if r.get("trancd") == trancd), None)

    heads = [
        ("Integrated\ntax", "igst"),
        ("Central\ntax", "cgst"),
        ("State/UT\ntax", "sgst"),
        ("Cess", "cess"),
    ]
    rows: dict[str, dict[str, str]] = {}
    for label, key in heads:
        if not has_db:
            rows[label] = {
                "tax_payable": "N/A",
                "adj_neg": "N/A",
                "net_payable": "N/A",
                "itc_i": "N/A",
                "itc_c": "N/A",
                "itc_s": "N/A",
                "itc_cs": "N/A",
                "cash_tx": "N/A",
                "cash_intr": "N/A",
                "cash_fee": "N/A",
            }
            continue

        tp = (tax_pay_row or {}).get(key) or {}
        cs = (cash_row or {}).get(key) or {}
        nls = (nls_row or {}).get(key) or {}
        net_tp = (net_row or {}).get(key) or {}
        itc_src = itc_row or {}

        tx_pay = float(tp.get("tx") or 0.0)
        adj_val = float(nls.get("tx") or 0.0)
        net_val = float(net_tp.get("tx")) if "tx" in net_tp and net_tp.get("tx") is not None else tx_pay

        if trancd == 30002:
            if key == "igst":
                itc_cols: tuple[Any, ...] = (
                    float(itc_src.get("igst_igst_amt") or 0.0),
                    float(itc_src.get("igst_cgst_amt") or 0.0),
                    float(itc_src.get("igst_sgst_amt") or 0.0),
                    "-",
                )
                late_cash = "-"
            elif key == "cgst":
                itc_cols = (
                    float(itc_src.get("cgst_igst_amt") or 0.0),
                    float(itc_src.get("cgst_cgst_amt") or 0.0),
                    "-",
                    "-",
                )
                late_cash = _pdf_num(float(cs.get("fee") or 0.0))
            elif key == "sgst":
                itc_cols = (
                    float(itc_src.get("sgst_igst_amt") or 0.0),
                    "-",
                    float(itc_src.get("sgst_sgst_amt") or 0.0),
                    "-",
                )
                late_cash = _pdf_num(float(cs.get("fee") or 0.0))
            else:
                itc_cols = ("-", "-", "-", float(itc_src.get("cess_cess_amt") or 0.0))
                late_cash = "-"
            intr_cash = _pdf_num(float(cs.get("intr") or 0.0))
        else:
            itc_cols = ("-", "-", "-", "-")
            intr_cash = "-"
            late_cash = "-"

        rows[label] = {
            "tax_payable": _pdf_num(tx_pay),
            "adj_neg": _pdf_num(adj_val),
            "net_payable": _pdf_num(net_val),
            "itc_i": _pdf_num(itc_cols[0]) if itc_cols[0] != "-" else "-",
            "itc_c": _pdf_num(itc_cols[1]) if itc_cols[1] != "-" else "-",
            "itc_s": _pdf_num(itc_cols[2]) if itc_cols[2] != "-" else "-",
            "itc_cs": _pdf_num(itc_cols[3]) if itc_cols[3] != "-" else "-",
            "cash_tx": _pdf_num(float(cs.get("tx") or 0.0)),
            "cash_intr": intr_cash,
            "cash_fee": late_cash,
        }
    return rows


class PDFService:
    """Renders Form GSTR-3B matching GST Portal's pdfMake template and exports A4 PDF."""

    def __init__(self) -> None:
        self._worker_lock = threading.Lock()
        self._worker: subprocess.Popen[str] | None = None

    def close(self) -> None:
        """Terminate persistent pdfMake Node worker if running."""
        with self._worker_lock:
            if self._worker is not None:
                for stream in (self._worker.stdin, self._worker.stdout, self._worker.stderr):
                    if stream is not None:
                        try:
                            stream.close()
                        except Exception:
                            pass
                try:
                    self._worker.terminate()
                    self._worker.wait(timeout=3)
                except Exception:
                    try:
                        self._worker.kill()
                    except Exception:
                        pass
                self._worker = None

    def _ensure_worker(self) -> subprocess.Popen[str] | None:
        node_bin = shutil.which("node")
        worker_js = PDFMAKE_DIR / "gstr3b_pdfmake_worker.js"
        pm_js = PDFMAKE_DIR / "pdfmake.min.1.2.js"
        vfs_js = PDFMAKE_DIR / "vfs_fonts.js"
        if not (node_bin and worker_js.is_file() and pm_js.is_file() and vfs_js.is_file()):
            return None
        if self._worker is None or self._worker.poll() is not None:
            self._worker = subprocess.Popen(
                [node_bin, str(worker_js)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                bufsize=1,
            )
        return self._worker

    def render_html(self, bundle: dict[str, Any]) -> str:
        ep = bundle.get("endpoints") or {}
        form = endpoint_data(ep, "formdetails")
        gen = endpoint_data(ep, "getgenpdf")
        sysint_data = endpoint_data(ep, "sysint")
        taxpay_data = endpoint_data(ep, "taxpayble")

        r3b = gen.get("r3b") if isinstance(gen.get("r3b"), dict) else {}
        sup = r3b.get("sup_details") if isinstance(r3b.get("sup_details"), dict) else {}
        eco = r3b.get("eco_dtls") if isinstance(r3b.get("eco_dtls"), dict) else {}
        inter = r3b.get("inter_sup") if isinstance(r3b.get("inter_sup"), dict) else {}
        itc = r3b.get("itc_elg") if isinstance(r3b.get("itc_elg"), dict) else {}
        inw = r3b.get("inward_sup") if isinstance(r3b.get("inward_sup"), dict) else {}
        intr = r3b.get("intr_ltfee") if isinstance(r3b.get("intr_ltfee"), dict) else {}

        gstin = bundle.get("gstin") or r3b.get("gstin") or form.get("gstin") or "N/A"
        rtn_prd = bundle.get("rtn_prd") or r3b.get("ret_period") or form.get("fp") or "N/A"
        fy, fm = period_labels(str(rtn_prd), form)
        arn = gen.get("arn") or form.get("arn") or "N/A"
        raw_arn_dt = gen.get("arnDt") or form.get("fil_dt")
        arn_dt = str(raw_arn_dt).replace("-", "/") if raw_arn_dt else "N/A"
        filed_verified = is_filing_verified(form, ep)

        def cell(val: str, align: str = "right") -> str:
            cls = "ctr" if val == "-" else align
            return f"<td class='{cls}'>{val}</td>"

        def sup_row(lbl: str, obj: Any, dashes: set[str]) -> str:
            if not isinstance(obj, dict) or not obj:
                return f"<tr><td>{html.escape(lbl)}</td>{cell('N/A')}" + "".join(
                    cell("-" if k in dashes else "N/A") for k in ("iamt", "camt", "samt", "csamt")
                ) + "</tr>"
            return (
                f"<tr><td>{html.escape(lbl)}</td>"
                f"{cell(_pdf_num(_num_val(obj, 'txval')))}"
                + "".join(
                    cell("-" if k in dashes else _pdf_num(_num_val(obj, k)))
                    for k in ("iamt", "camt", "samt", "csamt")
                )
                + "</tr>"
            )

        sup_html = "".join([
            sup_row("(a) Outward taxable supplies (other than zero rated, nil rated and exempted)", sup.get("osup_det"), set()),
            sup_row("(b) Outward taxable supplies (zero rated)", sup.get("osup_zero"), {"camt", "samt"}),
            sup_row("(c ) Other outward supplies (nil rated, exempted)", sup.get("osup_nil_exmp"), {"iamt", "camt", "samt", "csamt"}),
            sup_row("(d) Inward supplies (liable to reverse charge)", sup.get("isup_rev"), set()),
            sup_row("(e) Non-GST outward supplies", sup.get("osup_nongst"), {"iamt", "camt", "samt", "csamt"}),
        ])

        eco_sup = eco.get("eco_sup") if isinstance(eco.get("eco_sup"), dict) else None
        eco_reg = eco.get("eco_reg_sup") if isinstance(eco.get("eco_reg_sup"), dict) else None

        def four_tax(obj: Any) -> str:
            if not isinstance(obj, dict) or not obj:
                return cell("N/A") * 4
            return "".join(cell(_pdf_num(_num_val(obj, k))) for k in ("iamt", "camt", "samt", "csamt"))

        def inter_sum(key: str) -> tuple[str, str]:
            if not inter or inter.get(key) is None:
                return "N/A", "N/A"
            arr = inter.get(key) or []
            return (
                _pdf_num(sum(_num_val(x, "txval") for x in arr)),
                _pdf_num(sum(_num_val(x, "iamt") for x in arr)),
            )

        u_tx, u_ig = inter_sum("unreg_details")
        c_tx, c_ig = inter_sum("comp_details")
        n_tx, n_ig = inter_sum("uin_details")

        itc_avl_map = {x.get("ty"): x for x in (itc.get("itc_avl") or []) if isinstance(x, dict)}
        itc_rev_map = {x.get("ty"): x for x in (itc.get("itc_rev") or []) if isinstance(x, dict)}
        itc_inelg_map = {x.get("ty"): x for x in (itc.get("itc_inelg") or []) if isinstance(x, dict)}

        # Compute totals matching gstr3bctrl.js lines 2814-2912
        def sum_map(src: dict[str, dict[str, Any]], key: str) -> float:
            return round(sum(_num_val(row, key) for row in src.values()), 2)

        has_itc = bool(itc)
        if has_itc:
            inlg_totals = {
                "iamt": sum_map(itc_inelg_map, "iamt"),
                "camt": sum_map(itc_inelg_map, "camt"),
                "samt": sum_map(itc_inelg_map, "samt"),
                "csamt": sum_map(itc_inelg_map, "csamt"),
            }
            if isinstance(itc.get("itc_net"), dict):
                net_itc = itc["itc_net"]
            else:
                net_itc = {
                    k: round(sum_map(itc_avl_map, k) - sum_map(itc_rev_map, k), 2)
                    for k in ("iamt", "camt", "samt", "csamt")
                }
        else:
            inlg_totals = {}
            net_itc = {}

        isup_list = inw.get("isup_details") if isinstance(inw.get("isup_details"), list) else None
        comp_inw = next((x for x in (isup_list or []) if x.get("ty") == "GST"), None)
        nongst_inw = next((x for x in (isup_list or []) if x.get("ty") == "NONGST"), None)

        sys_intr = sysint_data.get("interest") if isinstance(sysint_data.get("interest"), dict) else {}

        def sys_intr_cell(k: str) -> str:
            val = sys_intr.get(k)
            if val is None or float(val or 0) == 0.0:
                return cell("-")
            return cell(_pdf_num(val))

        intr_paid = intr.get("intr_details") if isinstance(intr.get("intr_details"), dict) else None
        ltfee_paid = intr.get("ltfee_details") if isinstance(intr.get("ltfee_details"), dict) else None

        m30002 = _extract_table61_gstr3bctrl(taxpay_data, 30002)
        m30003 = _extract_table61_gstr3bctrl(taxpay_data, 30003)

        def render_61_rows(mat: dict[str, dict[str, str]]) -> str:
            out = []
            for head in ("Integrated\ntax", "Central\ntax", "State/UT\ntax", "Cess"):
                r = mat[head]
                out.append(
                    f"<tr><td>{html.escape(head).replace(chr(10), '<br>')}</td>"
                    f"{cell(r['tax_payable'])}{cell(r['adj_neg'])}{cell(r['net_payable'])}"
                    f"{cell(r['itc_i'])}{cell(r['itc_c'])}{cell(r['itc_s'])}{cell(r['itc_cs'])}"
                    f"{cell(r['cash_tx'])}{cell(r['cash_intr'])}{cell(r['cash_fee'])}</tr>"
                )
            return "".join(out)

        liab_breakup = r3b.get("liab_breakup") if isinstance(r3b.get("liab_breakup"), list) else []
        breakups = sysint_data.get("interestbreakup") if isinstance(sysint_data.get("interestbreakup"), list) else []
        tax_pay_all = ((taxpay_data.get("returnsDbCdredList") or {}).get("tax_pay")) or []

        if liab_breakup:
            breakups_html = "".join(
                f"<tr><td>{esc_html(period_labels(str(b.get('ret_period') or ''), {})[1])} {esc_html(str(b.get('ret_period') or '')[2:])}</td>"
                f"{cell(_pdf_num((b.get('liability') or {}).get('iamt')))}"
                f"{cell(_pdf_num((b.get('liability') or {}).get('camt')))}"
                f"{cell(_pdf_num((b.get('liability') or {}).get('samt')))}"
                f"{cell(_pdf_num((b.get('liability') or {}).get('csamt')))}</tr>"
                for b in liab_breakup
            )
        elif tax_pay_all:
            tot_i = sum(_num_val(x.get("igst"), "tx") for x in tax_pay_all)
            tot_c = sum(_num_val(x.get("cgst"), "tx") for x in tax_pay_all)
            tot_s = sum(_num_val(x.get("sgst"), "tx") for x in tax_pay_all)
            tot_cs = sum(_num_val(x.get("cess"), "tx") for x in tax_pay_all)
            yr_lbl = str(rtn_prd)[2:] if len(str(rtn_prd)) == 6 else ""
            mon_lbl = period_labels(str(rtn_prd), {})[1]
            breakups_html = (
                f"<tr><td>{esc_html(mon_lbl)} {esc_html(yr_lbl)}</td>"
                f"{cell(_pdf_num(tot_i))}{cell(_pdf_num(tot_c))}{cell(_pdf_num(tot_s))}{cell(_pdf_num(tot_cs))}</tr>"
            )
        elif breakups:
            breakups_html = "".join(
                f"<tr><td>{esc_html(b.get('ret_period'))}</td>"
                f"{cell(_pdf_num((b.get('txpay_declared') or b.get('txpay') or {}).get('iamt')))}"
                f"{cell(_pdf_num((b.get('txpay_declared') or b.get('txpay') or {}).get('camt')))}"
                f"{cell(_pdf_num((b.get('txpay_declared') or b.get('txpay') or {}).get('samt')))}"
                f"{cell(_pdf_num((b.get('txpay_declared') or b.get('txpay') or {}).get('csamt')))}</tr>"
                for b in breakups
            )
        else:
            breakups_html = "<tr><td colspan='5'>N/A</td></tr>"

        watermark = "<div class='watermark'>FILED</div>" if filed_verified else ""

        return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Form GSTR-3B - {esc_html(gstin)} - {esc_html(rtn_prd)}</title>
<style>
  @page {{ size: A4 portrait; margin: 14mm 7mm; }}
  body {{
    font-family: Arial, Helvetica, sans-serif;
    color: #000;
    margin: 0;
    font-size: 9pt;
    line-height: 1.25;
    position: relative;
  }}
  .watermark {{
    position: fixed;
    top: 47%;
    left: 50%;
    transform: translate(-50%, -50%) rotate(-45deg);
    font-size: 135pt;
    font-weight: 700;
    color: rgba(128, 128, 128, 0.28);
    z-index: 999;
    pointer-events: none;
    letter-spacing: 6px;
  }}
  .header-title {{
    text-align: center;
    font-size: 18pt;
    font-weight: 700;
    margin: 0 0 8px;
  }}
  .header-sub {{
    text-align: center;
    font-size: 10pt;
    font-style: italic;
    margin: 0 0 16px;
  }}
  table {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 12px;
    page-break-inside: auto;
  }}
  thead {{ display: table-header-group; }}
  tr {{ page-break-inside: avoid; }}
  th, td {{
    border: 0.5pt solid #000;
    padding: 3px 5px;
    vertical-align: top;
    font-size: 9pt;
  }}
  th {{
    background: #F2F2F2;
    font-weight: 700;
    text-align: left;
  }}
  .peach {{
    background: #FAD2B1;
    font-weight: 400;
  }}
  .peach-bold {{
    background: #FAD2B1;
    font-weight: 700;
  }}
  .meta-right {{
    width: 34%;
    margin-left: auto;
    margin-bottom: 14px;
  }}
  .meta-right td, .meta-right th {{ font-size: 9pt; }}
  .supplier-tbl td, .supplier-tbl th {{ font-size: 8pt; }}
  .amt-note {{
    text-align: right;
    font-size: 8pt;
    margin: 2px 0 8px;
  }}
  .subhead-bar {{
    background: #FDE9D9;
    font-size: 10pt;
    font-weight: 700;
    padding: 2px 5px;
    margin: 8px 0 4px;
    page-break-after: avoid;
  }}
  .right {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
  .ctr {{ text-align: center; white-space: nowrap; }}
  .tbl-subhdr {{ font-weight: 700; background: #fff; text-align: left; }}
  .verify-wrap {{ margin-top: 8px; page-break-inside: avoid; font-size: 9pt; }}
  .verify-title {{ font-size: 10pt; font-weight: 700; margin-bottom: 2px; }}
  .sig-grid {{ display: flex; justify-content: space-between; margin-top: 12px; }}
  .sig-right {{ width: 48%; }}
</style>
</head>
<body>
  {watermark}
  <div class="header-title">Form GSTR-3B</div>
  <div class="header-sub">[See rule 61(5)]</div>

  <table class="meta-right">
    <tr><th class="peach-bold" style="width:42%">Year</th><td>{esc_html(fy)}</td></tr>
    <tr><th class="peach-bold">Period</th><td>{esc_html(fm)}</td></tr>
  </table>

  <table class="supplier-tbl">
    <tr><th class="peach" style="width:36%">GSTIN of the supplier</th><td>{esc_html(gstin)}</td></tr>
    <tr><th class="peach">2(a). Legal name of the registered person</th><td>{esc_html(gen.get('lglnm') or form.get('ln'))}</td></tr>
    <tr><th class="peach">2(b). Trade name, if any</th><td>{esc_html(gen.get('trdnm') or form.get('tn'))}</td></tr>
    <tr><th class="peach">2(c). ARN</th><td>{esc_html(arn)}</td></tr>
    <tr><th class="peach">2(d). Date of ARN</th><td>{esc_html(arn_dt)}</td></tr>
  </table>

  <div class="amt-note">(Amount in &#8377; for all tables)</div>

  <div class="subhead-bar">3.1 Details of Outward supplies and inward supplies liable to reverse charge (other than those covered by Table 3.1.1)</div>
  <table>
    <thead>
      <tr>
        <th>Nature of Supplies</th>
        <th style="width:12%">Total taxable value</th>
        <th style="width:11%">Integrated tax</th>
        <th style="width:11%">Central tax</th>
        <th style="width:11%">State/UT tax</th>
        <th style="width:8%">Cess</th>
      </tr>
    </thead>
    <tbody>{sup_html}</tbody>
  </table>

  <div class="subhead-bar">3.1.1 Details of Supplies notified under section 9(5) of the CGST Act, 2017 and corresponding provisions in IGST/UTGST/SGST Acts</div>
  <table>
    <thead>
      <tr>
        <th>Nature of Supplies</th>
        <th style="width:12%">Total taxable value</th>
        <th style="width:11%">Integrated tax</th>
        <th style="width:11%">Central tax</th>
        <th style="width:11%">State/UT tax</th>
        <th style="width:8%">Cess</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>(i) Taxable supplies on which electronic commerce operator pays tax u/s 9(5) [to be furnished by electronic commerce operator]</td>
        {cell(_pdf_num(_num_val(eco_sup, 'txval')) if eco_sup is not None else 'N/A')}
        {four_tax(eco_sup)}
      </tr>
      <tr>
        <td>(ii) Taxable supplies made by registered person through electronic commerce operator, on which electronic commerce operator is required to pay tax u/s 9(5) [to be furnished by registered person making supplies through electronic commerce operator]</td>
        {cell(_pdf_num(_num_val(eco_reg, 'txval')) if eco_reg is not None else 'N/A')}
        {cell('-')}{cell('-')}{cell('-')}{cell('-')}
      </tr>
    </tbody>
  </table>

  <div class="subhead-bar">3.2 Out of supplies made in 3.1 (a) and 3.1.1 (i) above, details of inter-state supplies made</div>
  <table>
    <thead>
      <tr>
        <th style="width:34%">Nature of Supplies</th>
        <th style="width:33%">Total taxable value</th>
        <th style="width:33%">Integrated tax</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>Supplies made to Unregistered Persons</td>{cell(u_tx)}{cell(u_ig)}</tr>
      <tr><td>Supplies made to Composition Taxable Persons</td>{cell(c_tx)}{cell(c_ig)}</tr>
      <tr><td>Supplies made to UIN holders</td>{cell(n_tx)}{cell(n_ig)}</tr>
    </tbody>
  </table>

  <div class="subhead-bar">4. Eligible ITC</div>
  <table>
    <thead>
      <tr>
        <th style="width:55%">Details</th>
        <th style="width:12%">Integrated tax</th>
        <th style="width:12%">Central tax</th>
        <th style="width:12%">State/UT tax</th>
        <th style="width:9%">Cess</th>
      </tr>
    </thead>
    <tbody>
      <tr><td class="tbl-subhdr">A. ITC Available (whether in full or part)</td><td></td><td></td><td></td><td></td></tr>
      <tr><td>(1) Import of goods</td>{four_tax(itc_avl_map.get('IMPG'))}</tr>
      <tr><td>(2) Import of services</td>{four_tax(itc_avl_map.get('IMPS'))}</tr>
      <tr><td>(3) Inward supplies liable to reverse charge (other than 1 &amp; 2 above)</td>{four_tax(itc_avl_map.get('ISRC'))}</tr>
      <tr><td>(4) Inward supplies from ISD</td>{four_tax(itc_avl_map.get('ISD'))}</tr>
      <tr><td>(5) All other ITC</td>{four_tax(itc_avl_map.get('OTH'))}</tr>
      <tr><td class="tbl-subhdr">B. ITC Reversed</td><td></td><td></td><td></td><td></td></tr>
      <tr><td>(1) As per rules 38,42 &amp; 43 of CGST Rules and section 17(5)</td>{four_tax(itc_rev_map.get('RUL'))}</tr>
      <tr><td>(2) Others</td>{four_tax(itc_rev_map.get('OTH'))}</tr>
      <tr><td class="tbl-subhdr">C. Net ITC available (A-B)</td>{four_tax(net_itc)}</tr>
      <tr><td class="tbl-subhdr">(D) Other Details</td>{four_tax(inlg_totals)}</tr>
      <tr><td>(1) ITC reclaimed which was reversed under Table 4(B)(2) in earlier tax period</td>{four_tax(itc_inelg_map.get('RUL'))}</tr>
      <tr><td>(2) Ineligible ITC under section 16(4) &amp; ITC restricted due to PoS rules</td>{four_tax(itc_inelg_map.get('OTH'))}</tr>
    </tbody>
  </table>

  <div class="subhead-bar">5 Values of exempt, nil-rated and non-GST inward supplies</div>
  <table>
    <thead>
      <tr>
        <th style="width:60%">Nature of Supplies</th>
        <th style="width:20%">Inter- State supplies</th>
        <th style="width:20%">Intra- State supplies</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>From a supplier under composition scheme, Exempt, Nil rated supply</td>{cell(_pdf_num(_num_val(comp_inw, 'inter')) if isup_list is not None else 'N/A')}{cell(_pdf_num(_num_val(comp_inw, 'intra')) if isup_list is not None else 'N/A')}</tr>
      <tr><td>Non GST supply</td>{cell(_pdf_num(_num_val(nongst_inw, 'inter')) if isup_list is not None else 'N/A')}{cell(_pdf_num(_num_val(nongst_inw, 'intra')) if isup_list is not None else 'N/A')}</tr>
    </tbody>
  </table>

  <div class="subhead-bar">5.1 Interest and Late fee for previous tax period</div>
  <table>
    <thead>
      <tr>
        <th style="width:20%">Details</th>
        <th style="width:20%">Integrated tax</th>
        <th style="width:20%">Central tax</th>
        <th style="width:20%">State/UT tax</th>
        <th style="width:20%">Cess</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>System computed Interest</td>{sys_intr_cell('iamt')}{sys_intr_cell('camt')}{sys_intr_cell('samt')}{sys_intr_cell('csamt')}</tr>
      <tr><td>Interest Paid</td>{four_tax(intr_paid)}</tr>
      <tr><td>Late fee</td>{cell('-')}{cell(_pdf_num(_num_val(ltfee_paid, 'camt')) if ltfee_paid is not None else 'N/A')}{cell(_pdf_num(_num_val(ltfee_paid, 'samt')) if ltfee_paid is not None else 'N/A')}{cell('-')}</tr>
    </tbody>
  </table>

  <div class="subhead-bar">6.1 Payment of tax</div>
  <table>
    <thead>
      <tr>
        <th rowspan="2" style="width:9%">Description</th>
        <th rowspan="2" style="width:9%">Tax payable</th>
        <th rowspan="2" style="width:10%">Adjustment of negative liability of previous tax period</th>
        <th rowspan="2" style="width:9%">Net Tax Payable</th>
        <th colspan="4" style="text-align:center">Tax paid through ITC</th>
        <th rowspan="2" style="width:9%">Tax paid in cash</th>
        <th rowspan="2" style="width:9%">Interest paid in cash</th>
        <th rowspan="2" style="width:9%">Late fee paid in cash</th>
      </tr>
      <tr>
        <th style="width:9%">Integrated tax</th>
        <th style="width:9%">Central tax</th>
        <th style="width:9%">State/UT tax</th>
        <th style="width:9%">Cess</th>
      </tr>
    </thead>
    <tbody>
      <tr><td colspan="11" class="tbl-subhdr">(A) Other than reverse charge</td></tr>
      {render_61_rows(m30002)}
      <tr><td colspan="11" class="tbl-subhdr">(B) Reverse charge and supplies made u/s 9(5)</td></tr>
      {render_61_rows(m30003)}
    </tbody>
  </table>

  <div class="subhead-bar">Breakup of tax liability declared (for interest computation)</div>
  <table>
    <thead>
      <tr>
        <th style="width:20%">Period</th>
        <th style="width:20%">Integrated tax</th>
        <th style="width:20%">Central tax</th>
        <th style="width:20%">State/UT tax</th>
        <th style="width:20%">Cess</th>
      </tr>
    </thead>
    <tbody>{breakups_html}</tbody>
  </table>

  <div class="verify-wrap">
    <div class="verify-title">Verification:</div>
    <div>I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my knowledge and belief and nothing has been concealed there from.</div>
    <div class="sig-grid">
      <div>Date: {esc_html(arn_dt)}</div>
      <div class="sig-right">
        <div>Name of Authorized Signatory</div>
        <div style="margin-bottom:8px;">{esc_html(gen.get('authSig') or form.get('bn'))}</div>
        <div>Designation /Status</div>
        <div>{esc_html(gen.get('desig'))}</div>
      </div>
    </div>
  </div>
</body>
</html>"""

    def build_pdfmake_payload(self, bundle: dict[str, Any]) -> dict[str, Any]:
        """Build the structured payload consumed by GST's pdfmake.min.1.2.js runner."""
        ep = bundle.get("endpoints") or {}
        form = endpoint_data(ep, "formdetails")
        gen = endpoint_data(ep, "getgenpdf")
        sysint_data = endpoint_data(ep, "sysint")
        taxpay_data = endpoint_data(ep, "taxpayble")

        r3b = gen.get("r3b") if isinstance(gen.get("r3b"), dict) else {}
        sup = r3b.get("sup_details") if isinstance(r3b.get("sup_details"), dict) else {}
        eco = r3b.get("eco_dtls") if isinstance(r3b.get("eco_dtls"), dict) else {}
        inter = r3b.get("inter_sup") if isinstance(r3b.get("inter_sup"), dict) else {}
        itc = r3b.get("itc_elg") if isinstance(r3b.get("itc_elg"), dict) else {}
        inw = r3b.get("inward_sup") if isinstance(r3b.get("inward_sup"), dict) else {}
        intr = r3b.get("intr_ltfee") if isinstance(r3b.get("intr_ltfee"), dict) else {}

        gstin = str(bundle.get("gstin") or r3b.get("gstin") or form.get("gstin") or "N/A")
        rtn_prd = str(bundle.get("rtn_prd") or r3b.get("ret_period") or form.get("fp") or "N/A")
        fy, fm = period_labels(rtn_prd, form)
        arn = str(gen.get("arn") or form.get("arn") or "N/A")
        raw_arn_dt = gen.get("arnDt") or form.get("fil_dt")
        arn_dt = str(raw_arn_dt).replace("-", "/") if raw_arn_dt else "N/A"
        filed_verified = is_filing_verified(form, ep)

        def pick_tax(obj: Any) -> dict[str, Any]:
            if not isinstance(obj, dict) or not obj:
                return {"txval": None, "iamt": None, "camt": None, "samt": None, "csamt": None}
            return {
                "txval": _num_val(obj, "txval"),
                "iamt": _num_val(obj, "iamt"),
                "camt": _num_val(obj, "camt"),
                "samt": _num_val(obj, "samt"),
                "csamt": _num_val(obj, "csamt"),
            }

        def inter_pair(key: str) -> tuple[Any, Any]:
            if not inter or inter.get(key) is None:
                return None, None
            arr = inter.get(key) or []
            return sum(_num_val(x, "txval") for x in arr), sum(_num_val(x, "iamt") for x in arr)

        u_tx, u_ig = inter_pair("unreg_details")
        c_tx, c_ig = inter_pair("comp_details")
        n_tx, n_ig = inter_pair("uin_details")

        itc_avl_map = {x.get("ty"): x for x in (itc.get("itc_avl") or []) if isinstance(x, dict)}
        itc_rev_map = {x.get("ty"): x for x in (itc.get("itc_rev") or []) if isinstance(x, dict)}
        itc_inelg_map = {x.get("ty"): x for x in (itc.get("itc_inelg") or []) if isinstance(x, dict)}

        def sum_map(src: dict[str, dict[str, Any]], key: str) -> float:
            return round(sum(_num_val(row, key) for row in src.values()), 2)

        has_itc = bool(itc)
        inlg_tot = (
            {k: sum_map(itc_inelg_map, k) for k in ("iamt", "camt", "samt", "csamt")}
            if has_itc else {}
        )
        net_itc = (
            itc["itc_net"] if (has_itc and isinstance(itc.get("itc_net"), dict))
            else ({k: round(sum_map(itc_avl_map, k) - sum_map(itc_rev_map, k), 2) for k in ("iamt", "camt", "samt", "csamt")} if has_itc else {})
        )

        isup_list = inw.get("isup_details") if isinstance(inw.get("isup_details"), list) else None
        comp_inw = next((x for x in (isup_list or []) if x.get("ty") == "GST"), None)
        nongst_inw = next((x for x in (isup_list or []) if x.get("ty") == "NONGST"), None)

        sys_intr = sysint_data.get("interest") if isinstance(sysint_data.get("interest"), dict) else {}
        intr_paid = intr.get("intr_details") if isinstance(intr.get("intr_details"), dict) else None
        ltfee_paid = intr.get("ltfee_details") if isinstance(intr.get("ltfee_details"), dict) else None

        m30002_raw = _extract_table61_gstr3bctrl(taxpay_data, 30002)
        m30003_raw = _extract_table61_gstr3bctrl(taxpay_data, 30003)
        m30002 = {k.replace("\n", " "): v for k, v in m30002_raw.items()}
        m30003 = {k.replace("\n", " "): v for k, v in m30003_raw.items()}

        liab_breakup = r3b.get("liab_breakup") if isinstance(r3b.get("liab_breakup"), list) else []
        breakups_sys = sysint_data.get("interestbreakup") if isinstance(sysint_data.get("interestbreakup"), list) else []
        tax_pay_all = ((taxpay_data.get("returnsDbCdredList") or {}).get("tax_pay")) or []

        breakups_out: list[dict[str, Any]] = []
        if liab_breakup:
            for b in liab_breakup:
                rp = str(b.get("ret_period") or "")
                li = b.get("liability") or {}
                breakups_out.append({
                    "period": f"{period_labels(rp, {})[1]} {rp[2:]}".strip(),
                    "iamt": _num_val(li, "iamt"),
                    "camt": _num_val(li, "camt"),
                    "samt": _num_val(li, "samt"),
                    "csamt": _num_val(li, "csamt"),
                })
        elif tax_pay_all:
            yr_lbl = rtn_prd[2:] if len(rtn_prd) == 6 else ""
            mon_lbl = period_labels(rtn_prd, {})[1]
            breakups_out.append({
                "period": f"{mon_lbl} {yr_lbl}".strip(),
                "iamt": sum(_num_val(x.get("igst"), "tx") for x in tax_pay_all),
                "camt": sum(_num_val(x.get("cgst"), "tx") for x in tax_pay_all),
                "samt": sum(_num_val(x.get("sgst"), "tx") for x in tax_pay_all),
                "csamt": sum(_num_val(x.get("cess"), "tx") for x in tax_pay_all),
            })
        elif breakups_sys:
            for b in breakups_sys:
                tx = b.get("txpay_declared") or b.get("txpay") or {}
                breakups_out.append({
                    "period": str(b.get("ret_period") or "N/A"),
                    "iamt": _num_val(tx, "iamt"),
                    "camt": _num_val(tx, "camt"),
                    "samt": _num_val(tx, "samt"),
                    "csamt": _num_val(tx, "csamt"),
                })

        return {
            "gstin": gstin,
            "fy": fy,
            "fm": fm,
            "lglnm": str(gen.get("lglnm") or form.get("ln") or "N/A"),
            "trdnm": str(gen.get("trdnm") or form.get("tn") or "N/A"),
            "arn": arn,
            "arnDt": arn_dt,
            "authSig": str(gen.get("authSig") or form.get("bn") or "N/A"),
            "desig": str(gen.get("desig") or "N/A"),
            "filedVerified": filed_verified,
            "sup": {
                "osup_det": pick_tax(sup.get("osup_det")),
                "osup_zero": pick_tax(sup.get("osup_zero")),
                "osup_nil_exmp": pick_tax(sup.get("osup_nil_exmp")),
                "isup_rev": pick_tax(sup.get("isup_rev")),
                "osup_nongst": pick_tax(sup.get("osup_nongst")),
            },
            "eco": {
                "eco_sup": pick_tax(eco.get("eco_sup")),
                "eco_reg_sup": {"txval": _num_val(eco.get("eco_reg_sup"), "txval") if isinstance(eco.get("eco_reg_sup"), dict) else None},
            },
            "inter": {
                "unreg_tx": u_tx, "unreg_ig": u_ig,
                "comp_tx": c_tx, "comp_ig": c_ig,
                "uin_tx": n_tx, "uin_ig": n_ig,
            },
            "itc": {
                "impg": pick_tax(itc_avl_map.get("IMPG")),
                "imps": pick_tax(itc_avl_map.get("IMPS")),
                "isrc": pick_tax(itc_avl_map.get("ISRC")),
                "isd": pick_tax(itc_avl_map.get("ISD")),
                "oth": pick_tax(itc_avl_map.get("OTH")),
                "rev_rul": pick_tax(itc_rev_map.get("RUL")),
                "rev_oth": pick_tax(itc_rev_map.get("OTH")),
                "net": pick_tax(net_itc),
                "inlg_tot": pick_tax(inlg_tot),
                "inlg_rul": pick_tax(itc_inelg_map.get("RUL")),
                "inlg_oth": pick_tax(itc_inelg_map.get("OTH")),
            },
            "inw": {
                "comp_inter": _num_val(comp_inw, "inter") if isup_list is not None else None,
                "comp_intra": _num_val(comp_inw, "intra") if isup_list is not None else None,
                "nongst_inter": _num_val(nongst_inw, "inter") if isup_list is not None else None,
                "nongst_intra": _num_val(nongst_inw, "intra") if isup_list is not None else None,
            },
            "intr": {
                "sys_iamt": "-" if float(sys_intr.get("iamt") or 0) == 0.0 else _num_val(sys_intr, "iamt"),
                "sys_camt": "-" if float(sys_intr.get("camt") or 0) == 0.0 else _num_val(sys_intr, "camt"),
                "sys_samt": "-" if float(sys_intr.get("samt") or 0) == 0.0 else _num_val(sys_intr, "samt"),
                "sys_csamt": "-" if float(sys_intr.get("csamt") or 0) == 0.0 else _num_val(sys_intr, "csamt"),
                "paid_iamt": _num_val(intr_paid, "iamt") if intr_paid is not None else None,
                "paid_camt": _num_val(intr_paid, "camt") if intr_paid is not None else None,
                "paid_samt": _num_val(intr_paid, "samt") if intr_paid is not None else None,
                "paid_csamt": _num_val(intr_paid, "csamt") if intr_paid is not None else None,
                "fee_camt": _num_val(ltfee_paid, "camt") if ltfee_paid is not None else None,
                "fee_samt": _num_val(ltfee_paid, "samt") if ltfee_paid is not None else None,
            },
            "m30002": m30002,
            "m30003": m30003,
            "breakups": breakups_out,
        }

    def _pdfmake_to_pdf_bytes(self, bundle: dict[str, Any], export_name: str | None = None) -> bytes | None:
        """Use persistent pdfmake.min.1.2.js + vfs_fonts.js Node worker for fast PDF output."""
        ensure_resource_dirs()
        payload = self.build_pdfmake_payload(bundle)
        with self._worker_lock:
            proc = self._ensure_worker()
            if proc is None or proc.stdin is None or proc.stdout is None:
                return None
            req_id = uuid.uuid4().hex
            line = json.dumps({"id": req_id, "payload": payload}) + "\n"
            try:
                proc.stdin.write(line)
                proc.stdin.flush()
                resp_line = proc.stdout.readline()
            except Exception:
                self.close()
                proc = self._ensure_worker()
                if proc is None or proc.stdin is None or proc.stdout is None:
                    return None
                proc.stdin.write(line)
                proc.stdin.flush()
                resp_line = proc.stdout.readline()

            if not resp_line:
                self.close()
                raise RuntimeError("Persistent pdfMake worker closed unexpectedly.")
            resp = json.loads(resp_line)
            if not resp.get("ok"):
                raise RuntimeError(f"pdfMake worker error: {resp.get('error')}")
            pdf_bytes = base64.b64decode(resp["b64"])

        if export_name:
            safe_name = sanitize_filename_part(export_name, "GSTR3B")
            (EXPORTS_DIR / f"{safe_name}.pdf").write_bytes(pdf_bytes)
        return pdf_bytes

    def html_to_pdf_bytes(self, html_content: str, export_name: str | None = None) -> bytes:
        """Convert HTML to A4 PDF bytes using src/resources/temp/ and optionally save to exports/."""
        ensure_resource_dirs()
        browser = find_headless_browser()
        if not browser:
            raise RuntimeError("Neither Microsoft Edge nor Google Chrome was found for headless PDF generation.")

        job_id = uuid.uuid4().hex
        html_path = TEMP_DIR / f"gstr3b_{job_id}.html"
        pdf_path = TEMP_DIR / f"gstr3b_{job_id}.pdf"
        try:
            html_path.write_text(html_content, encoding="utf-8")
            file_uri = html_path.resolve().as_uri()
            cmd = [
                browser,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--no-pdf-header-footer",
                f"--print-to-pdf={pdf_path}",
                file_uri,
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45)
            if not pdf_path.is_file() or pdf_path.stat().st_size == 0:
                raise RuntimeError(
                    f"Headless PDF conversion failed (rc={proc.returncode}): {proc.stderr.strip()}"
                )
            pdf_bytes = pdf_path.read_bytes()
            if export_name:
                safe_name = sanitize_filename_part(export_name, "GSTR3B")
                export_path: Path = EXPORTS_DIR / f"{safe_name}.pdf"
                export_path.write_bytes(pdf_bytes)
            return pdf_bytes
        finally:
            for p in (html_path, pdf_path):
                try:
                    if p.exists():
                        p.unlink()
                except OSError:
                    pass

    def generate_pdf_from_bundle(self, bundle: dict[str, Any], save_export: bool = True) -> tuple[bytes, str]:
        gstin = sanitize_filename_part(bundle.get("gstin"), "GSTIN")
        period = sanitize_filename_part(bundle.get("rtn_prd"), "PERIOD")
        base_name = f"GSTR3B_{gstin}_{period}"
        pdf_bytes = self._pdfmake_to_pdf_bytes(bundle, export_name=base_name if save_export else None)
        if pdf_bytes is None:
            html_doc = self.render_html(bundle)
            pdf_bytes = self.html_to_pdf_bytes(html_doc, export_name=base_name if save_export else None)
        return pdf_bytes, f"{base_name}.pdf"
