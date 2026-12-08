"""Проверки приложения в настоящем браузере (не требуются для его запуска)."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import os
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"

try:
    with sync_playwright() as p:
        options = {"headless": True, "args": ["--no-sandbox"]}
        if os.getenv("CHROMIUM_PATH"):
            options["executable_path"] = os.environ["CHROMIUM_PATH"]
        browser = p.chromium.launch(**options)
        page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="no-preference")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url)
        expect(page.locator("#page-history")).to_be_visible()
        expect(page.locator("#back")).to_be_disabled()
        expect(page.locator("#forward")).to_be_disabled()

        # Проверяем нативную историю и переходы через собственные кнопки.
        page.locator("nav [data-route=canvas]").click()
        expect(page.locator("#page-canvas")).to_be_visible()
        expect(page.locator("#fps")).not_to_have_text("—", timeout=4000)
        page.locator("nav [data-route=worker]").click()
        expect(page.locator("#page-worker")).to_be_visible()
        page.locator("#back").click()
        expect(page.locator("#page-canvas")).to_be_visible()
        page.locator("#forward").click()
        expect(page.locator("#page-worker")).to_be_visible()
        page.go_back()
        expect(page.locator("#page-canvas")).to_be_visible()
        page.go_forward()
        expect(page.locator("#page-worker")).to_be_visible()
        page.locator("#back").click()
        page.locator("nav [data-route=history]").click()
        expect(page.locator("#forward")).to_be_disabled()
        expect(page.locator("#history-position")).to_have_text("3 / 3")
        expect(page.locator("#last-operation")).to_have_text("pushState")
        page.locator("#clear-log").click()
        expect(page.locator("#empty-log")).to_be_visible()

        # Проверяем настройки холста, добавление объектов, паузу и сброс.
        page.locator("nav [data-route=canvas]").click()
        canvas = page.locator("#particle-canvas")
        expect(page.locator("#count-value")).to_have_text("120")
        canvas.click(position={"x": 100, "y": 100})
        expect(page.locator("#count-value")).to_have_text("128")
        page.locator("#count").fill("500")
        expect(page.locator("#count-value")).to_have_text("500")
        page.locator("#speed").fill("2")
        expect(page.locator("#speed-value")).to_have_text("2,0×")
        page.locator("#connections").uncheck()
        page.locator("#pause").click()
        expect(page.locator("#canvas-state")).to_have_text("На паузе")
        page.locator("#clear-canvas").click()
        expect(page.locator("#count-value")).to_have_text("0")
        page.locator("#reset").click()
        expect(page.locator("#count-value")).to_have_text("120")
        expect(page.locator("#connections")).to_be_checked()
        expect(page.locator("#canvas-state")).to_have_text("Анимация активна")

        # Проверяем валидацию, вычисления на известных диапазонах и отмену.
        page.locator("nav [data-route=worker]").click()
        for invalid in ("1", "10.5", "50000001", ""):
            page.locator("#limit").fill(invalid)
            page.locator("#run-worker").click()
            expect(page.locator("#worker-state")).to_have_text("Ошибка")
        for limit, count, largest in ((2, 1, 2), (100, 25, 97), (1000000, 78498, 999983), (10000000, 664579, 9999991)):
            page.locator("#limit").fill(str(limit))
            page.locator("#run-worker").click()
            expect(page.locator("#worker-state")).to_have_text("Завершено", timeout=15000)
            assert int("".join(page.locator("#prime-count").inner_text().split())) == count
            assert int("".join(page.locator("#largest-prime").inner_text().split())) == largest
            expect(page.locator("#progress-value")).to_have_text("100%")
        page.locator("#limit").fill("50000000")
        page.evaluate("document.getElementById('run-worker').click(); document.getElementById('cancel-worker').click()")
        expect(page.locator("#worker-state")).to_have_text("Отменено")
        page.locator("#run-worker").click()
        page.locator("nav [data-route=canvas]").click()
        expect(page.locator("#page-canvas")).to_be_visible()
        page.locator("nav [data-route=worker]").click()
        expect(page.locator("#worker-state")).to_have_text("Завершено", timeout=15000)
        assert int("".join(page.locator("#prime-count").inner_text().split())) == 3001134

        # Проверяем перезагрузку, прямую ссылку и адаптивность.
        page.reload()
        expect(page.locator("#page-worker")).to_be_visible()
        page.locator("#back").click()
        expect(page.locator("#page-canvas")).to_be_visible()
        page.locator("#forward").click()
        expect(page.locator("#page-worker")).to_be_visible()
        for width in (320, 375, 768, 1440):
            page.set_viewport_size({"width": width, "height": 900})
            for route in ("history", "canvas", "worker"):
                page.locator(f"nav [data-route={route}]").click()
                expect(page.locator(f"#page-{route}")).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"Переполнение: {width} / {route}"
        page.goto(url + "#/canvas")
        expect(page.locator("#page-canvas")).to_be_visible()
        assert not errors, errors
        browser.close()
        print("Все браузерные проверки пройдены.")
finally:
    server.shutdown()
    server.server_close()
