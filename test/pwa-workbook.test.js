import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { listSheets, readSheet } from '../pwa-workbook.js';
const sandbox={console};
vm.runInNewContext(readFileSync(new URL('../vendor/sheetjs-0.20.3.min.js',import.meta.url),'utf8'),sandbox);
const XLSX=sandbox.XLSX;
const workbook=()=>{
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([]),'تعليمات');
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['الفترة','البند','القيمة'],[2026,'صافي المبيعات',-2345.67]]),'قائمة الدخل');
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['الفترة','البند','القيمة'],[2026,'الأصول',1234567.89]]),'المركز المالي');
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['الفترة'],[2040]]),'داخلية');
 XLSX.utils.book_set_sheet_visibility(book,3,1);
 return book;
};
test('chooses only visible worksheets and preserves financial signs/precision in XLSX and XLS',()=>{
 for(const bookType of ['xlsx','biff8']){
  const book=XLSX.read(XLSX.write(workbook(),{bookType,type:'array'}),{type:'array'});
  assert.deepEqual(listSheets(book),['تعليمات','قائمة الدخل','المركز المالي']);
  assert.throws(()=>readSheet(XLSX,book,'تعليمات'),/empty/);
  assert.throws(()=>readSheet(XLSX,book,'داخلية'),/unavailable/);
  assert.deepEqual(JSON.parse(JSON.stringify(readSheet(XLSX,book,'قائمة الدخل'))),{headers:['الفترة','البند','القيمة'],records:[[2026,'صافي المبيعات',-2345.67]]});
  assert.equal(readSheet(XLSX,book,'المركز المالي').records[0][2],1234567.89);
 }
});
test('ignores a leading empty row but rejects a pathological worksheet range and header-only sheet',()=>{
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([[],['period','item','value'],[2026,'revenue',0]]),'ملف');
 assert.equal(readSheet(XLSX,book,'ملف').records[0][2],0);
 book.Sheets['ملف']['!ref']='A1:XFD1048576';
 assert.throws(()=>readSheet(XLSX,book,'ملف'),/size/);
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['period','item','value']]),'عنوان');
 assert.throws(()=>readSheet(XLSX,book,'عنوان'),/empty/);
});
