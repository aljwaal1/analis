from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import json, os, subprocess
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
with TemporaryDirectory(prefix="analis-iphone-") as tmp:
    SUB = Path(tmp) / "trial"
    subprocess.run(["node", str(ROOT / "ios-pages-review/stage-ios-pages.cjs"), str(SUB)], check=True)
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=tmp)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/trial/"
        with sync_playwright() as p:
            settings = {"executable_path": os.environ["CHROMIUM_EXEC"]} if os.environ.get("CHROMIUM_EXEC") else {}
            browser = p.chromium.launch(args=["--no-sandbox"], **settings)
            for width in (320, 390):
                ctx = browser.new_context(viewport={"width": width, "height": 800}, is_mobile=True, has_touch=True)
                page = ctx.new_page()
                errors = []
                page.on("pageerror", lambda err: errors.append(str(err)))
                page.goto(url)
                page.wait_for_function("!!navigator.serviceWorker.controller")
                before = page.locator("#kpis strong").all_text_contents()
                assert before and any(value != "—" for value in before)
                ctx.set_offline(True)
                page.reload()
                page.locator(".nav[data-page=archive]").evaluate("(button) => button.click()")
                expect(page.locator("#archiveImportBackup")).to_be_visible()
                picker = page.locator("#archiveBackupFile")
                picker.set_input_files({"name": "bad.json", "mimeType": "application/json", "buffer": b"oops"})
                expect(page.locator("#archiveStatus")).to_contain_text("تعذّرت قراءة النسخة")
                assert len(page.locator("#archiveSaved option").all()) == 1
                backup = {"format": "Analis-finance-backup", "version": 1, "source": "personal",
                          "rows": [{"period": "2026", "currency": "JOD", "item": "نقد", "value": 12}]}
                picker.set_input_files({"name": "old-ledger.json", "mimeType": "application/json",
                                        "buffer": json.dumps(backup, ensure_ascii=False).encode()})
                expect(page.locator("#archiveStatus")).to_contain_text("دون استبدال بيانات العمل")
                expect(page.locator("#archiveSaved option:checked")).to_contain_text("old-ledger")
                page.locator(".nav[data-page=dashboard]").evaluate("(button) => button.click()")
                expect(page.locator("#kpis strong")).to_have_text(before)
                page.reload()
                page.locator(".nav[data-page=archive]").evaluate("(button) => button.click()")
                expect(page.locator("#archiveSaved option").nth(1)).to_contain_text("old-ledger")
                assert not errors, errors
                ctx.close()
                print(f"PASS {width}px: offline archive import, invalid backup rejection, unchanged active report, persisted archive")
            browser.close()
        server.shutdown()
