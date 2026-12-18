const trim=v=>String(v??'').trim();
const currency=v=>trim(v).toUpperCase();
const rowScope=r=>[trim(r.period),currency(r.currency)];
const usable=r=>r&&Number.isFinite(r.value)&&!!trim(r.period)&&!!trim(r.currency);
const scopeKey=(period,code)=>JSON.stringify([period,code]);
const maxBytes=15*1024*1024;

// The importer stores Numbers. Use their shortest round-trippable decimal forms
// for accumulation and subtraction, then convert the completed amounts for display.
function decimal(value){
 const [mantissa,exponent='0']=String(value).split('e');
 const [whole,fraction='']=mantissa.split('.');
 return {units:BigInt(whole+fraction),scale:fraction.length-Number(exponent)};
}
function addDecimal(a,b,sign=1n){
 if(!a)return b;
 const scale=Math.max(a.scale,b.scale);
 return {units:a.units*10n**BigInt(scale-a.scale)+sign*b.units*10n**BigInt(scale-b.scale),scale};
}
function numberOfDecimal(value){
 if(!value)return null;
 const n=Number(String(value.units)+'e'+String(-value.scale));
 return Number.isFinite(n)?n:null;
}

export function commonReportScopes(base,next){
 const left=new Set(base.filter(usable).map(r=>scopeKey(...rowScope(r))));
 const scopes=new Map();
 for(const r of next.filter(usable)){
  const [period,currency]=rowScope(r),key=scopeKey(period,currency);
  if(left.has(key))scopes.set(key,{period,currency});
 }
 return [...scopes.values()].sort((a,b)=>a.period.localeCompare(b.period,'ar',{numeric:true})||a.currency.localeCompare(b.currency));
}

export function compareReportSnapshots(base,next,scope){
 const period=trim(scope.period),code=currency(scope.currency);
 if(!period||!code)return [];
 const grouped=new Map();
 for(const [rows,side] of [[base,'base'],[next,'next']]){
  for(const row of rows){
   if(!usable(row))continue;
   const [p,c]=rowScope(row);
   if(p!==period||c!==code)continue;
   const [statement,category,item]=[row.statement,row.category,row.item].map(trim);
   if(!item)continue;
   const key=JSON.stringify([statement,category,item]);
   const line=grouped.get(key)||{statement,category,item,base:null,next:null};
   line[side]=addDecimal(line[side],decimal(row.value));
   grouped.set(key,line);
  }
 }
 return [...grouped.values()].map(row=>{
  const base=numberOfDecimal(row.base),next=numberOfDecimal(row.next);
  const delta=base!==null&&next!==null?numberOfDecimal(addDecimal(row.next,row.base,-1n)):null;
  const percentage=delta!==null&&base>0?delta/base*100:null;
  return {...row,base,next,delta,rate:Number.isFinite(percentage)?percentage:null};
 }).sort((a,b)=>a.statement.localeCompare(b.statement,'ar')||a.category.localeCompare(b.category,'ar')||a.item.localeCompare(b.item,'ar'));
}

export function makeReportSnapshot(label,text,count,created,id){
 const name=trim(label);
 if(!name||name.length>80||typeof text!=='string'||!text||new Blob([text]).size>maxBytes||!Number.isSafeInteger(count)||count<1||
   !Number.isSafeInteger(created)||created<1||typeof id!=='string'||!id)throw Error('invalid report snapshot');
 return {id,name,text,count,created};
}

export function openReportArchive(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('analis-local-report-archive',1);
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('reports',{keyPath:'id'});
   request.result.createObjectStore('report-payloads');
  };
  let resolved=false;
  request.onblocked=()=>{resolved=true;reject(Error('database blocked'))};
  request.onerror=()=>{resolved=true;reject(request.error)};
  request.onsuccess=()=>{if(resolved){request.result.close();return}request.result.onversionchange=()=>request.result.close();resolve(request.result)};
 });
}
async function archiveTransaction(stores,mode,operation){
 const db=await openReportArchive();
 try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,mode),request=operation(tx);
   tx.oncomplete=()=>resolve(request.result);
   tx.onabort=()=>reject(tx.error||request.error||Error('archive transaction failed'));
  })}finally{db.close()}
}
const archiveStores=['reports','report-payloads'];
export function saveReport({text,...meta}){
 return archiveTransaction(archiveStores,'readwrite',tx=>{
  tx.objectStore('report-payloads').add(text,meta.id);
  return tx.objectStore('reports').add(meta);
 });
}
export const loadReports=()=>archiveTransaction(['reports'],'readonly',tx=>tx.objectStore('reports').getAll());
export const loadReportText=id=>archiveTransaction(['report-payloads'],'readonly',tx=>tx.objectStore('report-payloads').get(id));
export const removeReport=id=>archiveTransaction(archiveStores,'readwrite',tx=>{
 tx.objectStore('report-payloads').delete(id);
 return tx.objectStore('reports').delete(id);
});

export function writeSnapshotComparisonCsv(lines,scope,baseName,nextName){
 const cell=v=>{
  if(v===null||v===undefined)return '""';
  const text=String(v),safe=typeof v==='string'&&/^[\s\u0000-\u001f]*[=+\-@]/u.test(text)?"'"+text:text;
  return '"'+safe.replace(/"/g,'""')+'"';
 };
 const rows=[['الفترة','العملة','القائمة','الفئة','البند',baseName,nextName,'الفرق','التغيّر %'],...lines.map(r=>[scope.period,scope.currency,r.statement,r.category,r.item,r.base,r.next,r.delta,r.rate])];
 return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}

