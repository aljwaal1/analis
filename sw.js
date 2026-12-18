const PREFIX='financial-analysis-suite-';
const CACHE=PREFIX+'ios-dec18-foundation-v3';
const CORE=['explapp-base.v1.css','explapp-ios.v1.css','explapp-ui.v1.mjs','index.html','pwa-data.js','pwa-workbook.js','pwa-report-archive.js','pwa-report-archive-ui.js','vendor/sheetjs-0.20.3.min.js','pwa-offline.js','pwa-ios.css','manifest.webmanifest','assets/icons/icon.svg','templates/financial_analysis_template.csv','samples/sample_financial_data.csv'];
const scoped=path=>new URL(path,self.registration.scope).href;
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE.map(path=>new Request(scoped(path),{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith(PREFIX)&&name!==CACHE).map(name=>caches.delete(name)));
  await self.clients.claim();
 })());
});
self.addEventListener('message',event=>{if(event.data==='ACTIVATE_REVIEWED_UPDATE')self.skipWaiting()});
self.addEventListener('fetch',event=>{
 const req=event.request;
 const url=new URL(req.url);
 if(req.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
 if(req.mode==='navigate'){
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(scoped('index.html'))).then(saved=>saved||fetch(req)));
  return;
 }
 if(!CORE.some(path=>scoped(path)===url.href))return;
 event.respondWith(caches.open(CACHE).then(cache=>cache.match(req)).then(saved=>saved||fetch(req)));
});
