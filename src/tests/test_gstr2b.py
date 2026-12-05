"""GSTR-2B retrieval, invoice rate breakup, PDF/Excel export, and bulk save tests."""

from __future__ import annotations

import importlib
import io
import tempfile
import unittest
from pathlib import Path

from openpyxl import load_workbook
from pypdf import PdfReader

from src.tests import build_test_app, login_app


class GSTR2BModuleTests(unittest.TestCase):
    def test_gstr2b_package_and_assets(self) -> None:
        mod = importlib.import_module("src.backend.modules.gstr2b")
        self.assertIsNotNone(mod)
        app = build_test_app("ok")
        tc = app.test_client()
        for path in (
            "/modules/gstr3b/static/js/gstr3b.js",
            "/modules/gstr3b/static/css/gstr3b.css",
            "/modules/gstr2b/static/js/gstr2b.js",
            "/modules/gstr2b/static/css/gstr2b.css",
        ):
            resp = tc.get(path)
            self.assertEqual(resp.status_code, 200)
            resp.close()

    def test_gstr2b_fetch_rates_pdf_excel_and_bulk_save(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        self.assertEqual(tc.get("/api/gstr2b?rtn_prd=102026").status_code, 401)
        login_app(tc)
        self.assertEqual(tc.get("/api/gstr2b?rtn_prd=102026").status_code, 401)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r_2b = tc.get("/api/gstr2b?rtn_prd=102026")
        self.assertEqual(r_2b.status_code, 200)
        data = r_2b.get_json()
        self.assertEqual(len(data["invoices"]), 2)
        self.assertEqual(data["invoices"][0]["docnum"], "958/2026-27")
        self.assertEqual(data["invoices"][1]["section"], "CDNR")
        self.assertEqual(len(data["suppliers"]), 1)

        r_rate = tc.get("/api/gstr2b/inv-rate?rtn_prd=102026&ctin=24AJKPD5686N1ZO&docnum=958/2026-27&docdt=15-10-2026")
        self.assertEqual(r_rate.status_code, 200)
        self.assertEqual(len(r_rate.get_json()["rates"]), 2)

        r_pdf = tc.get("/api/gstr2b/pdf?rtn_prd=102026")
        self.assertEqual(r_pdf.status_code, 200)
        self.assertIn('filename="GSTR2B_24AATFH7426G1Z4_102026.pdf"', r_pdf.headers.get("Content-Disposition", ""))
        self.assertTrue(r_pdf.data.startswith(b"%PDF-"))
        pdf_text = "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(r_pdf.data)).pages)
        self.assertIn("FORM GSTR-2B", pdf_text)

        r_xls = tc.get("/api/gstr2b/excel?rtn_prd=102026")
        self.assertEqual(r_xls.status_code, 200)
        self.assertIn('filename="GSTR2B_24AATFH7426G1Z4_102026.xlsx"', r_xls.headers.get("Content-Disposition", ""))
        wb = load_workbook(io.BytesIO(r_xls.data))
        self.assertIn("Read me", wb.sheetnames)
        self.assertIn("ITC Available", wb.sheetnames)
        self.assertIn("B2B", wb.sheetnames)
        self.assertIn("B2B-CDNR", wb.sheetnames)
        self.assertEqual(len(wb.sheetnames), 29)
        # Official B2B template has 6 header rows + 1 B2B invoice = 7 rows
        self.assertEqual(wb["B2B"].max_row, 7)
        self.assertEqual(wb["B2B"].cell(7, 3).value, "958/2026-27")
        self.assertEqual(wb["B2B-CDNR"].max_row, 7)

        with tempfile.TemporaryDirectory() as tmpdir:
            r_bulk = tc.post(
                "/api/gstr2b/bulk-save",
                json={"from_prd": "092026", "to_prd": "102026", "folder": tmpdir, "format": "both"},
            )
            self.assertEqual(r_bulk.status_code, 200)
            saved = r_bulk.get_json()["saved"]
            self.assertEqual(len(saved), 4)
            for item in saved:
                self.assertTrue(Path(item["path"]).is_file())

        app.extensions["pdf_service"].close()
        app.extensions["gstr2b_export_service"].close()


if __name__ == "__main__":
    unittest.main()
