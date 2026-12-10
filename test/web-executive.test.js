import test from 'node:test';
import assert from 'node:assert/strict';
import {overview} from '../web-executive.js';

const row=(period,statement,item,value,extra={})=>({period,statement,item,value,...extra});

test('legacy statement names and cashflow fields are adapted to the common engine',()=>{
 const out=overview([
  row('2025','قائمة الدخل','إجمالي الإيرادات',100,{currency:'JOD'}),
  row('2026','Income Statement','Total Revenue',140,{currency:'JOD'}),
  row('2026','قائمة الدخل','المصروفات',95,{currency:'JOD',budget:90,budgetProvided:true}),
  row('2026','المركز المالي','النقدية',30,{currency:'JOD'}),
  row('2026','التدفقات النقدية','صافي التدفق',-10,{cashflow:'تشغيلي',currency:'JOD'})
 ],'2026');
 assert.equal(out.now.currency,'JOD');
 assert.equal(out.now.metrics.cash,30);
 assert.equal(out.now.metrics.profit,45);
 assert.equal(out.now.metrics.operatingCash,-10);
 assert.equal(out.now.budget.expenses.variance,5);
 assert.equal(out.delta.metrics.revenue.change,40);
});
test('does not combine currencies or treat missing numbers as zero',()=>{
 const incomplete=row('2026','قائمة الدخل','المصروفات',0,{valueProvided:false});
 assert.equal(overview([incomplete],'2026').now.status,'no-data');
 assert.equal(overview([
  row('2026','income','Revenue',1,{currency:'JOD'}),
  row('2026','income','Revenue',1,{currency:'SEK'})
 ],'2026').now.status,'mixed-currency');
});

test('web finds the immediately prior equivalent period rather than an interleaved date label',()=>{
 const make=(period,value)=>row(period,'قائمة الدخل','إجمالي الإيرادات',value,{currency:'JOD'});
 const out=overview([make('2026-09',100),make('2026-10',120),make('2026',700),make('2026-10-30',370),make('2026-11',150)],'2026-11');
 assert.equal(out.previous,'2026-10');
 assert.equal(out.delta.metrics.revenue.change,30);
 assert.equal(overview([make('2026Q3',100),make('2026-Q4',150)],'2026-Q4').previous,'2026Q3');
});
