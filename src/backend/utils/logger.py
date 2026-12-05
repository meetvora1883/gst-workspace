"""Application logging with credential/cookie redaction."""

from __future__ import annotations

import logging
import re
from logging.handlers import RotatingFileHandler

from src.config import LOGS_DIR, ensure_resource_dirs

_REDACT_PATTERNS = [
    re.compile(r'("password"\s*:\s*)"[^"]*"', re.IGNORECASE),
    re.compile(r'("captcha"\s*:\s*)"[^"]*"', re.IGNORECASE),
    re.compile(r'("cookie"\s*:\s*)"[^"]*"', re.IGNORECASE),
    re.compile(r'(AuthToken=)[^;\s]+', re.IGNORECASE),
]


class RedactingFilter(logging.Filter):
    """Scrub sensitive credential or cookie fragments from log messages."""

    def filter(self, record: logging.LogRecord) -> bool:
        msg = record.getMessage()
        for pat in _REDACT_PATTERNS:
            msg = pat.sub(r"\1[REDACTED]", msg)
        record.msg = msg
        record.args = ()
        return True


def get_logger(name: str = "gst_workspace", level: str = "INFO") -> logging.Logger:
    ensure_resource_dirs()
    logger = logging.getLogger(name)
    if logger.handlers:
        return logger

    logger.setLevel(getattr(logging, level.upper(), logging.INFO))
    fmt = logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    redactor = RedactingFilter()

    stream_handler = logging.StreamHandler()
    stream_handler.setFormatter(fmt)
    stream_handler.addFilter(redactor)
    logger.addHandler(stream_handler)

    file_handler = RotatingFileHandler(
        LOGS_DIR / "gst_workspace.log",
        maxBytes=2 * 1024 * 1024,
        backupCount=3,
        encoding="utf-8",
    )
    file_handler.setFormatter(fmt)
    file_handler.addFilter(redactor)
    logger.addHandler(file_handler)

    logger.propagate = False
    return logger
