"""GST Client record model (never exposes encrypted or plaintext GST passwords)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


def mask_username(username: str) -> str:
    """Return a partially masked GST username for UI/header display."""
    raw = (username or "").strip()
    if len(raw) <= 3:
        return "*" * len(raw)
    return raw[:2] + ("*" * (len(raw) - 3)) + raw[-1]


@dataclass(frozen=True)
class ClientRecord:
    id: int
    sr_no: int
    client_name: str
    gst_trade_name: str
    gstin: str
    gst_username: str
    status: str = "Active"
    created_at: str = ""
    updated_at: str = ""

    @classmethod
    def from_row(cls, row: Any) -> "ClientRecord":
        return cls(
            id=int(row["id"]),
            sr_no=int(row["sr_no"]),
            client_name=str(row["client_name"]),
            gst_trade_name=str(row["gst_trade_name"] or ""),
            gstin=str(row["gstin"]),
            gst_username=str(row["gst_username"]),
            status=str(row["status"] or "Active"),
            created_at=str(row["created_at"] or ""),
            updated_at=str(row["updated_at"] or ""),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "sr_no": self.sr_no,
            "client_name": self.client_name,
            "gst_trade_name": self.gst_trade_name,
            "gstin": self.gstin,
            "gst_username": self.gst_username,
            "gst_username_masked": mask_username(self.gst_username),
            "status": self.status,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }
