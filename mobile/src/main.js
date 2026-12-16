import { arabicDisplayLocale, arabicNumberFormat, reportDateFormat } from './display-format.js';
import './style.css';
import Chart from 'chart.js/auto';
import * as XLSX from 'xlsx';
import { analyzePeriod, buildExecutiveReport, previousComparablePeriod } from './executive-engine.js';
import { compareScoped, ratioSnapshot, statementSnapshot, rowMoney } from './mobile-analysis.js';
import { executiveModel, executiveCards, riskMarkup, executiveMarkup, importedAmount, budgetView, reportMarkup } from './executive-view.js';


const FIELD_ALIASES = {
  period: ['الفترة','السنة','الشهر','التاريخ','period','year','month','date'],
  statement: ['القائمة المالية','القائمة','نوع القائمة','statement','financial statement','statement type'],
  category: ['الفئة','التصنيف','المجموعة','category','classification','group'],
  item: ['البند','الحساب','اسم الحساب','الوصف','item','account','account name','description'],
  value: ['القيمة','المبلغ','الرصيد','فعلي','value','amount','balance','actual'],
  branch: ['الفرع','الموقع','branch','location'],
  costCenter: ['مركز التكلفة','مركز الكلفة','الإدارة','القسم','cost center','department'],
  customer: ['العميل','الجهة','customer','client'],
  cashflowType: ['نوع التدفق النقدي','نوع التدفق','التدفق','cash flow type','cashflow type'],
  budget: ['الموازنة','الميزانية التقديرية','المخطط','budget','plan','planned'],
  currency: ['العملة','currency','curr']
};

const VIEW_META = {
  dashboard: ['لوحة القيادة','ملخص تنفيذي للأداء المالي وأهم التنبيهات'],
  import: ['استيراد البيانات','تحميل Excel وCSV وتوحيد الحقول تلقائيًا'],
  quality: ['جودة البيانات','فحص الاتساق والتوازن والتكرار قبل التحليل'],
  statements: ['القوائم المالية','تحليل أفقي ورأسي وتفاصيل التغير'],
  ratios: ['النسب المالية','السيولة والربحية والمديونية والكفاءة والنمو'],
  comparisons: ['المقارنات','مقارنة الفروع والفترات والعملاء ومراكز التكلفة'],
  insights: ['التحليل الذكي','تفسير النتائج وتحديد الأسباب والإجراءات المقترحة'],
  reports: ['التقارير والتصدير','تقرير إداري ونسخ احتياطي بصيغ متعددة']
};

const state = {
  rows: [],
  view: 'dashboard',
  period: '',
  charts: {},
  quality: null,
  sourceFiles: [],
  lastImportAt: null
};

const $ = (id) => document.getElementById(id);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const clean = (v) => String(v ?? '').trim();
const keyText = (v) => clean(v).toLowerCase().replace(/[\s_\-–—/\\]+/g,' ').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').trim();
const n = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = clean(v).replace(/[,٬]/g,'').replace(/[()]/g, m => m === '(' ? '-' : '').replace(/[^0-9.\-]/g,'');
  const x = Number(s);
  return Number.isFinite(x) ? x : 0;
};
const pct = (v, digits = 1) => Number.isFinite(v) ? `${v.toFixed(digits)}%` : '—';
const ratioFmt = (v, digits = 2) => Number.isFinite(v) ? v.toFixed(digits) : '—';
const uniq = (arr) => [...new Set(arr.filter(v => clean(v) !== ''))];
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const escapeHtml = (s) => clean(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function money(value,currency) {
  if(!Number.isFinite(value))return '—';
  const n=arabicNumberFormat({maximumFractionDigits:2}).format(value);
  return escapeHtml(n + (currency?' '+currency:''));
}
function number(v) { return arabicNumberFormat({maximumFractionDigits:0}).format(n(v)); }
function normalizePeriod(v) {
  // A real spreadsheet date is a day, not evidence that the amount covers
  // a month or year. Keep it separate from aggregate period labels.
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0,10);
  return clean(v).replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
}
function normalizeStatement(value, category = '') {
  // A known explicit statement always takes priority over an account/category.
  const classify=text=>{
    if (/^(?:balance|balance sheet|statement of financial position|financial position)$|ميزاني|مركز مالي/.test(text)) return 'balance';
    if (/^(?:cashflow|cash flow|cash flows|statement of cash flows)$|تدفق/.test(text)) return 'cashflow';
    if (/^(?:income|income statement|profit and loss|p l|statement of profit or loss)$|قائم.*الدخل|ارباح.*خسائر/.test(text)) return 'income';
    return null;
  };
  return classify(keyText(value)) || (clean(value)?clean(value):classify(keyText(category))) || 'غير مصنف';
}
function statementLabel(v) {
  return ({income:'قائمة الدخل',balance:'المركز المالي',cashflow:'التدفقات النقدية'})[v] || v || 'غير مصنف';
}
function rowsFor(period = state.period){ return state.rows.filter(r => !period || r.period === period); }
function periods() {
  return uniq(state.rows.map(r => r.period)).sort((a,b) => String(a).localeCompare(String(b),'ar',{numeric:true}));
}

function qualityCheck() {
  const rows = state.rows; const issues = [];
  let missing = 0, duplicates = 0, invalid = 0, unclassified = 0;
  const seen = new Set();
  rows.forEach((r) => {
    if (!r.period || !r.item) missing++;
    if (rowMoney(r,'value').value===null) invalid++;
    if (!['income','balance','cashflow'].includes(r.statement)) unclassified++;
    const k = [r.period,r.statement,r.category,r.item,r.branch,r.costCenter,r.customer,r.cashflowType,rowMoney(r,'value').value,rowMoney(r,'value').currency,rowMoney(r,'budget').value].map(keyText).join('|');
    if (seen.has(k)) duplicates++; else seen.add(k);
  });
  if (missing) issues.push({level:'error',title:`${missing} سجلًا يفتقد الفترة أو البند`,text:'هذه الحقول أساسية للتجميع الصحيح.',action:'استكمل الحقول أو احذف الصفوف غير الصالحة'});
  if (invalid) issues.push({level:'error',title:`${invalid} قيم مالية غير متاحة`,text:'توجد خلايا فارغة أو قيم تعذّر تفسيرها. لا تُحسب على أنها صفر.',action:'راجع تنسيق الأرقام والفواصل'});
  if (duplicates) issues.push({level:'warn',title:`${duplicates} سجلًا مكررًا محتملًا`,text:'قد يؤدي التكرار إلى تضخيم الإيرادات أو المصروفات.',action:'راجع المصدر قبل اعتماد التقرير'});
  if (unclassified) issues.push({level:'warn',title:`${unclassified} سجلًا بقائمة غير مصنفة`,text:'لم يتعرف التطبيق على نوع القائمة المالية.',action:'استخدم قائمة الدخل أو الميزانية أو التدفقات النقدية'});
  const currencies = uniq(rows.map(r => rowMoney(r,'value').currency));
  if(rows.some(r=>!rowMoney(r,'value').currency)) issues.push({level:'warn',title:'توجد حسابات بعملة غير مؤكدة',text:'تُعرض في المعاينة دون رمز عملة ولا تدخل المقارنات المؤكدة.',action:'حدّد عملة السجلات في المصدر'});
  if (currencies.length > 1) issues.push({level:'warn',title:`تم العثور على ${currencies.length} عملات`,text:`العملات: ${currencies.join('، ')}`,action:'وحّد العملة أو حلّل كل عملة بصورة منفصلة'});
  periods().forEach(p => {
    for(const currency of analyzePeriod(rows,p).currencies.filter(Boolean)){
      const a=analyzePeriod(rows,p,{currency}), m=a.metrics;
      if(a.warnings.includes('unbalanced')){
        const diff=Math.abs(m.assets-m.liabilities-m.equity);
        issues.push({level:'error',title:`المركز المالي غير متوازن: ${p} (${currency})`,text:`الفارق بين الأصول ومجموع الالتزامات وحقوق الملكية: ${money(diff,currency)}.`,action:'راجع الإجماليات وإشارات القيم'});
      }
    }
    const types = new Set(rowsFor(p).map(r => r.statement));
    if (!types.has('income')) issues.push({level:'warn',title:`قائمة الدخل غير موجودة للفترة ${p}`,text:'لن يمكن حساب الربحية والنمو بدقة.',action:'استورد بيانات قائمة الدخل'});
    if (!types.has('balance')) issues.push({level:'warn',title:`المركز المالي غير موجود للفترة ${p}`,text:'لن يمكن حساب السيولة والمديونية.',action:'استورد بيانات المركز المالي'});
  });
  if (!issues.length && rows.length) issues.push({level:'ok',title:'البيانات اجتازت الفحوص الأساسية',text:'لم يتم اكتشاف أخطاء مؤثرة في التحليل.',action:'يمكن متابعة إعداد التقرير'});
  const penalty = missing*3 + invalid*3 + duplicates*.8 + unclassified*1.5 + issues.filter(i=>i.level==='error').length*7 + issues.filter(i=>i.level==='warn').length*3;
  const score = rows.length ? clamp(Math.round(100 - penalty),0,100) : 0;
  return {score,issues,missing,duplicates,invalid,unclassified,rows:rows.length,periods:periods().length};
}

function normalizeRows(rawRows) {
  if (!rawRows.length) return [];
  const headers = Object.keys(rawRows[0] || {});
  const map = {};
  for (const [field,aliases] of Object.entries(FIELD_ALIASES)) {
    const found = headers.find(h => aliases.some(a => keyText(h) === keyText(a)));
    map[field] = found;
  }
  if (['period','item','value'].some(field=>!map[field])) return [];
  return rawRows.map((raw,index) => {
    const category = clean(raw[map.category]);
    const value = importedAmount(raw[map.value]);
    const budget = importedAmount(raw[map.budget]);
    const currency = clean(raw[map.currency]).toUpperCase();
    const currencyProvided=/^[A-Z]{3}$/.test(currency);
    return {
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2,8)}`,
      period: normalizePeriod(raw[map.period]),
      statement: normalizeStatement(raw[map.statement],category),
      category,
      item: clean(raw[map.item]),
      value: value ?? 0,
      valueProvided: value !== null,
      branch: clean(raw[map.branch]),
      costCenter: clean(raw[map.costCenter]),
      customer: clean(raw[map.customer]),
      cashflowType: clean(raw[map.cashflowType]),
      budget: budget ?? 0,
      budgetProvided: budget !== null,
      currency,
      currencyProvided
    };
  }).filter(r => r.period || r.item || r.value);
}

function chart(name, canvasId, config) {
  if (state.charts[name]) state.charts[name].destroy();
  const canvas = $(canvasId); if (!canvas) return;
  state.charts[name] = new Chart(canvas, {
    ...config,
    options: {
      responsive:true, maintainAspectRatio:false, locale:arabicDisplayLocale,
      interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:false},tooltip:{rtl:true,textDirection:'rtl'},...(config.options?.plugins||{})},
      scales: config.type === 'doughnut' ? undefined : {x:{grid:{display:false},ticks:{font:{size:10}}},y:{grid:{color:'#edf2f5'},ticks:{font:{size:10}}},...(config.options?.scales||{})},
      ...(config.options||{})
    }
  });
}

function renderCurrentView() {
  const render = {dashboard:renderDashboard,import:renderImport,quality:renderQuality,
    statements:renderStatements,ratios:renderRatios,comparisons:renderComparisons,
    insights:renderInsights,reports:renderReport};
  render[state.view]?.();
}

function renderAll() {
  populatePeriods();
  state.quality = qualityCheck();
  renderCurrentView();
}

function populatePeriods() {
  const ps = periods();
  if (!state.period || !ps.includes(state.period)) state.period = ps.at(-1) || '';
  ['globalPeriod','statementPeriod','ratioPeriod','comparePeriod','insightPeriod'].forEach(id => {
    const el=$(id); if(!el)return; const current=id==='globalPeriod'?state.period:(el.value||state.period);
    el.innerHTML = ps.length ? ps.map(p=>`<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`).join('') : '<option value="">لا توجد فترات</option>';
    el.value = ps.includes(current)?current:(ps.at(-1)||'');
  });
}

function kpiCard(label,value,delta,foot='',tone='') {
  const deltaClass = Number.isFinite(delta) ? (delta>=0?'up':'down') : '';
  return `<article class="kpi-card ${tone}"><div class="kpi-label">${escapeHtml(label)}</div><div class="kpi-value">${value}</div><div class="kpi-foot"><span>${escapeHtml(foot)}</span><span class="delta ${deltaClass}">${Number.isFinite(delta)?`${delta>=0?'▲':'▼'} ${pct(Math.abs(delta))}`:'—'}</span></div></article>`;
}

function executiveRows() {
  return state.rows;
}

function renderDashboard() {
  const period=state.period, rows=executiveRows();
  const {now,comparison}=executiveModel(rows,period,previousComparablePeriod(rows,period));
  const ok=now.status==='ok';
  const coverage=now.healthCoverage;
  $('healthScore').textContent=ok?`${number(coverage.available)} / ${number(coverage.total)}`:'—';
  const percent=ok ? Math.round(coverage.available/coverage.total*100) : 0;
  $('scoreRingValue').textContent=ok?number(percent)+'٪':'—';
  $('scoreRing').style.background=`conic-gradient(var(--teal-2) ${percent*3.6}deg,#ffffff24 0deg)`;
  $('healthLabel').textContent='نسبة الفحوص التي تتوفر لها بيانات، وليست درجة للصحة المالية.';
  $('kpiGrid').innerHTML = ok ? executiveCards(now,comparison) : '<div class="empty-state">لا توجد مؤشرات موحّدة لهذه الفترة. عند تعدد العملات اختر عملة في التحليل التنفيذي.</div>';
  $('executiveHeadline').textContent='التحليل التنفيذي';
  $('executiveSummary').textContent=ok?'تعكس المؤشرات البنود المتاحة فقط. «—» تعني أن القيمة غير متاحة، لا أنها صفر.':'استورد ملف Excel أو CSV، أو استخدم البيانات التجريبية.';
  $('alertsList').classList.toggle('empty-state',!ok);
  $('alertsList').innerHTML=ok?riskMarkup(now):'اختر فترة وعملة لعرض التنبيهات.';
  const frequency=p=>/^\d{4}$/.test(p)?'year':/^\d{4}-(0[1-9]|1[0-2])$/.test(p)?'month':/^\d{4}-?Q[1-4]$/i.test(p)?'quarter':'';
  const ps=frequency(period)?periods().filter(p=>frequency(p)===frequency(period)):[period];
  const trend=ok?ps.map(p=>analyzePeriod(rows,p,now.currency?{currency:now.currency}:{}))
        .map(x=>x.status==='ok'&&x.currency===now.currency?x.metrics:null):[];
  chart('trend','trendChart',{type:'line',data:{labels:ok?ps:[],datasets:[{label:'الإيرادات',data:trend.map(x=>x?.revenue??null),borderColor:'#137369',pointStyle:'circle'},{label:'المصروفات',data:trend.map(x=>x?.expenses??null),borderColor:'#a2461b',pointStyle:'triangle',borderDash:[6,3]},{label:'نتيجة الفترة',data:trend.map(x=>x?.profit??null),borderColor:'#235996',pointStyle:'rect',borderDash:[2,3]}]}});
  const exp=ok?now.pareto.filter(x=>Number.isFinite(x.share)&&x.value>=0).slice(0,6):[];
  chart('expense','expenseChart',{type:'doughnut',data:{labels:exp.map(x=>x.label),datasets:[{data:exp.map(x=>x.value),backgroundColor:['#0e9384','#2765b0','#e27d60','#c77816','#775da6','#6b7f90'],borderWidth:0}]},options:{cutout:'65%',plugins:{legend:{display:true,position:'bottom',rtl:true,labels:{boxWidth:10,font:{size:10}}}}}});
  const chartNumbers=arabicNumberFormat({maximumFractionDigits:2});
  const formatChartValue=value=>Number.isFinite(value)?escapeHtml(chartNumbers.format(value)+(now.currency?' '+now.currency:'')):'—';
  const showChartTable=(id, label, cols, entries)=>{
    $(id).innerHTML=entries.length?`<div class="table-wrap" role="region" tabindex="0" aria-label="${label}"><table><caption class="visually-hidden">${label}</caption><thead><tr>${cols.map(c=>`<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${entries.map(([name,...values])=>`<tr><th scope="row">${escapeHtml(name)}</th>${values.map(v=>`<td>${formatChartValue(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p class="empty-state">لا تتوفر بيانات قابلة للعرض.</p>';
  };
  showChartTable('trendData','قيم اتجاه الأداء',['الفترة','الإيرادات','المصروفات','نتيجة الفترة'],trend.map((metrics,i)=>[ps[i],metrics?.revenue,metrics?.expenses,metrics?.profit]));
  showChartTable('expenseData','قيم بنود المصروف',['البند','المصروف'],exp.map(x=>[x.label,x.value]));
  const target=$('budgetSummary');
  target.className=ok?'budget-summary':'budget-summary empty-state';
  if(ok) target.innerHTML=budgetView(now);
  else target.textContent='لا توجد موازنة موحّدة لهذه الفترة.';
}

function renderImport() {
  const q=state.quality||qualityCheck();
  $('importStats').innerHTML=[['السجلات',number(state.rows.length)],['الفترات',number(periods().length)],['جودة البيانات',`${q.score}%`]].map(([l,v])=>`<div class="mini-stat"><strong>${v}</strong><span>${l}</span></div>`).join('');
  const sample=state.rows.slice(-12); const fields=[['period','الفترة'],['statement','القائمة'],['category','الفئة'],['item','البند'],['value','القيمة'],['branch','الفرع'],['budget','الموازنة']];
  $('previewHead').innerHTML=`<tr>${fields.map(f=>`<th>${f[1]}</th>`).join('')}</tr>`;
  $('previewBody').innerHTML=sample.length?sample.map(r=>`<tr>${fields.map(([k])=>`<td>${k==='value'||k==='budget'?money(rowMoney(r,k).value,rowMoney(r,k).currency):escapeHtml(k==='statement'?statementLabel(r[k]):r[k])}</td>`).join('')}</tr>`).join(''):'<tr><td colspan="7" class="empty-state">لا توجد بيانات.</td></tr>';
}
function renderQuality() {
  const q=state.quality||qualityCheck();
  $('qualityScoreCards').innerHTML=[
    kpiCard('درجة الجودة',`${q.score}%`,NaN,'بعد الفحوص','success'),
    kpiCard('السجلات الناقصة',number(q.missing),NaN,'حقول أساسية',q.missing?'danger':'success'),
    kpiCard('التكرارات المحتملة',number(q.duplicates),NaN,'تحتاج مراجعة',q.duplicates?'warning':'success'),
    kpiCard('غير المصنف',number(q.unclassified),NaN,'قائمة مالية',q.unclassified?'warning':'success')
  ].join('');
  $('qualityIssues').classList.toggle('empty-state',!q.issues.length); $('qualityIssues').innerHTML=q.issues.map(i=>`<div class="quality-item"><span class="quality-badge ${i.level}">${i.level==='error'?'خطأ':i.level==='warn'?'تنبيه':'سليم'}</span><div><strong>${escapeHtml(i.title)}</strong><p>${escapeHtml(i.text)}</p></div><span class="quality-action">${escapeHtml(i.action)}</span></div>`).join('')||'لا توجد بيانات لفحصها.';
}

const scopeMessages={
  'mixed-currency':'اختر عملة واحدة. لا تُجمع العملات المختلفة.',
  'currency-unconfirmed':'عملة القائمة غير مؤكدة. حدّدها في ملف المصدر لإجراء المقارنة.',
  'ambiguous-period':'توجد تسميات متعددة للفترة نفسها. وحّد التسميات قبل مقارنة الفترات.',
  'unsupported-period':'مقارنة الفترات تتطلب سنة أو شهرًا أو ربعًا واضحًا.',
  'no-data':'لا توجد بيانات كافية في هذا النطاق.'
};
const noRows=(cols,msg)=>`<tr><td colspan="${cols}" class="empty-state">${escapeHtml(msg)}</td></tr>`;
function scopedCurrency(id,period){
  const sel=$(id), retained=sel.value, options=analyzePeriod(state.rows,period).currencies.filter(Boolean).sort();
  sel.replaceChildren(new Option('العملة تلقائيًا',''),...options.map(c=>new Option(c,c)));
  if(options.includes(retained))sel.value=retained;
  return sel.value;
}
function renderStatements() {
  const p=$('statementPeriod').value||state.period,t=$('statementType').value;
  const result=statementSnapshot(state.rows,p,scopedCurrency('statementCurrency',p),t);
  const c=result.currency, items=result.items;
  $('statementScope').textContent=scopeMessages[result.status]||
    (t==='cashflow'?'لا تُحسب نسبة رأسية موحّدة للتدفقات النقدية.':
      'النسبة الرأسية إلى '+(t==='income'?'الإيرادات':'إجمالي الأصول')+'، وليس إلى مجموع البنود والتفاصيل.');
  const largest=items.find(r=>Number.isFinite(r.value));
  $('statementCards').innerHTML=result.status==='ok'?[
    kpiCard('أساس النسبة الرأسية',money(result.denominator,c),NaN,statementLabel(t)),
    kpiCard('عدد الحسابات',number(items.length),NaN,`الفترة ${p}`),
    kpiCard('أكبر بند بالقيمة المطلقة',money(largest?.value,c),NaN,largest?.label||'—'),
    kpiCard('الفترة المماثلة',escapeHtml(result.previous||'—'),NaN,result.previous?'الفترة المتتالية السابقة':'غير متاحة')
  ].join(''):'';
  const top=items.slice(0,10);
  const graph=(id,key,color)=>chart(id,id+'Chart',{type:'bar',data:{labels:top.map(x=>x.label),datasets:[{label:'%',data:top.map(x=>x[key]),backgroundColor:color,borderRadius:8}]},options:{indexAxis:'y'}});
  graph('vertical','vertical','#0e9384');graph('horizontal','percent',top.map(x=>x.percent>=0?'#168a5b':'#c33d3d'));
  $('statementHead').innerHTML='<tr><th>البند</th><th>الحالي</th><th>السابق</th><th>التغير</th><th>نسبة التغير</th><th>النسبة الرأسية</th></tr>';
  $('statementBody').innerHTML=items.length?items.map(x=>`<tr><td>${escapeHtml(x.label)}</td><td>${money(x.value,c)}</td><td>${money(x.previous,c)}</td><td>${money(x.change,c)}</td><td>${pct(x.percent)}</td><td>${pct(x.vertical)}</td></tr>`).join(''):noRows(6,scopeMessages[result.status]||'لا توجد بيانات لهذه القائمة.');
}

function groupLabel(group){return ({liquidity:'السيولة',profitability:'الربحية',leverage:'المديونية',efficiency:'الكفاءة',growth:'النمو'})[group]||group;}
function ratioDisplay(value,unit,currency){return !Number.isFinite(value)?'—':unit==='money'?money(value,currency):unit==='%'?pct(value):`${ratioFmt(value)}×`;}
function renderRatios() {
  const p=$('ratioPeriod').value||state.period,g=$('ratioGroup').value||'all';
  const model=ratioSnapshot(state.rows,p,scopedCurrency('ratioCurrency',p));
  const ratios=model.items.filter(r=>g==='all'||r.group===g);
  $('ratioScope').textContent=scopeMessages[model.status]||'التغير في النسب المئوية يُعرض بالنقاط المئوية. لا تستخدم حدودًا عامة للحكم على الأداء.';
  $('ratioGrid').innerHTML=ratios.map(r=>{
    const f=value=>ratioDisplay(value,r.unit,model.currency);
    const delta=Number.isFinite(r.change)&&r.unit==='%'?`${r.change.toFixed(1)} نقطة مئوية`:f(r.change);
    return `<article class="ratio-card"><div class="ratio-top"><span class="ratio-group">${groupLabel(r.group)}</span><span class="ratio-rating ${Number.isFinite(r.value)?'na':'warn'}">${Number.isFinite(r.value)?'قابل للحساب':'غير متاح'}</span></div><h3>${r.name}</h3><div class="ratio-number">${f(r.value)}</div><div class="ratio-meta"><span>السابق: ${f(r.previous)}</span><span class="delta">${delta}</span></div><p>${r.desc}</p></article>`;
  }).join('')||'<div class="empty-state">لا توجد بيانات كافية لحساب النسب.</div>';
}

function renderComparisons() {
  const p=$('comparePeriod').value||state.period,dim=$('compareDimension').value,metric=$('compareMetric').value;
  const model=compareScoped(state.rows,p,scopedCurrency('compareCurrency',p),dim,metric), data=model.items;
  const metricLabel=$('compareMetric').selectedOptions[0]?.text||'', dimLabel=$('compareDimension').selectedOptions[0]?.text||'';
  const message=scopeMessages[model.status]||'لا توجد قيم متاحة للمقياس المحدد.';
  $('compareScope').textContent=scopeMessages[model.status]||(dim==='period'?'نفس العملة وطول الفترة حتى التاريخ المختار، وتُستبعد الفترات غير المتجانسة.':'تُعرض المجموعات القابلة للحساب في الفترة والعملة المختارتين؛ قد لا تشمل كامل أرقام المنشأة.');
  $('comparisonTitle').textContent=`${metricLabel} حسب ${dimLabel}`;
  chart('comparison','comparisonChart',{type:'bar',data:{labels:data.slice(0,12).map(x=>x.label),datasets:[{data:data.slice(0,12).map(x=>x.value),backgroundColor:data.slice(0,12).map(x=>x.value>=0?'#0e9384':'#c33d3d'),borderRadius:9}]}});
  const ranked=dim==='period'?data.slice(-8).reverse():data.slice(0,8);
  $('rankingList').classList.toggle('empty-state',!data.length);
  $('rankingList').innerHTML=ranked.map((x,i)=>`<div class="rank-item"><span class="rank-index">${i+1}</span><div><strong>${escapeHtml(x.label)}</strong></div><span class="rank-value">${money(x.value,model.currency)}</span></div>`).join('')||escapeHtml(message);
  $('comparisonHead').innerHTML='<tr><th>العنصر</th><th>القيمة</th></tr>';
  $('comparisonBody').innerHTML=data.length?data.map(x=>`<tr><td>${escapeHtml(x.label)}</td><td>${money(x.value,model.currency)}</td></tr>`).join(''):noRows(2,message);
}

function renderInsights() {
  const period=$('insightPeriod').value||state.period, previous=$('executivePrevious'), currency=$('executiveCurrency');
  const rows=executiveRows(), prior=periods().filter(p=>p!==period);
  const setOptions=(select,empty,options)=>{
    const retained=select.value;
    select.replaceChildren(new Option(empty,''),...options.filter(Boolean).map(v=>new Option(v,v)));
    if(options.includes(retained)) select.value=retained;
  };
  setOptions(previous,'السابق تلقائيًا',prior);
  setOptions(currency,'تلقائي',analyzePeriod(rows,period).currencies);
  $('insightFeed').innerHTML=executiveMarkup(executiveModel(rows,period,previous.value||previousComparablePeriod(rows,period),currency.value));
}

function currentReport() {
  const p=state.period, rows=executiveRows();
  return buildExecutiveReport(rows,p,previousComparablePeriod(rows,p),{
    company:$('reportCompany').value,currency:$('reportCurrency').value
  });
}

function renderReport() {
  const currency=$('reportCurrency'), retained=currency.value;
  const available=analyzePeriod(executiveRows(),state.period).currencies;
  currency.replaceChildren(new Option('اختيار تلقائي',''),...available.filter(Boolean).map(c=>new Option(c,c)));
  if (available.includes(retained)) currency.value=retained;
  const report=currentReport();
  $('reportDate').textContent=reportDateFormat(new Date());
  $('reportContent').className='';
  $('reportContent').innerHTML=reportMarkup(report);
  $('printReportBtn').disabled=$('exportSummaryBtn').disabled=report.status!=='ok';
}

async function importFiles(files) {
  if (!files?.length) return;
  $('importProgress').classList.remove('hidden'); $('progressBar').style.width='12%'; $('progressText').textContent='جاري قراءة الملفات…';
  const imported=[]; const names=[];
  let skippedSheets=0;
  try {
    for (let i=0;i<files.length;i++) {
      const f=files[i],buf=await f.arrayBuffer();
      const countBefore=imported.length;
      $('progressBar').style.width=`${20+Math.round((i/files.length)*55)}%`; $('progressText').textContent=`تحليل ${f.name}…`;
      const csv=/\.csv$/i.test(f.name);
      const bytes=new Uint8Array(buf);
      const encoding=bytes[0]===0xff && bytes[1]===0xfe ? 'utf-16le'
        : bytes[0]===0xfe && bytes[1]===0xff ? 'utf-16be' : 'utf-8';
      const source=csv?new TextDecoder(encoding,{fatal:true}).decode(bytes):buf;
      const wb=XLSX.read(source,csv?{type:'string',raw:true}:{type:'array',cellDates:true});
      wb.SheetNames.forEach(name=>{
        const raw=XLSX.utils.sheet_to_json(wb.Sheets[name],{defval:'',raw:true});
        const rows=normalizeRows(raw);
        if (!rows.some(r=>r.period && r.item && r.valueProvided)) {skippedSheets++; return;}
        imported.push(...rows);
      });
      if (imported.length>countBefore) names.push(f.name);
    }
    if (!imported.length) {
      $('progressText').textContent='لم تُضَف بيانات: يلزم عمود الفترة والبند والقيمة، وصف واحد صالح على الأقل.';
      showToast('لم تُضَف بيانات؛ السجل الحالي لم يتغيّر.');
      setTimeout(()=>$('importProgress').classList.add('hidden'),4500);
      return;
    }
    const next={rows:[...state.rows,...imported],period:state.period,sourceFiles:[...state.sourceFiles,...names],lastImportAt:new Date().toISOString()};
    try {
      await saveState(next,{strict:true});
    } catch (error) {
      console.error(error);
      $('progressText').textContent='لم تُحفظ البيانات المستوردة؛ السجل الحالي لم يتغيّر.';
      showToast('لم تُحفظ البيانات المستوردة.');
      setTimeout(()=>$('importProgress').classList.add('hidden'),4500);
      return;
    }
    Object.assign(state,next);
    $('progressBar').style.width='100%'; $('progressText').textContent=`تم استيراد ${number(imported.length)} سجل بنجاح.`; showToast(`تم استيراد ${number(imported.length)} سجل${skippedSheets?`؛ أوراق غير صالحة أو فارغة: ${number(skippedSheets)}`:''}`); switchView('dashboard',{refreshData:true});
  } catch(err) { console.error(err); $('progressText').textContent='تعذر قراءة الملف. تأكد من تنسيق الأعمدة.'; showToast('حدث خطأ أثناء الاستيراد'); }
  setTimeout(()=>$('importProgress').classList.add('hidden'),1800);
}
async function loadSample() {
  try { const text=await fetch('./sample_financial_data.csv').then(r=>r.text()); const wb=XLSX.read(text,{type:'string',raw:true}); const raw=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''}); state.rows=normalizeRows(raw);state.sourceFiles=['sample_financial_data.csv'];state.lastImportAt=new Date().toISOString();await saveState();switchView('dashboard',{refreshData:true});showToast('تم تحميل البيانات التجريبية'); } catch(e){console.error(e);showToast('تعذر تحميل البيانات التجريبية');}
}

function download(name,content,type='text/plain;charset=utf-8') { const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }
function exportCsv() {
  const data=state.rows.map(r=>({'الفترة':r.period,'القائمة المالية':statementLabel(r.statement),'الفئة':r.category,'البند':r.item,'القيمة':r.valueProvided===false?'':r.value,'الفرع':r.branch,'مركز التكلفة':r.costCenter,'العميل':r.customer,'نوع التدفق النقدي':r.cashflowType,'الموازنة':r.budgetProvided===false?'':r.budget,'العملة':r.currencyProvided===false?'':r.currency}));
  const ws=XLSX.utils.json_to_sheet(data),csv='\ufeff'+XLSX.utils.sheet_to_csv(ws);download(`financial-data-${Date.now()}.csv`,csv,'text/csv;charset=utf-8');
}
function exportJson(){download(`financial-backup-${Date.now()}.json`,JSON.stringify({version:2,exportedAt:new Date().toISOString(),...state,charts:undefined,quality:state.quality},null,2),'application/json');}
function exportSummary(){
  const report=currentReport();
  if(report.status!=='ok')return;
  const summary=document.createElement('div');
  summary.innerHTML=reportMarkup(report);
  // Export a text snapshot of the same executive report; preserve cell order.
  const lines=[...summary.querySelectorAll('h3,h4,p,li,tr')].map(el=>
    el.tagName==='TR'?[...el.cells].map(td=>td.textContent).join(' | '):el.textContent);
  download(`financial-summary-${state.period}.txt`,lines.join('\n'));
}
function downloadTemplate(){const csv='\ufeffالفترة,القائمة المالية,الفئة,البند,القيمة,الفرع,مركز التكلفة,العميل,نوع التدفق النقدي,الموازنة,العملة\n2026,قائمة الدخل,الإيرادات,إيرادات الخدمات,0,الرئيسي,الإدارة,عميل أ,تشغيلي,0,SAR';download('financial-analysis-template.csv',csv,'text/csv;charset=utf-8');}

const compactNavigation=window.matchMedia('(max-width:900px)');
function setDrawer(requested,{restoreFocus=false}={}) {
  const mobile=compactNavigation.matches, open=mobile&&requested;
  $('sidebar').classList.toggle('open',open);
  $('sidebar').inert=mobile&&!open;
  $('overlay').classList.toggle('hidden',!open);
  $('menuBtn').setAttribute('aria-expanded',String(open));
  document.querySelector('.main-area').inert=open;
  document.querySelector('.bottom-nav').inert=open;
  if(open) $('closeMenuBtn').focus();
  else if(restoreFocus&&mobile) $('menuBtn').focus();
}
function switchView(view,{focusHeading=false,refreshData=false}={}) {
  if(!VIEW_META[view]) return;
  state.view=view;
  $$('.view').forEach(el=>el.classList.toggle('active',el.id===`view-${view}`));
  $$('.nav-item,.bottom-item').forEach(el=>{
    const current=el.dataset.view===view;
    el.classList.toggle('active',current);
    if(current) el.setAttribute('aria-current','page');
    else el.removeAttribute('aria-current');
  });
  const [title,sub]=VIEW_META[view];$('pageTitle').textContent=title;$('pageSubtitle').textContent=sub;
  setDrawer(false);
  if(refreshData) renderAll(); else renderCurrentView();
  if(focusHeading) $('pageTitle').focus({preventScroll:true});
  window.scrollTo(0,0);
}
function showToast(text){const el=$('toast');el.textContent=text;clearTimeout(showToast.t);showToast.t=setTimeout(()=>{el.textContent='';},2600);}

const DB_NAME='financial-analysis-mobile',STORE='app';
function openDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function saveState(snapshot=state,{strict=false}={}){
  const {rows,period,sourceFiles,lastImportAt}=snapshot;
  const data={rows,period,sourceFiles,lastImportAt};
  try {
    const db=await openDb();
    try {
      await new Promise((res,rej)=>{
        const tx=db.transaction(STORE,'readwrite');
        tx.oncomplete=res;
        tx.onabort=tx.onerror=()=>rej(tx.error || new Error('Storage transaction aborted'));
        tx.objectStore(STORE).put(data,'state');
      });
    } finally {db.close();}
  } catch (error) {
    // Do not fall back after a failed write: an older IndexedDB record
    // would otherwise take precedence over the newer fallback on restart.
    if (strict && typeof indexedDB !== 'undefined') throw error;
    localStorage.setItem('financial-state',JSON.stringify(data));
  }
}
async function loadState(){try{const db=await openDb();const saved=await new Promise((res,rej)=>{const tx=db.transaction(STORE);const req=tx.objectStore(STORE).get('state');req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});db.close();if(saved)Object.assign(state,saved);}catch{const s=localStorage.getItem('financial-state');if(s)Object.assign(state,JSON.parse(s));}}

function bindEvents() {
  $$('.nav-item,.bottom-item').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view,{focusHeading:true})));
  const dismissDrawer=()=>setDrawer(false,{restoreFocus:true});
  $('menuBtn').addEventListener('click',()=>setDrawer(true));
  $('overlay').addEventListener('click',dismissDrawer);
  $('closeMenuBtn').addEventListener('click',dismissDrawer);
  document.addEventListener('keydown',e=>{
    if(!$('sidebar').classList.contains('open')) return;
    if(e.key==='Escape'){e.preventDefault();dismissDrawer();}
    if(e.key==='Tab'){
      const items=$$('#sidebar button'), edge=e.shiftKey?items[0]:items.at(-1);
      if(document.activeElement===edge) {e.preventDefault();(e.shiftKey?items.at(-1):items[0]).focus();}
    }
  });
  compactNavigation.addEventListener('change',()=>setDrawer(false));
  setDrawer(false);
  ['quickImportBtn','chooseFilesBtn'].forEach(id=>$(id).addEventListener('click',e=>{e.stopPropagation();$('fileInput').click();}));
  $('dropZone').addEventListener('click',e=>{if(e.target.id!=='chooseFilesBtn')$('fileInput').click();});
  $('dropZone').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')$('fileInput').click();});
  $('fileInput').addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';importFiles(files);});
  ['dragenter','dragover'].forEach(ev=>$('dropZone').addEventListener(ev,e=>{e.preventDefault();$('dropZone').classList.add('dragging');}));
  ['dragleave','drop'].forEach(ev=>$('dropZone').addEventListener(ev,e=>{e.preventDefault();$('dropZone').classList.remove('dragging');}));
  $('dropZone').addEventListener('drop',e=>importFiles([...e.dataTransfer.files]));
  $('loadSampleBtn').addEventListener('click',loadSample);
  $('clearDataBtn').addEventListener('click',async()=>{if(!confirm('سيتم حذف جميع البيانات المحفوظة داخل التطبيق. هل تريد المتابعة؟'))return;state.rows=[];state.period='';state.sourceFiles=[];await saveState();renderAll();showToast('تم حذف البيانات');});
  $('globalPeriod').addEventListener('change',e=>{state.period=e.target.value;['statementPeriod','ratioPeriod','comparePeriod','insightPeriod'].forEach(id=>$(id).value=state.period);saveState();renderAll();});
  ['statementPeriod','statementCurrency','statementType'].forEach(id=>$(id).addEventListener('change',renderStatements));
  ['ratioPeriod','ratioCurrency','ratioGroup'].forEach(id=>$(id).addEventListener('change',renderRatios));
  ['comparePeriod','compareCurrency','compareDimension','compareMetric'].forEach(id=>$(id).addEventListener('change',renderComparisons));
  ['insightPeriod','executivePrevious','executiveCurrency'].forEach(id=>$(id).addEventListener('change',renderInsights));$('runQualityBtn').addEventListener('click',()=>{state.quality=qualityCheck();renderQuality();showToast('اكتمل فحص جودة البيانات');});
  $('reportCompany').addEventListener('input',renderReport);
  $('reportCurrency').addEventListener('change',renderReport);
  $('exportJsonBtn').addEventListener('click',exportJson);$('exportCsvBtn').addEventListener('click',exportCsv);$('exportSummaryBtn').addEventListener('click',exportSummary);$('printReportBtn').addEventListener('click',()=>window.print());$('downloadTemplateBtn').addEventListener('click',downloadTemplate);
}

await loadState();
bindEvents();
renderAll();
