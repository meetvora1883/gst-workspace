"""Validators, formatters, and security sanitization unit tests."""

from __future__ import annotations

import unittest

from src.backend.utils.formatters import fmt_inr, period_labels
from src.backend.utils.security import sanitize_filename_part
from src.backend.utils.validators import (
    expand_period_range,
    filter_periods_for_filing_pref,
    quarter_for_period,
    validate_cookie_header,
    validate_gstin,
    validate_rtn_prd,
)


class ValidatorTests(unittest.TestCase):
    def test_validate_rtn_prd(self) -> None:
        self.assertEqual(validate_rtn_prd("092026"), "092026")
        for bad in ("", "002026", "132026", "92026", "abc123"):
            with self.assertRaises(ValueError):
                validate_rtn_prd(bad)

    def test_validate_gstin_and_cookie(self) -> None:
        self.assertEqual(validate_gstin("24aatfh7426g1z4"), "24AATFH7426G1Z4")
        with self.assertRaises(ValueError):
            validate_gstin("SHORT")
        pairs = validate_cookie_header("AuthToken=abc; JSESSIONID=xyz")
        self.assertEqual(len(pairs), 2)
        with self.assertRaises(ValueError):
            validate_cookie_header("AuthToken=abc\r\nEvil=1")

    def test_sanitize_filename_and_formatters(self) -> None:
        self.assertEqual(sanitize_filename_part("../../evil\r\n.pdf"), "evil_pdf")
        self.assertEqual(sanitize_filename_part("", "FALLBACK"), "FALLBACK")
        self.assertEqual(fmt_inr(1178012.35), "11,78,012.35")
        self.assertEqual(fmt_inr(None), "N/A")
        self.assertEqual(period_labels("092026"), ("2026-27", "September"))
        self.assertEqual(expand_period_range("112025", "022026"), ["112025", "122025", "012026", "022026"])
        self.assertEqual(quarter_for_period("042026"), ("2026-27:Q1", "Q1", "Apr-Jun", "062026"))
        self.assertEqual(quarter_for_period("022026"), ("2025-26:Q4", "Q4", "Jan-Mar", "032026"))
        filtered = filter_periods_for_filing_pref(
            ["072019", "082019", "092019", "012026", "022026", "032026", "042026", "052026", "062026"],
            {"2019-20:Q2": "Q", "2025-26:Q4": "M", "2026-27:Q1": "Q"},
        )
        self.assertEqual(filtered, ["072019", "082019", "092019", "012026", "022026", "032026", "062026"])
        with self.assertRaises(ValueError):
            expand_period_range("052026", "042026")


if __name__ == "__main__":
    unittest.main()
