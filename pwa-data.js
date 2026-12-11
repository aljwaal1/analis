export const columns=['period','statement','category','item','value','branch','costCenter','customer','cashflow','budget','currency'];
const digits=s=>String(s??'').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)-(c<='٩'?1632:1776)));
const amount=v=>{
 if(typeof v==='number')return Number.isFinite(v)?v:null;
 let s=digits(v).trim().replace(/−/g,'-').replace(/\u066c/g,',').replace(/\u066b/g,'.').replace(/^\((.+)\)$/,'-$1');
 if(!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/.test(s))return null;
 const n=Number(s.replace(/,/g,''));return Number.isFinite(n)?n:null;
};
export function readCsv(text){
 const t=text.replace(/^\ufeff/,'');
 const header=t.split(/\r?\n/,1)[0];const delimiters={',':0,';':0,'\t':0};let inHeaderQuotes=false;
 for(const c of header){if(c==='"')inHeaderQuotes=!inHeaderQuotes;else if(!inHeaderQuotes&&c in delimiters)delimiters[c]++;}
 const separator=Object.keys(delimiters).sort((a,b)=>delimiters[b]-delimiters[a])[0];
 let records=[],row=[],value='',quoted=false,closed=false;
 const cell=()=>{row.push(value);value='';closed=false};
 const line=()=>{cell();if(row.some(v=>v.trim()))records.push(row);row=[]};
 for(let i=0;i<t.length;i++){
  const c=t[i];
  if(quoted){if(c==='"'){if(t[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}else value+=c;continue;}
  if(c===separator)cell();else if(c==='\r'||c==='\n'){if(c==='\r'&&t[i+1]==='\n')i++;line();}
  else if(c==='"'&&!value&&!closed)quoted=true;
  else if(!closed&&c!=='"')value+=c;
  else if(!closed||c!==' ')throw new Error('Malformed CSV');
 }
 if(quoted)throw new Error('Unclosed CSV field');if(value||row.length||closed)line();
 const headers=records.shift();if(!headers?.length||!records.length)throw new Error('Empty table');
 return {headers,records};
}
export const required=['period','item','value'];
export function mapRows(records,mapping,defaultCurrency=''){
 const active=mapping.filter(Boolean);
 if(required.some(k=>!active.includes(k))||new Set(active).size!==active.length)throw new Error('Invalid column mapping');
 const rows=[],rejected=[],issues=[];
 records.forEach((cells,index)=>{
  const row=Object.fromEntries(columns.map(k=>[k,'']));
  mapping.forEach((k,i)=>{if(columns.includes(k))row[k]=cells[i]??''});
  row.period=digits(row.period).trim();row.item=String(row.item).trim();row.value=amount(row.value);
  row.budget=amount(row.budget);row.budgetProvided=row.budget!==null;row.currency=code(row.currency)||code(defaultCurrency);
  const problems=[];
  if(!row.period)problems.push('period');
  if(!row.item)problems.push('item');
  if(row.value===null)problems.push('value');
  if(cells.length>mapping.length)problems.push('extra');
  if(problems.length){rejected.push(index+1);issues.push({record:index+1,problems});}else rows.push(row);
 });
 return {rows,rejected,issues};
}
export const code=v=>String(v??'').trim().toUpperCase();
export const currencyScope=(rows,currency)=>rows.filter(r=>code(r.currency)===code(currency));
function precision(period){
 if(/^\d{4}$/.test(period))return 'year';
 if(/^\d{4}-Q[1-4]$/.test(period))return 'quarter';
 if(/^\d{4}-(?:0[1-9]|1[0-2])$/.test(period))return 'month';
 return '';
}
export const comparablePeriods=(periods,current)=>periods.filter(p=>p===current||precision(current)&&precision(p)===precision(current)).sort();
const quoteCsv=(value,numeric=false)=>{
 const text=String(value??'');
 const safe=numeric||!/^[\u0000-\u0020]*[=+@\-]/.test(text)?text:"'"+text;
 return '"'+safe.replaceAll('"','""')+'"';
};
const csvText=(header,records)=>'\ufeff'+[header.join(','),...records].join('\r\n');
export function writeCsv(rows){
 return csvText(columns,rows.map(r=>columns.map(k=>quoteCsv(r[k+'Provided']===false?'':r[k],['value','budget'].includes(k))).join(',')));
}

export const isRevenue=r=>/إيراد|revenue|sales/i.test(r.category+' '+r.statement);
export const isExpense=r=>/مصروف|تكلفة|expense|cost/i.test(r.category+' '+r.statement);
const quantified=(list,transform)=>list.length?list.reduce((sum,row)=>sum+transform(row.value),0):null;
const validValues=rows=>rows.filter(r=>Number.isFinite(r.value));
export function comparisonRows(input,{dimension,metric,period,currency}){
 if(!['period','branch','costCenter','customer'].includes(dimension)||
    !['revenue','expenses','profit','value'].includes(metric)||!period)return [];
 const rows=validValues(currencyScope(input,currency));
 const eligible=dimension==='period'
  ?new Set(comparablePeriods([...new Set(rows.map(r=>String(r.period)))],period).filter(p=>p<=period))
  :new Set([period]);
 const groups=new Map();
 for(const row of rows){
  if(!eligible.has(String(row.period)))continue;
  const key=String(row[dimension]||'غير محدد');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 const totals=list=>{
  const revenue=quantified(list.filter(isRevenue),Math.abs),expenses=quantified(list.filter(isExpense),Math.abs);
  if(metric==='revenue')return revenue;
  if(metric==='expenses')return expenses;
  if(metric==='profit')return revenue===null||expenses===null?null:revenue-expenses;
  return quantified(list,Math.abs);
 };
 const entries=[...groups].map(([key,list])=>[key,totals(list)]);
 return dimension==='period'?entries.sort(([a],[b])=>a.localeCompare(b,'en')):entries;
}
export function writeComparisonCsv(entries,{dimension,metric,period,currency}){
 return csvText(['dimension','group','metric','selected_period','currency','value'],entries.map(([group,value])=>
  [dimension,group,metric,period,currency,Number.isFinite(value)?value:''].map((field,i)=>quoteCsv(field,i===5)).join(',')));
}
export function classifiedCash(rows,expense=isExpense){
 const flows={operating:[],investing:[],financing:[]};
 for(const row of validValues(rows)){
  const tag=String(row.cashflow??'').trim();
  if(/^(?:تشغيلي(?:ة)?|operating)$/i.test(tag))flows.operating.push(expense(row)?-Math.abs(row.value):row.value);
  else if(/^(?:استثماري(?:ة)?|investing)$/i.test(tag))flows.investing.push(row.value);
  else if(/^(?:تمويلي(?:ة)?|financing)$/i.test(tag))flows.financing.push(row.value);
 }
 const [operating,investing,financing]=Object.values(flows).map(values=>values.length?values.reduce((a,b)=>a+b,0):null);
 const available=[operating,investing,financing].filter(v=>v!==null);
 return {operating,investing,financing,net:available.length?available.reduce((a,b)=>a+b,0):null};
}
export function financialRatios(rows){
 rows=validValues(rows);
 const norm=text=>String(text??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
 const exact=(...names)=>{
  const candidates=rows.filter(row=>names.includes(norm(row.item)));
  // Duplicate totals may represent a consolidated row plus branches. Do not select or add arbitrarily.
  return candidates.length===1?candidates[0].value:null;
 };
 const ca=exact('إجمالي الأصول المتداولة','اجمالي الأصول المتداولة','current assets','total current assets');
 const inv=exact('المخزون','inventory'),cash=exact('النقدية','النقد','cash','cash and cash equivalents','النقد وما في حكمه');
 const cl=exact('إجمالي الخصوم المتداولة','اجمالي الخصوم المتداولة','current liabilities','total current liabilities');
 const ta=exact('إجمالي الأصول','اجمالي الأصول','total assets');
 const tl=exact('إجمالي الخصوم','اجمالي الخصوم','total liabilities');
 const eq=exact('حقوق الملكية','إجمالي حقوق الملكية','equity','total equity');
 const interest=exact('مصروف الفوائد','interest expense');
 const cost=exact('تكلفة المبيعات','تكلفة البضاعة المباعة','cost of sales','cost of goods sold','cogs');
 const rev=quantified(rows.filter(isRevenue),Math.abs),exp=quantified(rows.filter(isExpense),Math.abs);
 const use=(a,b,f)=>a===null||b===null?null:f(a,b);
 const add=(a,b)=>use(a,b,(x,y)=>x+y), subtract=(a,b)=>use(a,b,(x,y)=>x-y);
 const abs=v=>v===null?null:Math.abs(v);
 const divide=(a,b,scale=1)=>use(a,b,(x,y)=>y===0?null:x/y*scale);
 const op=classifiedCash(rows).operating,profit=subtract(rev,exp),wc=subtract(ca,cl);
 const annual=rows.length&&rows.every(row=>/^\d{4}$/.test(String(row.period)));
 return [
  ['رأس المال العامل',wc,'السيولة','قيمة'],
  ['نسبة التداول',divide(ca,cl),'السيولة','مرة'],
  ['النسبة السريعة',divide(subtract(ca,inv),cl),'السيولة','مرة'],
  ['نسبة النقدية',divide(cash,cl),'السيولة','مرة'],
  ['هامش نتيجة الفترة',divide(profit,rev,100),'الربحية','%'],
  ['العائد على الأصول (رصيد الفترة)',divide(profit,ta,100),'الربحية','%'],
  ['العائد على حقوق الملكية (رصيد الفترة)',divide(profit,eq,100),'الربحية','%'],
  ['نتيجة الفترة إلى الخصوم وحقوق الملكية',divide(profit,add(eq,tl),100),'الهيكل','%'],
  ['دوران الأصول (رصيد الفترة)',divide(rev,ta),'النشاط','مرة'],
  ['دوران رأس المال العامل (رصيد الفترة)',divide(rev,wc),'النشاط','مرة'],
  ['دوران المخزون (رصيد الفترة)',divide(abs(cost),inv),'النشاط','مرة'],
  ['أيام المخزون (تقدير سنوي)',annual?divide(inv,abs(cost),365):null,'النشاط','يوم'],
  ['الخصوم إلى الأصول',divide(tl,ta,100),'المديونية','%'],
  ['الخصوم إلى حقوق الملكية',divide(tl,eq),'المديونية','مرة'],
  ['نسبة الملكية',divide(eq,ta,100),'المديونية','%'],
  ['تغطية الفوائد',divide(exact('الربح قبل الفوائد والضرائب','ebit'),abs(interest)),'المديونية','مرة'],
  ['التدفق التشغيلي إلى الخصوم المتداولة',divide(op,cl),'التدفقات','مرة'],
  ['التدفق التشغيلي للأصول',divide(op,ta,100),'التدفقات','%'],
  ['جودة الأرباح',divide(op,profit),'التدفقات','مرة'],
  ['هامش التدفق التشغيلي',divide(op,rev,100),'التدفقات','%'],
  ['المصروفات إلى الإيرادات',divide(exp,rev,100),'الكفاءة','%'],
  ['الأصول المتداولة إلى الأصول',divide(ca,ta,100),'الهيكل','%'],
  ['الخصوم المتداولة إلى الخصوم',divide(cl,tl,100),'الهيكل','%'],
  ['صافي الأصول',subtract(ta,tl),'الهيكل','قيمة']
 ];
}

const backupFormat='Analis-finance-backup';
export const writeFinanceBackup=(rows,source)=>JSON.stringify({format:backupFormat,version:1,source:source==='sample'?'sample':'personal',rows},null,2);
export function readFinanceBackup(text){
 const value=JSON.parse(text.replace(/^\ufeff/,''));
 const legacy=Array.isArray(value);
 if(!legacy&&(value?.format!==backupFormat||value.version!==1||!['sample','personal'].includes(value.source)))throw new Error('Unsupported backup');
 const records=legacy?value:value.rows;
 if(!Array.isArray(records)||!records.length)throw new Error('Empty backup');
 const textFields=columns.filter(key=>!['value','budget'].includes(key));
 const rows=records.map(record=>{
  if(!record||typeof record!=='object'||Array.isArray(record)||!Number.isFinite(record.value)||
     typeof record.period!=='string'||!record.period.trim()||typeof record.item!=='string'||!record.item.trim()||
     textFields.some(key=>record[key]!=null&&typeof record[key]!=='string')||
     (record.budget!=null&&!Number.isFinite(record.budget))||
     (record.budgetProvided!==undefined&&typeof record.budgetProvided!=='boolean')||
     (record.budgetProvided===true&&!Number.isFinite(record.budget)))throw new Error('Invalid entry');
  const budgetProvided=record.budgetProvided??Number.isFinite(record.budget);
  return {...Object.fromEntries(textFields.map(key=>[key,record[key]??''])),
   value:record.value,budget:budgetProvided?record.budget:null,budgetProvided};
 });
 return {rows,source:legacy?'personal':value.source};
}
