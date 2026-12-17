import test from 'node:test';
import assert from 'node:assert/strict';
import {commonReportScopes, compareReportSnapshots, makeReportSnapshot, writeSnapshotComparisonCsv} from '../pwa-report-archive.js';

const row=(item,value,extras={})=>({period:'2025',currency:'JOD',statement:'الدخل',category:'نتيجة',item,value,...extras});

test('comparison scopes only intersect on explicit same period and same currency',()=>{
 const left=[row('A',0),row('B',1,{currency:'usd',period:'2024'}),row('C',2,{currency:''})];
 const right=[row('A',9),row('B',2,{currency:'USD',period:'2025'}),row('C',7,{currency:''})];
 assert.deepEqual(commonReportScopes(left,right),[{period:'2025',currency:'JOD'}]);
 assert.deepEqual(compareReportSnapshots(left,right,{period:'2025',currency:''}),[]);
});

test('signed and zero values survive, missing stays absent, and no percent for non-positive baseline',()=>{
 const left=[row('أ',0),row('ب',-50),row('ج',20),row('هـ',10)];
 const right=[row('أ',10),row('ب',-20),row('ج',10),row('د',9)];
 const c=new Map(compareReportSnapshots(left,right,{period:'2025',currency:'JOD'}).map(x=>[x.item,x]));
 assert.deepEqual([c.get('أ').base,c.get('أ').next,c.get('أ').delta,c.get('أ').rate],[0,10,10,null]);
 assert.deepEqual([c.get('ب').base,c.get('ب').next,c.get('ب').delta,c.get('ب').rate],[-50,-20,30,null]);
 assert.deepEqual([c.get('ج').delta,c.get('ج').rate],[-10,-50]);
 assert.deepEqual([c.get('د').base,c.get('د').delta,c.get('هـ').next,c.get('هـ').rate],[null,null,null,null]);
});

test('account identity includes statement and category, and excludes other periods and currencies',()=>{
 const left=[row('الحساب',5),row('الحساب',2),row('الحساب',90,{statement:'المركز'}),row('الحساب',400,{currency:'USD'}),row('الحساب',500,{period:'2024'})];
 const right=[row('الحساب',7),row('الحساب',80,{statement:'المركز'}),row('الحساب',10,{category:'أخرى'})];
 const c=compareReportSnapshots(left,right,{period:'2025',currency:'JOD'});
 assert.equal(c.length,3);
 const result=c.find(x=>x.statement==='الدخل'&&x.category==='نتيجة');
 assert.deepEqual([result.base,result.next,result.delta,result.rate],[7,7,0,0]);
 assert.deepEqual([c.find(x=>x.statement==='المركز').base,c.find(x=>x.category==='أخرى').base],[90,null]);
});

test('snapshots clean names and store original serialized signed rows independently',()=>{
 const data=[row('الفرق',-2)];
 const text=JSON.stringify({rows:data});
 const s=makeReportSnapshot('  مقارنة ديسمبر  ',text,data.length,1700000000000,'a');
 data[0].value=25;
 assert.equal(s.name,'مقارنة ديسمبر');assert.equal(JSON.parse(s.text).rows[0].value,-2);
 assert.throws(()=>makeReportSnapshot(' ',text,1,1700000000000,'b'));
 assert.throws(()=>makeReportSnapshot('سجل',text,0,1700000000000,'b'));
});


test('comparison CSV neutralizes formulas in labels while preserving signed numbers and blanks',()=>{
 const lines=[{statement:'الدخل',category:'',item:' =1+9',base:-50,next:0,delta:50,rate:null}];
 const csv=writeSnapshotComparisonCsv(lines,{period:'2025',currency:'JOD'},'@أساس','مقارنة');
 assert.ok(csv.includes('"\'@أساس"'));
 assert.ok(csv.includes('"\' =1+9","-50","0","50",""'));
});
