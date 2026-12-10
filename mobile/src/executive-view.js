import { arabicNumberFormat } from './display-format.js';
import { analyzePeriod, comparePeriods } from './executive-engine.js';

const number = arabicNumberFormat({maximumFractionDigits:2});
const esc = value => String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const out = (value, unit='') => Number.isFinite(value) ? number.format(value)+(unit ? ' '+esc(unit) : '') : '—';
const signed = (value, unit) => (Number.isFinite(value)&&value>0 ? '+' : '')+out(value,unit);
const titles = {
 revenue:['الإيرادات','إجمالي الإيرادات المحددة'], expenses:['المصروفات','إجمالي المصروفات المحددة'],
 grossProfit:['مجمل الربح','الإيرادات ناقص تكلفة المبيعات'], operatingProfit:['الربح التشغيلي','مجمل الربح ناقص المصروفات التشغيلية'],
 profit:['نتيجة الفترة','صافي الربح المبلّغ أو الفرق التقديري بين الإيرادات والمصروفات المحددة'],
 cash:['النقدية','الرصيد الوارد في المركز المالي'], workingCapital:['رأس المال العامل','الأصول المتداولة ناقص الالتزامات المتداولة'],
 operatingCash:['التدفق النقدي التشغيلي','صافي التدفقات من التشغيل'], debt:['المديونية','الدين المحدد، لا إجمالي الالتزامات'],
 profitMargin:['هامش الربح','نتيجة الفترة ÷ الإيرادات'], freeCashFlow:['التدفق النقدي الحر','صافي التدفق التشغيلي ناقص الإنفاق الرأسمالي'],
 investingCash:['التدفق الاستثماري','صافي التدفقات من الاستثمار'], financingCash:['التدفق التمويلي','صافي التدفقات من التمويل']
};
const ratioTitles = {
 currentRatio:['التداول','Current Ratio','الأصول المتداولة ÷ الالتزامات المتداولة'],
 quickRatio:['السيولة السريعة','Quick Ratio','(النقدية + الذمم المدينة) ÷ الالتزامات المتداولة'],
 cashRatio:['السيولة النقدية','Cash Ratio','النقدية ÷ الالتزامات المتداولة'],
 grossMargin:['هامش مجمل الربح','Gross Margin','مجمل الربح ÷ الإيرادات','٪'],
 operatingMargin:['هامش التشغيل','Operating Margin','الربح التشغيلي ÷ الإيرادات','٪'],
 netMargin:['هامش نتيجة الفترة','Net Margin','نتيجة الفترة ÷ الإيرادات','٪'],
 ebitdaMargin:['هامش EBITDA','EBITDA Margin','EBITDA ÷ الإيرادات','٪'],
 debtRatio:['الالتزامات إلى الأصول','Liabilities to Assets','إجمالي الالتزامات ÷ الأصول','٪'],
 debtToEquity:['الدين إلى حقوق الملكية','Debt to Equity','الدين المحدد ÷ حقوق الملكية'],
 equityMultiplier:['مضاعف حقوق الملكية','Equity Multiplier','الأصول ÷ حقوق الملكية'],
 interestCoverage:['تغطية الفوائد','Interest Coverage','الربح التشغيلي ÷ مصروف الفوائد'],
 netDebtToEbitda:['صافي الدين إلى EBITDA','Net Debt / EBITDA','(الدين ناقص النقدية) ÷ EBITDA'],
 operatingCashToProfit:['جودة الأرباح','Operating Cash / Profit','التدفق النقدي التشغيلي ÷ نتيجة الفترة']
};
const warnings = {
 'missing-income':'لم تُستورد قائمة الدخل.', 'missing-balance':'لم يُستورد المركز المالي.',
 'missing-cashflow':'لم تُستورد قائمة التدفقات النقدية.', 'currency-unspecified':'عملة هذه السجلات غير محددة.',
 'missing-amounts':'توجد مبالغ ناقصة أو غير رقمية. لا يحوّلها التطبيق إلى صفر ولا يستبدل الإجمالي الناقص بجمع جزئي.',
 unbalanced:'الأصول لا تتطابق مع مجموع الالتزامات وحقوق الملكية ضمن الهامش المسموح.',
 'revenue-unavailable':'تعذر تحديد الإيرادات.', 'expenses-unavailable':'تعذر تحديد المصروفات.'
};
const risks = {
 'current-ratio-below-one':['نسبة التداول دون الواحد','راجع استحقاقات الالتزامات ومواعيد التحصيل.'],
 'negative-operating-cash':['تدفق نقدي تشغيلي سلبي','قارن النتيجة المحاسبية بالتحصيل والمدفوعات التشغيلية.'],
 'expense-budget-overrun':['المصروف الفعلي يتجاوز الموازنة','راجع البنود المعتمدة التي تفسّر الانحراف.'],
 'customer-concentration':['تركّز الإيرادات لدى عميل واحد','راجع حدود التركّز ونطاق البيانات المتاحة.']
};

const comparisonReasons = {
 'unsupported-period':'صيغة إحدى الفترتين غير معتمدة. استخدم سنة أو شهرًا أو ربع سنة.',
 'period-frequency-mismatch':'الفترتان ليستا من النوع نفسه وقد تتداخلان.',
 'nonadjacent-period':'الفترتان غير متتاليتين أو مرتّبتان ترتيبًا غير صحيح.',
 'ambiguous-period':'وجد التطبيق أكثر من تسمية للفترة نفسها. وحّد صيغة الفترة في المصدر.',
 'mixed-currency':'إحدى الفترتين تشمل أكثر من عملة. اختر عملة واحدة.',
 'missing-data':'لا توجد مبالغ قابلة للتحليل في إحدى الفترتين ضمن الاختيار الحالي.',
 'currency-unconfirmed':'لم تُحدد العملة في إحدى الفترتين أو كلتيهما.',
 'different-currency':'عملة الفترة الحالية تختلف عن عملة الفترة السابقة.'
};
const comparableBasisNote='لم تُحسب التغيرات لبعض البنود بسبب اختلاف أساس القياس.';
export const comparisonNotice = comparison => comparison?.comparable
 ? 'المقارنة بين فترتين متتاليتين من النوع نفسه وبالعملة نفسها.'+(comparison.suppressedMetrics?.length ? ' '+comparableBasisNote : '')
 : 'المقارنة غير متاحة. '+(comparisonReasons[comparison?.reason]||'يلزم وجود فترتين متتاليتين من النوع نفسه وبالعملة نفسها.');

export function executiveModel(rows, current, previous, currency) {
 const options = currency ? {currency} : {};
 const now = analyzePeriod(rows,current,options);
 const before = previous ? analyzePeriod(rows,previous,options) : null;
 return {now,before,comparison: previous ? comparePeriods(rows,current,previous,options) : null};
}

const section = (title,content) => `<section class="panel executive-section"><h3>${title}</h3>${content}</section>`;
function table(headers, rows) {
 return rows.length ? `<div class="table-wrap" tabindex="0" aria-label="جدول قابل للتمرير"><table><thead><tr>${headers.map(s=>`<th scope="col">${s}</th>`).join('')}</tr></thead><tbody>${rows.map(cells=>`<tr>${cells.map(s=>`<td>${s}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="empty-state">لا تتوفر بيانات كافية.</p>';
}
const riskLevel = {high:'عالٍ',medium:'متوسط',low:'منخفض'};
export function riskMarkup(now) {
 return now.risks.length ? `<ul class="executive-risk-list">${now.risks.map(r=>`<li><span class="executive-severity ${r.severity}">${riskLevel[r.severity]}</span> <strong>${risks[r.code]?.[0]||esc(r.code)}</strong><p>${risks[r.code]?.[1]||''}</p></li>`).join('')}</ul>` : '<p>لم ترصد القواعد المتاحة تنبيهًا في البيانات القابلة للقياس. لا يعني ذلك غياب المخاطر.</p>';
}
export function executiveCards(now,comparison,keys=Object.keys(titles)) {
 return keys.map(k=>{
  const [label,note]=titles[k], unit=k==='profitMargin'?'٪':now.currency;
  const d=comparison?.metrics?.[k], dUnit=k==='profitMargin'?'نقطة مئوية':unit;
  const direction={up:'↑ ارتفاع',down:'↓ انخفاض',flat:'↔ ثابت'};
  const delta=d&&Number.isFinite(d.change)?`${direction[d.direction]} · ${signed(d.change,dUnit)}${k!=='profitMargin'&&Number.isFinite(d.percent)?' ('+signed(d.percent,'٪')+')':''}`:'التغير غير متاح';
  return `<article class="kpi-card executive-kpi"><h3 class="kpi-label">${label}</h3><div class="kpi-value">${out(now.metrics[k],unit)}</div><p>${note}</p><div class="executive-delta">السابق: ${out(d?.previous,unit)} · ${delta}</div></article>`;
 }).join('')+['التداول','انحراف موازنة المصروفات'].map((label,i)=>'<article class="kpi-card executive-kpi"><h3 class="kpi-label">'+label+'</h3><div class="kpi-value">'+out(i?now.budget?.expenses?.variance:now.ratios?.currentRatio,i?now.currency:'×')+'</div><p>'+(i?'المصروفات الفعلية ناقص موازنتها':'الأصول المتداولة ÷ الالتزامات المتداولة')+'</p></article>').join('');
}
export const budgetView = now => table(['البند','الفعلي','الموازنة','الانحراف','الانحراف ٪','الاستهلاك','المتبقي','التقييم'],[['الإيرادات',now.budget.revenue],['المصروفات',now.budget.expenses]].map(([title,b])=>[
 title,out(b.actual,now.currency),out(b.planned,now.currency),signed(b.variance,now.currency),signed(b.variancePercent,'٪'),out(b.utilization,'٪'),out(b.remaining,now.currency),b.favorable==null?'—':b.favorable?'ملائم':'غير ملائم'
]));
export function executiveMarkup({now,comparison}) {
 if(now.status==='mixed-currency') return '<p role="status" class="empty-state">تتضمن الفترة عملات متعددة. اختر عملة واحدة؛ لا يجمع التطبيق عملات مختلفة.</p>';
 if(now.status!=='ok') return '<p role="status" class="empty-state">لا توجد بيانات لهذه الفترة والعملة.</p>';
 const msg=comparisonNotice(comparison)+' «—» لا تعني صفرًا.';
 const drivers=(title,arr)=>section(title,table(['البند','السابق','الحالي','التغير'],(arr||[]).slice(0,8).map(x=>[esc(x.label),out(x.previous,now.currency),out(x.current,now.currency),signed(x.change,now.currency)])));
 const ratiosView=Object.entries(ratioTitles).map(([key,[ar,en,f,unit]])=>[ar,`<bdi lang="en">${en}</bdi>`,f,out(now.ratios[key],unit),out(comparison?.ratios?.[key]?.previous,unit)]);
 const parties=now.concentration;
 const groupTables=(dimension)=>['revenue','expenses'].map((key)=>`<h4>${key==='revenue'?'الإيرادات المفصّلة':'المصروفات المفصّلة'}</h4>`+table(['المجموعة','القيمة'],(now.comparisons[dimension]?.[key]||[]).slice(0,10).map(x=>[esc(x.label),out(x.value,now.currency)]))).join('');
 const ds=comparison?.metrics;
 const changes=[['الإيرادات',ds?.revenue],['المصروفات',ds?.expenses],['هامش الربح',ds?.profitMargin]].filter(([,d])=>Number.isFinite(d?.change)).map(([name,d])=>`${name}: ${signed(d.change,name==='هامش الربح'?'نقطة مئوية':now.currency)}`);
 const note=now.basis.profit!=='reported'?'<p><b>ملاحظة:</b> نتيجة الفترة تقديرية عند غياب صافي الربح المبلّغ؛ لا تفترض اكتمال البنود الضريبية أو غير التشغيلية.</p>':'';
 return `<p class="executive-note" role="status">${msg}</p>${changes.length?'<p class="executive-note">'+changes.join(' · ')+'</p>':''}${note}
 <div class="kpi-grid">${executiveCards(now,comparison)}</div>
 ${now.warnings.length?section('حدود البيانات','<ul>'+now.warnings.map(w=>`<li>${warnings[w]||esc(w)}</li>`).join('')+'</ul>'):''}
 ${section('المخاطر والتنبيهات',riskMarkup(now))}
 ${drivers('أكبر تغيرات الإيرادات المطابقة',comparison?.revenueDrivers)}
 ${drivers('أكبر تغيرات المصروفات المطابقة',comparison?.expenseDrivers)}
 ${section('الموازنة مقابل الفعلي',budgetView(now))}
 ${section('النسب المالية',table(['النسبة','English','المعادلة','الحالي','السابق'],ratiosView))}
 ${section('تركيز الإيرادات',`<p>أكبر عميل: ${out(parties.largestShare,'٪')} · أكبر خمسة: ${out(parties.topFiveShare,'٪')} · تغطية البيانات المنسوبة للعملاء: ${out(parties.coverage,'٪')}</p>`+table(['العميل','الإيراد','الحصة'],(parties.customers||[]).slice(0,5).map(x=>[esc(x.label),out(x.value,now.currency),out(x.share,'٪')])))}
 ${section('المصروفات حسب الأثر التراكمي',table(['البند','المصروف','الحصة','الحصة التراكمية'],now.pareto.slice(0,12).map(x=>[esc(x.label),out(x.value,now.currency),out(x.share,'٪'),out(x.cumulativeShare,'٪')])))}
 ${section('الفروع',groupTables('branch'))}${section('مراكز التكلفة',groupTables('costCenter'))}`;
}

// Only an explicit finite numeric field (including zero) is an imported amount.
export function importedAmount(value) {
 if (typeof value==='number') return Number.isFinite(value)?value:null;
 let x=String(value??'').trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16))
   .replace(/−/g,'-').replace(/٫/g,'.').replace(/^\((.*)\)$/,'-$1');
 if (/^-?\d{1,3}(?:[,٬]\d{3})+(?:\.\d+)?$/.test(x)) x=x.replace(/[,٬]/g,'');
 if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(x)) return null;
 const n=Number(x);
 return Number.isFinite(n)?n:null;
}

const additionalMetrics = {
 assets:'إجمالي الأصول', currentAssets:'الأصول المتداولة', liabilities:'إجمالي الالتزامات',
 currentLiabilities:'الالتزامات المتداولة', inventory:'المخزون', receivables:'الذمم المدينة',
 payables:'الذمم الدائنة', equity:'حقوق الملكية', netCashFlow:'صافي التدفق النقدي'
};
const diagnosticNames = {
 liquidity:'تغطية الالتزامات المتداولة', profitability:'نتيجة الفترة', cashGeneration:'التدفق النقدي التشغيلي', capital:'حقوق الملكية في مركز مالي متوازن'
};
const statusNames = {unavailable:'بيانات غير كافية', observed:'لم يُرصد تنبيه وفق القاعدة', flagged:'يتطلب المراجعة'};

export function reportMarkup(report) {
 const {meta, status, basis, warnings:list, statements, healthCoverage, comparison, ratios, dimensions}=report;
 if(status==='mixed-currency') return '<p class="empty-state">تتضمن الفترة عملات متعددة. اختر عملة واحدة لإعداد التقرير.</p>';
 if(status!=='ok') return '<p class="empty-state">لا توجد بيانات كافية لإعداد التقرير.</p>';
 const currency=meta.currency;
 const heading=(h,body)=>`<section class="report-section"><h3>${h}</h3>${body}</section>`;
 const label=id=>titles[id]?.[0]||additionalMetrics[id]||esc(id);
 const headingBlock=`<header class="report-cover"><p class="eyebrow">التقرير التنفيذي</p><h3><bdi>${esc(meta.company||'اسم المنشأة غير محدد')}</bdi></h3><p>الفترة: <bdi>${esc(meta.period)}</bdi> · العملة: <bdi>${esc(currency||'غير محددة')}</bdi></p><p>${comparison.comparable?'الفترة المقارنة: <bdi>'+esc(meta.previous)+'</bdi>':''}</p><p>${comparisonNotice(comparison)}</p></header>`;
 const deltaRows=Object.entries(comparison.metrics).filter(([id,value])=>id!=='profitMargin'&&Number.isFinite(value?.change)).map(([id,d])=>[label(id),out(d.previous,currency),out(d.current,currency),signed(d.change,currency),signed(d.percent,'٪')]);
 const drivers=(d)=>table(['البند','السابق','الحالي','التغير'],d.slice(0,8).map(x=>[esc(x.label),out(x.previous,currency),out(x.current,currency),signed(x.change,currency)]));
 const statement=(entries)=>table(['البند','القيمة'],entries.map(x=>[label(x.id),out(x.value,currency)]));
 const vertical=(entries)=>table(['البند','السابق','الحالي','التغير (نقطة مئوية)'],entries.map(x=>[label(x.id),out(x.previousVerticalPercent,'٪'),out(x.verticalPercent,'٪'),signed(x.verticalChangePoints)]));
 const unit=u=>u==='percent'?'٪':u==='multiple'?'×':currency;
 const byDimension=key=>['revenue','expenses'].map(k=>`<h4>${label(k)}</h4>`+table(['المجموعة','القيمة'],dimensions[key][k].slice(0,8).map(x=>[esc(x.label),out(x.value,currency)]))).join('');
 return headingBlock
 +heading('الملخص التنفيذي ومؤشرات الأداء',
    '<p>«—» لا تعني صفرًا؛ تعني أن البيانات أو أساس القياس غير متاح.</p>'+
    (basis.profit==='reported'?'':'<p>نتيجة الفترة تقديرية عند غياب صافي الربح المُبلّغ، ولا تفترض اكتمال البنود الضريبية أو غير التشغيلية.</p>')+
    '<div class="report-kpis">'+[...statements.income.slice(0,2),statements.income.at(-1),statements.cashflow[0]].map(x=>`<div class="report-kpi"><strong>${out(x.value,currency)}</strong><span>${label(x.id)}</span></div>`).join('')+'</div>')
 +heading('تغطية التشخيص',`<p>توافرت بيانات ${number.format(healthCoverage.available)} من ${number.format(healthCoverage.total)} فحوص. هذه تغطية للبيانات، وليست درجة للصحة المالية.</p>`+
    table(['الفحص','النتيجة'],healthCoverage.checks.map(x=>[diagnosticNames[x.id],statusNames[x.status]])))
 +heading('قائمة الدخل',statement(statements.income))
 +heading('المركز المالي',statement(statements.balance))
 +heading('التدفقات النقدية',statement(statements.cashflow))
 +heading('النسب المالية',table(['النسبة','المعادلة','السابق','الحالي'],ratios.map(x=>[ratioTitles[x.id]?.[0]||label(x.id),ratioTitles[x.id]?.[2]||'الأصول المتداولة ناقص الالتزامات المتداولة',out(x.comparison?.previous,unit(x.unit)),out(x.value,unit(x.unit))])))
 +heading('التحليل الأفقي',table(['البند','السابق','الحالي','التغير','التغير ٪'],deltaRows)+
    '<h4>محركات تغير الإيرادات</h4>'+drivers(comparison.revenueDrivers)+'<h4>محركات تغير المصروفات</h4>'+drivers(comparison.expenseDrivers))
 +heading('التحليل الرأسي','<h4>قائمة الدخل · من الإيرادات</h4>'+vertical(statements.income)+'<h4>المركز المالي · من الأصول</h4>'+vertical(statements.balance))
 +heading('الموازنة مقابل الفعلي',budgetView({budget:report.budget,currency}))
 +heading('مقارنة الفروع',byDimension('branch'))
 +heading('مقارنة مراكز التكلفة',byDimension('costCenter'))
 +heading('تركيز الإيرادات',`<p>حصة أكبر عميل: ${out(report.concentration.largestShare,'٪')} · حصة أكبر خمسة: ${out(report.concentration.topFiveShare,'٪')}</p>`)
 +heading('المخاطر والتوصيات',riskMarkup(report))
 +(list.length?heading('حدود البيانات','<ul>'+list.map(w=>`<li>${warnings[w]||esc(w)}</li>`).join('')+'</ul>'):'');
}
