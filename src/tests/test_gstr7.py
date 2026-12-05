"""GSTR-7 (TDS) module and sidebar visibility tests."""

from __future__ import annotations

import importlib
import tempfile
import unittest
from pathlib import Path

from src.tests import build_test_app, login_app


class GSTR7ModuleTests(unittest.TestCase):
    def test_sidebar_visibility_for_tp_vs_td(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        # Normal Taxpayer (TP): GSTR-7 nav button hidden, TP nav buttons visible
        html_tp = tc.get("/dashboard").get_data(as_text=True)
        self.assertIn('data-view="gstr7"', html_tp)
        self.assertIn('tds-only hidden', html_tp)

        # Simulate Tax Deductor (TD) ustatus: GSTR-7 visible, TP buttons hidden
        sess = app.extensions["session_service"]
        sess.ustatus["utype"] = "TD"
        sess.ustatus["regType"] = "TD"
        html_td = tc.get("/gstr7").get_data(as_text=True)
        self.assertIn('"is_tds": true', html_td.lower())
        self.assertIn('tp-only hidden', html_td)

    def test_gstr7_package_and_assets(self) -> None:
        mod = importlib.import_module("src.backend.modules.gstr7")
        self.assertIsNotNone(mod)
        app = build_test_app("ok")
        tc = app.test_client()
        resp = tc.get("/modules/gstr7/static/js/gstr7.js")
        self.assertEqual(resp.status_code, 200)
        resp.close()

    def test_gstr7_fetch_deductee_pdf_excel_json_and_bulk_save(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        self.assertEqual(tc.get("/api/gstr7?rtn_prd=112026").status_code, 401)
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r7 = tc.get("/api/gstr7?rtn_prd=112026")
        self.assertEqual(r7.status_code, 200)
        body = r7.get_json()
        self.assertTrue(body["ok"])
        self.assertEqual(len(body["deductees"]), 1)
        self.assertEqual(len(body["records"]), 1)
        self.assertEqual(body["records"][0]["gstin_ded"], "24AADFJ6816G2ZH")
        self.assertEqual(body["records"][0]["inum"], "2026-27/1141")
        self.assertEqual(body["records"][0]["ival"], 40453.0)
        self.assertEqual(body["payment_card"]["tax_payable"], 2000.0)
        self.assertEqual(body["cash_ledger_card"]["debit_ids"], ["DC2412260007090"])

        r_save = tc.post("/api/gstr7/tds/save", json={
            "rtn_prd": "112026",
            "gstin_ded": "24AADFJ6816G2ZH",
            "inum": "2026-27/1142",
            "idt": "07-11-2026",
            "ival": 50000.0,
            "amt_ded": 40000.0,
            "iamt": 0.0,
            "camt": 400.0,
            "samt": 400.0,
            "flag": "E",
        })
        self.assertEqual(r_save.status_code, 200)
        self.assertTrue(r_save.get_json()["saved"])

        r_del = tc.post("/api/gstr7/tds/delete", json={
            "rtn_prd": "112026",
            "gstin_ded": "24AADFJ6816G2ZH",
            "inum": "2026-27/1142",
            "idt": "07-11-2026",
            "ival": 50000.0,
            "amt_ded": 40000.0,
            "iamt": 0.0,
            "camt": 400.0,
            "samt": 400.0,
        })
        self.assertEqual(r_del.status_code, 200)
        self.assertTrue(r_del.get_json()["saved"])

        r_ded = tc.get("/api/gstr7/deductee?ctin=24AADFJ6816G2ZH")
        self.assertEqual(r_ded.status_code, 200)
        self.assertEqual(r_ded.get_json()["deductee"]["stateCode"], "24")

        r_sug = tc.get("/api/gstr7/deductees/suggest?q=24AADFJ")
        self.assertEqual(r_sug.status_code, 200)
        self.assertEqual(r_sug.get_json()["items"][0]["gstin_ded"], "24AADFJ6816G2ZH")

        r_pdf = tc.get("/api/gstr7/pdf?rtn_prd=112026")
        self.assertEqual(r_pdf.status_code, 200)
        self.assertTrue(r_pdf.data.startswith(b"%PDF"))

        r_xls = tc.get("/api/gstr7/excel?rtn_prd=112026")
        self.assertEqual(r_xls.status_code, 200)
        self.assertTrue(r_xls.data.startswith(b"PK"))

        r_json = tc.get("/api/gstr7/json?rtn_prd=112026")
        self.assertEqual(r_json.status_code, 200)

        with tempfile.TemporaryDirectory() as td:
            r_bulk = tc.post(
                "/api/gstr7/bulk-save",
                json={"from_prd": "112026", "to_prd": "112026", "folder": td, "format": "both"},
            )
            self.assertEqual(r_bulk.status_code, 200)
            saved = r_bulk.get_json()["saved"]
            self.assertEqual(len(saved), 2)
            for item in saved:
                self.assertTrue(Path(item["path"]).is_file())


if __name__ == "__main__":
    unittest.main()
