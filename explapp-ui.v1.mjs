/* Web-only ES module. Call dialog methods with await. Never convert untrusted strings into HTML. */
export function setText(el, value) {
 el.textContent = value == null ? '' : String(value);
 return el;
}
const make = (tag,text) => text == null ? document.createElement(tag) : setText(document.createElement(tag),text);
const attach = el => (document.querySelector('.explapp-shell') || document.body).appendChild(el);
let queue=Promise.resolve(), seq=0, notice, toastTimer, toastSeq=0;
function ask(kind,message,{title,initial='',label='القيمة',ok='موافق',cancel='إلغاء',returnFocus}={}) {
 const run=()=>new Promise((resolve,reject)=>{
  const dlg=make('dialog');
  if(typeof dlg.showModal!=='function'){reject(Error('واجهة الحوار تتطلب Safari 15.4 أو أحدث'));return;}
  const opener=returnFocus || document.activeElement;
  dlg.className='explapp-dialog';
  const id='explapp-dialog-'+(++seq);
  dlg.setAttribute('aria-labelledby',id+'-label');
  dlg.setAttribute('aria-describedby',id+'-description');
  const heading=make('h2',title ?? (kind==='alert'?'تنبيه':'تأكيد'));heading.id=id+'-label';
  const detail=make('p',message);detail.id=id+'-description';
  const form=make('form'), confirm=make('button',ok), dismiss=make('button',cancel);
  confirm.type='submit'; dismiss.type='button';
  let input,result=kind==='confirm'?false:kind==='prompt'?null:undefined;
  dlg.append(heading,detail,form);
  if(kind==='prompt'){
   const caption=make('label',label);caption.htmlFor=id+'-input';
   input=make('input');input.type='text';input.id=id+'-input';input.value=String(initial);
   form.append(caption,input);
  }
  if(kind!=='alert')form.append(dismiss);
  form.append(confirm);
  const target=input || (kind==='alert'?confirm:dismiss);
  target.autofocus=true;
  form.addEventListener('submit',e=>{e.preventDefault();result=kind==='prompt'?input.value:kind==='confirm'?true:undefined;dlg.close();});
  dismiss.addEventListener('click',()=>dlg.close());
  dlg.addEventListener('cancel',e=>{e.preventDefault();dlg.close();});
  dlg.addEventListener('close',()=>{dlg.remove();if(opener?.isConnected)opener.focus({preventScroll:true});resolve(result);},{once:true});
  attach(dlg);
  try{dlg.showModal();target.focus();}catch(error){dlg.remove();reject(error);}
 });
 const task=queue.then(run);
 queue=task.catch(()=>undefined); // A failed dialog does not stall the rest; the caller still receives the rejection.
 return task;
}
export const modal=Object.freeze({
 alert:(message,options)=>ask('alert',message,options),
 confirm:(message,options)=>ask('confirm',message,options),
 prompt:(message,options)=>ask('prompt',message,options)
});
export function toast(message,{duration=4500}={}) {
 if(!notice || !notice.isConnected){
  notice=make('div');notice.className='explapp-toast';notice.setAttribute('role','status');
  notice.setAttribute('aria-atomic','true');notice.hidden=true;attach(notice);
 }
 clearTimeout(toastTimer);
 const ticket=++toastSeq;
 setText(notice,'');notice.hidden=false;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(ticket!==toastSeq)return;
  setText(notice,message);
  toastTimer=setTimeout(()=>{notice.hidden=true;setText(notice,'');},Math.max(1000,duration));
 }));
}
// Links across pages are navigation (aria-current). Use this helper only for genuine in-page panels.
export function bindTabs(list) {
 if(list.getAttribute('role')!=='tablist')throw Error('Missing tablist role');
 const tabs=[...list.querySelectorAll('[role="tab"]')];
 const panels=tabs.map(t=>document.getElementById(t.getAttribute('aria-controls')||''));
 if(!tabs.length || new Set(panels).size!==tabs.length ||
    panels.some((p,i)=>!p || p.getAttribute('role')!=='tabpanel' || !tabs[i].id || p.getAttribute('aria-labelledby')!==tabs[i].id))
  throw Error('Invalid tab/tabpanel pairing');
 const select=i=>tabs.forEach((t,j)=>{t.tabIndex=i===j?0:-1;t.setAttribute('aria-selected',String(i===j));panels[j].hidden=i!==j;});
 let active=tabs.findIndex(t=>t.getAttribute('aria-selected')==='true');if(active<0)active=0;
 select(active);
 const handlers=tabs.map((t,i)=>{
  const click=()=>select(i);
  const key=e=>{
   const rtl=getComputedStyle(list).direction==='rtl';let next;
   if(e.key==='ArrowRight')next=(i+(rtl?-1:1)+tabs.length)%tabs.length;
   else if(e.key==='ArrowLeft')next=(i+(rtl?1:-1)+tabs.length)%tabs.length;
   else if(e.key==='Home')next=0;
   else if(e.key==='End')next=tabs.length-1;
   else return;
   e.preventDefault();tabs.forEach((el,j)=>el.tabIndex=j===next?0:-1);tabs[next].focus();
   // Native button click handles Enter/Space, including keyboard accessibility.
  };
  t.addEventListener('click',click);t.addEventListener('keydown',key);return [click,key];
 });
 return ()=>tabs.forEach((t,i)=>{t.removeEventListener('click',handlers[i][0]);t.removeEventListener('keydown',handlers[i][1]);});
}
const readVersion = worker => new Promise((resolve,reject)=>{
 const channel=new MessageChannel();
 const done=(err,v)=>{clearTimeout(timer);channel.port1.close();if(err)reject(err);else resolve(v);};
 const timer=setTimeout(()=>done(Error('لم يرد عامل التحديث')),2500);
 channel.port1.onmessage=e=>typeof e.data?.version==='string'?done(null,e.data.version):done(Error('إصدار غير معروف'));
 try{worker.postMessage({type:'EXPLAPP_VERSION'},[channel.port2]);}catch(e){done(e);}
});
// Explicit two-step activation/reload: an old tab never reloads without its own save guard.
export async function installUpdates({container,workerUrl='./sw.js',canLeave}={}) {
 if(!('serviceWorker' in navigator) || !window.isSecureContext)return null;
 if(!container || typeof canLeave!=='function')throw Error('Missing update container or save guard');
 const engine=navigator.serviceWorker;
 const status=make('p');status.setAttribute('role','status');
 const button=make('button');button.type='button';container.replaceChildren(status,button);
 container.classList.add('explapp-update');container.hidden=true;
 let hadController=!!engine.controller, changed=false, pending=null, busy=false, timer;
 const render=()=>{
  container.hidden=!changed&&!pending;button.disabled=busy;
  setText(status,changed?'تم تفعيل التحديث. احفظ عملك ثم أعد فتح الصفحة.':'يتوفر تحديث للتطبيق.');
  setText(button,changed?'إعادة تحميل':'تفعيل التحديث');
 };
 const control=()=>{if(engine.controller&&hadController){changed=true;busy=false;clearTimeout(timer);render();}hadController ||= !!engine.controller;};
 engine.addEventListener('controllerchange',control);
 let reg;
 try{reg=await engine.register(workerUrl,{updateViaCache:'none'});}
 catch(error){engine.removeEventListener('controllerchange',control);throw error;}
 const inspect=()=>{pending=engine.controller?reg.waiting:null;render();};
 const observe=()=>reg.installing?.addEventListener('statechange',inspect);
 reg.addEventListener('updatefound',observe);observe();inspect();
 button.addEventListener('click',async()=>{
  if(busy)return;
  busy=true;render();
  try{
   const action=changed?'reload':'activate';
   if(!await canLeave(action)){busy=false;render();toast('احفظ تغييراتك أو أنهِ العملية أولًا.');return;}
   if(action==='reload'){location.reload();return;}
   const worker=reg.waiting;
   if(!worker || changed){busy=false;inspect();return;}
   const version=await readVersion(worker);
   if(changed || reg.waiting!==worker){busy=false;inspect();return;}
   worker.postMessage({type:'EXPLAPP_ACTIVATE',version});
   timer=setTimeout(()=>{busy=false;inspect();if(!changed)toast('لم يكتمل التحديث. حاول مرة أخرى.');},6000);
  }catch(error){busy=false;inspect();toast('تعذّر التحديث. حاول مرة أخرى.');console.warn('[ExplApp update]',error);}
 });
 return reg;
}
