"""GST taxpayer profile and filing snapshot models."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any


@dataclass(frozen=True)
class TaxpayerProfile:
    gstin: str
    business_name: str
    last_login: str
    state_code: str
    reg_type: str
    user_type: str

    @classmethod
    def from_ustatus(cls, ustatus: dict[str, Any] | None) -> "TaxpayerProfile":
        u = ustatus or {}
        return cls(
            gstin=str(u.get("gstin") or "N/A"),
            business_name=str(u.get("bname") or "N/A"),
            last_login=str(u.get("Llogin") or "N/A"),
            state_code=str(u.get("stcd") or "N/A"),
            reg_type=str(u.get("regType") or "N/A"),
            user_type=str(u.get("utype") or "N/A"),
        )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
