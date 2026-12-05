# GST Workspace — Portal Client, Client Manager & GSTR-3B Downloader

Modular Flask + Jinja2 local GST Workspace with local administrator authentication, encrypted GST client management, one-click CAPTCHA login, QRMP/Monthly detection, and official `pdfmake` GSTR-3B PDF generation.

## Run

```bash
pip install -r requirements.txt
python -m src.main
```

Or double-click `start.bat`.

- Default URL: `http://127.0.0.1:8765/`
- Initial Workspace Administrator: `Patel` / `meetvora1883` (change in **Settings → Administrator Security**)

## Tests

```bash
python -m unittest discover -s src/tests -v
```
