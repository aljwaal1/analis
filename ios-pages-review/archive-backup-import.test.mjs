import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFinanceBackup, writeFinanceBackup } from '../pwa-data.js';
import { makeReportSnapshot } from '../pwa-report-archive.js';
import { prepareArchiveBackup } from './archive-backup-import.mjs';

const good = writeFinanceBackup([{ period:'2026', item:'نقد', currency:'JOD', value:0 }], 'personal');
const decode = text=>readFinanceBackup(text);
const snapshot = (name,text,count)=>makeReportSnapshot(name,text,count,1000,'snapshot-1');
function file(text,name=' كشف يونيو.json '){
 return {name,size:Buffer.byteLength(text),text:async()=>text};
}
test('uses validated backup data to prepare an independent archive copy including true zero', async ()=>{
 const record=await prepareArchiveBackup(file(good),decode,snapshot);
 assert.deepEqual(record,{id:'snapshot-1',created:1000,name:'كشف يونيو',text:good,count:1});
 assert.equal(decode(record.text).rows[0].value,0);
});
test('rejects oversized and corrupt files before creating a snapshot', async ()=>{
 let called=false;
 const never=(...args)=>{called=true;return snapshot(...args)};
 await assert.rejects(prepareArchiveBackup({size:15*1024*1024+1,text(){throw Error('must not read')}},decode,never),/size/);
 await assert.rejects(prepareArchiveBackup(file('{"rows":[]}','bad.json'),decode,never));
 assert.equal(called,false);
});
test('uses a safe bounded label without breaking an emoji surrogate pair',async ()=>{
 const first=await prepareArchiveBackup(file(good,'...json'),decode,snapshot);
 assert.equal(first.name,'نسخة مستوردة');
 const bounded=await prepareArchiveBackup(file(good,'a'.repeat(79)+'😺.json'),decode,snapshot);
 assert.equal(bounded.name,'a'.repeat(79));
});
