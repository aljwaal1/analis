"""Optional: CHROMIUM_EXEC=/path/to/chromium python test/report_archive_browser.py."""
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

repo = Path(__file__).resolve().parent.parent
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=repo))
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"

def rows(value, currency="JOD"):
    return [{"period":"2025","currency":currency,"statement":"قائمة الدخل","category":"نتيجة","item":item,"value":amount}
            for item,amount in [("التسوية",value),*[("الكسور",x) for x in ([0.1,0.2] if value==-50 else [0.3])]]]

def nav(page, section):
    button=page.locator(f'[data-page="{section}"]')
    if not button.is_visible():
        page.locator('#menu').click()
    button.click()

with sync_playwright() as tool:
    opts={"executable_path":os.environ['CHROMIUM_EXEC']} if os.getenv('CHROMIUM_EXEC') else {}
    browser=tool.chromium.launch(**opts,args=['--no-sandbox'])
    for width in (320,390):
        ctx=browser.new_context(viewport={'width':width,'height':820},is_mobile=True,has_touch=True)
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        page.on('dialog',lambda dialog:dialog.accept())
        page.add_init_script("(function(){ if(!localStorage.getItem('fas_rows')){localStorage.setItem('fas_rows',"+json.dumps(json.dumps(rows(-50)))+");localStorage.setItem('fas_source','personal')}})();")
        page.goto(url)
        for _ in range(100):
            if page.evaluate("() => Boolean(navigator.serviceWorker.controller)"): break
            page.wait_for_timeout(100)
        else: raise AssertionError("Service worker unavailable")
        nav(page,'archive')
        expect(page.locator('#archiveCount')).to_contain_text('لا توجد')
        page.locator('#archiveName').fill('قبل التدقيق')
        page.locator('#archiveSave').click()
        expect(page.locator('#archiveSaved')).to_have_value(__import__('re').compile(r'.+'))
        base=page.locator('#archiveSaved').input_value()
        nav(page,'reports')
        page.locator('#backupFile').set_input_files({"name":"fixture.json","mimeType":"application/json","buffer":json.dumps(rows(0)).encode()})
        expect(page.locator('#backupStatus')).to_contain_text('تمت استعادة')
        nav(page,'archive')
        page.locator('#archiveName').fill('بعد التدقيق')
        page.locator('#archiveSave').click()
        expect(page.locator('#archiveCount')).to_contain_text('2')
        page.wait_for_function("id => document.querySelector('#archiveSaved').value !== id",arg=base)
        cand=page.locator('#archiveSaved').input_value()
        assert cand and cand != base
        page.locator('#archiveBaseline').select_option(base)
        page.locator('#archiveCandidate').select_option(cand)
        cells=page.locator('#archiveCompareBody tr td')
        expect(cells).to_have_count(14)
        lines={tr.locator('td').nth(2).inner_text():tr.locator('td').all_text_contents()[3:]
               for tr in page.locator('#archiveCompareBody tr').all()}
        assert lines['التسوية']==['-50','0','50','—']
        assert lines['الكسور']==['0.3','0.3','0','0%']
        with page.expect_download() as csv:
            page.locator('#archiveCompareExport').click()
        assert '\"-50\",\"0\",\"50\",\"\"' in csv.value.path().read_text(encoding='utf-8')
        with page.expect_download() as json_file:
            page.locator('#archiveBackup').click()
        assert json.loads(json_file.value.path().read_text())['rows'][0]['value']==0
        ctx.set_offline(True)
        page.reload()
        nav(page,'archive')
        expect(page.locator('#archiveCount')).to_contain_text('2')
        page.locator('#archiveSaved').select_option(base)
        page.locator('#archiveOpen').click()
        expect(page.locator('#archiveStatus')).to_contain_text('أصبحت نسخة')
        assert page.evaluate("() => JSON.parse(localStorage.getItem('fas_rows'))[0].value")==-50
        page.locator('#archiveRemove').click()
        expect(page.locator('#archiveCount')).to_contain_text('1')
        assert page.evaluate("() => JSON.parse(localStorage.getItem('fas_rows'))[0].value")==-50
        assert page.evaluate('() => document.documentElement.scrollWidth <= innerWidth')
        assert not errors,errors
        ctx.close()
        print(f"PASS {width}px: archived side-by-side versions, signed and zero, CSV + JSON, offline reopen, guarded activation and deletion")
    browser.close()
server.shutdown()

