"""PDF generation, XSS escaping, N/A handling, and Table 6.1 mapping tests."""

from __future__ import annotations

import io
import unittest

from pypdf import PdfReader

from src.backend.modules.gstr3b.services.pdf_service import PDFService
from src.tests import build_test_app, login_app


class PDFTests(unittest.TestCase):
    def test_html_xss_escape_and_pdf_download(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r_html = tc.get("/api/gstr3b/download?rtn_prd=092026&format=html")
        self.assertEqual(r_html.status_code, 200)
        html_doc = r_html.data.decode("utf-8")
        self.assertNotIn("<img src=x onerror=alert(1)>", html_doc)
        self.assertIn("&lt;img src=x onerror=alert(1)&gt;", html_doc)
        self.assertIn("FILED", html_doc)

        r_pdf = tc.get("/api/gstr3b/filed-pdf?rtn_prd=092026")
        self.assertEqual(r_pdf.status_code, 200)
        self.assertIn('filename="GSTR3B_24AATFH7426G1Z4_092026.pdf"', r_pdf.headers.get("Content-Disposition", ""))
        self.assertTrue(r_pdf.data.startswith(b"%PDF-"))
        reader = PdfReader(io.BytesIO(r_pdf.data))
        self.assertGreaterEqual(len(reader.pages), 1)
        extracted = "\n".join(p.extract_text() or "" for p in reader.pages)
        self.assertIn("Form GSTR-3B", extracted)
        self.assertIn("24AATFH7426G1Z4", extracted)
        app.extensions["pdf_service"].close()

    def test_missing_fields_show_na_and_unverified_has_no_filed_watermark(self) -> None:
        svc = PDFService()
        html_doc = svc.render_html({
            "gstin": "24AATFH7426G1Z4",
            "rtn_prd": "092026",
            "endpoints": {
                "getgenpdf": {"status": 1, "data": {"r3b": {"gstin": "24AATFH7426G1Z4"}}},
                "formdetails": {"status": 1, "data": {"status": "NF"}},
            },
        })
        self.assertIn("N/A", html_doc)
        self.assertNotIn("<div class='watermark'>FILED</div>", html_doc)

    def test_nls_net_tax_pay_and_liab_breakup(self) -> None:
        svc = PDFService()
        html_doc = svc.render_html({
            "gstin": "24AATFH7426G1Z4",
            "rtn_prd": "092026",
            "endpoints": {
                "getgenpdf": {"status": 1, "data": {"r3b": {"gstin": "24AATFH7426G1Z4", "liab_breakup": [{"ret_period": "092026", "liability": {"iamt": 500.0, "camt": 250.0, "samt": 250.0, "csamt": 0.0}}]}}},
                "formdetails": {"status": 1, "data": {"status": "FIL", "fy": "2026-27", "fm": "September"}},
                "taxpayble": {"status": 1, "data": {"returnsDbCdredList": {
                    "tax_pay": [{"trancd": 30002, "igst": {"tx": 500.0}, "cgst": {"tx": 250.0}, "sgst": {"tx": 250.0}, "cess": {"tx": 0.0}}],
                    "net_tax_pay": [{"trancd": 30002, "igst": {"tx": 400.0}, "cgst": {"tx": 250.0}, "sgst": {"tx": 250.0}, "cess": {"tx": 0.0}}],
                    "tax_paid": {"pd_by_cash": [], "pd_by_itc": [], "pd_by_nls": [{"trancd": 30002, "igst": {"tx": 100.0}, "cgst": {"tx": 0.0}, "sgst": {"tx": 0.0}, "cess": {"tx": 0.0}}]},
                }}},
            },
        })
        self.assertIn("100.00", html_doc)
        self.assertIn("400.00", html_doc)
        self.assertIn("September 2026", html_doc)
        self.assertIn("#FAD2B1", html_doc)
        self.assertIn("#FDE9D9", html_doc)


if __name__ == "__main__":
    unittest.main()
