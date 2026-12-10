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

test('report escapes data, shows unaudited coverage, and includes statements and variances',async()=>{
 const {reportMarkup}=await import('../mobile/src/executive-view.js');
 const {buildExecutiveReport}=await import('../mobile/src/executive-engine.js');
 const rows=[{...revenue,period:'2024',value:100,budget:90},{...revenue,period:'2025',value:120,budget:110}];
 const report=buildExecutiveReport(rows,'2025','2024',{currency:'SAR',company:'شركة <img src=x>'});
 const html=reportMarkup(report);
 for(const title of ['قائمة الدخل','المركز المالي','التدفقات النقدية','التحليل الأفقي','التحليل الرأسي','الموازنة','تغطية التشخيص']) assert.match(html,new RegExp(title));
 assert.match(html,/شركة &lt;img src=x&gt;/);
 assert.doesNotMatch(html,/<img|درجة الصحة/);
 assert.match(html,/خدمة &lt;script&gt;/);
 assert.match(html,/لا تعني صفرًا/);
});

test('report refuses to combine mixed currencies and gives no fictitious figures',async()=>{
 const {reportMarkup}=await import('../mobile/src/executive-view.js');
 const {buildExecutiveReport}=await import('../mobile/src/executive-engine.js');
 const rows=[{...revenue,period:'2025',value:120},{...revenue,currency:'USD',period:'2025',value:500}];
 const html=reportMarkup(buildExecutiveReport(rows,'2025'));
 assert.match(html,/عملات متعددة/);
 assert.doesNotMatch(html,/<table/);
});

test('generated executive and printable report amounts use Western digits without changing imported text',async()=>{
 // Model an ICU installation where plain "ar" defaults to Eastern digits.
 const nativeNumberFormat=Intl.NumberFormat;
 let views;
 Intl.NumberFormat=function (locale, options) {
  return new nativeNumberFormat(locale==='ar'?'ar-EG-u-nu-arab':locale,options);
 };
 try {
  views=await import('../mobile/src/executive-view.js?regional-ar-numerals');
 } finally {
  Intl.NumberFormat=nativeNumberFormat;
 }
 const {reportMarkup,executiveMarkup}=views;
 const {buildExecutiveReport}=await import('../mobile/src/executive-engine.js');
 const rows=[{...revenue,item:'خدمة',period:'2025',value:importedAmount('١٬٢٣٤٫٥٦')},
   {statement:'income',category:'المصروفات',item:'تكلفة',period:'2025',currency:'SAR',value:importedAmount('۲۵۰۰٫۳۱')}];
 const report=reportMarkup(buildExecutiveReport(rows,'2025',null,{currency:'SAR',company:'المؤسسة ١'}));
 const cards=executiveMarkup(executiveModel(rows,'2025',null,'SAR'));
 assert.match(report,/-1,265\.75/);
 assert.match(cards,/1,234\.56/);
 assert.doesNotMatch(cards,/[٠-٩۰-۹]/);
 assert.match(report,/المؤسسة ١/);
 assert.doesNotMatch(report.replace('المؤسسة ١','المؤسسة'),/[٠-٩۰-۹]/);
});

test('report and executive figures explain suppressed trends and unconfirmed currency in Arabic',async()=>{
 const {reportMarkup}=await import('../mobile/src/executive-view.js');
 const {buildExecutiveReport}=await import('../mobile/src/executive-engine.js');
 const rows=[
  {...revenue,period:'2024',value:900},
  {...revenue,item:'إجمالي الإيرادات',period:'2025',value:1200},
  {...revenue,item:'إجمالي المصروفات',period:'2025',value:0,valueProvided:false},
 ];
 const report=reportMarkup(buildExecutiveReport(rows,'2025','2024'));
 assert.match(report,/اختلاف أساس القياس/);
 assert.match(report,/مبالغ ناقصة/);
 assert.match(report,/1,200/);
 assert.doesNotMatch(report,/[٠-٩۰-۹]/);
 const view=executiveMarkup(executiveModel(rows.map(r=>({...r,currencyProvided:false})),'2025','2024'));
 assert.match(view,/لم تُحدد العملة/);
});
