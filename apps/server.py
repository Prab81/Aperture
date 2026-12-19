"""Aperture: the console and the API under one address.

    uvicorn apps.server:app            console at /, API at /api, API docs at /api/docs

The console is the same single-file page as mocks/aperture-console.html. This
server wraps it in a full document (as tools/build-site.js does for the static
site), adds <meta name="aperture-api" content="/api"> so its API bridge
switches on, and sends the same security headers the static site uses, with
script hashes computed from the page actually served.
"""
from __future__ import annotations

import base64
import hashlib
import re
from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import HTMLResponse, Response

from apps.api.main import app as api

ROOT = Path(__file__).resolve().parent.parent
CONSOLE = ROOT / "mocks" / "aperture-console.html"

app = FastAPI(title="Aperture", docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/api", api)

BASELINE_HEADERS = {
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
}


@lru_cache(maxsize=1)
def console_page() -> tuple[str, str]:
    """(html, content-security-policy) for the console."""
    fragment = CONSOLE.read_text(encoding="utf-8")
    title = re.search(r"<title>(.*?)</title>", fragment, re.S)
    body = re.sub(r"^\s*<title>[\s\S]*?</title>\s*", "", fragment, count=1)
    html = ("<!doctype html>\n<html lang=\"en-AU\">\n<head>\n<meta charset=\"utf-8\">\n"
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n"
            "<meta name=\"robots\" content=\"noindex, nofollow\">\n"
            "<meta name=\"color-scheme\" content=\"light dark\">\n"
            "<meta name=\"aperture-api\" content=\"/api\">\n"
            f"<title>{title.group(1) if title else 'Aperture'}</title>\n</head>\n<body>\n{body}\n</body>\n</html>\n")
    hashes = sorted({"'sha256-" + base64.b64encode(hashlib.sha256(m.group(1).encode("utf-8")).digest()).decode() + "'"
                     for m in re.finditer(r"<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>", html, re.I)})
    csp = "; ".join([
        "default-src 'none'",
        "script-src " + " ".join(hashes),
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src https://fonts.gstatic.com",
        "img-src 'self' data:",
        "connect-src 'self'",  # the API is same-origin, under /api
        "frame-ancestors 'none'",
        "form-action 'none'",
        "base-uri 'none'",
        "object-src 'none'",
    ])
    return html, csp


@app.get("/", response_class=HTMLResponse, include_in_schema=False)
def console():
    html, csp = console_page()
    return HTMLResponse(html, headers={**BASELINE_HEADERS, "Content-Security-Policy": csp})


@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    return Response(status_code=204)
