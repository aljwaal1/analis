import {commonReportScopes,compareReportSnapshots,makeReportSnapshot,saveReport,loadReports,loadReportText,removeReport,writeSnapshotComparisonCsv} from './pwa-report-archive.js';

export function mountReportArchive({current,encode,decode,apply,download}){
 const $=id=>document.getElementById(id),fmt=value=>value===null?'—':new Intl.NumberFormat('en-US',{maximumFractionDigits:4}).format(value);
 const message=text=>{$('archiveStatus').textContent=text};
 let known=[],busy=false,scopes=[],comparison=[],scope=null,reportPair=null,comparisonRequest=0,loadingPair=false;
 const token=()=>globalThis.crypto?.randomUUID?.()||Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 const when=record=>new Date(record.created).toLocaleString('en-GB',{dateStyle:'short',timeStyle:'medium'});
 const description=r=>r.name+' · '+when(r)+' · '+r.count+' سجل';
 const copyOption=(value,label)=>{const n=document.createElement('option');n.value=value;n.textContent=label;return n};
 const selected=id=>known.find(x=>x.id===$(id).value);
 function options(id,values,placeholder){
  const e=$(id),previous=e.value;
  e.replaceChildren(copyOption('',placeholder),...values.map(([v,l])=>copyOption(v,l)));
  if(values.some(([v])=>v===previous))e.value=previous;
 }
 function actionState(){
  const has=!!selected('archiveSaved');
  for(const id of ['archiveOpen','archiveBackup','archiveRemove'])$(id).disabled=busy||!has;
  $('archiveSave').disabled=busy;
  $('archiveCompareExport').disabled=busy||!comparison.length;
 }
 async function refreshScopes(){
  const a=selected('archiveBaseline'),b=selected('archiveCandidate'),request=++comparisonRequest;
  scopes=[];reportPair=null;loadingPair=!!a&&!!b&&a.id!==b.id;
  options('archiveScope',[],'اختر فترة وعملة');refreshCompare();
  if(!loadingPair)return;
  try{
   const [left,right]=await Promise.all([loadReportText(a.id),loadReportText(b.id)]);
   if(request!==comparisonRequest)return;
   reportPair=[decode(left).rows,decode(right).rows];
   scopes=commonReportScopes(...reportPair);
  }catch{if(request===comparisonRequest)message('تعذّر قراءة بيانات إحدى النسخ.')}
  if(request!==comparisonRequest)return;
  loadingPair=false;
  options('archiveScope',scopes.map(s=>[JSON.stringify(s),s.period+' · '+s.currency]),'اختر فترة وعملة');
  if(scopes.length===1)$('archiveScope').value=JSON.stringify(scopes[0]);
  refreshCompare();
 }
 function refreshCompare(){
  const a=selected('archiveBaseline'),b=selected('archiveCandidate');
  scope=scopes.find(s=>JSON.stringify(s)===$('archiveScope').value)||null;
  const body=$('archiveCompareBody'),head=$('archiveCompareHead');
  body.replaceChildren();head.replaceChildren();comparison=[];
  $('archiveCompareInfo').textContent=!a||!b?'اختر نسختين محفوظتين.':a.id===b.id?'اختر نسختين مختلفتين.':
   loadingPair?'جارٍ قراءة النسختين من هذا الجهاز…':!scopes.length?'لا توجد فترة وعملة محددة مشتركتان. راجع تعيين عمود العملة في الملفين.':
   !scope?'اختر الفترة والعملة المشتركتين.':'القيم موقّعة كما وردت في الملف. «—» تعني غياب البند أو عدم قابلية حساب النسبة. تُحسب النسبة فقط إذا كانت قيمة الأساس موجبة.';
  if(scope&&reportPair)comparison=compareReportSnapshots(...reportPair,scope);
  const headers=['القائمة','الفئة','البند','الأساس','المقارنة','الفرق','التغيّر %'].map(v=>{const t=document.createElement('th');t.scope='col';t.textContent=v;return t});
  head.append(...headers);$('archiveCompareTable').hidden=!comparison.length;
  const fragment=document.createDocumentFragment();
  for(const rec of comparison.slice(0,200)){
   const row=document.createElement('tr');
   for(const v of [rec.statement||'—',rec.category||'—',rec.item,fmt(rec.base),fmt(rec.next),fmt(rec.delta),rec.rate===null?'—':fmt(rec.rate)+'%']){
    const td=document.createElement('td');td.textContent=v;row.append(td);
   }
   fragment.append(row);
  }
  body.append(fragment);
  if(comparison.length>200)$('archiveCompareInfo').textContent+=' يعرض الجدول أول 200 بند. يشمل التنزيل جميع البنود.';
  actionState();
 }
 async function reload(){
  known=(await loadReports()).sort((a,b)=>b.created-a.created);
  const vals=known.map(r=>[r.id,description(r)]);
  for(const id of ['archiveSaved','archiveBaseline','archiveCandidate'])options(id,vals,'اختر محفوظة');
  $('archiveCount').textContent=known.length?known.length+' نسخ محفوظة على هذا الجهاز.':'لا توجد نسخ محفوظة بعد.';
  refreshScopes();actionState();
 }
 async function guarded(operation){
  if(busy)return;
  busy=true;actionState();
  try{await operation()}catch{message('تعذّر الوصول إلى الأرشيف المحلي أو تخزين النسخة. لم تُستبدل البيانات الحالية.')}
  finally{busy=false;actionState()}
 }
 $('archiveSave').onclick=()=>guarded(async()=>{
  const {dataset,source}=current(),name=$('archiveName').value.trim();
  if(!dataset.length){message('استورد بيانات قبل حفظ نسخة.');return}
  if(!name){message('أدخل اسمًا للنسخة.');$('archiveName').focus();return}
  let snapshot;
  try{
   const text=encode(dataset,source);decode(text);
   snapshot=makeReportSnapshot(name,text,dataset.length,Date.now(),token());
  }catch{message('البيانات الحالية غير صالحة للأرشفة أو تتجاوز حد 15 ميغابايت للنسخة.');return}
  await saveReport(snapshot);await reload();
  $('archiveSaved').value=snapshot.id;$('archiveName').value='';message('تم حفظ نسخة مستقلة. بيانات العمل لم تتغير.');
 });
 $('archiveSaved').onchange=actionState;
 $('archiveBaseline').onchange=$('archiveCandidate').onchange=refreshScopes;
 $('archiveScope').onchange=refreshCompare;
 $('archiveOpen').onclick=()=>guarded(async()=>{
  const r=selected('archiveSaved');if(!r)return;
  const next=decode(await loadReportText(r.id));
  if(!confirm('فتح نسخة «'+r.name+'» يستبدل بيانات العمل الحالية، ولا يحذف الأرشيف. احفظ بيانات العمل في نسخة منفصلة أولًا عند الحاجة. هل تريد المتابعة؟'))return;
  if(!apply(next)){message('لم تُفتح النسخة؛ تعذّر حفظ بيانات العمل الجديدة.');return}
  message('أصبحت نسخة «'+r.name+'» بيانات العمل الحالية.');
 });
 $('archiveBackup').onclick=()=>guarded(async()=>{
  const r=selected('archiveSaved');if(!r)return;
  const text=await loadReportText(r.id);
  decode(text);download('analis-report-'+r.created+'.json',text,'application/json');
 });
 $('archiveRemove').onclick=()=>guarded(async()=>{
  const r=selected('archiveSaved');if(!r||!confirm('حذف نسخة «'+r.name+'» من الأرشيف المحلي؟ لا يُمس ملف العمل الحالي.'))return;
  await removeReport(r.id);await reload();message('حُذفت النسخة المحددة فقط.');
 });
 $('archiveCompareExport').onclick=()=>{
  if(!scope||!comparison.length)return;
  const a=selected('archiveBaseline'),b=selected('archiveCandidate');
  download('analis-snapshot-comparison.csv',writeSnapshotComparisonCsv(comparison,scope,a.name,b.name),'text/csv;charset=utf-8');
 };
 actionState();guarded(reload);
}

