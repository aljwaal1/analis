
const {webkit,chromium,devices}=require('playwright');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const assert=require('node:assert/strict');
(async()=>{
 let server;
 let browser;
 try{
  browser=process.env.BROWSER==='chromium'
   ? await chromium.launch({args:['--no-sandbox']})
   : await webkit.launch({executablePath:process.env.BROWSER_PATH||undefined});
  for(const width of [320,390]){
   server=spawn('python',['-m','http.server','8793','--bind','127.0.0.1'],{stdio:'ignore'});
   for(let i=0;i<30;i++){try{await fetch('http://127.0.0.1:8793/');break}catch{await new Promise(r=>setTimeout(r,100))}}
   const context=await browser.newContext({...devices['iPhone 13'],viewport:{width,height:780},acceptDownloads:true});
   const page=await context.newPage();page.setDefaultTimeout(8000);
   const errors=[];page.on('pageerror',err=>errors.push(err.message));
   await page.goto('http://127.0.0.1:8793/');
   await page.locator('#kpis article').last().waitFor();
   assert.deepEqual(await page.locator('#kpis strong').allTextContents(),['657,000','333,000','324,000','277,000']);
   const cards=await page.locator('#kpis article').evaluateAll(e=>e.map(x=>x.getBoundingClientRect().top));
   assert.equal(cards[0],cards[1]);assert.equal(cards[2],cards[3]);assert.ok(cards[2]>cards[0]);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(width===390)process.env.SCREENSHOT && await page.screenshot({path:process.env.SCREENSHOT});
   await page.selectOption('#dashPeriod','2024');
   await page.locator('#goReport').click();
   assert.match(await page.locator('#report').innerText(),/2024/);
   await page.waitForFunction(()=>navigator.serviceWorker.controller&&document.querySelector('#connection').textContent.includes('جاهز'));
   const exit=new Promise(r=>server.once('exit',r));server.kill();await exit;
   await assert.rejects(fetch('http://127.0.0.1:8793/'));
   await page.goto('about:blank');
   await page.goto('http://127.0.0.1:8793/');
   await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('جاهز'));
   await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', {value:false, configurable:true});window.dispatchEvent(new Event('offline')); });
   await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('دون إنترنت'));
   await page.locator('#goImport').click();
   const fixture='الفترة,القائمة المالية,الفئة,البند,القيمة,العملة\r\n2025,قائمة الدخل,الإيرادات,خدمات,200,SEK\r\n2025,قائمة الدخل,المصروفات,رواتب,75,SEK\r\n2025,قائمة الدخل,الإيرادات,بيع,100,USD\r\n2024,قائمة الدخل,الإيرادات,قديم,999,SEK\r\n2025,قائمة الدخل,الإيرادات,تالف,xx,SEK\r\n';
   await page.locator('#file').setInputFiles({ name:'untrusted.csv',mimeType:'text/csv',buffer:Buffer.from(fixture) });
   await page.waitForFunction(()=>document.querySelector('#mapFeedback').textContent.includes('سجل غير صالح'));
   assert.equal(await page.locator('#mapConfirm').isDisabled(),true);
   assert.match(await page.locator('#importIssueList').innerText(),/السجل 5: القيمة مفقودة أو ليست رقمًا صالحًا/);
   await page.locator('#allowPartial').check();
   await page.locator('#defaultCurrency').fill('SEK');
   assert.equal(await page.locator('#allowPartial').isChecked(),false);
   assert.equal(await page.locator('#mapConfirm').isDisabled(),true);
   await page.locator('#allowPartial').check();
   await page.locator('#mapConfirm').click();
   assert.equal(await page.locator('#dashCurrency').inputValue(),'__choose__');
   await page.selectOption('#dashCurrency','SEK');
   await page.selectOption('#dashPeriod','2025');
   assert.deepEqual(await page.locator('#kpis strong').allTextContents(),['200','75','125','—']);
   await page.locator('#goReport').click();
   const report=await page.locator('#report').innerText();assert.match(report,/2025/);assert.match(report,/SEK/);
   const wait=page.waitForEvent('download',{timeout:6000});await page.locator('#csv').click();
   const dl=await wait;assert.equal(dl.suggestedFilename(),'financial-2025.csv');
   const csv=await fs.readFile(await dl.path(),'utf8');assert.match(csv,/خدمات/);assert.doesNotMatch(csv,/USD|2024|تالف/);
   await page.goto('about:blank');await page.goto('http://127.0.0.1:8793/');await page.waitForFunction(()=>document.querySelector('#dashCurrency').options.length===3);
   await page.selectOption('#dashCurrency','USD');await page.selectOption('#dashPeriod','2025');
   assert.deepEqual(await page.locator('#kpis strong').allTextContents(),['100','—','—','—']);
   assert.deepEqual(errors,[]);
   console.log('PASS',browser.browserType().name(),width,'RTL 2×2, no overflow, sample, validated offline import, currency isolation, real scoped CSV, persisted relaunch');
   await context.close();
  }
 }finally{await browser?.close();server?.kill()}
})().catch(err=>{console.error(err);process.exit(1)});
