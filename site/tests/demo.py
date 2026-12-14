"""Run with Python Playwright against a local Vite server. All API traffic is simulated."""
import hashlib
import os
import re
from playwright.sync_api import expect, sync_playwright

BASE = "http://127.0.0.1:5198/"
ready = {"ok": True, "enabled": True, "sandbox": {"available": True}, "approvalVersion": 1}
posts = []
errors = []


def api(route):
    req = route.request
    if req.method == "GET":
        if req.url.endswith("/sandbox-status"):
            return route.fulfill(json=ready if chat else {"ok": False}, status=200 if chat else 503)
        if req.url.endswith("/sandbox-luxor"):
            return route.fulfill(json={"available": luxor})
    if req.method == "POST":
        posts.append(req.post_data_json)
        if req.url.endswith("/sandbox-luxor"):
            if success:
                return route.fulfill(json={"stdout": "639", "receipt": {
                    "code": "PKT-TEST", "sha256": hashlib.sha256(b"{}").hexdigest(), "evidence": "{}",
                }})
            return route.fulfill(status=429, json={"error": "run_quota_exhausted"})
        if req.url.endswith("/sandbox-chat"):
            return route.fulfill(json={"reply": "Fixture response."})
    raise AssertionError(req.url)


def check_width():
    assert page.locator(".demo-start").evaluate("(e) => e.scrollWidth <= e.clientWidth + 1")


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=os.getenv("CHROME_CHANNEL") or None, headless=True)
    page = browser.new_page(viewport={"width": 1280, "height": 830}, reduced_motion="reduce")
    page.set_default_timeout(5000)
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("**/api/**", api)
    page.route("https://fonts.*/*", lambda route: route.abort())
    chat, luxor, success = False, True, False
    page.goto(BASE + "?lang=en#sandbox-vivo", wait_until="networkidle")
    routes = page.locator(".demo-routes")
    expect(routes).to_contain_text("Paused")
    expect(routes).to_contain_text("Live")
    routes.get_by_text("Chat with the agent").click()
    expect(page.locator("#sandbox-chat").get_by_text("Retry connection")).to_be_visible()
    expect(page.locator(".sandbox-composer")).to_be_hidden()
    page.get_by_text("Watch replay").click()
    for label in ["Show plan", "Show approvals", "Show recorded result"]:
        page.get_by_role("button", name=label).click()
    expect(page.get_by_text("The sum is 639.", exact=False)).to_be_visible()
    with page.expect_download() as download:
        page.get_by_text("Download recorded evidence").click()
    digest = hashlib.sha256(download.value.path().read_bytes()).hexdigest()
    expect(page.locator("#sandbox-recording")).to_contain_text(digest)
    page.set_viewport_size({"width": 375, "height": 812})
    page.get_by_text("Español").click()
    expect(page).to_have_url(re.compile(r"lang=es#sandbox-recording$"))
    expect(page.locator("#sandbox-recording")).to_contain_text("La suma es 639")
    check_width()
    page.get_by_text("Volver a las opciones").click()
    routes.get_by_text("Empezar por iMessage").click()
    expect(page.locator("#imessage")).to_contain_text("vinculado")
    expect(page.get_by_text("Copiar START")).to_be_visible()
    check_width()
    page.get_by_text("Volver a las opciones").click()
    routes.get_by_text("Ejecutar Python en Luxor").click()
    expect(page.locator("#sandbox-luxor")).to_contain_text("from math import isqrt")
    check_width()
    assert posts == []
    page.get_by_text("Aprobar y ejecutar (1×)").click()
    expect(page.get_by_role("alert")).to_contain_text("Se agotó")
    assert len(posts) == 1 and posts[0]["approve"] and posts[0]["action"] == "first-20-primes"
    luxor = False
    page.goto(BASE + "?lang=en#sandbox-luxor", wait_until="networkidle")
    expect(page.get_by_text("Luxor is unavailable.", exact=False)).to_be_visible()
    expect(page.get_by_text("Approve and run (1×)")).to_be_hidden()
    page.get_by_text("Watch replay").click()
    expect(page.get_by_text("Show plan")).to_be_visible()
    assert len(posts) == 1
    routes.get_by_text("Chat with the agent").click()
    chat = True
    page.locator("#sandbox-chat").get_by_text("Retry connection").click()
    page.get_by_role("textbox", name="Message for the agent").fill("Test request")
    page.get_by_role("button", name="Send", exact=True).click()
    expect(page.get_by_text("Fixture response.")).to_be_visible()
    check_width()
    assert len(posts) == 2 and posts[1]["message"] == "Test request"
    luxor = success = True
    routes.get_by_text("Run Python on Luxor").click()
    page.locator("#sandbox-luxor").get_by_text("Retry connection").click()
    page.get_by_text("Approve and run (1×)").click()
    expect(page.get_by_text("Live output from Luxor")).to_be_visible()
    expect(page.get_by_text("Download Luxor evidence")).to_be_visible()
    assert len(posts) == 3 and posts[0]["id"] != posts[2]["id"]
    check_width()
    page.add_init_script("""
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type, ...rest) {
          return type.startsWith('webgl') ? null : get.call(this, type, ...rest);
        };
    """)
    page.goto(BASE + "#sandbox-recording", wait_until="networkidle")
    expect(page.locator(".scene-preview")).to_be_visible()
    expect(page.get_by_text("Ver plan", exact=True)).to_be_visible()
    assert not errors, errors
    browser.close()
    print("Demo OK: offline chat, replay SHA-256, ES/EN, iMessage, Luxor consent and quota, chat recovery")
