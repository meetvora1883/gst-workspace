"""Structured API response helpers."""

from __future__ import annotations

from typing import Any


def ok_payload(data: dict[str, Any] | None = None, **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"ok": True}
    if data:
        payload.update(data)
    payload.update(extra)
    return payload


def error_payload(message: str, code: str = "ERROR", **extra: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {"ok": False, "error": message, "code": code}
    payload.update(extra)
    return payload
