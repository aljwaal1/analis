import test from 'node:test';
import assert from 'node:assert/strict';
import { compareScoped, ratioSnapshot, statementSnapshot, rowMoney } from '../mobile/src/mobile-analysis.js';

const row = (period,item,value,more={}) => ({period,item,value,statement:'income',currency:'USD',...more});
const r=(item,value,more={})=>row('2025-12',item,value,more);
const p=(item,value,more={})=>row('2025-11',item,value,more);
const base=[
 r('Total Revenue',1200,{budget:1000,budgetProvided:true}), r('Total Expenses',650),
 r('Product Sales',700,{branch:'East'}), r('Product Sales',500,{branch:'West'}),
 r('Rent Expense',350,{branch:'East'}), r('Rent Expense',300,{branch:'West'}),
 r('Unmeasured Revenue',0,{branch:'East',valueProvided:false}),
 r('New Expense',0,{branch:'East'}),r('Refund',-25),p('Refund',-50),
 r('Total Revenue',9_000_000,{currency:'SAR'}),r('Total Expenses',5_400_000,{currency:'SAR'}),
 row('2025','Total Revenue',100_000), p('Total Revenue',1000),p('Total Expenses',560),
 row('2025-10','Total Revenue',980), row('2026-01','Total Revenue',999),
 ...[['Total Assets',2000,1400],['Current Assets',750,600],['Current Liabilities',300,250],
 ['Total Liabilities',900,700],['Equity',1100,700],['Cash',400,250],['Accounts Receivable',200,150]]
 .flatMap(([name,a,b])=>[r(name,a,{statement:'balance'}),p(name,b,{statement:'balance'})]),
];
test('comparisons enforce currency, time frequency, no future, and isolated dimensions',()=>{
 assert.equal(compareScoped(base,'2025-12','','period','revenue').status,'mixed-currency');
 assert.deepEqual(compareScoped(base,'2025-12','USD','period','revenue').items.map(x=>[x.label,x.value]),[['2025-10',980],['2025-11',1000],['2025-12',1200]]);
 assert.deepEqual(compareScoped(base,'2025-12','USD','branch','revenue').items.map(x=>[x.label,x.value]),[['West',500]]);
 assert.deepEqual(compareScoped(base,'2025-12','USD','period','budgetVariance').items.map(x=>[x.label,x.value]),[['2025-12',200]]);
 const onlyUnknown=[r('Revenue',550,{currency:'SAR',currencyProvided:false})];
 assert.equal(compareScoped(onlyUnknown,'2025-12','','period','revenue').status,'currency-unconfirmed');
});
test('ratios use defined positive denominators, adjacent opening balances and no generic risk label',()=>{
 assert.equal(ratioSnapshot(base,'2025-12','').status,'mixed-currency');
 const a=ratioSnapshot(base,'2025-12','USD');
 const v=id=>a.items.find(x=>x.id===id).value;
 assert.equal(v('currentRatio'),2.5);
 assert.equal(v('quickRatio'),2);
 assert.equal(v('workingCapital'),450);
 assert.ok(Math.abs(v('roa')-100*550/1700)<1e-10);
 assert.ok(Math.abs(v('roe')-100*550/900)<1e-10);
 assert.equal(v('revenueGrowth'),20);
 assert.equal(ratioSnapshot(base.filter(r=>r.period!=='2025-11'),'2025-12','USD').items.find(x=>x.id==='roa').value,null);
});
test('statement preserves negative amount/explicit zero/missing and does not fabricate baseline',()=>{
 const a=statementSnapshot(base,'2025-12','USD','income');
 const g=k=>a.items.find(i=>i.label===k);
 assert.equal(g('Refund').value,-25);
 assert.equal(g('Refund').change,25);
 assert.equal(g('Refund').percent,null);
 assert.equal(g('New Expense').value,0);
 assert.equal(g('New Expense').previous,null);
 assert.equal(g('New Expense').change,null);
 assert.equal(g('Unmeasured Revenue').value,null);
 assert.equal(g('Total Revenue').vertical,100);
 assert.equal(statementSnapshot(base.filter(r=>r.period!=='2025-11'),'2025-12','USD','income').previous,null);
 assert.equal(rowMoney(r('Revenue',0,{valueProvided:false}),'value').value,null);
 assert.equal(rowMoney(r('Revenue',0),'value').value,0);
 assert.equal(rowMoney(r('Revenue',25,{currency:'SAR',currencyProvided:false}),'value').currency,null);
});
