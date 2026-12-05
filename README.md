<div align="center">

![GST Workspace Banner](docs/gst-workspace-banner.jpg)

# 🧾 GST Workspace
### **Unified Local Portal Client, Multi-Client Vault & Return Analyzer (`GSTR-1` • `GSTR-2B` • `GSTR-3B` • `GSTR-7`)**

[![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![Flask](https://img.shields.io/badge/Flask-3.0%2B-000000?style=for-the-badge&logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![GSTR-1](https://img.shields.io/badge/GSTR--1-Monthly%20%7C%20QRMP%20IFF-10B981?style=for-the-badge)](#2--gstr-1-workspace-outward-supplies)
[![GSTR-2B](https://img.shields.io/badge/GSTR--2B-ITC%20%26%20Rate%20Breakup-38BDF8?style=for-the-badge)](#3--gstr-2b-workspace-auto-drafted-itc)
[![GSTR-3B](https://img.shields.io/badge/GSTR--3B-Official%20PDFMake-6366F1?style=for-the-badge)](#4--gstr-3b-workspace-summary--pdf)
[![GSTR-7](https://img.shields.io/badge/GSTR--7-TDS%20Vouchers%20%26%20Save-F59E0B?style=for-the-badge)](#5--gstr-7-workspace-tds-return--live-voucher-entry)
[![Security](https://img.shields.io/badge/Vault-Fernet%20AES%20%2B%20PBKDF2-EF4444?style=for-the-badge)](#%EF%B8%8F-security--architecture)

*A fast, dark/light-themed, zero-flicker local GST Portal workspace built for Chartered Accountants, Tax Practitioners, and Businesses — manage multiple GSTINs, inspect returns in full-screen reading mode, add/edit/delete GSTR-7 TDS vouchers, and bulk-export official PDFs, Excel workbooks, and JSON.*

</div>

---

## ✨ Why GST Workspace?

| ⚡ Fast Startup | 🔐 Encrypted Multi-Client Vault | 📊 Portal-Accurate Data & Exports | 🎯 Smart Taxpayer Bifurcation |
| :--- | :--- | :--- | :--- |
| Starts in **~4 seconds** with lazy-loaded heavy dependencies & instant console output. | Stores client credentials encrypted with **Fernet (AES-128-CBC + HMAC-SHA256)** and master key outside the DB. | Generates official **`pdfmake` PDFs**, multi-sheet **`.xlsx` workbooks**, and raw **`.json`** archives. | Automatically detects **Regular Monthly**, **QRMP (Quarterly / IFF)**, **Composition**, and **Tax Deductor (`TD`)**. |

---

## 🚀 Core Workspaces & Capabilities

### 1. 👥 Client Management & One-Click GST Portal Login
- **Encrypted Client Vault**: Save unlimited GSTINs with serial numbers, trade/legal names, and encrypted portal credentials.
- **One-Click CAPTCHA Sign-In & Chrome Cookie Import**: Retrieve saved credentials in one click, solve CAPTCHA with lazy-loaded skeleton preview, or import active GST session cookies.
- **Automatic Company Isolation**: Logging out or switching clients automatically clears cached return bundles (`GSTR-1`, `GSTR-2B`, `GSTR-3B`, `GSTR-7`) so stale data from a previous company is never shown.
- **Database & Key Backups**: Create and restore encrypted workspace backups directly from **Settings**.

---

### 2. 📤 GSTR-1 Workspace (Outward Supplies)
- **Automatic Regime & Frequency Bifurcation**:
  - **Regular Monthly (`M`)**: Monthly return periods (`April`, `May`, `June`...).
  - **Regular Quarterly / QRMP (`Q`)**: Distinguishes **`[IFF - Q1..Q4]`** months from **`[Quarterly]`** quarter-end months.
  - **Composition (`CMP-08`)**: Detects composition scheme taxpayers automatically.
- **Summary & All Tables**:
  - Section-wise Summary (`B2B`, `B2BA`, `CDNR`, `CDNRA`, `B2CL`, `B2CS`, `EXP`, `HSN`, `DOC`, `NIL`, `AT`, `TXPD`, `ECOM`).
  - **Counterparty-wise** & **Document-wise** sub-tabs with **Full-Screen Reading Mode**, sticky headers, non-zero value highlighting, live search, and clickable counterparty GSTIN drill-down (closing the chip returns straight back to Counterparty-wise).
  - **Item-Level Tax Rate Breakup**: Click any B2B/CDNR invoice number (`▾`) to fetch rate-wise taxable value and IGST/CGST/SGST/Cess breakup live from GST Portal.
- **Exports**: Summary PDF, Multi-sheet Details Excel (`GSTR1_Summary`, `Counterparty_Summary`, `Documents`), JSON, and concurrent **Bulk Download Range**.

---

### 3. 📥 GSTR-2B Workspace (Auto-Drafted ITC)
- **QRMP vs Monthly Period Filtering**: Automatically shows **Quarterly (`Q1`–`Q4`)** periods for QRMP quarters and **Monthly** periods for Monthly filers.
- **4-Part ITC Summary**: `ITC Available`, `ITC Not Available`, `ITC Reversal`, and `ITC Rejected` tables mapped to GSTR-3B tables.
- **Full-Screen Supplier & Invoice Explorer**: Drill down from Supplier-wise summary to Document details, expand invoice-level tax rates (`/api/gstr2b/inv-rate`), and export official **`pdfmake` Summary PDF**, **Excel (`.xlsx`)**, **JSON**, or **Bulk Range**.

---

### 4. 📄 GSTR-3B Workspace (Summary & Official PDF)
- **Official `pdfmake` GSTR-3B PDF**: Generates clean, portal-faithful GSTR-3B PDFs with `Filed` watermark verification, Net Tax Payable, and Liability Breakup.
- **QRMP M1/M2 Auto-Skip**: Automatically filters out non-filing QRMP M1/M2 months in dropdowns and bulk range downloads.
- **Exports**: Single-period PDF, JSON, and **Bulk Download Tool** with presets (`Current FY`, `Previous FY`, `Last 3 Months`, `Last 6 Months`).

---

### 5. 🏛️ GSTR-7 Workspace (TDS Return & Live Voucher Entry)
> **Smart Sidebar Visibility**: Automatically **shown only** when logged into a **Tax Deductor (`TD`)** account and hidden for Normal/Composition (`TP`) taxpayers (and vice versa for `GSTR-1/2B/3B`).

- **4-Tile GST Portal Dashboard**:
  1. `3. Details of the tax deducted at source` *(clickable → Deductee-wise summary)*
  2. `4. Amendments to TDS Details` *(clickable → TDSA records)*
  3. `5&6. Payment of tax` *(Tax payable, Interest, Late fee, Total paid)*
  4. `8. Debit entries in electronic cash ledger` *(with Debit ID)*
- **Deductee-wise & Document-wise Vouchers**:
  - Drill down from any Deductee GSTIN or Processed Records count into invoice-wise vouchers (`inum`, `idt`, `ival`, `amt_ded`, `IGST`, `CGST`, `SGST`).
  - **Filed-Return Lock Enforcement**: Automatically locks **Add / Edit / Delete** when return status is `FIL` (Filed) or on summary-only rows (`idt = NA`).
- **Advanced Add / Edit / Delete TDS Vouchers (`POST /returns2/auth/api/gstr7/tds/save`)**:
  - **SQLite Deductee Autocomplete**: Remembers saved `(GSTIN, Supplier Name)` per deductor; clicking a suggestion fills the GSTIN and **always queries the live GST Portal** for the official Receiver Name (locked `readonly`).
  - **Smart Date Input**: Inline calendar picker + strict numeric auto-dash mask (`10112026` → `10-11-2026`).
  - **Real-Time Tax Helpers**: Auto-Calc **2% TDS** (1% CGST + 1% SGST intra-state / 2% IGST inter-state), **real-time CGST ↔ SGST sync**, spinner-free decimal inputs with **`.00` auto-formatting on blur**, and last-GSTIN recall for rapid voucher entry.

---

## 🏗️ Architecture & Data Flow

```mermaid
flowchart LR
    UI["🌐 Browser SPA + SSR<br/>(Jinja2 + Modular JS/CSS)"] --> API["⚙️ Flask Blueprints<br/>(/api/auth, /api/gstr1, /api/gstr2b, /api/gstr3b, /api/gstr7)"]
    API --> SEC["🔐 Security & Vault<br/>(PBKDF2 Admin Auth + Fernet Client Vault)"]
    API --> SVC["🔄 GST Portal Services<br/>(Thread-Safe Session + Rolestatus Bifurcation)"]
    SVC --> GST["🏛️ Live GST Portal<br/>(services.gst.gov.in / return.gst.gov.in / gstr2b.gst.gov.in)"]
    API --> EXP["📦 Export Workers<br/>(Node.js pdfmake + OpenPyXL + ZIP)"]
    SEC --> DB[("🗄️ SQLite DB<br/>(Users, Clients, GSTR-7 Deductees)")]
```

---

## 📁 Project Structure

```text
├── start.bat                         # Fast Windows launcher (python -u -m src.main)
├── requirements.txt                  # Flask, requests, pypdf, cryptography, openpyxl
├── .env.example                      # Optional environment configuration template
└── src/
    ├── main.py                       # Flask app factory, server & background pre-warmer
    ├── config.py                     # Paths, base URLs, and runtime resource directories
    ├── backend/
    │   ├── api/                      # Core blueprints (app_auth, auth, clients, dashboard, gst)
    │   ├── db/                       # SQLite schema migrations & gstr7_deductees store
    │   ├── security/                 # Fernet encryption, PBKDF2 hashing, RBAC decorators
    │   ├── services/                 # GSTClient, SessionService (QRMP/TD bifurcation), ClientService
    │   └── modules/
    │       ├── gstr1/                # GSTR-1 models, service, exports, API & frontend
    │       ├── gstr2b/               # GSTR-2B models, service, exports, API & frontend
    │       ├── gstr3b/               # GSTR-3B models, service, pdfmake service, API & frontend
    │       └── gstr7/                # GSTR-7 models, service (save/edit/delete), exports, API & frontend
    ├── frontend/
    │   ├── templates/index.html      # Zero-flicker SSR + SPA workspace shell
    │   └── static/                   # Core JS/CSS (dark/light theme, custom selects, spinners)
    ├── resources/                    # PDFMake Node workers, templates, runtime DB/exports
    └── tests/                        # Unit & integration test suite (25+ tests)
```

---

## ⚡ Quick Start

### Prerequisites
- **Python 3.12+**
- **Node.js** *(used by the `pdfmake` workers for GSTR-1 / GSTR-2B / GSTR-3B / GSTR-7 Summary PDFs)*

### 1. Install & Run
```bash
pip install -r requirements.txt
python -m src.main
```
Or simply double-click **`start.bat`** on Windows.

- **Workspace URL**: `http://127.0.0.1:8765/`
- **Default Administrator Login**: `Patel` / `meetvora1883` *(update anytime in **Settings → Administrator Security**)*

---

## 🧪 Running Tests

```bash
python -m compileall -q src
python -m unittest discover -s src/tests -v
```

---

## 🛡️ Security Notes
- Client passwords are encrypted at rest using a master key stored outside the SQLite database (`src/resources/security/`).
- Runtime databases, encryption keys, logs, exports, and `sample_data/` captures are excluded from version control via `.gitignore`.
