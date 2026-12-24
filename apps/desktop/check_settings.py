"""Run after pnpm build with Python Playwright and Chrome."""
from pathlib import Path

from playwright.sync_api import sync_playwright

dist = Path(__file__).resolve().parent / "dist"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 420, "height": 640})
    page.set_default_timeout(3000)
    page.route("**/*", lambda r: r.fulfill(path=dist / (r.request.url.removeprefix("http://localhost/") or "index.html"))
               if r.request.url.startswith("http://localhost/") else r.abort())
    page.add_init_script("""localStorage.setItem('resetpulse_desktop_settings_v1',
        JSON.stringify({language:'zh',onboardingCompleted:true,subscribedProviders:['cursor','codex']}))""")
    page.goto("http://localhost/")
    gear = page.get_by_role("button", name="设置与订阅管理")
    gear.wait_for()
    page.evaluate("document.body.classList.remove('browser-preview')")
    gear.click()
    panel = page.locator(".full-modal.no-scroll.open")
    scroll = panel.locator(".full-modal-scroll")
    save = panel.locator("footer .primary-btn")
    panel.evaluate("e=>Promise.all(e.getAnimations().map(a=>a.finished))")
    def check_buttons():
        for button in panel.locator("footer button").all():
            box = button.bounding_box()
            assert 0 < box["y"] < box["y"] + box["height"] < 640
            assert button.evaluate("b=>b.getBoundingClientRect().top >= document.querySelector('.full-modal-scroll').getBoundingClientRect().bottom")
    check_buttons()
    for _ in range(5):
        page.keyboard.press("Tab")
        assert panel.evaluate("e=>e.contains(document.activeElement)")
    panel.get_by_text("排序", exact=True).click()
    page.keyboard.press("Escape")
    panel.get_by_text("路径与诊断", exact=True).click()
    scroll.evaluate("e=>e.scrollTop=e.scrollHeight")
    check_buttons()
    panel.get_by_text("English", exact=True).click()
    check_buttons()
    page.keyboard.press("Escape")
    gear.click()
    panel.get_by_text("界面语言", exact=True).wait_for()
    panel.get_by_text("English", exact=True).click()
    page.evaluate("window.originalSet = Storage.prototype.setItem; Storage.prototype.setItem=()=>{throw Error('write failed')}; void 0")
    save.click()
    panel.get_by_role("alert").wait_for()
    assert save.inner_text() == "Save"
    page.evaluate("Storage.prototype.setItem = window.originalSet; void 0")
    save.click()
    panel.wait_for(state="hidden")
    assert page.evaluate("JSON.parse(localStorage.resetpulse_desktop_settings_v1).language") == "en"
    browser.close()
