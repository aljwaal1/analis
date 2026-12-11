import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as pwa from '../pwa-data.js';
const ranks=rows=>Object.fromEntries(pwa.financialRatios(rows).map(r=>[r[0],r[1]]));
const row=(item,value,category='',statement='الميزانية',cashflow='')=>({period:'2025',item,value,category,statement,cashflow});
test('ratios separate a missing input from a measured zero',()=>{
 const r=ranks([row('إجمالي الخصوم المتداولة',200),row('النقدية',0),row('خدمات',1000,'إيرادات','قائمة الدخل')]);
 assert.equal(r['نسبة التداول'],null);
 assert.equal(r['نسبة النقدية'],0);
 assert.equal(r['هامش نتيجة الفترة'],null);
 assert.equal(r['صافي الأصول'],null);
 assert.equal(r['جودة الأرباح'],null);
});
test('total accounts use exact names; cost of sales is not substituted with total expenses',()=>{
 const r=ranks([row('إجمالي الأصول المتداولة',100),row('إجمالي الأصول',200),row('إجمالي الخصوم',50),row('المخزون',25),row('خدمات',1000,'إيرادات'),row('إيجار',300,'مصروفات')]);
 assert.equal(r['صافي الأصول'],150);
 assert.equal(r['العائد على الأصول (رصيد الفترة)'],350);
 assert.equal(r['دوران المخزون (رصيد الفترة)'],null);
});
test('cash report never infers an unclassified credit and retains a real zero in classified data',()=>{
 const c=pwa.classifiedCash([row('unknown',900,'','','unknown'),row('Paid',0,'','','تمويلي')],()=>false);
 assert.deepEqual(c,{operating:null,investing:null,financing:0,net:0});
 assert.deepEqual(pwa.classifiedCash([],()=>false),{operating:null,investing:null,financing:null,net:null});
});
test('backup preserves source, mixed currencies, zero and absence while rejecting malformed data as a whole',()=>{
 const rows=[
  {period:'2025',item:'سجل SEK',value:0,budget:null,budgetProvided:false,currency:'SEK'},
  {period:'2025-03',item:'سجل USD',value:-50,budget:0,budgetProvided:true,currency:'USD'}
 ];
 const data=pwa.readFinanceBackup(pwa.writeFinanceBackup(rows,'personal'));
 assert.equal(data.source,'personal');
 assert.deepEqual(data.rows.map(row=>[row.item,row.value,row.budget,row.budgetProvided,row.currency]),
  [['سجل SEK',0,null,false,'SEK'],['سجل USD',-50,0,true,'USD']]);
 assert.equal(pwa.readFinanceBackup(JSON.stringify(rows)).rows.length,2);
 assert.throws(()=>pwa.readFinanceBackup(JSON.stringify([rows[0],{...rows[1],value:null}])));
 assert.throws(()=>pwa.readFinanceBackup(JSON.stringify({version:2,rows})));
});
test('period comparisons keep scope, sort chronologically and retain true zero versus unknown',()=>{
 const input=[
  {...row('إيراد أ',60,'إيرادات'),period:'2025',currency:'SEK'},
  {...row('إيراد صفر',0,'إيرادات'),period:'2024',currency:'SEK'},
  {...row('مصروف صفر',0,'مصروفات'),period:'2024',currency:'SEK'},
  {...row('مصروف أ',25,'مصروفات'),period:'2026',currency:'SEK'},
  {...row('Quarter',777,'إيرادات'),period:'2025-Q4',currency:'SEK'},
  {...row('Currency',333,'مصروفات'),period:'2025',currency:'USD'}
 ];
 const scope={dimension:'period',period:'2025',currency:'SEK'};
 assert.deepEqual(pwa.comparisonRows(input,{...scope,metric:'profit'}),[['2024',0],['2025',null]]);
 assert.deepEqual(pwa.comparisonRows(input,{...scope,metric:'revenue'}),[['2024',0],['2025',60]]);
});
test('dimension splits explain unclassified and guard absent metrics; CSV preserves blank/null, zero and unsafe headings',()=>{
 const source=[
  {...row('Revenue',0,'إيرادات'),currency:'SEK',branch:'=formula'},
  {...row('Expense',25,'مصروفات'),currency:'SEK',branch:'ب'},
  {...row('Other',100),currency:'SEK'}
 ];
 const scope={dimension:'branch',period:'2025',currency:'SEK',metric:'revenue'};
 const records=pwa.comparisonRows(source,scope);
 assert.deepEqual(records,[['=formula',0],['ب',null],['غير محدد',null]]);
 const parsed=pwa.readCsv(pwa.writeComparisonCsv(records,scope));
 assert.deepEqual(parsed.headers,['dimension','group','metric','selected_period','currency','value']);
 assert.deepEqual(parsed.records,[['branch',"'=formula",'revenue','2025','SEK','0'],['branch','ب','revenue','2025','SEK',''],['branch','غير محدد','revenue','2025','SEK','']]);
});
