"""Shared test doubles for mocked GST Workspace tests."""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any

from src.backend.services.gst_client import GSTClient
from src.config import AppConfig
from src.main import create_app


class FakeResponse:
    def __init__(
        self,
        status_code: int = 200,
        json_data: Any = None,
        text: str = "",
        content: bytes = b"",
        headers: dict[str, str] | None = None,
    ) -> None:
        self.status_code = status_code
        self._json_data = json_data
        self.headers = headers or {"Content-Type": "application/json"}
        if json_data is not None and not text:
            self.text = json.dumps(json_data)
            self.content = self.text.encode("utf-8")
        else:
            self.text = text
            self.content = content or text.encode("utf-8")

    @property
    def ok(self) -> bool:
        return 200 <= self.status_code < 400

    def json(self) -> Any:
        if self._json_data is not None:
            return self._json_data
        return json.loads(self.text)


class FakeCookies(dict):
    def set(self, name: str, value: str, **_kwargs: Any) -> None:
        self[name] = value


class FakeSession:
    def __init__(self, router: Any) -> None:
        self.headers: dict[str, str] = {}
        self.cookies = FakeCookies()
        self.router = router
        self.closed = False

    def get(self, url: str, **_kwargs: Any) -> FakeResponse:
        return self.router("GET", url, None, self)

    def post(self, url: str, json: Any = None, **_kwargs: Any) -> FakeResponse:
        return self.router("POST", url, json, self)

    def close(self) -> None:
        self.closed = True


def make_mock_router(scenario: str = "ok"):
    def router(_method: str, url: str, _payload: Any, sess: FakeSession) -> FakeResponse:
        if "/services/login" in url:
            sess.cookies["JSESSIONID"] = "sess123"
            return FakeResponse(200, text="<html>login</html>", headers={"Content-Type": "text/html"})
        if "/services/captcha" in url:
            return FakeResponse(200, content=b"\x89PNG\r\n\x1a\nFAKEPNG", headers={"Content-Type": "image/png"})
        if "/services/authenticate" in url:
            if scenario == "bad_auth":
                return FakeResponse(200, {"errorCode": "AUTH_ERR", "message": "Invalid Captcha"})
            sess.cookies["AuthToken"] = "tok_abc"
            return FakeResponse(200, {"url": None, "message": "auth", "successCode": None})
        if "/services/auth/" in url or "/returns/auth/dashboard" in url:
            return FakeResponse(200, text="<html>ok</html>", headers={"Content-Type": "text/html"})
        if "/services/api/ustatus" in url:
            if scenario == "access_denied":
                return FakeResponse(200, text="<html><title>Access Denied</title></html>", headers={"Content-Type": "text/html"})
            return FakeResponse(200, {"gstin": "24AATFH7426G1Z4", "bname": "HARENPLY <script>alert(1)</script>", "Llogin": "27/11/2026"})
        if "/returns/auth/api/filingsnapshot" in url:
            return FakeResponse(200, {"status": 1, "data": {"formNames": [{"formName": "GSTR-3B", "retPrds": []}]}})
        if "/returns/auth/api/dropdown" in url:
            if scenario in {"qrmp", "mixed"}:
                years = [
                    {
                        "year": "2026-27",
                        "months": [
                            {"month": "April", "value": "042026"},
                            {"month": "May", "value": "052026"},
                            {"month": "June", "value": "062026"},
                            {"month": "July", "value": "072026"},
                            {"month": "August", "value": "082026"},
                            {"month": "September", "value": "092026"},
                            {"month": "October", "value": "102026"},
                            {"month": "November", "value": "112026"},
                        ],
                    },
                    {
                        "year": "2025-26",
                        "months": [
                            {"month": "January", "value": "012026"},
                            {"month": "February", "value": "022026"},
                            {"month": "March", "value": "032026"},
                        ],
                    },
                ]
                return FakeResponse(200, {"status": 1, "data": {"Years": years}})
            return FakeResponse(200, {"status": 1, "data": {"Years": [{"year": "2026-27", "months": [{"month": "September", "value": "092026"}]}]}})
        if "/returns/auth/api/rolestatus" in url:
            prd = url.split("rtn_prd=")[-1][:6] if "rtn_prd=" in url else "092026"
            mm = prd[:2]
            if scenario == "qrmp" or (scenario == "mixed" and prd.endswith("2026") and mm >= "04"):
                is_q_end = mm in {"03", "06", "09", "12"}
                return FakeResponse(
                    200,
                    {
                        "status": 1,
                        "data": {
                            "userType": "NT",
                            "userPref": "Q",
                            "user": [
                                {
                                    "returns": [
                                        {
                                            "return_ty": "GSTR3B",
                                            "status": "FIL" if is_q_end else "NF",
                                            "tileDisable": not is_q_end,
                                        }
                                    ]
                                }
                            ],
                        },
                    },
                )
            if scenario == "mixed":
                return FakeResponse(200, {"status": 1, "data": {"userType": "NT", "userPref": "M", "user": [{"returns": [{"return_ty": "GSTR3B", "status": "FIL", "tileDisable": False}]}]}})
            return FakeResponse(200, {"status": 1, "data": {"user": [{"returns": [{"return_ty": "GSTR3B", "status": "FIL"}]}]}})
        if "/returns/auth/api/formdetails" in url:
            if scenario == "gstr3b_error":
                return FakeResponse(500, text="Internal Error", headers={"Content-Type": "text/plain"})
            return FakeResponse(200, {"status": 1, "data": {"gstin": "24AATFH7426G1Z4", "fy": "2026-27", "fm": "September", "fp": "092026", "status": "FIL", "arn": "AC2409263283712", "fil_dt": "20-10-2026"}})
        if "/returns/auth/api/gstr3b/sysint" in url:
            return FakeResponse(200, {"status": 0, "error": {"message": "Not generated"}})
        if "/returns/auth/api/gstr3b/getgenpdf" in url:
            return FakeResponse(200, {
                "status": 1,
                "data": {
                    "r3b": {
                        "gstin": "24AATFH7426G1Z4",
                        "ret_period": "092026",
                        "sup_details": {"osup_det": {"txval": 1178012.35, "iamt": 0.0, "camt": 106021.1, "samt": 106021.1, "csamt": 0.0}},
                        "itc_elg": {"itc_avl": [{"ty": "OTH", "iamt": 368137.73, "camt": 63925.48, "samt": 63925.48, "csamt": 0.0}], "itc_net": {"iamt": 368137.73, "camt": 63925.48, "samt": 63925.48, "csamt": 0.0}},
                    },
                    "trdnm": "HARENPLY <img src=x onerror=alert(1)>",
                    "lglnm": "HARENPLY GUJARAT",
                    "arn": "AC2409263283712",
                    "arnDt": "20-10-2026",
                    "authSig": "CHETANBHAI RAVANI",
                    "desig": "PARTNER",
                },
            })
        if "/returns/auth/api/gstr3b/taxpayble" in url:
            return FakeResponse(200, {"status": 1, "data": {"returnsDbCdredList": {"tax_pay": [{"trancd": 30002, "igst": {"tx": 0.0}, "cgst": {"tx": 106021.0}, "sgst": {"tx": 106021.0}, "cess": {"tx": 0.0}}], "tax_paid": {"pd_by_cash": [], "pd_by_itc": []}}}})
        if "/gstr2b/auth/gstr2b/summary" in url:
            return FakeResponse(200, text="<html>gstr2b</html>", headers={"Content-Type": "text/html"})
        if "/gstr2b/auth/api/gstr2b/getuserdtls" in url:
            return FakeResponse(200, {"status": 1, "data": {"gstin": "24AATFH7426G1Z4", "fy": "2026-27", "rtnprd": "102026", "lgnm": "HARENPLY GUJARAT", "trdnm": "HARENPLY"}})
        if "/gstr2b/auth/api/gstr2b/getdata" in url:
            return FakeResponse(200, {
                "data": {
                    "gstin": "24AATFH7426G1Z4",
                    "rtnprd": "102026",
                    "gendt": "14-11-2026",
                    "version": "1.0",
                    "itcsumm": {
                        "itcavl": {
                            "nonrevsup": {"txval": 17115.0, "igst": 0.0, "cgst": 1296.6, "sgst": 1296.6, "cess": 0.0},
                            "revsup": {"txval": 0.0, "igst": 0.0, "cgst": 0.0, "sgst": 0.0, "cess": 0.0},
                            "othersup": {"txval": 2800.92, "igst": 504.17, "cgst": 0.0, "sgst": 0.0, "cess": 0.0},
                        }
                    },
                    "cpsumm": {
                        "b2b": [{"ctin": "24AJKPD5686N1ZO", "trdnm": "Krishna Enterprise", "ttldocs": 1, "txval": 17115.0, "igst": 0.0, "cgst": 1296.6, "sgst": 1296.6, "cess": 0.0, "supprd": "102026", "supfildt": "11-11-2026"}],
                    },
                    "docdata": {
                        "b2b": [{
                            "ctin": "24AJKPD5686N1ZO",
                            "trdnm": "Krishna Enterprise",
                            "supprd": "102026",
                            "supfildt": "11-11-2026",
                            "inv": [{"inum": "958/2026-27", "dt": "15-10-2026", "typ": "R", "val": 19708.0, "txval": 17115.0, "igst": 0.0, "cgst": 1296.6, "sgst": 1296.6, "cess": 0.0, "pos": "24", "rev": "N", "itcavl": "Y", "srctyp": "E-Invoice"}],
                        }],
                        "cdnr": [{
                            "ctin": "27AAGCV1177J1Z0",
                            "trdnm": "Valor Innovations",
                            "supprd": "102026",
                            "supfildt": "11-11-2026",
                            "nt": [{"ntnum": "CN/26-27/327", "dt": "14-10-2026", "typ": "C", "val": 3305.09, "txval": 2800.92, "igst": 504.17, "cgst": 0.0, "sgst": 0.0, "cess": 0.0, "pos": "24", "rev": "N", "itcavl": "Y"}],
                        }],
                    },
                }
            })
        if "/gstr2b/auth/api/gstr2b/getinvrate" in url:
            return FakeResponse(200, [
                {"rt": 18, "txval": 13365, "igst": 0, "cgst": 1202.85, "sgst": 1202.85, "cess": 0},
                {"rt": 5, "txval": 3750, "igst": 0, "cgst": 93.75, "sgst": 93.75, "cess": 0},
            ])
        if "/returns/auth/api/gstr1/totalsummarycount" in url:
            if "sec_name=B2B" in url:
                return FakeResponse(200, {
                    "status": 1,
                    "data": {
                        "gstin": "24AATFH7426G1Z4",
                        "ret_period": "102026",
                        "sec_count": [{
                            "sec_name": "B2B",
                            "cpty_cnts": [{"ctin": "24ABCFP0938R1ZT", "err_cnt": 0, "proc_cnt": 1, "pen_cnt": 0, "trade_name": "PMP POLARIS INFRA LLP", "txp_typ": "NT"}],
                        }],
                    },
                })
            return FakeResponse(200, {
                "status": 1,
                "data": {
                    "gstin": "24AATFH7426G1Z4",
                    "ret_period": "102026",
                    "sec_count": [
                        {"sec_name": "B2B", "err_cnt": 0, "pen_cnt": 0, "proc_cnt": 1},
                        {"sec_name": "B2CS", "err_cnt": 0, "pen_cnt": 0, "proc_cnt": 0},
                    ],
                },
            })
        if "/returns/auth/api/gstr1/summary" in url:
            return FakeResponse(200, {
                "status": 1,
                "data": {
                    "sec_sum": [
                        {"sec_nm": "B2B", "ttl_rec": 1, "ttl_val": 2244803.0, "ttl_tax": 1902375.0, "ttl_igst": 0.0, "ttl_cgst": 171213.75, "ttl_sgst": 171213.75, "ttl_cess": 0.0},
                    ]
                },
            })
        if "/returns/auth/api/gstr1/userdetails" in url:
            return FakeResponse(200, {"status": 1, "data": {"regName": "AMBIKA PLY ZONE", "userType": "NT", "apprv_dt": "25/11/2025"}})
        if "/returns/auth/api/gstr1/invoice/check" in url:
            return FakeResponse(200, {"status": 1, "data": "1"})
        if "/returns/auth/api/gstr1/invoice/add" in url or "/returns/auth/api/gstr1/invoice/edit" in url:
            return FakeResponse(200, {"status": 1, "data": {"reference_id": "569fbe6f1f034bea996b15dd720fd674", "trans_id": "faf2525ef9fa45c1b1cfbc80aa5da352"}})
        if "/returns/auth/api/gstr1/invoice/delete" in url:
            return FakeResponse(200, {"status": 1, "data": {"deleted": True}})
        if "/master/hsnsac/" in url:
            return FakeResponse(200, {"data": [{"c": "44123190", "n": "OTHER"}]})
        if "/returns/auth/api/gstr1/invoice" in url:
            if "inum=" in url:
                return FakeResponse(200, {
                    "status": 1,
                    "data": {
                        "b2b": [{
                            "ctin": "24ABCFP0938R1ZT",
                            "inv": [{"inum": "TI/72", "itms": [{"num": 1801, "itm_det": {"rt": 18.0, "txval": 1902375.0, "camt": 171213.75, "samt": 171213.75, "csamt": 0.0}}]}],
                        }]
                    },
                })
            return FakeResponse(200, {
                "status": 1,
                "data": {
                    "processedInvoice": [{
                        "inum": "TI/72",
                        "idt": "16-10-2026",
                        "val": 2244803.0,
                        "invtxval": 1902375.0,
                        "inviamt": 0.0,
                        "invcamt": 171213.75,
                        "invsamt": 171213.75,
                        "invcsamt": 0.0,
                        "ctin": "24ABCFP0938R1ZT",
                        "flag": "U",
                    }]
                },
            })
        if "/returns2/auth/api/gstr7/summary" in url:
            return FakeResponse(200, {
                "status": 1,
                "data": {
                    "gstin": "24RKTM03051G1DO",
                    "fp": "112026",
                    "tds": {"ttl_igst": 0.0, "ttl_cgst": 1000.0, "ttl_sgst": 1000.0, "ttl_amtDed": 100000.0, "no_rec": 1, "no_gstin": 1},
                    "tdsa": {"ttl_igst": 0.0, "ttl_cgst": 0.0, "ttl_sgst": 0.0, "ttl_amtDed": 0.0, "no_rec": 0, "no_gstin": 0},
                    "tax_pay": [{"igst": {"tx": 0.0, "intr": 0.0, "fee": 0.0}, "cgst": {"tx": 1000.0, "intr": 0.0, "fee": 0.0}, "sgst": {"tx": 1000.0, "intr": 0.0, "fee": 0.0}, "cess": {"tx": 0.0, "intr": 0.0, "fee": 0.0}}],
                    "tax_paid": {"pd_by_cash": [{"debit_id": "DC2412260007090", "igst": {"tx": 0.0, "intr": 0.0, "fee": 0.0}, "cgst": {"tx": 1000.0, "intr": 0.0, "fee": 0.0}, "sgst": {"tx": 1000.0, "intr": 0.0, "fee": 0.0}, "cess": {"tx": 0.0, "intr": 0.0, "fee": 0.0}}]},
                },
            })
        if "/returns2/auth/api/gstr7/totalsummarycount" in url:
            return FakeResponse(200, {
                "status": 1,
                "data": {
                    "24AADFJ6816G2ZH": {"proc_cnt": 1, "err_cnt": 0, "pen_cnt": 0}
                },
            })
        if "/returns2/auth/api/gstr7/tds/save" in url:
            return FakeResponse(200, {"status": 1, "data": {"reference_id": "GSTR7-SAVE-OK"}})
        if "/returns2/auth/api/gstr7/tds" in url:
            return FakeResponse(200, {
                "status": 1,
                "data": {
                    "tds": [{
                        "gstin_ded": "24AADFJ6816G2ZH",
                        "tradeName": "J K SECURITIES & CONSULTANCY",
                        "inv": [{
                            "inum": "2026-27/1141",
                            "idt": "06-11-2026",
                            "ival": 40453.0,
                            "amt_ded": 34282.0,
                            "iamt": 0.0,
                            "camt": 343.0,
                            "samt": 343.0,
                            "flag": "N",
                        }],
                    }]
                },
            })
        if "/returns2/auth/api/gstr7/getuserdetail" in url:
            return FakeResponse(200, {
                "status": 1,
                "data": {"map": {"legalName": "J K SECURITIES & CONSULTANCY", "tradeName": "J K SECURITIES & CONSULTANCY", "stateCode": "24", "gstin": "24AADFJ6816G2ZH", "regtype": "NT"}},
            })
        if "/services/logout" in url:
            return FakeResponse(200, text="ok")
        return FakeResponse(404, text="not found")
    return router


def build_test_app(scenario: str = "ok", max_body_bytes: int = 1024 * 1024):
    tmp_dir = Path(tempfile.mkdtemp(prefix="gst_ws_test_"))
    cfg = AppConfig(
        max_body_bytes=max_body_bytes,
        auto_open_browser=False,
        db_path=tmp_dir / "test.db",
        master_key_path=tmp_dir / "master.key",
    )
    client = GSTClient(cfg, session_factory=lambda: FakeSession(make_mock_router(scenario)))
    app = create_app(cfg, gst_client=client)
    app.testing = True
    app.extensions["_test_tmp_dir"] = tmp_dir
    return app


def login_app(tc, username: str = "Patel", password: str = "meetvora1883"):
    return tc.post("/api/app-auth/login", json={"username": username, "password": password})
