"""Browser discovery and headless PDF helper utilities."""

from __future__ import annotations

import os
import shutil
import threading
import webbrowser

BROWSER_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
]


def find_headless_browser() -> str | None:
    """Locate Microsoft Edge or Google Chrome executable for headless PDF rendering."""
    for path in BROWSER_CANDIDATES:
        if os.path.isfile(path):
            return path
    return shutil.which("msedge") or shutil.which("chrome") or shutil.which("google-chrome")


def open_app_browser(url: str, delay: float = 0.7) -> None:
    """Open the local app URL in the default browser after startup delay."""
    threading.Timer(delay, lambda: webbrowser.open(url)).start()
