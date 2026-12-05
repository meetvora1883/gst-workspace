"""Salted PBKDF2-HMAC-SHA256 password hashing for local application admin accounts."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os

_ITERATIONS = 310_000


def hash_password(password: str) -> str:
    """Return salted PBKDF2-SHA256 hash formatted as pbkdf2_sha256$<iters>$<salt_b64>$<hash_b64>."""
    if not password or len(password) < 4:
        raise ValueError("Password must be at least 4 characters.")
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _ITERATIONS)
    return (
        f"pbkdf2_sha256${_ITERATIONS}$"
        f"{base64.urlsafe_b64encode(salt).decode('ascii')}$"
        f"{base64.urlsafe_b64encode(dk).decode('ascii')}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Constant-time verification against a stored PBKDF2-SHA256 hash."""
    if not password or not stored_hash:
        return False
    try:
        algo, iter_str, salt_b64, dk_b64 = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iter_str)
        salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
        expected = base64.urlsafe_b64decode(dk_b64.encode("ascii"))
    except Exception:
        return False
    candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
    return hmac.compare_digest(candidate, expected)
