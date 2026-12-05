"""GST taxpayer profile, snapshot, and dashboard endpoint tests."""

from __future__ import annotations

import unittest

from src.tests import build_test_app, login_app


class GSTEndpointTests(unittest.TestCase):
    def test_requires_auth_before_profile_and_snapshot(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        self.assertEqual(tc.get("/api/gst/profile").status_code, 401)
        self.assertEqual(tc.get("/api/gst/snapshot").status_code, 401)
        self.assertEqual(tc.get("/api/gst/periods").status_code, 401)
        login_app(tc)
        self.assertEqual(tc.get("/api/gst/profile").status_code, 401)

    def test_profile_snapshot_periods_and_dashboard_after_login(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        login_app(tc)
        tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})

        r_prof = tc.get("/api/gst/profile")
        self.assertEqual(r_prof.status_code, 200)
        self.assertEqual(r_prof.get_json()["profile"]["gstin"], "24AATFH7426G1Z4")

        r_snap = tc.get("/api/gst/snapshot")
        self.assertEqual(r_snap.status_code, 200)
        self.assertIn("filingsnapshot", r_snap.get_json())

        r_prd = tc.get("/api/gst/periods")
        self.assertEqual(r_prd.status_code, 200)
        self.assertIn("dropdown", r_prd.get_json())

        r_dash = tc.get("/api/dashboard")
        self.assertEqual(r_dash.status_code, 200)
        self.assertTrue(r_dash.get_json()["logged_in"])
        self.assertFalse(r_dash.get_json()["has_gstr3b"])

        tc.get("/api/gstr3b?rtn_prd=092026")
        r_dash2 = tc.get("/api/dashboard")
        self.assertTrue(r_dash2.get_json()["has_gstr3b"])
        self.assertEqual(r_dash2.get_json()["last_gstr3b"]["rtn_prd"], "092026")

    def test_qrmp_and_mixed_period_detection_filters_dropdown(self) -> None:
        q_app = build_test_app("qrmp")
        q_tc = q_app.test_client()
        login_app(q_tc)
        q_tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})
        dd = q_tc.get("/api/gst/periods").get_json()["dropdown"]["data"]
        self.assertEqual(dd["filing_pref"], "Q")
        self.assertEqual(dd["filing_pref_label"], "Quarterly (QRMP)")
        yr_2627 = next(y for y in dd["Years"] if y["year"] == "2026-27")
        yr_2526 = next(y for y in dd["Years"] if y["year"] == "2025-26")
        self.assertEqual([m["value"] for m in yr_2627["months"]], ["062026", "092026"])
        self.assertEqual([m["value"] for m in yr_2526["months"]], ["032026"])
        self.assertEqual(yr_2627["months"][0]["display_month"], "Q1 (Apr-Jun) - June")

        m_app = build_test_app("mixed")
        m_tc = m_app.test_client()
        login_app(m_tc)
        m_tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})
        m_dd = m_tc.get("/api/gst/periods").get_json()["dropdown"]["data"]
        self.assertEqual(m_dd["filing_pref"], "MIXED")
        m_2627 = next(y for y in m_dd["Years"] if y["year"] == "2026-27")
        m_2526 = next(y for y in m_dd["Years"] if y["year"] == "2025-26")
        self.assertEqual([m["value"] for m in m_2627["months"]], ["062026", "092026"])
        self.assertEqual([m["value"] for m in m_2526["months"]], ["012026", "022026", "032026"])


if __name__ == "__main__":
    unittest.main()
