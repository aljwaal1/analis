import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../mobile/src/main.js',import.meta.url),'utf8');
test('Android refresh computes only the selected financial view',()=>{
 const calls=[],state={view:'dashboard'};
 const context={state,populatePeriods:()=>calls.push('periods'),
   qualityCheck:()=>{calls.push('qualityCheck');return 3;}};
 for(const v of ['Dashboard','Import','Quality','Statements','Ratios','Comparisons','Insights','Report'])context['render'+v]=()=>calls.push(v);
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('function renderCurrentView'),source.indexOf('function populatePeriods')),context);
 context.renderAll();
 assert.deepEqual(calls,['periods','qualityCheck','Dashboard']);
 state.view='ratios';
 context.renderCurrentView();
 assert.deepEqual(calls,['periods','qualityCheck','Dashboard','Ratios']);
 assert.equal(state.quality,3);
});
