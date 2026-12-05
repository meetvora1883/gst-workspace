"""GSTR-3B retrieval and endpoint error handling tests."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from src.tests import build_test_app, login_app


class GSTR3BTests(unittest.TestCase):
    def test_fetch_gstr3b_and_invalid_period(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r_bad = tc.get("/api/gstr3b?rtn_prd=992026")
        self.assertEqual(r_bad.status_code, 400)

        r_ok = tc.get("/api/gstr3b?rtn_prd=092026")
        self.assertEqual(r_ok.status_code, 200)
        body = r_ok.get_json()
        self.assertEqual(body["gstin"], "24AATFH7426G1Z4")
        self.assertIn("getgenpdf", body["endpoints"])
        self.assertIn("taxpayble", body["endpoints"])

    def test_endpoint_http_500_handled_gracefully(self) -> None:
        app = build_test_app("gstr3b_error")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r = tc.get("/api/gstr3b?rtn_prd=092026")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.get_json()["endpoints"]["formdetails"]["status"], 0)

    def test_bulk_range_and_bulk_save(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r_rng = tc.post("/api/gstr3b/bulk-range", json={"from_prd": "082026", "to_prd": "092026"})
        self.assertEqual(r_rng.status_code, 200)
        self.assertEqual(r_rng.get_json()["periods"], ["082026", "092026"])

        with tempfile.TemporaryDirectory() as tmpdir:
            r_save = tc.post("/api/gstr3b/bulk-save", json={"from_prd": "082026", "to_prd": "092026", "folder": tmpdir})
            self.assertEqual(r_save.status_code, 200)
            data = r_save.get_json()
            self.assertEqual(len(data["saved"]), 2)
            for item in data["saved"]:
                self.assertTrue(Path(item["path"]).is_file())
        app.extensions["pdf_service"].close()

    def test_qrmp_bulk_range_skips_m1_m2_months(self) -> None:
        app = build_test_app("qrmp")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r_rng = tc.post("/api/gstr3b/bulk-range", json={"from_prd": "062026", "to_prd": "092026"})
        self.assertEqual(r_rng.status_code, 200)
        self.assertEqual(r_rng.get_json()["periods"], ["062026", "092026"])


if __name__ == "__main__":
    unittest.main()
