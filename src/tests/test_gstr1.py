"""GSTR-1 retrieval, bifurcation (Monthly / QRMP-IFF / Composition), PDF/Excel/JSON export, and bulk save tests."""

from __future__ import annotations

import importlib
import tempfile
import unittest
from pathlib import Path

from src.backend.modules.gstr1.models.gstr1 import detect_taxpayer_bifurcation
from src.tests import build_test_app, login_app


class GSTR1ModuleTests(unittest.TestCase):
    def test_taxpayer_bifurcation_modes(self) -> None:
        reg_m = detect_taxpayer_bifurcation(
            {"userType": "NT", "userPref": "M", "user": [{"returns": [{"return_ty": "GSTR1", "status": "FIL"}]}]},
            {"dty": "Regular"},
        )
        self.assertFalse(reg_m["is_composition"])
        self.assertFalse(reg_m["is_qrmp"])
        self.assertEqual(reg_m["return_form"], "GSTR-1")
        self.assertIn("Monthly", reg_m["filing_mode"])

        qrmp_iff = detect_taxpayer_bifurcation(
            {"userType": "NT", "userPref": "Q", "user": [{"returns": [{"return_ty": "GSTR1", "rtn_subtype": "IFF", "status": "FIL"}]}]},
            {"dty": "Regular"},
        )
        self.assertTrue(qrmp_iff["is_qrmp"])
        self.assertTrue(qrmp_iff["is_iff"])
        self.assertEqual(qrmp_iff["return_form"], "IFF")

        comp = detect_taxpayer_bifurcation(
            {"userType": "CT", "userPref": "Q", "user": [{"returns": [{"return_ty": "CMP08", "status": "NF"}]}]},
            {"dty": "Composition"},
        )
        self.assertTrue(comp["is_composition"])
        self.assertEqual(comp["return_form"], "CMP-08")

    def test_gstr1_package_and_assets(self) -> None:
        mod = importlib.import_module("src.backend.modules.gstr1")
        self.assertIsNotNone(mod)
        app = build_test_app("ok")
        tc = app.test_client()
        for path in (
            "/modules/gstr1/static/js/gstr1.js",
            "/modules/gstr1/static/css/gstr1.css",
            "/gstr1",
        ):
            resp = tc.get(path)
            self.assertEqual(resp.status_code, 200)
            resp.close()

    def test_gstr1_fetch_rates_pdf_excel_json_and_bulk_save(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        self.assertEqual(tc.get("/api/gstr1?rtn_prd=102026").status_code, 401)
        login_app(tc)
        self.assertEqual(tc.get("/api/gstr1?rtn_prd=102026").status_code, 401)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r1 = tc.get("/api/gstr1?rtn_prd=102026")
        self.assertEqual(r1.status_code, 200)
        body = r1.get_json()
        self.assertTrue(body["ok"])
        self.assertEqual(body["gstin"], "24AATFH7426G1Z4")
        self.assertEqual(len(body["suppliers"]), 1)
        self.assertEqual(len(body["invoices"]), 1)
        self.assertEqual(body["invoices"][0]["inum"], "TI/72")

        r_rate = tc.get("/api/gstr1/inv-rate?rtn_prd=102026&ctin=24ABCFP0938R1ZT&inum=TI/72&section=B2B")
        self.assertEqual(r_rate.status_code, 200)
        self.assertEqual(r_rate.get_json()["rates"][0]["rt"], 18.0)

        r_rec = tc.get("/api/gstr1/recipient?ctin=24ACMFA1811B1Z3")
        self.assertEqual(r_rec.status_code, 200)
        self.assertEqual(r_rec.get_json()["recipient"]["regName"], "AMBIKA PLY ZONE")

        r_sug = tc.get("/api/gstr1/recipients/suggest?q=24ACMFA")
        self.assertEqual(r_sug.status_code, 200)
        self.assertEqual(r_sug.get_json()["items"][0]["ctin"], "24ACMFA1811B1Z3")

        r_chk = tc.get("/api/gstr1/invoice/check?rtn_prd=112026&inum=54")
        self.assertEqual(r_chk.status_code, 200)
        self.assertTrue(r_chk.get_json()["available"])

        r_add = tc.post("/api/gstr1/invoice/add", json={
            "rtn_prd": "112026",
            "ctin": "24ACMFA1811B1Z3",
            "recipient_name": "AMBIKA PLY ZONE",
            "inum": "54",
            "idt": "04-11-2026",
            "pos": "24",
            "inv_typ": "R",
            "rchrg": "N",
            "val": 81131.18,
            "items": [{"rt": 18, "txval": 68755.24, "camt": 6187.97, "samt": 6187.97, "iamt": 0, "csamt": 0}],
        })
        self.assertEqual(r_add.status_code, 200)
        self.assertTrue(r_add.get_json()["saved"])

        r_hsn_lk = tc.get("/api/gstr1/hsn/lookup?code=44123190")
        self.assertEqual(r_hsn_lk.status_code, 200)
        self.assertEqual(r_hsn_lk.get_json()["items"][0]["desc"], "OTHER")

        r_hsn_sv = tc.post("/api/gstr1/hsn/save", json={
            "rtn_prd": "112026",
            "supply_kind": "B2B",
            "hsn_sc": "44123190",
            "desc": "OTHER",
            "user_desc": "PLYWOOD",
            "uqc": "NOS-NUMBERS",
            "rt": 18,
            "qty": 10,
            "txval": 10000,
            "iamt": 0,
            "camt": 900,
            "samt": 900,
            "csamt": 0,
        })
        self.assertEqual(r_hsn_sv.status_code, 200)
        self.assertTrue(r_hsn_sv.get_json()["saved"])

        r_doc_sv = tc.post("/api/gstr1/doc/save", json={
            "rtn_prd": "112026",
            "doc_num": 1,
            "from": "54",
            "to": "60",
            "totnum": 7,
            "cancel": 1,
        })
        self.assertEqual(r_doc_sv.status_code, 200)
        self.assertTrue(r_doc_sv.get_json()["saved"])

        r_edit = tc.post("/api/gstr1/invoice/edit", json={
            "rtn_prd": "112026",
            "ctin": "24ACMFA1811B1Z3",
            "recipient_name": "AMBIKA PLY ZONE",
            "inum": "54",
            "idt": "04-11-2026",
            "pos": "24",
            "inv_typ": "R",
            "rchrg": "N",
            "val": 81131.18,
            "items": [{"rt": 18, "txval": 68755.24, "camt": 6187.97, "samt": 6187.97, "iamt": 0, "csamt": 0}],
        })
        self.assertEqual(r_edit.status_code, 200)
        self.assertTrue(r_edit.get_json()["saved"])

        r_del_b2b = tc.post("/api/gstr1/invoice/delete", json={
            "rtn_prd": "112026",
            "ctin": "24ACMFA1811B1Z3",
            "inum": "54",
            "idt": "04-11-2026",
            "section": "B2B",
        })
        self.assertEqual(r_del_b2b.status_code, 200)
        self.assertTrue(r_del_b2b.get_json()["deleted"])

        r_del_hsn = tc.post("/api/gstr1/hsn/delete", json={
            "rtn_prd": "112026",
            "supply_kind": "B2B",
            "hsn_sc": "44123190",
            "uqc": "NOS",
            "rt": 18,
        })
        self.assertEqual(r_del_hsn.status_code, 200)
        self.assertTrue(r_del_hsn.get_json()["deleted"])

        r_del_doc = tc.post("/api/gstr1/doc/delete", json={
            "rtn_prd": "112026",
            "doc_num": 1,
            "from": "54",
            "to": "60",
        })
        self.assertEqual(r_del_doc.status_code, 200)
        self.assertTrue(r_del_doc.get_json()["deleted"])

        r_pdf = tc.get("/api/gstr1/pdf?rtn_prd=102026")
        self.assertEqual(r_pdf.status_code, 200)
        self.assertTrue(r_pdf.data.startswith(b"%PDF"))

        r_xls = tc.get("/api/gstr1/excel?rtn_prd=102026")
        self.assertEqual(r_xls.status_code, 200)
        self.assertTrue(r_xls.data.startswith(b"PK"))

        r_json = tc.get("/api/gstr1/json?rtn_prd=102026")
        self.assertEqual(r_json.status_code, 200)

        with tempfile.TemporaryDirectory() as td:
            r_bulk = tc.post(
                "/api/gstr1/bulk-save",
                json={"from_prd": "102026", "to_prd": "102026", "folder": td, "format": "both"},
            )
            self.assertEqual(r_bulk.status_code, 200)
            saved = r_bulk.get_json()["saved"]
            self.assertEqual(len(saved), 2)
            for item in saved:
                self.assertTrue(Path(item["path"]).is_file())

    def test_gstr1_bulk_import_preview_and_duplicate_guard(self):
        from src.backend.modules.gstr1.services.gstr1_bulk_import import parse_gstr1_import_file

        csv_sample = (
            '"Summary For B2B,SEZ,DE(4A,4B,6B,6C)",,,,,,,,,,,,\n'
            'GSTIN/UIN of Recipient,Receiver Name,Invoice Number,Invoice date,Invoice Value,Place Of Supply,Reverse Charge,Applicable % of Tax Rate,Invoice Type,E-Commerce GSTIN,Rate,Taxable Value,Cess Amount\n'
            '24AZCPR3236L1Z8,AMBIKA WOOD AND PLY,AP/130,02-Oct-2026,90470,24-Gujarat,N,,Regular B2B,,18,76669.73,0\n'
            '24AWNPC5153D1ZV,CROWNE INTERIORS,AP/131,03-Oct-2026,4588,24-Gujarat,N,,Regular B2B,,18,3887.73,0\n'
            'Summary For HSN(12),,,,,,,,,,\n'
            'HSN,Description,UQC,Total Quantity,Total Value,Rate,Taxable Value,Integrated Tax Amount,Central Tax Amount,State/UT Tax Amount,Cess Amount\n'
            '44111400,MDF,MTR-METERS,398.78,200337.67,18,169777.71,0,15279.98,15279.98,0\n'
            'Summary of documents issued during the tax period(13),,,,\n'
            'Nature of Document,Sr. No. From,Sr. No. To,Total Number,Cancelled\n'
            'Invoices for outward supply,AP/130,AP/151,22,0\n'
        ).encode("utf-8")

        parsed = parse_gstr1_import_file(csv_sample, "oct.csv", supplier_gstin="24AATFH7426G1Z4")
        self.assertEqual(len(parsed["b2b"]), 2)
        self.assertEqual(parsed["b2b"][0]["idt"], "02-10-2026")
        self.assertEqual(parsed["b2b"][0]["pos"], "24")
        self.assertEqual(parsed["hsn"][0]["uqc"], "MTR")
        self.assertEqual(parsed["doc"][0]["totnum"], 22)
        self.assertEqual(parsed["doc"][0]["cancel"], 0)

        tally_sample = (
            'Summary For B2B(4),,,,,,,,,,,,\n'
            'GSTIN/UIN of Recipient,Receiver Name,Invoice Number,Invoice date,Invoice Value,Place Of Supply,Reverse Charge,Applicable % of Tax Rate,Invoice Type,E-Commerce GSTIN,Rate,Taxable Value,Cess Amount\n'
            '24ACMFA1811B1Z3,,54,2026-11-04,81131,24-Gujarat,N,,Regular B2B,,18,68755.24,0\n'
            'Summary of documents issued during the tax period (13),,,,\n'
            'Nature of Document,Sr. No. From,Sr. No. To,Total Number,Cancelled\n'
            'Invoices for outward supply,54,60,7,0\n'
        ).encode("utf-8")
        parsed_tally = parse_gstr1_import_file(tally_sample, "tally.csv", supplier_gstin="24AATFH7426G1Z4")
        self.assertEqual(parsed_tally["b2b"][0]["idt"], "04-11-2026")
        self.assertEqual(parsed_tally["doc"][0]["from"], "54")
        self.assertEqual(parsed_tally["doc"][0]["to"], "60")

        pt_sample = (
            'Summary For HSN(12),,,,,,,,,,\n'
            'HSN,Description,UQC,Total Quantity,Total Value,Rate,Taxable Value,Integrated Tax Amount,Central Tax Amount,State/UT Tax Amount,Cess Amount\n'
            '40151200,5% GST LATEX EXAMINATION GLOVES POWDER FREE,PCS-PIECES,69900.0,231882.0,5.0,220840.0,0.0,5521.0,5521.0,0.0\n'
            '62101000,"BOUFFANT CAP 21"" WHITE",PCS-PIECES,3000.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0\n'
            'Summary For HSN(12),,,,,,,,,,\n'
            'HSN,Description,UQC,Total Quantity,Total Value,Rate,Taxable Value,Integrated Tax Amount,Central Tax Amount,State/UT Tax Amount,Cess Amount\n'
            '40151200,5% GST LATEX EXAMINATION GLOVES POWDER FREE,PCS-PIECES,69900.0,231882.0,5.0,220840.0,0.0,5521.0,5521.0,0.0\n'
            'Summary of documents issued during the tax period (13),,,,\n'
            'Nature of Document,Sr. No. From,Sr. No. To,Total Number,Cancelled\n'
            'Invoices for outward supply,PT/26-27/0184,PT/26-27/0216,29.0,0.0\n'
            '"Summary For B2B, SEZ, DE (4A, 4B, 6B, 6C)",,,,,,,,,,,,\n'
            'GSTIN/UIN of Recipient,Receiver Name,Invoice Number,Invoice date,Invoice Value,Place Of Supply,Reverse Charge,Applicable % of Tax Rate,Invoice Type,E-Commerce GSTIN,Rate,Taxable Value,Cess Amount\n'
            '24AAACZ2542F1ZM,ZYTEX BIOTECH PVT LTD,PT/26-27/0184,01-Oct-2026,46450.0,24-Gujarat,N,,Regular B2B,,5.0,30190.0,0.0\n'
            '24AAACZ2542F1ZM,ZYTEX BIOTECH PVT LTD,PT/26-27/0184,01-Oct-2026,46450.0,24-Gujarat,N,,Regular B2B,,18.0,12500.0,0.0\n'
        ).encode("utf-8")
        parsed_pt = parse_gstr1_import_file(pt_sample, "pt.csv", supplier_gstin="24AWZPT2754K1ZM")
        self.assertEqual(len(parsed_pt["b2b"]), 1)
        self.assertEqual(len(parsed_pt["b2b"][0]["items"]), 2)
        self.assertEqual(len(parsed_pt["hsn"]), 1)
        self.assertEqual(parsed_pt["doc"][0]["totnum"], 29)

        app = build_test_app("ok")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})
        r_prev = tc.post(
            "/api/gstr1/bulk-import/preview",
            json={"rtn_prd": "102026", "filename": "oct.csv", "content": csv_sample.decode("utf-8")},
        )
        self.assertEqual(r_prev.status_code, 200)
        prev = r_prev.get_json()
        self.assertEqual(prev["summary"]["b2b"]["ready"], 2)
        self.assertEqual(prev["summary"]["hsn"]["ready"], 1)
        self.assertEqual(prev["summary"]["doc"]["ready"], 1)


if __name__ == "__main__":
    unittest.main()
