import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzePeriod, comparePeriods} from '../mobile/src/executive-engine.js';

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
