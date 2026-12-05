"""Symmetric authenticated encryption (Fernet) for GST credentials at rest."""

from __future__ import annotations

import os
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken


class CredentialCipher:
    """Encrypts and decrypts GST credentials using a key stored outside the database."""

    def __init__(self, key_path: Path, env_key: str = "") -> None:
        self.key_path = Path(key_path)
        if env_key:
            key_bytes = env_key.encode("utf-8")
        else:
            key_bytes = self._load_or_create_key(self.key_path)
        self._fernet = Fernet(key_bytes)

    @staticmethod
    def _load_or_create_key(key_path: Path) -> bytes:
        key_path.parent.mkdir(parents=True, exist_ok=True)
        if key_path.is_file():
            raw = key_path.read_bytes().strip()
            if raw:
                return raw
        key = Fernet.generate_key()
        key_path.write_bytes(key)
        try:
            os.chmod(key_path, 0o600)
        except OSError:
            pass
        return key

    def encrypt(self, plaintext: str) -> str:
        if not plaintext:
            raise ValueError("Credential plaintext must not be empty.")
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, ciphertext: str) -> str:
        if not ciphertext:
            raise ValueError("Encrypted credential is missing.")
        try:
            return self._fernet.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise ValueError("Could not decrypt stored GST credential (invalid encryption key).") from exc
