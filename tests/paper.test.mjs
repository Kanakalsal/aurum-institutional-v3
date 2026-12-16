import test from 'node:test';import assert from 'node:assert/strict';import {openPaper,updatePaper,paperStats} from '../paper.mjs';
const M=60000,now=Date.parse('2026-12-16T08:57:05Z'),p={id:'x',side:'BUY',entry:100,stop:97,level:99,strategy:'Demo'};
const make=()=>openPaper(p,{atr5:4,atr15:10},now),bar=(at,open=100,high=107,low=99,close=105)=>({time:new Date(at).toISOString(),open,high,low,close});
test('paper tracker never uses unfinished bar or pre-decision price',()=>{const o=make();assert.equal(updatePaper([o],[bar(o.dueAt)],o.dueAt+M-1)[0].status,'pending');assert.ok(o.dueAt>now);});
test('target hit accounts for cost; stop-first when bar touches both',()=>{const o=make();let r=updatePaper([o],[bar(o.dueAt)],o.dueAt+M)[0];assert.equal(r.status,'closed');assert.equal(r.r,1.9);r=updatePaper([o],[bar(o.dueAt,100,107,96,101)],o.dueAt+M)[0];assert.equal(r.r,-1.1);assert.match(r.reason,/Stop/);});
test('slippage rejects fill rather than inventing entry',()=>{const o=make(),r=updatePaper([o],[bar(o.dueAt,102,108,101,104)],o.dueAt+M)[0];assert.equal(r.status,'skipped');});
test('missing minute makes paper outcome unresolved',()=>{const o=make(),r=updatePaper([o],[bar(o.dueAt+M)],o.dueAt+2*M)[0];assert.equal(r.status,'unresolved');});
test('active paper state resumes from next minute without replaying earlier bars',()=>{const o=make(),r=updatePaper([o],[bar(o.dueAt,100,102,99,101)],o.dueAt+M)[0];assert.equal(r.status,'active');const r2=updatePaper([r],[bar(o.dueAt+M,101,108,100,107)],o.dueAt+2*M)[0];assert.equal(r2.status,'closed');assert.equal(paperStats([r2]).wins,1);});
