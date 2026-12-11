import { analyzePeriod, comparePeriods, normalizeLabel, periodRank, previousComparablePeriod, readRows } from './executive-engine.js';

const finite=Number.isFinite;
const minus=(a,b)=>finite(a)&&finite(b)?a-b:null;
const divide=(a,b,scale=1)=>finite(a)&&finite(b)&&b>0?a/b*scale:null;
const change=(v,p)=>divide(minus(v,p),p,100);
const amount=(r,f)=>r[f+'Provided']===false||!finite(r[f])?null:r[f];
const code=r=>r.currencyProvided===false?null:String(r.currency??'').trim().toUpperCase()||null;
const inPeriod=(rows,p,c)=>rows.filter(r=>r.period===p&&code(r)===c);
const businessDimensions=['branch','costCenter','customer'];
const labelOf=(r,dim)=>String(r[dim]??'').trim();
const totalToken = value=>/^(?:all|total|overall|الكل|الاجمالي|جميع الفروع)$/.test(normalizeLabel(value));
export const rowMoney=(r,field)=>({value:amount(r,field),currency:code(r)});

function context(rows,period,currency){
 const now=analyzePeriod(rows,period,currency?{currency}:{});
 const status=now.status==='ok'&&!now.currency?'currency-unconfirmed':now.status;
 return {now,status,period,currency:now.currency??null,currencies:now.currencies.filter(Boolean)};
}
const valueFor=(a,k)=>k==='budgetVariance'?a.budget.revenue?.variance:k==='value'?a.metrics.netCashFlow:a.metrics[k];
const comparableBasis=(a,b,k)=>{
 const one=id=>a.basis[id]===b.basis[id];
 if(k==='profit') return one('profit')&&(a.basis.profit==='reported'||(one('revenue')&&one('expenses')));
 if(k==='budgetVariance') return one('revenue');
 if(k==='revenue'||k==='expenses') return one(k);
 return true;
};

export function compareScoped(rows,period,currency,dimension,metric){
 const x=context(rows,period,currency), finish=items=>({status:x.status,currency:x.currency,items});
 if(x.status!=='ok') return finish([]);
 if(dimension==='period'){
  const bound=periodRank(period);
  if(!bound)return {status:'unsupported-period',currency:x.currency,items:[]};
  const groups=new Map();
  for(const label of new Set(rows.map(r=>r.period))){
   const key=periodRank(label);
   if(key?.frequency!==bound.frequency||key.index>bound.index)continue;
   if(!groups.has(key.index))groups.set(key.index,[]);
   groups.get(key.index).push(label);
  }
  if(groups.get(bound.index)?.length!==1)return {status:'ambiguous-period',currency:x.currency,items:[]};
  const items=[];
  for(const [,labels] of [...groups].sort(([a],[b])=>a-b)){
   if(labels.length!==1)continue;
   const a=analyzePeriod(rows,labels[0],{currency:x.currency});
   if(a.status!=='ok'||!comparableBasis(x.now,a,metric))continue;
   const value=valueFor(a,metric);
   if(finite(value))items.push({label:labels[0],value});
  }
  return finish(items);
 }
 if(!['branch','costCenter','customer','category'].includes(dimension))return finish([]);
 const groups=new Map();
 for(const r of inPeriod(rows,period,x.currency)){
  const label=labelOf(r,dimension), k=normalizeLabel(label);
  if(!k||totalToken(k))continue;
  if(!groups.has(k))groups.set(k,{label,rows:[]});
  // Within a selected group, omit that dimension from the scope hierarchy;
  // the engine can then prefer group totals to more granular breakdowns.
  groups.get(k).rows.push(businessDimensions.includes(dimension)?{...r,[dimension]:''}:r);
 }
 const items=[...groups.values()].flatMap(group=>{
  const a=analyzePeriod(group.rows,period,{currency:x.currency});
  const value=a.status==='ok'?valueFor(a,metric):null;
  return finite(value)?[{label:group.label,value}]:[];
 }).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));
 return finish(items);
}

const ratioDefs=[
 ['currentRatio','liquidity','نسبة التداول','x','الأصول المتداولة ÷ الالتزامات المتداولة.'],
 ['quickRatio','liquidity','النسبة السريعة','x','النقد وما في حكمه والذمم المدينة ÷ الالتزامات المتداولة؛ يعتمد على البنود المتاحة.'],
 ['cashRatio','liquidity','النسبة النقدية','x','النقد وما في حكمه ÷ الالتزامات المتداولة.'],
 ['workingCapital','liquidity','رأس المال العامل','money','الأصول المتداولة ناقص الالتزامات المتداولة.'],
 ['netMargin','profitability','هامش نتيجة الفترة','%','النتيجة المبلّغ عنها أو المحسوبة من البنود المتاحة ÷ الإيرادات.'],
 ['roa','profitability','العائد على الأصول','%','نتيجة الفترة ÷ متوسط رصيد الأصول أول وآخر الفترة، دون تحويل إلى معدل سنوي.'],
 ['roe','profitability','العائد على حقوق الملكية','%','نتيجة الفترة ÷ متوسط حقوق الملكية أول وآخر الفترة؛ يتطلب رصيدين موجبين.'],
 ['expenseShare','profitability','نسبة المصروفات للإيرادات','%','المصروفات المحددة ÷ الإيرادات.'],
 ['debtRatio','leverage','الالتزامات إلى الأصول','%','إجمالي الالتزامات ÷ إجمالي الأصول، لا الديون التمويلية فقط.'],
 ['debtToEquity','leverage','الديون التمويلية إلى حقوق الملكية','x','الديون التمويلية المبلّغ عنها ÷ حقوق الملكية.'],
 ['equityRatio','leverage','حقوق الملكية إلى الأصول','%','حقوق الملكية ÷ إجمالي الأصول.'],
 ['assetTurnover','efficiency','دوران الأصول','x','الإيرادات ÷ متوسط الأصول بين فترتين متتاليتين.'],
 ['expenseBudget','efficiency','استهلاك موازنة المصروفات','%','المصروفات الفعلية ÷ موازنة المصروفات في نطاق البنود نفسه.'],
 ['revenueBudget','efficiency','تحقق موازنة الإيرادات','%','الإيرادات الفعلية ÷ الموازنة الإيرادية في نطاق البنود نفسه.'],
 ['revenueGrowth','growth','نمو الإيرادات','%','تغير الإيرادات مقارنة بفترة سابقة مماثلة؛ الأساس السابق يجب أن يكون موجبًا.'],
 ['expenseGrowth','growth','نمو المصروفات','%','تغير المصروفات مقارنة بفترة سابقة مماثلة؛ الأساس السابق يجب أن يكون موجبًا.'],
 ['profitGrowth','growth','نمو نتيجة الفترة','%','تغير نتيجة الفترة مقارنة بفترة سابقة مماثلة؛ لا تعرض النسبة انطلاقًا من خسارة أو صفر.'],
 ['cashGrowth','growth','نمو النقدية','%','تغير رصيد النقدية مقارنة بفترة سابقة مماثلة؛ الأساس السابق يجب أن يكون موجبًا.'],
];
const average=(a,b)=>finite(a)&&a>0&&finite(b)&&b>0?(a+b)/2:null;
function ratiosAt(rows,period,currency,now){
 const previous=previousComparablePeriod(rows,period);
 const comparable=comparePeriods(rows,period,previous,{currency});
 const prior=comparable.comparable?analyzePeriod(rows,previous,{currency}).metrics:{};
 const m=now.metrics, budget=now.budget;
 return { ...now.ratios,
  roa:divide(m.profit, average(m.assets,prior.assets),100),
  roe:divide(m.profit, average(m.equity,prior.equity),100),
  expenseShare:divide(m.expenses,m.revenue,100), equityRatio:divide(m.equity,m.assets,100),
  assetTurnover:divide(m.revenue,average(m.assets,prior.assets)),
  expenseBudget:divide(budget.expenses?.actual,budget.expenses?.planned,100),
  revenueBudget:divide(budget.revenue?.actual,budget.revenue?.planned,100),
  revenueGrowth:comparable.metrics.revenue?.percent, expenseGrowth:comparable.metrics.expenses?.percent,
  profitGrowth:comparable.metrics.profit?.percent, cashGrowth:comparable.metrics.cash?.percent
 };
}
export function ratioSnapshot(rows,period,currency){
 const x=context(rows,period,currency);
 if(x.status!=='ok')return {status:x.status,currency:x.currency,items:[]};
 const p=previousComparablePeriod(rows,period);
 const c=comparePeriods(rows,period,p,{currency:x.currency});
 const prior=c.comparable?analyzePeriod(rows,p,{currency:x.currency}):null;
 const now=ratiosAt(rows,period,x.currency,x.now), b=prior?ratiosAt(rows,p,x.currency,prior):{};
 const blocked=new Set(c.suppressedMetrics);
 const incompatible={roa:['profit'],roe:['profit'],assetTurnover:['revenue'],expenseShare:['expenses','revenue'],expenseBudget:['expenses'],revenueBudget:['revenue']};
 const items=ratioDefs.map(([id,group,name,unit,desc])=>{
  const value=finite(now[id])?now[id]:null;
  const previous = group!=='growth'&&finite(b[id])&&!(id in c.ratios && c.ratios[id]===null)&&!incompatible[id]?.some(key=>blocked.has(key))?b[id]:null;
  return {id,group,name,unit,desc,value,previous,change:minus(value,previous)};
 });
 return {status:'ok',currency:x.currency,items};
}

function groupAccounts(rows) {
 const groups=new Map();
 for(const r of rows){
  const label=labelOf(r,'item'), key=normalizeLabel(label);
  if(!key)continue;
  if(!groups.has(key))groups.set(key,{label,rows:[]});
  groups.get(key).rows.push(r);
 }
 return new Map([...groups].map(([key,g])=>[key,{label:g.label,value:readRows(g.rows)}]));
}

export function statementSnapshot(rows,period,currency,type){
 const x=context(rows,period,currency);
 const empty={status:x.status,currency:x.currency,previous:null,denominator:null,items:[]};
 if(x.status!=='ok')return empty;
 const accountRows=p=>inPeriod(rows,p,x.currency).filter(r=>r.statement===type);
 const previous=previousComparablePeriod(rows,period);
 const comp=comparePeriods(rows,period,previous,{currency:x.currency});
 const prev=comp.comparable&&accountRows(previous).length?previous:null;
 const prior=prev?groupAccounts(accountRows(prev)):new Map();
 const denominator=type==='income'?x.now.metrics.revenue:type==='balance'?x.now.metrics.assets:null;
 const items=[...groupAccounts(accountRows(period))].map(([key,a])=>{
  const previous=prior.get(key)?.value??null;
  const diff=minus(a.value,previous);
  return {...a,previous,change:diff,percent:change(a.value,previous),vertical:divide(a.value,denominator,100)};
 }).sort((a,b)=>(Math.abs(b.value??0))-(Math.abs(a.value??0)));
 return {status:'ok',currency:x.currency,previous:prev,denominator,items};
}
