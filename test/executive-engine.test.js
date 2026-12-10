import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzePeriod, comparePeriods, buildExecutiveReport} from '../mobile/src/executive-engine.js';

const row=(statement,item,value,extra={})=>({period:'2026-11',statement,item,value,currency:'SAR',...extra});
const facts=[
 row('income','Total Revenue',1000,{budget:1100}),
 row('income','Product A',600,{category:'revenue',customer:'Alpha',branch:'East'}),
 row('income','Product B',400,{category:'revenue',customer:'Beta',branch:'West'}),
 row('income','Total Expenses',780,{budget:700}),
 row('income','Payroll',520,{category:'expense'}),
 row('income','Utilities',260,{category:'expense'}),
 row('income','Cost of sales',500),row('income','Operating expenses',180),
 row('income','Net Profit',220),row('income','Finance costs',50),row('income','EBITDA',350),
 row('balance','Total assets',1500),
 row('balance','Current assets',510),row('balance','Current liabilities',600),
 row('balance','Total liabilities',900),row('balance','Equity',600),
 row('balance','Cash and cash equivalents',90),row('balance','Inventory',170),row('balance','Accounts receivable',250),
 row('balance','Interest bearing debt',400),
 row('cashflow','Net operating cash flow',-60,{category:'operating'}),
 row('cashflow','Customer receipts',790,{category:'operating'}),
 row('cashflow','Net investing cash flow',-100,{category:'investing'}),
 row('cashflow','CAPEX',80,{category:'investing'}),
 row('cashflow','Net financing cash flow',250,{category:'financing'})
];

test('explicit totals are not added to details; balance sheet and cash flow use separate measured amounts',()=>{
 const d=analyzePeriod(facts,'2026-11');
 assert.equal(d.metrics.revenue,1000); assert.equal(d.metrics.expenses,780);
 assert.equal(d.metrics.grossProfit,500); assert.equal(d.metrics.operatingProfit,320);
 assert.equal(d.metrics.workingCapital,-90); assert.equal(d.metrics.netCashFlow,90);
 assert.equal(d.metrics.freeCashFlow,-140); assert.equal(d.ratios.currentRatio,.85);
 assert.equal(d.ratios.quickRatio,340/600); assert.equal(d.ratios.interestCoverage,6.4);
 assert.equal(d.ratios.debtToEquity,400/600);
 assert.equal(d.concentration.largestShare,60);
 assert.equal(d.budget.expenses.variance,80);
 assert.equal(d.budget.expenses.favorable,false);
 assert.ok(Math.abs(d.pareto.at(-1).cumulativeShare-100)<1e-9);
 assert.deepEqual(d.risks.map(x=>x.code),['current-ratio-below-one','negative-operating-cash','expense-budget-overrun','customer-concentration']);
});
test('mixed currencies (including known + unspecified) do not silently sum; opt into exact currency',()=>{
 for(const extra of ['USD','']){
  const mixed=[...facts,row('income','Total Revenue',300,{currency:extra})];
  assert.equal(analyzePeriod(mixed,'2026-11').status,'mixed-currency');
  assert.equal(analyzePeriod(mixed,'2026-11',{currency:'sar'}).metrics.revenue,1000);
 }
});
test('unknown, explicit zero, repeated and conflicting values are distinct',()=>{
 const rows=[row('balance','النقدية',0),row('balance','إجمالي الأصول المتداولة',0),
   row('balance','اجمالي الخصوم المتداولة',0),row('income','اجمالي المصروفات',0,{budget:0,budgetProvided:true})];
 const d=analyzePeriod(rows,'2026-11');
 assert.equal(d.metrics.cash,0); assert.equal(d.metrics.operatingCash,null);
 assert.equal(d.metrics.workingCapital,0); assert.equal(d.ratios.currentRatio,null);
 assert.equal(d.budget.expenses.planned,0); assert.equal(d.budget.expenses.utilization,null);
 assert.equal(analyzePeriod([...facts,facts[0]],'2026-11').metrics.revenue,1000);
 assert.equal(analyzePeriod([...facts,{...facts[0],value:1001}],'2026-11').metrics.revenue,null);
 assert.equal(analyzePeriod([row('income','Total Expenses',40,{budget:0})],'2026-11').budget.expenses.planned,null);
});
test('enforce comparable periods and same currency; only attribute demonstrably matched account drivers',()=>{
 const prev=facts.map(r=>({...r,period:'2026-10',value:r.item==='Payroll'?450:r.item==='Total Expenses'?710:r.value}));
 prev.push(row('income','Other',10,{period:'2026-10',category:'expense'}));
 const data=[...facts,...prev];
 const c=comparePeriods(data,'2026-11','2026-10');
 assert.equal(c.comparable,true); assert.equal(c.metrics.expenses.change,70);
 assert.equal(c.expenseDrivers[0].label,'Payroll'); assert.equal(c.expenseDrivers[0].change,70);
 assert.equal(c.expenseDrivers.some(x=>x.label==='Other'),false);
 assert.equal(comparePeriods(data,'2026-11','2026-09').comparable,false);
 assert.equal(comparePeriods([...facts,...prev.map(x=>({...x,currency:'USD'}))],'2026-11','2026-10').comparable,false);
});
test('conflicting balance fails reconciliation and absent income does not become zero-profit',()=>{
 const d=analyzePeriod([row('balance','Total assets',1000),row('balance','Total liabilities',100),row('balance','Equity',800)],'2026-11');
 assert.ok(d.warnings.includes('unbalanced')); assert.equal(d.metrics.profit,null);
});

test('financial coverage is not a health grade and never treats absent signals as healthy',()=>{
 const analysis=analyzePeriod(facts,'2026-11');
 const coverage=analysis.healthCoverage;
 assert.equal(coverage.score,null);
 assert.equal(coverage.method,'diagnostic-coverage-v1');
 assert.equal(coverage.available,4);
 assert.equal(coverage.total,4);
 assert.deepEqual(coverage.checks.map(x=>x.status),['flagged','observed','flagged','observed']);
 const missing=analyzePeriod([row('income','Net Profit',0)],'2026-11').healthCoverage;
 assert.equal(missing.available,0);
 assert.equal(missing.score,null);
 assert.equal(missing.reason,'incomplete-inputs');
 assert.equal(analyzePeriod([],'2026-11').healthCoverage.available,0);
 const unbalanced=analyzePeriod(facts.map(r=>r.item==='Equity'?{...r,value:550}:r),'2026-11').healthCoverage;
 assert.equal(unbalanced.checks.find(x=>x.id==='capital').status,'unavailable');
});

test('cash and equity diagnostics preserve negative signs and avoid profit denominator artifacts',()=>{
 const loss=facts.map(r=>r.item==='Net Profit'?{...r,item:'Net Loss',value:-220}
   :r.item==='Total liabilities'?{...r,value:1600}:r.item==='Equity'?{...r,value:-100}:r);
 const d=analyzePeriod(loss,'2026-11');
 assert.equal(d.metrics.profit,-220);
 assert.equal(d.metrics.equity,-100);
 assert.equal(d.metrics.debt,400);
 assert.equal(d.ratios.debtToEquity,null);
 assert.equal(d.ratios.operatingCashToProfit,null);
 assert.deepEqual(d.healthCoverage.checks.slice(1).map(x=>[x.id,x.status,x.observations]),[
  ['profitability','flagged',[-220,1000]],
  ['cashGeneration','flagged',[-60,-220]],
  ['capital','flagged',[-100,900+700,1500]],
 ]);
});

test('report is deterministic and serializable; current/previous and vertical units are explicit',()=>{
 const prior=facts.map(r=>({...r,period:'2026-10',value:r.item==='Net Profit'?200:r.value}));
 const opts={company:' شركة الاختبار ',currency:'sar'};
 const build=()=>buildExecutiveReport([...facts,...prior],'2026-11','2026-10',opts);
 const report=build();
 assert.deepEqual(report,build());
 assert.deepEqual(report,JSON.parse(JSON.stringify(report)));
 assert.deepEqual(report.meta,{schemaVersion:1,company:'شركة الاختبار',period:'2026-11',previous:'2026-10',currency:'SAR'});
 assert.equal(report.comparison.comparable,true);
 assert.equal(report.statements.income.find(x=>x.id==='profit').verticalPercent,22);
 assert.equal(report.statements.balance.find(x=>x.id==='liabilities').verticalPercent,60);
 const margin=report.ratios.find(x=>x.id==='netMargin');
 assert.deepEqual(margin.comparison,{current:22,previous:20,change:2,percent:10,direction:'up'});
 assert.equal(margin.changeUnit,'percentage-points');
 assert.ok(report.recommendations.some(x=>x.risk==='negative-operating-cash'&&x.action==='reconcile-profit-and-cash-flow'));
 assert.equal(report.budget.expenses.variance,80);
 assert.equal(report.concentration.largestShare,60);
 assert.equal(report.healthCoverage.score,null);
});

test('report neither invents period deltas, missing financial amounts, nor recommendations for no data',()=>{
 const unavailable=buildExecutiveReport(facts,'2026-11','2026-09');
 assert.equal(unavailable.comparison.comparable,false);
 assert.equal(unavailable.statements.income[0].comparison,null);
 const sparse=buildExecutiveReport([row('balance','Cash',0)],'2026-11');
 assert.equal(sparse.statements.balance.find(x=>x.id==='cash').value,0);
 assert.equal(sparse.statements.balance.find(x=>x.id==='cash').verticalPercent,null);
 assert.equal(sparse.statements.cashflow[0].value,null);
 assert.equal(sparse.healthCoverage.available,0);
 const empty=buildExecutiveReport(facts,'2026-09');
 assert.equal(empty.status,'no-data');
 assert.deepEqual(empty.recommendations,[]);
 const mixed=buildExecutiveReport([...facts,row('income','Total Revenue',300,{currency:'USD'})],'2026-11');
 assert.equal(mixed.status,'mixed-currency');
 assert.equal(mixed.healthCoverage.score,null);
 assert.equal(mixed.statements.income[0].value,null);
});

test('equivalent reported totals in one scope are not added, and conflicting aliases are unavailable',()=>{
 const expected=buildExecutiveReport([...facts,
  row('income','Net Income',220),row('income','Total Sales',1000),
  row('balance','اجمالي الأصول',1500),row('cashflow','Net cash flow from operating activities',-60)],'2026-11');
 for(const [section,id,value] of [['income','profit',220],['income','revenue',1000],['balance','assets',1500],['cashflow','operatingCash',-60]]) {
  assert.equal(expected.statements[section].find(x=>x.id===id).value,value);
 }
 const conflict=analyzePeriod([...facts,row('income','Net Income',30)],'2026-11');
 assert.equal(conflict.metrics.profit,null);
 assert.equal(conflict.healthCoverage.checks.find(x=>x.id==='profitability').status,'unavailable');
});

test('incomplete imported statements never substitute zero or a partial sum for a missing reported figure',()=>{
 const fixture=[
  row('income','إجمالي الإيرادات',0,{valueProvided:false,budget:1350,budgetProvided:true}),
  row('income','إيرادات الخدمات',900,{category:'إيرادات'}),
  row('income','إيرادات الصيانة',450,{category:'إيرادات'}),
  row('income','إجمالي المصروفات',0,{valueProvided:true}),
  row('balance','النقدية',0,{valueProvided:false}),
  row('balance','الأصول المتداولة',550),
  row('cashflow','صافي التدفق النقدي التشغيلي',0,{valueProvided:false}),
  row('cashflow','المتحصلات من العملاء',680,{category:'تشغيلي'}),
 ];
 const d=analyzePeriod(fixture,'2026-11');
 assert.equal(d.metrics.revenue,null);
 assert.equal(d.budget.revenue.planned,1350);
 assert.equal(d.budget.revenue.variance,null);
 assert.equal(d.metrics.cash,null);
 assert.equal(d.metrics.operatingCash,null);
 assert.equal(d.metrics.expenses,0);
 assert.ok(d.warnings.includes('missing-amounts'));
 assert.equal(analyzePeriod([fixture[0]],'2026-11').status,'no-data');
});

test('same-frequency periods reject overlaps, gaps, ambiguous labels and unconfirmed currencies',()=>{
 const make=(period,currency='SAR')=>row('income','إجمالي الإيرادات',100,{period,currency});
 for (const [current,previous,reason] of [
  ['2026-11','2026','period-frequency-mismatch'],['2026-11','2026-09','nonadjacent-period'],
  ['2026-Q4','2026Q4','nonadjacent-period'],['Nov 2026','Oct 2026','unsupported-period']
 ]) assert.equal(comparePeriods([make(current),make(previous)],current,previous).reason,reason);
 const ambiguous=[make('2026-Q4'),make('2026-Q3'),make('2026Q3')];
 assert.equal(comparePeriods(ambiguous,'2026-Q4','2026-Q3').reason,'ambiguous-period');
 assert.equal(comparePeriods([make('2026-11',''),make('2026-10','')],'2026-11','2026-10').reason,'currency-unconfirmed');
 assert.equal(comparePeriods([make('2026-11'),make('2026-10','JOD')],'2026-11','2026-10').reason,'different-currency');
});

test('different revenue source bases suppress only dependent comparisons, not compatible cash or expenses',()=>{
 const prior=[
  row('income','إيرادات المعرض',900,{period:'2026-10',category:'إيرادات'}),
  row('income','إجمالي المصروفات',700,{period:'2026-10'}),
  row('income','صافي الربح',200,{period:'2026-10'}),
  row('balance','النقدية',100,{period:'2026-10'}),
 ];
 const current=[
  row('income','إجمالي الإيرادات',1200),row('income','إجمالي المصروفات',750),
  row('income','صافي الربح',450),row('balance','النقدية',250),
 ];
 const report=buildExecutiveReport([...prior,...current],'2026-11','2026-10');
 assert.equal(report.comparison.comparable,true);
 assert.equal(report.comparison.metrics.revenue,null);
 assert.equal(report.comparison.metrics.profitMargin,null);
 assert.deepEqual(report.comparison.suppressedMetrics,['revenue','grossProfit','operatingProfit','profitMargin']);
 assert.equal(report.comparison.metrics.profit.change,250);
 assert.equal(report.comparison.metrics.cash.change,150);
 assert.equal(report.statements.income.find(x=>x.id==='profit').verticalChangePoints,null);
 assert.equal(report.ratios.find(x=>x.id==='netMargin').comparison,null);
});
