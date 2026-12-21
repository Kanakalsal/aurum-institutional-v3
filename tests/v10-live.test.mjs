import test from 'node:test';
import assert from 'node:assert/strict';
import {analyseV10,structureStop,RATIOS,MODE} from '../public/engine-v10.mjs';
import {reconcileV9} from '../public/feed-v9.mjs';
import {checkQuote,size} from '../public/engine.mjs';
import {runShared,KEY} from '../shared-scan-v10.mjs';
import {openPaper,updatePaper,paperStats} from '../paper.mjs';
import {replay} from '../public/replay.mjs';
import {engineSelfTest} from '../public/sample-v10.mjs';
const M=60000,now=Date.parse('2026-12-16T10:00:05Z'),base=Math.floor(now/M)*M;
function fixture(d=1,at=now){
 const end=Math.floor(at/M)*M;let last=3650;
 return {'1m':Array.from({length:1000},(_,i)=>{const open=last,close=open+d*(.06+Math.sin(i*.7)*.11+(i===999?.6:0));last=close;return {time:new Date(end-(1000-i)*M).toISOString(),open,close,high:Math.max(open,close)+.15,low:Math.min(open,close)-.15}})};
}
const result=(d=1,t=now)=>analyseV10(reconcileV9(fixture(d,t),t).candles,t);
test('V10 detects both directions with 5m structure, correct ratios and matching quote targets',()=>{
 for(const d of [1,-1]){
  const q=reconcileV9(fixture(d),now),s=analyseV10(q.candles,now),p=s.plan;
  assert.equal(s.signal,d===1?'BUY':'SELL');assert.equal(p.tf,'5m');assert.equal(s.perTf['15m'].status,d===1?'BUY BIAS':'SELL BIAS');
  assert.ok((p.entry-p.stop)*d>0);assert.deepEqual(p.ratios,RATIOS);
  assert.ok(p.targets.every((v,i)=>Math.abs(v-(p.entry+d*Math.abs(p.entry-p.stop)*RATIOS[i]))<.006));
  const recent=q.candles['5m'].slice(-3);assert.ok(d===1?p.stop<Math.min(...recent.map(x=>x.low)):p.stop>Math.max(...recent.map(x=>x.high)));
  assert.deepEqual(checkQuote(p,s,p.entry).targets,p.targets);
  assert.equal(checkQuote(p,s,p.entry+d*(p.maxDrift+.01)).ok,false);
  const r=size({initial:10000,equity:10000,daily:500,overall:1000,used:0,other:0,entry:p.entry,stop:p.stop,contract:100,cost:10,step:.01,riskPct:.5,side:p.side,newsClear:true,ratios:RATIOS});
  assert.deepEqual(r.targets,p.targets);assert.ok(r.loss<=r.budget);
 }
 assert.ok(engineSelfTest().every(x=>x.pass));
});
test('1m timing qualifies when the 5m and 15m context supports it, without needing a fresh 5m breakout',()=>{
 const s=result(1,now+M),p=s.opportunities.find(o=>o.tf==='1m'&&o.plan);
 assert.ok(p,'M1 timing qualifies with higher context');assert.ok(p.plan.ratios.includes(1.5));
});
test('missing M15 context, stale M1 and live forming candles cannot create an entry',()=>{
 const q=reconcileV9(fixture(),now);const s=analyseV10({...q.candles,'15m':[]},now);
 assert.equal(s.plan,null);assert.match(s.reason,/Data hold/);
 assert.throws(()=>analyseV10(q.candles,now+3*M),/continuous/);
 const mutated=fixture();mutated['1m'].push({time:new Date(base).toISOString(),open:4000,close:4050,high:4051,low:3999});
 const a=analyseV10(q.candles,now),b=analyseV10(reconcileV9(mutated,now).candles,now);
 assert.equal(a.plan.id,b.plan.id);assert.equal(a.price,b.price);
});
test('wide stops are bounded and a stop never falls inside the latest 5m structure',()=>{
 const m=[{high:105,low:99},{high:106,low:100},{high:107,low:101}];
 const b=structureStop({d:1,ref:103},105,m,3,5);
 assert.ok(b.stop<99&&b.valid);
 assert.equal(structureStop({d:1,ref:75},105,m,3,5).valid,false);
});
class Store{constructor(){this.m=new Map();this.rev=0;}async getWithMetadata(k){return structuredClone(this.m.get(k)??null);}async setJSON(k,data,c={}){const p=this.m.get(k);if(c.onlyIfNew&&p||c.onlyIfMatch&&p?.etag!==c.onlyIfMatch)return {modified:false};const etag=String(++this.rev);this.m.set(k,{data:structuredClone(data),etag});return{modified:true,etag};}}
test('shared V10: dedup, watch while tracking, skipped fill releases immediately, correct fetch counter',async()=>{
 const store=new Store();let time=now,calls=0,alerts=[];
 const plan=(id,side='BUY')=>({id,tf:'5m',side,strategy:'Test '+id,entry:100,stop:side==='BUY'?97:103,targets:side==='BUY'?[103,104.5,106]:[97,95.5,94],ratios:RATIOS,minRisk:1,maxRisk:10,maxDrift:.25,level:100,confirmationAt:time});
 let candidate=plan('a');
 const candles=[{time:new Date(base+M).toISOString(),open:101,high:102,low:100,close:101}];
 const d={snapshot:async()=>{calls++;return {candles:{'1m':candles},mode:'M1 INCREMENTAL',requests:1}},auditFeed:()=>({candles:{'1m':candles},audit:{},problems:[]}),getSubscription:async()=>({endpoint:'mock'}),send:async(_,p)=>alerts.push(p),clock:()=>time,evaluate:()=>({mode:MODE,signal:candidate.side,plan:candidate,at:time,score:100,atr5:4,atr15:8,opportunities:[],reason:'candidate'})};
 const first=await runShared(store,d);assert.equal(first.version,10);assert.equal(first.candidates.length,1);assert.equal(first.stats.incremental,1);assert.match(alerts[0].body,/1R \/ 1.5R \/ 2R/);
 await runShared(store,d);assert.equal(calls,1);
 time+=M;candidate=plan('b','SELL');const tracking=await runShared(store,d);assert.equal(tracking.decision.plan,null);assert.equal(tracking.decision.watch.side,'SELL');assert.equal(tracking.watches.length,1);assert.equal(tracking.paper.length,1);
 time+=M;candidate=plan('c','SELL');const next=await runShared(store,d);assert.equal(next.paper[0].status,'skipped');assert.equal(next.decision.plan.id,'c');assert.equal(next.candidates.length,2);assert.equal(next.stats.incremental,3);
 assert.equal(alerts.length,3);
 const pause=await runShared(store,{...d,getPause:async()=>time+2*M});assert.equal(pause.decision.plan,null);
});
test('paper milestone counts are separate from simulated TP3 outcome, stop first on ambiguity',()=>{
 const p={id:'x',side:'BUY',entry:100,stop:98,level:99,strategy:'Demo',ratios:RATIOS,minRisk:1,maxRisk:5,maxDrift:.5},paper=openPaper(p,{atr5:3,atr15:5},now);
 const bar=(t,o,h,l,c)=>({time:new Date(t).toISOString(),open:o,high:h,low:l,close:c});
 const a=updatePaper([paper],[bar(paper.dueAt,100,103.1,99,102)],paper.dueAt+M)[0];
 assert.equal(a.status,'active');assert.deepEqual(a.hits,[1,1.5]);
 const b=updatePaper([a],[bar(a.nextAt,102,104.2,97,99)],a.nextAt+M)[0];
 assert.equal(b.status,'closed');assert.deepEqual(b.hits,[1,1.5]);assert.ok(b.r<0);assert.deepEqual(paperStats([b]).tpHits,[1,1,0]);
});
test('V10 replay uses the same engine on sequential closed data',()=>{
 const q=reconcileV9(fixture(),now),r=replay(q.candles,now,MODE,.30,60);
 assert.equal(r.mode,MODE);assert.ok(r.eligible>0);assert.ok(r.candidates>0);assert.ok(r.completed<=r.candidates);
});

test('weekend manual refresh returns session closed without hitting market provider',async()=>{const at=Date.parse('2026-12-19T12:00:05Z');const out=await runShared(new Store(),{snapshot:async()=>assert.fail('weekend request'),getSubscription:async()=>null,send:async()=>assert.fail('push'),clock:()=>at});assert.match(out.status,/SESSION CLOSED/);assert.equal(out.stats.requests,0);});
