"""Exercise real iPhone-sized compare, import, and exported CSV; needs Playwright."""
import csv
import io
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


FIXTURE = """الفترة,القائمة المالية,الفئة,البند,القيمة,الفرع,العملة
2025,قائمة الدخل,الإيرادات,خدمة طويلة,60,الفرع الأول,SEK
2024,قائمة الدخل,الإيرادات,خدمة,0,الفرع الأول,SEK
2024,قائمة الدخل,المصروفات,مصروف,0,الفرع الأول,SEK
2026,قائمة الدخل,المصروفات,مستقبل,25,الفرع الأول,SEK
2025-Q4,قائمة الدخل,الإيرادات,ربع,700,الفرع الأول,SEK
2025,قائمة الدخل,المصروفات,عملة أخرى,300,الفرع الأول,USD
2025,الميزانية,أصل,نقد,20,فرع ذو اسم طويل جدًا لاختبار التفاف النص على شاشة الآيفون الصغيرة,SEK
"""

root = Path(__file__).resolve().parents[1]
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=root))
url = f'http://127.0.0.1:{server.server_port}/'
Thread(target=server.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        name = os.getenv('BROWSER', 'webkit')
        opts = {'executable_path': os.environ['BROWSER_BIN']} if os.getenv('BROWSER_BIN') else {}
        if name == 'chromium':
            opts['args'] = ['--no-sandbox', '--disable-dev-shm-usage']
        browser = getattr(pw, name).launch(**opts)
        for width in (320, 390):
            context = browser.new_context(**(pw.devices['iPhone 13'] | {
                'viewport': {'width': width, 'height': 780}, 'accept_downloads': True,
            }))
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda err: errors.append(str(err)))
            page.on('dialog', lambda dialog: dialog.accept())
            page.goto(url)
            page.locator('#dashboard .card').first.wait_for()
            page.locator('#goImport').click()
            page.locator('#file').set_input_files({
                'name': 'scope.csv', 'mimeType': 'text/csv', 'buffer': FIXTURE.encode(),
            })
            page.locator('#mapConfirm').click()
            page.locator('#menu').click()
            page.locator('[data-page="compare"]').click()
            assert page.locator('#cmpCurrency').input_value() == '__choose__'
            assert page.locator('#cmpExport').is_disabled()
            page.locator('#cmpCurrency').select_option('SEK')
            page.locator('#cmpPeriod').select_option('2025')
            page.locator('#cMetric').select_option('profit')
            assert page.locator('#cBody td').all_text_contents() == ['2024', '0', '2025', '—']
            assert page.locator('#cmpScope').inner_text().startswith('فترات مماثلة حتى 2025 · العملة: SEK')
            with page.expect_download() as pending:
                page.locator('#cmpExport').click()
            download = pending.value
            assert download.suggested_filename == 'financial-comparison.csv'
            rows = list(csv.DictReader(io.StringIO(Path(download.path()).read_text(encoding='utf-8-sig'))))
            assert [(r['group'], r['value'], r['currency']) for r in rows] == [
                ('2024', '0', 'SEK'), ('2025', '', 'SEK'),
            ]
            page.locator('#cDim').select_option('branch')
            assert page.locator('#cBody tr').count() == 2
            assert page.locator('#cBody td').all_text_contents()[1::2] == ['—', '—']
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('#compare .table').evaluate('(el) => el.scrollWidth <= el.clientWidth + 1')
            page.locator('#cmpCurrency').select_option('USD')
            page.locator('#cMetric').select_option('expenses')
            assert page.locator('#cBody td').all_text_contents() == ['الفرع الأول', '300']
            assert not errors, errors
            print('PASS', name, width, 'local Arabic CSV, no future/mixed-scope amounts, blank vs zero, real CSV and responsive results')
            context.close()
        browser.close()
finally:
    server.shutdown()
