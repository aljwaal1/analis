import test from 'node:test';
import assert from 'node:assert/strict';
import {executiveModel, executiveMarkup, importedAmount} from '../mobile/src/executive-view.js';

const revenue = {statement:'income',category:'إيرادات',item:'خدمة <script>',currency:'SAR'};
test('explicit zero and localized numbers are distinguished from absent or malformed values',()=>{
 assert.equal(importedAmount(' ٠ '),0);
 assert.equal(importedAmount('(۱٬۲۳۴٫۵)'),-1234.5);
 for(const v of ['','N/A',null,'1,20','-',Infinity]) assert.equal(importedAmount(v),null);
});
test('mixed currency is blocked until explicitly selected, and missing values are printed as unavailable',()=>{
 const rows=[{...revenue,period:'2025',value:120},{...revenue,currency:'USD',period:'2025',value:500}];
 assert.match(executiveMarkup(executiveModel(rows,'2025','2024')),/عملات متعددة/);
 const model=executiveModel(rows,'2025','2024','SAR');
 assert.equal(model.now.metrics.revenue,120);
 assert.equal(model.now.metrics.cash,null);
 assert.match(executiveMarkup(model),/لا تعني صفرًا/);
});
test('comparative markup renders matched drivers without executable imported text',()=>{
 const rows=[{...revenue,period:'2024',value:100},{...revenue,period:'2025',value:120}];
 const model=executiveModel(rows,'2025','2024','SAR');
 assert.equal(model.comparison.comparable,true);
 const html=executiveMarkup(model);
 assert.match(html,/خدمة &lt;script&gt;/);
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/↑ ارتفاع/);
 assert.match(html,/scope="col"/);
});
