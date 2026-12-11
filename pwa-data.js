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
 const rows=[],rejected=[];
 records.forEach((cells,index)=>{
  const row=Object.fromEntries(columns.map(k=>[k,'']));
  mapping.forEach((k,i)=>{if(columns.includes(k))row[k]=cells[i]??''});
  row.period=digits(row.period).trim();row.item=String(row.item).trim();row.value=amount(row.value);
  row.budget=amount(row.budget);row.budgetProvided=row.budget!==null;row.currency=code(row.currency)||code(defaultCurrency);
  if(cells.length>mapping.length||!row.period||!row.item||row.value===null)rejected.push(index+1);else rows.push(row);
 });
 return {rows,rejected};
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
export function writeCsv(rows){
 const field=(v,k)=>{
  const text=String(v??'');
  const safe=['value','budget'].includes(k)||!/^[\u0000-\u0020]*[=+@\-]/.test(text)?text:"'"+text;
  return '"'+safe.replaceAll('"','""')+'"';
 };
 return '\ufeff'+[columns.join(','),...rows.map(r=>columns.map(k=>field(r[k+'Provided']===false?'':r[k],k)).join(','))].join('\r\n');
}
