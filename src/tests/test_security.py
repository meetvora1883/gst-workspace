"""Security unit tests: PBKDF2 password hashing, Fernet encryption, and session expiry."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from src.backend.db.database import Database
from src.backend.security.encryption import CredentialCipher
from src.backend.security.password import hash_password, verify_password
from src.backend.services.app_auth_service import AppAuthService


class SecurityTests(unittest.TestCase):
    def test_salted_password_hash_and_verification(self) -> None:
        h1 = hash_password("meetvora1883")
        h2 = hash_password("meetvora1883")
        self.assertNotEqual(h1, h2)
        self.assertTrue(verify_password("meetvora1883", h1))
        self.assertFalse(verify_password("wrong", h1))

    def test_fernet_encryption_at_rest_and_external_key(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            key_path = Path(tmp) / "master.key"
            cipher = CredentialCipher(key_path)
            self.assertTrue(key_path.is_file())
            ct = cipher.encrypt("MyGstSecret@123")
            self.assertNotIn("MyGstSecret@123", ct)
            self.assertEqual(cipher.decrypt(ct), "MyGstSecret@123")

    def test_app_session_expiry(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db = Database(Path(tmp) / "test.db")
            db.initialize("Patel", "meetvora1883")
            svc = AppAuthService(db, session_ttl_minutes=60)
            res = svc.login("Patel", "meetvora1883")
            self.assertTrue(res["ok"])
            tok = res["token"]
            self.assertIsNotNone(svc.validate_session(tok))
            # Force session expiration in DB
            with db.transaction() as conn:
                conn.execute("UPDATE app_sessions SET expires_at = '2020-01-01T00:00:00Z' WHERE token = ?", (tok,))
            self.assertIsNone(svc.validate_session(tok))


if __name__ == "__main__":
    unittest.main()
