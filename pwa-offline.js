export function connectOffline(status,refresh){
 let available=false,failed=false,waiting=null,reload=false,registration;
 const show=()=>{
  status.textContent=navigator.onLine
    ?available?'متصل · جاهز دون إنترنت':failed?'متصل · التخزين دون إنترنت غير متاح':'متصل · تجهيز العمل دون إنترنت'
    :available?'دون إنترنت · التحليل وCSV يعملان محليًا':'دون إنترنت · التخزين غير مؤكد';
  refresh.hidden=!waiting;
 };
 function inspect(){
  available=Boolean(navigator.serviceWorker?.controller);
  waiting=registration?.waiting||null;
  show();
 }
 function resume(){inspect();if(document.visibilityState==='visible'&&navigator.onLine)registration?.update().catch(()=>{});}
 window.addEventListener('online',resume);
 window.addEventListener('offline',inspect);
 window.addEventListener('pageshow',resume);
 document.addEventListener('visibilitychange',resume);
 if(!('serviceWorker' in navigator)){failed=true;show();return}
 function observe(worker){worker?.addEventListener('statechange',inspect);}
 navigator.serviceWorker.addEventListener('controllerchange',()=>{inspect();if(reload)location.reload()});
 refresh.onclick=()=>{if(waiting){reload=true;waiting.postMessage('ACTIVATE_REVIEWED_UPDATE')}};
 navigator.serviceWorker.register('./sw.js').then(reg=>{
  registration=reg;
  observe(reg.installing);reg.addEventListener('updatefound',()=>observe(reg.installing));
  inspect();
 }).catch(()=>{failed=true;show()});
 show();
}
