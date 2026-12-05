"""Client Management, serial numbering, one-click GST login, and backup/restore tests."""

from __future__ import annotations

import json
import unittest

from src.tests import build_test_app, login_app


class ClientTests(unittest.TestCase):
    def test_client_crud_serial_numbers_and_one_click_login(self) -> None:
        app = build_test_app("ok")
        tc = app.test_client()
        login_app(tc)

        # Add client WITHOUT GSTIN (auto-loads after GST login!)
        r1 = tc.post(
            "/api/clients",
            json={
                "gst_username": "patel_gst",
                "gst_password": "secret_gst_password_1",
            },
        )
        self.assertEqual(r1.status_code, 201)
        c1 = r1.get_json()["client"]
        self.assertEqual(c1["sr_no"], 1)
        self.assertEqual(c1["gstin"], "")
        self.assertNotIn("secret_gst_password_1", json.dumps(c1))

        r2 = tc.post(
            "/api/clients",
            json={
                "client_name": "Biocoal Industries",
                "gst_trade_name": "Shree Biocoal",
                "gstin": "24CCBPJ8529G1ZN",
                "gst_username": "biocoal_gst",
                "gst_password": "secret_gst_password_2",
            },
        )
        self.assertEqual(r2.status_code, 201)
        c2 = r2.get_json()["client"]
        self.assertEqual(c2["sr_no"], 2)

        # Delete client 1 and add client 3 -> Sr. No. must be 3 (no duplicate/reuse)
        self.assertEqual(tc.delete(f"/api/clients/{c1['id']}").status_code, 200)
        r3 = tc.post(
            "/api/clients",
            json={
                "client_name": "Third Client",
                "gst_trade_name": "Third Trade",
                "gstin": "24BMQPJ3384K1ZK",
                "gst_username": "third_gst",
                "gst_password": "secret_gst_password_3",
            },
        )
        self.assertEqual(r3.status_code, 201)
        c3 = r3.get_json()["client"]
        self.assertEqual(c3["sr_no"], 3)

        # Edit client 2 without changing password -> preserves encrypted password
        r_ed = tc.put(
            f"/api/clients/{c2['id']}",
            json={
                "client_name": "Biocoal Updated",
                "gst_trade_name": "Shree Biocoal",
                "gstin": "24CCBPJ8529G1ZN",
                "gst_username": "biocoal_gst",
                "gst_password": "",
                "status": "Active",
            },
        )
        self.assertEqual(r_ed.status_code, 200)
        creds = app.extensions["client_service"].get_decrypted_credentials(c2["id"])
        self.assertEqual(creds["password"], "secret_gst_password_2")

        # Search by name/GSTIN
        r_search = tc.get("/api/clients?q=Biocoal")
        self.assertEqual(len(r_search.get_json()["clients"]), 1)

        # Select client 2 and perform one-click CAPTCHA login (auto-syncs GSTIN & Trade Name)
        r_sel = tc.post(f"/api/clients/{c2['id']}/select")
        self.assertEqual(r_sel.status_code, 200)
        r_cap = tc.get("/api/captcha")
        self.assertEqual(r_cap.status_code, 200)
        r_login = tc.post("/api/login", json={"client_id": c2["id"], "captcha": "123456"})
        self.assertEqual(r_login.status_code, 200)
        self.assertEqual(r_login.get_json()["active_client"]["id"], c2["id"])
        self.assertEqual(r_login.get_json()["active_client"]["gstin"], "24AATFH7426G1Z4")

        # Switching to client 3 clears previous GST session
        r_sel3 = tc.post(f"/api/clients/{c3['id']}/select")
        self.assertEqual(r_sel3.status_code, 200)
        self.assertFalse(app.extensions["session_service"].logged_in)

        # Backup & restore
        r_bak = tc.post("/api/clients/backup")
        self.assertEqual(r_bak.status_code, 200)
        bak_name = r_bak.get_json()["filename"]
        r_rst = tc.post("/api/clients/restore", json={"filename": bak_name})
        self.assertEqual(r_rst.status_code, 200)


if __name__ == "__main__":
    unittest.main()
