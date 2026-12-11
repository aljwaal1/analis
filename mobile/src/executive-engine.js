// Pure, offline engine. Inputs are normalized statement rows; null means
// unavailable/ambiguous, not zero. No currency conversion is inferred.
export const normalizeLabel = value => String(value ?? '').trim().toLowerCase()
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u064B-\u065F\u0670ـ]/g, '').replace(/[\s_–—-]+/g, ' ');
const finite = Number.isFinite;
const total = values => values.reduce((a, b) => a + b, 0);
const add = (...values) => values.every(finite) ? total(values) : null;
const sub = (a, b) => finite(a) && finite(b) ? a - b : null;
const div = (a, b, scale = 1) => finite(a) && finite(b) && b > 0 ? a / b * scale : null;
const currencyOf = row => row.currencyProvided === false ? null : String(row.currency ?? '').trim().toUpperCase() || null;
const amountAvailable = row => finite(row.value) && row.valueProvided !== false;
const N = (row, key = 'item') => normalizeLabel(row[key]);
const meaningful = x => String(x ?? '').trim() && !/^(?:all|total|overall|الكل|الاجمالي|جميع الفروع)$/.test(normalizeLabel(x));
const dimensions = ['branch', 'costCenter', 'customer'];
const hasDimensions = row => dimensions.some(key => meaningful(row[key]));
const matches = (row, pattern) => pattern.test(N(row));

const names = {
  revenue: /^(?:(?:total |net )?(?:revenues?|sales|turnover)|(?:اجمالي |صافي )?(?:الايرادات|المبيعات))$/,
  expense: /^(?:(?:total )?(?:expenses|costs)|(?:اجمالي )?(?:المصروفات|التكاليف))$/,
  grossProfit: /^(?:gross profit|مجمل الربح|اجمالي الربح|مجمل الخساره)$/,
  operatingProfit: /^(?:operating (?:profit|income|loss)|ebit|الربح التشغيلي|صافي الربح التشغيلي)$/,
  profit: /^(?:net (?:profit|income|loss)(?: after tax)?|profit for the period|صافي الربح|صافي الارباح|صافي الخساره|صافي ربح الفتره)$/,
  cogs: /^(?:cogs|cost of (?:sales|goods sold|revenue)|تكلفه المبيعات|تكلفه البضاعه المباعه|تكلفه الايرادات)$/,
  operatingExpense: /^(?:total operating expenses|operating expenses|opex|المصروفات التشغيليه|اجمالي المصروفات التشغيليه)$/,
  assets: /^(?:total assets|اجمالي الاصول|مجموع الاصول)$/,
  currentAssets: /^(?:(?:total )?current assets|(?:اجمالي |مجموع )?الاصول المتداوله)$/,
  currentLiabilities: /^(?:(?:total )?current liabilities|(?:اجمالي |مجموع )?(?:الخصوم|الالتزامات) المتداوله)$/,
  liabilities: /^(?:total liabilities|(?:اجمالي |مجموع )(?:الخصوم|الالتزامات))$/,
  equity: /^(?:(?:total )?(?:equity|shareholders'? equity)|(?:اجمالي |مجموع )?حقوق الملكيه)$/,
  cash: /^(?:cash|cash and cash equivalents|النقديه|النقد(?:يه)? وما في حكمه(?:ا)?|النقد ومعادلاته)$/,
  inventory: /^(?:inventory|inventories|المخزون|مخزون|اجمالي المخزون)$/,
  receivables: /^(?:trade receivables|accounts receivable|الذمم المدينه|الذمم التجاريه المدينه)$/,
  payables: /^(?:trade payables|accounts payable|الذمم الدائنه|الذمم التجاريه الدائنه)$/,
  debt: /^(?:interest bearing debt|total debt|اجمالي الدين|اجمالي القروض)$/,
  interest: /^(?:interest expense|finance costs|مصروف الفائده|تكاليف التمويل)$/,
  ebitda: /^(?:ebitda|الربح قبل الفوائد والضرائب والاهلاك والاطفاء)$/,
  purchases: /^(?:net credit purchases|credit purchases|المشتريات الاجله|صافي المشتريات الاجله)$/,
  creditSales: /^(?:net credit sales|credit sales|المبيعات الاجله|صافي المبيعات الاجله)$/,
  capex: /^(?:capital expenditure|capex|purchase of property plant and equipment|شراء اصول|شراء اصول ثابته|النفقات الراسماليه)$/,
};
const isSubtotal = row => Object.values(names).some(rx => matches(row, rx)) ||
  /^(?:total |net (?:cash flow|income|profit)\b|subtotal\b|اجمالي(?: |$)|مجموع(?: |$)|صافي (?:التدفق|الربح|الخساره))/.test(N(row));

function kind(row) {
  if (row.statement !== 'income') return null;
  if (matches(row,names.revenue)) return 'revenue';
  if (matches(row,names.expense) || matches(row,names.cogs) || matches(row,names.operatingExpense)) return 'expense';
  if ([names.grossProfit,names.operatingProfit,names.profit,names.ebitda].some(rx => matches(row,rx))) return null;
  const t = N(row,'category') + ' ' + N(row);
  if (/مصروف|تكلف|رواتب|اجور|ايجار|اهلاك|اطفاء|ضريب|expense|cost|salary|rent|depreciation|amortization|tax/.test(t)) return 'expense';
  if (/ايراد|مبيعات|revenue|sales|turnover/.test(t)) return 'revenue';
  return null;
}

// Company totals take precedence. Multiple indistinguishable totals must
// agree; conflicting values are not silently selected. Scoped rows prefer
// the single least granular partition rather than summing orthogonal views.
function selected(rows) {
  if (!rows.length) return [];
  const subset = rows.filter(row => !hasDimensions(row));
  if (subset.length) return subset;
  const groups = new Map();
  for(const row of rows) {
    const scope = dimensions.filter(key => meaningful(row[key])).join('|');
    if (!groups.has(scope)) groups.set(scope, []);
    groups.get(scope).push(row);
  }
  const keys = [...groups.keys()];
  const depth = Math.min(...keys.map(key => key.split('|').length));
  const minimum = keys.filter(key => key.split('|').length === depth);
  return minimum.length === 1 ? groups.get(minimum[0]) : null;
}

export function readRows(rows, field = 'value', sameConcept = false) {
  const picked = selected(rows);
  if (!picked?.length) return null;
  const grouped = new Map();
  for (const row of picked) {
    const value = row[field];
    if (field === 'value' ? !amountAvailable(row) : !provided(row)) return null;
    const key = JSON.stringify([sameConcept ? '' : N(row), ...dimensions.map(k => meaningful(row[k]) ? N(row,k) : '')]);
    if (grouped.has(key) && grouped.get(key) !== value) return null;
    grouped.set(key,value);
  }
  return total([...grouped.values()]);
}

const named = (rows, pattern) => readRows(rows.filter(row => matches(row,pattern)), 'value', true);
const provided = r => finite(r.budget) && (r.budgetProvided === true || (r.budgetProvided !== false && r.budget !== 0));

function incomeBucket(rows, key) {
  const totals = rows.filter(row => matches(row,names[key]));
  const details = rows.filter(row => kind(row) === key && !isSubtotal(row));
  if (totals.length) return { value:readRows(totals,'value',true), basis:'reported-total', detail:details, rows:totals };
  if (key === 'expense' && rows.some(row => matches(row,names.cogs) || matches(row,names.operatingExpense))) {
    // A known cost total can overlap detailed costs; do not infer total expenses.
    return {value:null,basis:'ambiguous-expense-subtotals',detail:details,rows:[]};
  }
  return {value:readRows(details),basis:'identified-detail',detail:details,rows:details};
}

function cashBucket(rows, type) {
  const patterns = {
    operating:/تشغيل|operat/,
    investing:/استثمار|invest/,
    financing:/تمويل|financ/
  };
  const picked = rows.filter(r => patterns[type].test(N(r,'cashflowType')+' '+N(r,'category')+' '+N(r)));
  const totals = picked.filter(r => /^(?:صافي|اجمالي|مجموع|net\b|total\b|cash flow from\b)/.test(N(r)));
  return totals.length ? readRows(totals,'value',true) : readRows(picked);
}

function budgetBucket(bucket, expense = false) {
  const converted = x => expense && finite(x) ? Math.abs(x) : x;
  const raw = readRows(bucket.rows,'budget',bucket.basis==='reported-total');
  const actual = converted(bucket.value), planned = converted(raw);
  const variance = sub(actual,planned);
  return { actual, planned, variance, variancePercent: div(variance,planned,100),
    utilization: div(actual,planned,100), remaining: sub(planned,actual),
    favorable: finite(variance) ? (expense ? variance <= 0 : variance >= 0) : null };
}

function grouped(rows, dimension, positive = false) {
  const groups = new Map();
  for (const r of rows) {
    const label = N(r,dimension);
    if (!meaningful(label)) continue;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(r);
  }
  return [...groups.entries()].flatMap(([key,valueRows]) => {
    const value = readRows(valueRows);
    return finite(value) ? [{key,label:valueRows[0][dimension],value: positive ? Math.abs(value) : value}] : [];
  }).sort((a,b) => b.value-a.value || a.key.localeCompare(b.key));
}

function shares(entries, denominator) {
  return entries.map(row => ({...row, share: div(row.value,denominator,100)}));
}

function concentration(revenueBucket) {
  const customers = grouped(revenueBucket.detail,'customer');
  const allocated = total(customers.map(row => row.value));
  const base = revenueBucket.value;
  // Don't report company concentration if allocated values overlap scope.
  const ok = finite(base) && base > 0 && allocated >= 0 && allocated <= base + Math.max(1e-8,base*1e-9) &&
    customers.every(x=>x.value >= 0);
  return { customers:shares(customers,ok ? base : null), coverage: ok ? div(allocated,base,100) : null,
    topFiveShare:ok && customers.length ? div(total(customers.slice(0,5).map(x=>x.value)),base,100):null,
    largestShare:ok && customers.length ? div(customers[0].value,base,100):null };
}

function describeHealthCoverage(metrics = {}, warnings = []) {
  const {currentAssets,currentLiabilities,profit,revenue,operatingCash,equity,liabilities,assets} = metrics;
  const make = (id,rule,observations,eligible,flagged) => ({
    id,rule,observations:observations.map(x => finite(x) ? x : null),
    status:eligible ? flagged ? 'flagged' : 'observed' : 'unavailable'
  });
  const checks = [
    make('liquidity','current-assets-below-current-liabilities',[currentAssets,currentLiabilities],
      finite(currentAssets) && currentAssets >= 0 && finite(currentLiabilities) && currentLiabilities >= 0,currentAssets < currentLiabilities),
    make('profitability','reported-or-derived-net-loss',[profit,revenue],
      finite(profit) && finite(revenue) && revenue >= 0,profit < 0),
    make('cashGeneration','negative-operating-cash',[operatingCash,profit],finite(operatingCash),operatingCash < 0),
    make('capital','nonpositive-equity-in-reconciled-balance',[equity,liabilities,assets],
      finite(equity) && finite(liabilities) && liabilities >= 0 && finite(assets) && assets > 0 && !warnings.includes('unbalanced'),
      equity <= 0)
  ];
  const available = checks.filter(x => x.status !== 'unavailable').length;
  return {method:'diagnostic-coverage-v1',score:null,available,total:checks.length,
    reason:available === checks.length ? 'no-industry-benchmark' : 'incomplete-inputs',checks};
}

export function analyzePeriod(rows, period, {currency} = {}) {
  const basis = rows.filter(row => period && String(row.period) === String(period));
  const currencies = [...new Set(basis.filter(amountAvailable).map(currencyOf))];
  const selectedCurrency = currency ? currencyOf({currency}) : currencies[0];
  const selectedRows = basis.filter(row => currencyOf(row) === selectedCurrency);
  if (!selectedRows.some(amountAvailable) || (!currency && currencies.length > 1)) {
    return {status: !currency && currencies.length > 1 ? 'mixed-currency' : 'no-data',currency:null,
      currencies,warnings:[],metrics:{},ratios:{},budget:{},comparisons:{},concentration:{},pareto:[],risks:[],healthCoverage:describeHealthCoverage()};
  }
  const income=selectedRows.filter(r=>r.statement==='income'),
    balance=selectedRows.filter(r=>r.statement==='balance'),
    cashflow=selectedRows.filter(r=>r.statement==='cashflow');
  const rev = incomeBucket(income,'revenue'), exp = incomeBucket(income,'expense');
  const revenue = rev.value, expenses = finite(exp.value) ? Math.abs(exp.value) : null,
    assets = named(balance,names.assets), currentAssets = named(balance,names.currentAssets),
    currentLiabilities = named(balance,names.currentLiabilities), inventory = named(balance,names.inventory),
    cash = named(balance,names.cash), liabilities = named(balance,names.liabilities),
    equity = named(balance,names.equity), debt = named(balance,names.debt),
    receivables = named(balance,names.receivables), payables = named(balance,names.payables),
    cogs = named(income,names.cogs), opex = named(income,names.operatingExpense),
    interest = named(income,names.interest), ebitda = named(income,names.ebitda),
    profit = income.some(r=>matches(r,names.profit)) ? named(income,names.profit) : sub(revenue, expenses),
    grossProfit = income.some(r=>matches(r,names.grossProfit)) ? named(income,names.grossProfit) : sub(revenue,finite(cogs)?Math.abs(cogs):null),
    operatingProfit = income.some(r=>matches(r,names.operatingProfit)) ? named(income,names.operatingProfit) : sub(grossProfit,finite(opex)?Math.abs(opex):null),
    operatingCash = cashBucket(cashflow,'operating'), investingCash = cashBucket(cashflow,'investing'),
    financingCash = cashBucket(cashflow,'financing'), capex = named(cashflow,names.capex),
    workingCapital = sub(currentAssets,currentLiabilities), netCashFlow = add(operatingCash,investingCash,financingCash),
    freeCashFlow = sub(operatingCash,finite(capex)?Math.abs(capex):null);
  const metrics={revenue,expenses,grossProfit,operatingProfit,profit,assets,currentAssets,currentLiabilities,
    inventory,cash,liabilities,equity,debt,receivables,payables,workingCapital,operatingCash,investingCash,financingCash,
    netCashFlow,freeCashFlow,ebitda, profitMargin:div(profit,revenue,100)};
  const ratios={
    currentRatio:div(currentAssets,currentLiabilities),quickRatio:div(add(cash,receivables),currentLiabilities),
    cashRatio:div(cash,currentLiabilities),workingCapital,grossMargin:div(grossProfit,revenue,100),
    operatingMargin:div(operatingProfit,revenue,100),netMargin:metrics.profitMargin,ebitdaMargin:div(ebitda,revenue,100),
    debtRatio:div(liabilities,assets,100),debtToEquity:div(debt,equity),equityMultiplier:div(assets,equity),
    interestCoverage:div(operatingProfit,finite(interest)?Math.abs(interest):null),
    netDebtToEbitda:div(sub(debt,cash),ebitda),operatingCashToProfit:div(operatingCash,profit)};
  const budget={revenue:budgetBucket(rev),expenses:budgetBucket(exp,true)};
  const concentrationData = concentration(rev);
  const warnings=[];
  if (selectedRows.some(row => !amountAvailable(row))) warnings.push('missing-amounts');
  if (!income.length) warnings.push('missing-income');
  if (!balance.length) warnings.push('missing-balance');
  if (!cashflow.length) warnings.push('missing-cashflow');
  if (!selectedCurrency) warnings.push('currency-unspecified');
  if (finite(assets) && finite(liabilities) && finite(equity) &&
      Math.abs(assets-liabilities-equity)>Math.max(.01,Math.abs(assets)*.0001)) warnings.push('unbalanced');
  if (revenue == null && income.length) warnings.push('revenue-unavailable');
  if (expenses == null && income.length) warnings.push('expenses-unavailable');
  const risks=[];
  if (finite(ratios.currentRatio) && ratios.currentRatio < 1) risks.push({code:'current-ratio-below-one',severity:'high',value:ratios.currentRatio});
  if (finite(operatingCash) && operatingCash<0) risks.push({code:'negative-operating-cash',severity:profit>0?'high':'medium',value:operatingCash});
  if (budget.expenses.favorable === false) risks.push({code:'expense-budget-overrun',severity:budget.expenses.variancePercent>10?'high':'medium',value:budget.expenses.variance});
  if (concentrationData.largestShare>=30) risks.push({code:'customer-concentration',severity:concentrationData.largestShare>=50?'high':'medium',value:concentrationData.largestShare});
  const expenseItems=shares(grouped(exp.detail,'item',true),expenses);
  const safeExpenseShares=expenseItems.every(item=>item.share==null || (item.share>=0 && item.share<=100)) &&
    (!finite(expenses) || total(expenseItems.map(item=>item.value))<=expenses+Math.max(.01,expenses*1e-9));
  let cumulative = 0;
  const pareto=expenseItems.map(item=>{
    cumulative += item.share ?? 0;
    return {...item,share:safeExpenseShares?item.share:null,cumulativeShare:safeExpenseShares && item.share!=null?cumulative:null};
  });
  const comparisons=Object.fromEntries(['branch','costCenter'].map(dimension=>[dimension,{
    revenue:grouped(rev.detail,dimension), expenses:grouped(exp.detail,dimension,true)
  }]));
  return {status:'ok',currency:selectedCurrency,currencies,warnings,metrics,ratios,budget,comparisons,
    concentration:concentrationData,pareto,risks,healthCoverage:describeHealthCoverage(metrics,warnings), basis:{revenue:rev.basis,expenses:exp.basis,
      grossProfit:income.some(r=>matches(r,names.grossProfit))?'reported':'derived',
      operatingProfit:income.some(r=>matches(r,names.operatingProfit))?'reported':'derived',
      profit:income.some(r=>matches(r,names.profit))?'reported':'identified-income-less-expenses'},
    detail:{revenue:grouped(rev.detail,'item'),expenses:grouped(exp.detail,'item',true)}};
}

export function periodRank(period) {
  const m = /^(\d{4})(?:-(0[1-9]|1[0-2])|-?Q([1-4]))?$/i.exec(String(period));
  if (!m) return null;
  if (m[2]) return {frequency:'month',index:Number(m[1])*12+Number(m[2])-1};
  if (m[3]) return {frequency:'quarter',index:Number(m[1])*4+Number(m[3])-1};
  return {frequency:'year',index:Number(m[1])};
}

function delta(current,previous) {
  const change=sub(current,previous);
  return {current:current??null,previous:previous??null,change,percent:div(change,previous,100),
    direction:!finite(change)?null:change>0?'up':change<0?'down':'flat'};
}

function drivers(current,previous) {
  const a=new Map(current.map(x=>[x.key,x])), b=new Map(previous.map(x=>[x.key,x]));
  return [...new Set([...a.keys(),...b.keys()])].flatMap(key=>{
    const c=a.get(key), p=b.get(key);
    // An unmatched row is not demonstrably a new/removed ledger line.
    return c&&p ? [{key,label:c.label,...delta(c.value,p.value)}] : [];
  }).sort((x,y)=>Math.abs(y.change)-Math.abs(x.change));
}

// Keep raw labels for row lookup, but compare calendar identity instead of
// lexicographic display order (annual/quarter/month labels can interleave).
function labelsAt(rows, frequency, index) {
  return [...new Set(rows.map(row => String(row.period)))].filter(label => {
    const key=periodRank(label);
    return key?.frequency===frequency && key.index===index;
  });
}

export function previousComparablePeriod(rows,current) {
  const x=periodRank(current);
  if (!x || labelsAt(rows,x.frequency,x.index).length!==1) return null;
  const labels=labelsAt(rows,x.frequency,x.index-1);
  return labels.length===1 ? labels[0] : null;
}

const ratioDependencies = {
  grossMargin:['grossProfit','revenue'],operatingMargin:['operatingProfit','revenue'],
  netMargin:['profit','revenue'],ebitdaMargin:['revenue'],interestCoverage:['operatingProfit'],
  operatingCashToProfit:['profit']
};
function compareAnalyses(rows,a,b,current,previous) {
  const x=periodRank(current), y=periodRank(previous);
  const unavailable = reason => ({comparable:false,reason,metrics:{},ratios:{},suppressedMetrics:[],revenueDrivers:[],expenseDrivers:[]});
  if (!previous) return unavailable('missing-period');
  if (!x||!y) return unavailable('unsupported-period');
  if (x.frequency!==y.frequency) return unavailable('period-frequency-mismatch');
  if (x.index-y.index!==1) return unavailable('nonadjacent-period');
  if ([x,y].some(key=>labelsAt(rows,key.frequency,key.index).length>1)) return unavailable('ambiguous-period');
  if (a.status==='mixed-currency'||b.status==='mixed-currency') return unavailable('mixed-currency');
  if (a.status!=='ok'||b.status!=='ok') return unavailable('missing-data');
  if (!a.currency||!b.currency) return unavailable('currency-unconfirmed');
  if (a.currency!==b.currency) return unavailable('different-currency');

  const incompatible = key => a.basis[key]!==b.basis[key];
  const derived = key => a.basis[key]!=='reported' && b.basis[key]!=='reported';
  const revenue=incompatible('revenue'), expenses=incompatible('expenses');
  const grossProfit=incompatible('grossProfit') || (derived('grossProfit') && revenue);
  const operatingProfit=incompatible('operatingProfit') || (derived('operatingProfit') && grossProfit);
  const profit=incompatible('profit') || (derived('profit') && (revenue||expenses));
  const mask={revenue,expenses,grossProfit,operatingProfit,profit,profitMargin:profit||revenue};
  const metrics=Object.fromEntries(Object.keys(a.metrics).map(k=>[k,mask[k] ? null : delta(a.metrics[k],b.metrics[k])]));
  const ratios=Object.fromEntries(Object.keys(a.ratios).map(k=>[k,ratioDependencies[k]?.some(id=>mask[id]) ? null : delta(a.ratios[k],b.ratios[k])]));
  return {comparable:true,currency:a.currency,metrics,ratios,suppressedMetrics:Object.keys(mask).filter(k=>mask[k]),
    revenueDrivers:drivers(a.detail.revenue,b.detail.revenue), expenseDrivers:drivers(a.detail.expenses,b.detail.expenses)};
}

export function comparePeriods(rows,current,previous,options) {
  return compareAnalyses(rows,analyzePeriod(rows,current,options),analyzePeriod(rows,previous,options),current,previous);
}

const REPORT_STATEMENTS = {
  income:['revenue','expenses','grossProfit','operatingProfit','profit'],
  balance:['assets','currentAssets','cash','inventory','receivables','liabilities','currentLiabilities','payables','debt','equity','workingCapital'],
  cashflow:['operatingCash','investingCash','financingCash','netCashFlow','freeCashFlow']
};
const REPORT_RATIOS = {
  currentRatio:'multiple',quickRatio:'multiple',cashRatio:'multiple',workingCapital:'currency',
  grossMargin:'percent',operatingMargin:'percent',netMargin:'percent',ebitdaMargin:'percent',
  debtRatio:'percent',debtToEquity:'multiple',equityMultiplier:'multiple',interestCoverage:'multiple',
  netDebtToEbitda:'multiple',operatingCashToProfit:'multiple'
};
const RISK_ACTIONS = {
  'current-ratio-below-one':'review-near-term-liabilities-and-collections',
  'negative-operating-cash':'reconcile-profit-and-cash-flow',
  'expense-budget-overrun':'review-expense-variance',
  'customer-concentration':'review-customer-dependence'
};

// Stable, language-neutral report input for print/PDF and UI. Do not
// serialize imported ledger rows or infer a comparison/report date.
export function buildExecutiveReport(rows,period,previous = null,{company,currency} = {}) {
  const a=analyzePeriod(rows,period,{currency}), b=analyzePeriod(rows,previous,{currency});
  const comparison=compareAnalyses(rows,a,b,period,previous);
  const suppressed = new Set(comparison.suppressedMetrics);
  const statements=Object.fromEntries(Object.entries(REPORT_STATEMENTS).map(([statement,ids]) => {
    const denominatorId=statement==='income'?'revenue':statement==='balance'?'assets':null;
    return [statement,ids.map(id => {
      const value=a.metrics[id] ?? null;
      const verticalPercent=denominatorId ? div(value,a.metrics[denominatorId],100) : null;
      const previousVerticalPercent=denominatorId && comparison.comparable && !suppressed.has(denominatorId) && !suppressed.has(id) ? div(b.metrics[id],b.metrics[denominatorId],100) : null;
      return {id,value,verticalPercent,previousVerticalPercent,
        verticalChangePoints:sub(verticalPercent,previousVerticalPercent),comparison:comparison.metrics[id] ?? null};
    })];
  }));
  const ratios=Object.entries(REPORT_RATIOS).map(([id,unit])=>({
    id,unit,changeUnit:unit==='percent'?'percentage-points':unit,value:a.ratios[id] ?? null,
    comparison:comparison.ratios[id] ?? null
  }));
  const recommendations=a.risks.flatMap(({code:risk,severity}) =>
    RISK_ACTIONS[risk] ? [{risk,severity,action:RISK_ACTIONS[risk]}] : []);
  return {meta:{schemaVersion:1,company:String(company??'').trim(),period:period==null?null:String(period),
    previous:previous==null?null:String(previous),currency:a.currency},
    status:a.status,currencies:a.currencies,basis:a.basis ?? {}, warnings:a.warnings,
    healthCoverage:a.healthCoverage,statements,ratios,comparison,budget:a.budget,
    dimensions:a.comparisons,concentration:a.concentration,pareto:a.pareto,risks:a.risks,recommendations};
}
