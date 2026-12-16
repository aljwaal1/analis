import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const source=fs.readFileSync(new URL('../mobile/src/main.js', import.meta.url),'utf8');
const block=source.slice(source.indexOf('const FIELD_ALIASES'),source.indexOf('const VIEW_META'))+source.slice(source.indexOf('const clean ='),source.indexOf('const n ='))+source.slice(source.indexOf('function normalizeRows'),source.indexOf('function chart'));
function scope() {
 const ctx={normalizePeriod:x=>String(x??''),normalizeStatement:()=>'',importedAmount:x=>typeof x==='number'?x:null};
 vm.createContext(ctx);vm.runInContext(block,ctx);return ctx;
}
test('Android ignores workbook tabs without the required period, account and amount columns',()=>{
 const ctx=scope();assert.equal(ctx.normalizeRows([{Description:'Instructions',Amount:100}]).length,0);
 assert.equal(ctx.normalizeRows([{Year:2025,Account:'Sales',Misc:100}]).length,0);
});
test('Android import preserves observed zero separately from missing amount',()=>{
 const ctx=scope();const [r,missing]=ctx.normalizeRows([{Year:2025,Account:'Sales',Amount:0},{Year:2025,Account:'Purchases',Amount:''}]);
 assert.equal(r.valueProvided,true);assert.equal(r.value,0);assert.equal(missing.valueProvided,false);
});
test('Android gives no false success for an unsupported workbook and reports ignored tabs for valid workbooks',async()=>{
 const c=scope(), e={style:{},classList:{add(){},remove(){}}}, toasts=[];const old={id:'old'};
 const tabs={bad:[{Description:'Instructions',Amount:100}], good:[{Year:2025,Account:'Sales',Amount:0}]};
 Object.assign(c,{TextDecoder,state:{rows:[old],sourceFiles:['original']},$:()=>e,showToast:s=>toasts.push(s),setTimeout:()=>0,number:String,qualityCheck:()=>null,saveState:async()=>{},renderAll:()=>{},switchView:()=>{},XLSX:{read:b=>({SheetNames:new Uint8Array(b)[0]===1?['bad']:['good','bad'],Sheets:tabs}),utils:{sheet_to_json:x=>x}}});
 vm.runInContext(source.slice(source.indexOf('async function importFiles'),source.indexOf('async function loadSample')),c);
 const f=(n,v)=>({name:n,arrayBuffer:async()=>Uint8Array.of(v).buffer});
 await c.importFiles([f('cover.xlsx',1)]);assert.equal(c.state.rows.length,1);assert.match(toasts.at(-1),/لم تُضَف/);
 await c.importFiles([f('accounts.xlsx',2)]);assert.equal(c.state.rows.length,2);assert.equal(c.state.rows[1].valueProvided,true);assert.equal(c.state.sourceFiles.at(-1),'accounts.xlsx');assert.match(toasts.at(-1),/أوراق غير صالحة أو فارغة: 1/);
});
test('Android retains the prior rows and source files if durable storage fails',async()=>{
 const c=scope(), e={style:{},classList:{add(){},remove(){}}}, toasts=[];
 const current={rows:[{id:'persisted'}],sourceFiles:['existing'],lastImportAt:'before',quality:'prior'};
 Object.assign(c,{TextDecoder,state:{...current},$:()=>e,showToast:s=>toasts.push(s),setTimeout:()=>0,number:String,qualityCheck:()=>null,saveState:async()=>{throw new Error('offline store failed');},renderAll:()=>assert.fail('must not render failed import'),switchView:()=>assert.fail('must not navigate on failure'),XLSX:{read:()=>({SheetNames:['data'],Sheets:{data:[{Year:2025,Account:'Sales',Amount:9}]}}),utils:{sheet_to_json:x=>x}}});
 vm.runInContext(source.slice(source.indexOf('async function importFiles'),source.indexOf('async function loadSample')),c);
 await c.importFiles([{name:'new.xlsx',arrayBuffer:async()=>Uint8Array.of(4).buffer}]);
 assert.deepEqual(c.state,current);
 assert.match(toasts.at(-1),/لم تُحفظ/);
});
