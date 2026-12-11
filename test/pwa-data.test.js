import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readCsv, mapRows, currencyScope, writeCsv, comparablePeriods} from '../pwa-data.js';
test('UTF-8 BOM, Arabic headings, quoted comma/newline, and explicit zero survive CSV round trips',()=>{
 const input='\ufeffالفترة,البند,القيمة,العملة\r\n2025,"خدمات, قسم\nأ",0,sek\r\n';
 const {headers,records}=readCsv(input);
 const {rows,rejected}=mapRows(records,['period','item','value','currency']);
 assert.equal(headers[0],'الفترة'); assert.equal(rejected.length,0);
 assert.equal(rows[0].item,'خدمات, قسم\nأ'); assert.equal(rows[0].value,0); assert.equal(rows[0].currency,'SEK');
 assert.match(writeCsv(rows),/خدمات, قسم\nأ/);
});
test('ambiguous mapping is rejected and bad amounts cannot masquerade as zero',()=>{
 assert.throws(()=>mapRows([] ,['item','value','period','item']));
 const {rows,rejected}=mapRows([['2025','ناقص',''],['2025','تالف','1,5'],['٢٠٢٤','صالح','١٬٢٣٤٫٥'] ],['period','item','value']);
 assert.equal(rejected.length,2); assert.equal(rows[0].value,1234.5); assert.equal(rows[0].period,'2024');
});
test('only one currency is analyzed and known money never mixes with unlabeled rows',()=>{
 const rows=[{currency:'USD'},{currency:'SEK'},{currency:''},{currency:'sek'}];
 assert.deepEqual(currencyScope(rows,'SEK'),[rows[1],rows[3]]);
 assert.deepEqual(currencyScope(rows,''),[rows[2]]);
});
test('year, quarter and month scopes are not compared or charted together',()=>{
 assert.deepEqual(comparablePeriods(['2025','2024','2025-01','2025-Q1'],'2025'),['2024','2025']);
 assert.deepEqual(comparablePeriods(['FY25','2025','FY24'],'FY25'),['FY25']);
});

test('CSV rejects broken quoting and does not activate spreadsheet formulas from label cells',()=>{
 assert.throws(()=>readCsv('period,item,value\n2025,"open,10'));
 assert.match(writeCsv([{period:'2025',item:'=1+2',value:-12}]),/"'=1\+2","-12"/);
});
test('partial imports list actionable reasons without changing accepted source values',()=>{
 const result=mapRows([['','', 'abc'],['2025','تالف','5','USD'],['٢٠٢٥','صالح','۰']],['period','item','value']);
 assert.deepEqual(result.rejected,[1,2]);
 assert.deepEqual(result.issues,[{record:1,problems:['period','item','value']},{record:2,problems:['extra']}]);
 assert.equal(result.rows[0].value,0);
});
