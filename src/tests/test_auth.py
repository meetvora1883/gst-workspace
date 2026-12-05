"""Authentication endpoint and session lifecycle tests."""

from __future__ import annotations

import unittest

from src.tests import build_test_app, login_app


class AuthTests(unittest.TestCase):
    def test_app_auth_routes_and_protected_endpoints(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()

        # Unauthenticated requests to protected APIs return 401
        self.assertEqual(tc.get("/api/dashboard").status_code, 401)
        self.assertEqual(tc.get("/api/clients").status_code, 401)
        self.assertEqual(tc.get("/api/captcha").status_code, 401)
        self.assertEqual(tc.get("/api/gstr3b?rtn_prd=092026").status_code, 401)

        # Auth status reports unauthenticated initially
        st0 = tc.get("/api/auth/status").get_json()
        self.assertFalse(st0["app_authenticated"])
        self.assertFalse(st0["gst_authenticated"])

        # Bad app password fails
        r_bad = tc.post("/api/app-auth/login", json={"username": "Patel", "password": "wrong"})
        self.assertEqual(r_bad.status_code, 401)

        # Default admin login succeeds
        r_ok = login_app(tc)
        self.assertEqual(r_ok.status_code, 200)
        self.assertEqual(r_ok.get_json()["user"]["username"], "Patel")

        # Auth status now shows app_authenticated=True, gst_authenticated=False (Dashboard still blocked)
        st1 = tc.get("/api/auth/status").get_json()
        self.assertTrue(st1["app_authenticated"])
        self.assertFalse(st1["gst_authenticated"])
        self.assertEqual(tc.get("/api/dashboard").status_code, 401)

        # Change admin credentials and verify new login works
        r_chg = tc.post(
            "/api/app-auth/change-credentials",
            json={"current_password": "meetvora1883", "new_username": "PatelAdmin", "new_password": "newpass999"},
        )
        self.assertEqual(r_chg.status_code, 200)
        tc.post("/api/app-auth/logout")
        self.assertEqual(login_app(tc, "Patel", "meetvora1883").status_code, 401)
        self.assertEqual(login_app(tc, "PatelAdmin", "newpass999").status_code, 200)

    def test_captcha_login_and_logout(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        self.assertEqual(login_app(tc).status_code, 200)

        for route in ("/", "/login", "/gst-login", "/dashboard", "/clients", "/gstr3b", "/settings"):
            r_rt = tc.get(route)
            self.assertEqual(r_rt.status_code, 200)

        r_idx = tc.get("/")
        self.assertIn(b"GST Workspace", r_idx.data)
        self.assertIn(b"DOWNLOAD GSTR3B", r_idx.data)
        self.assertIn(b"openBulkModalBtn", r_idx.data)
        self.assertIn(b"bulkModal", r_idx.data)
        self.assertIn(b"Bulk Download GSTR-3B Tool", r_idx.data)
        self.assertIn(b"/modules/gstr3b/static/js/gstr3b.js", r_idx.data)
        self.assertEqual(r_idx.headers.get("X-Content-Type-Options"), "nosniff")

        r_cap = tc.get("/api/captcha")
        self.assertEqual(r_cap.status_code, 200)
        self.assertTrue(r_cap.data.startswith(b"\x89PNG"))

        r_login = tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "123456"})
        self.assertEqual(r_login.status_code, 200)
        self.assertTrue(r_login.get_json()["ok"])

        r_out = tc.post("/api/logout")
        self.assertEqual(r_out.status_code, 200)
        self.assertFalse(app.extensions["session_service"].logged_in)

    def test_bad_auth_cookie_import_and_access_denied(self) -> None:
        bad_app = build_test_app("bad_auth")
        bad_tc = bad_app.test_client()
        login_app(bad_tc)
        r = bad_tc.post("/api/login", json={"username": "u", "password": "p", "captcha": "000"})
        self.assertEqual(r.status_code, 401)
        self.assertTrue(r.get_json()["error"])

        ad_app = build_test_app("access_denied")
        ad_tc = ad_app.test_client()
        login_app(ad_tc)
        r_ck = ad_tc.post("/api/set-cookies", json={"cookie": "AuthToken=xyz; JSESSIONID=123"})
        self.assertEqual(r_ck.status_code, 401)
        self.assertIn("Access Denied", r_ck.get_json()["error"])

        r_bad_ck = ad_tc.post("/api/set-cookies", json={"cookie": "bad\r\ncookie=1"})
        self.assertEqual(r_bad_ck.status_code, 400)


if __name__ == "__main__":
    unittest.main()
