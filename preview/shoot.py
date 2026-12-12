#!/usr/bin/env python3
"""Render the ISyPocket web preview to PNGs with headless Chromium (Playwright).

usage: python3 preview/shoot.py [out_dir]   (default: docs/pocket/screenshots)

Serves preview/ on 127.0.0.1 only, for the duration of the run.
"""
import functools
import glob
import http.server
import os
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "docs" / "pocket" / "screenshots"
SCREENS = ["home", "activity", "receipt", "approvals", "devices", "settings"]
STATES = [("home", "light", "empty"), ("activity", "dark", "offline"), ("home", "light", "error"), ("home", "dark", "loading")]


def find_chrome():
    """Use whatever Chromium is already on disk; never download one."""
    candidates = [os.environ.get("CHROME", "")]
    candidates += sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome")), reverse=True)
    candidates += ["/usr/bin/google-chrome", "/usr/bin/chromium"]
    for path in candidates:
        if path and os.access(path, os.X_OK):
            return path
    return None


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(HERE)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}/index.html"
    jobs = [(s, t, "ready") for t in ("light", "dark") for s in SCREENS] + STATES
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=find_chrome())
        page = browser.new_page(viewport={"width": 460, "height": 920}, device_scale_factor=2)
        for screen, theme, state in jobs:
            page.goto(f"{base}?screen={screen}&theme={theme}&state={state}")
            page.wait_for_selector("body[data-ready='1']")
            name = f"{screen}-{theme}" + ("" if state == "ready" else f"-{state}") + ".png"
            page.locator(".phone").screenshot(path=str(OUT / name))
            print("wrote", OUT / name)
        page.set_viewport_size({"width": 1800, "height": 1000})
        page.goto(base)
        page.wait_for_selector("body[data-ready='1']")
        page.screenshot(path=str(OUT / "gallery.png"), full_page=True)
        print("wrote", OUT / "gallery.png")
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
