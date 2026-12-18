import test from 'node:test';import assert from 'node:assert/strict';
import {runShared,bucket,KEY} from '../shared-scan.mjs';
class Store {
 constructor(){this.items=new Map();this.rev=0;this.failAt=null;}
 async getWithMetadata(k){const x=this.items.get(k);return x?structuredClone(x):null;}
 async setJSON(k,data,condition={}){const old=this.items.get(k);if(this.failAt===this.rev+1){this.failAt=null;return {modified:false};}if(condition.onlyIfNew&&old||condition.onlyIfMatch&&old?.etag!==condition.onlyIfMatch)return {modified:false};const etag=String(++this.rev);this.items.set(k,{data:structuredClone(data),etag});return {modified:true,etag};}
}
const t=Date.parse('2026-12-16T08:57:05Z');
const mockDecision=(now,side='SELL',id='id-1')=>({signal:side,score:100,at:now-65000,reason:'candidate',opportunities:[],observed:[],plan:{id,side,strategy:'demo',entry:3650,stop:side==='SELL'?3655:3645,targets:side==='SELL'?[3645,3640,3635]:[3655,3660,3665]}});
function deps(now=t){return {clock:()=>now,snapshot:async()=>({candles:{}}),auditFeed:()=>({candles:{},audit:{},problems:[]}),evaluate:(_c,at)=>mockDecision(at),getSubscription:async()=>({endpoint:'test'}),send:async()=>{}};}
test('five-minute window waits two minutes after close',()=>{assert.notEqual(bucket(t),bucket(t-10000));assert.equal(bucket(t),bucket(t+60000));});
test('two clients obtain a single provider scan and single push',async()=>{const s=new Store();let calls=0,sends=0,release;const wait=new Promise(r=>release=r);const d={...deps(),snapshot:async()=>{calls++;await wait;return {candles:{}};},send:async()=>{sends++;}};const p=runShared(s,d);while(!calls)await new Promise(r=>setImmediate(r));const second=await runShared(s,d);assert.equal(second.stage,'running');release();const first=await p;assert.equal(first.candidates.length,1);assert.equal(first.candidates[0].delivery,'push service accepted');await runShared(s,d);assert.equal(calls,1);assert.equal(sends,1);});
test('data hold persists diagnostics and never evaluates or sends',async()=>{const s=new Store();const j=await runShared(s,{...deps(),auditFeed:()=>({candles:{},audit:{'5m':{missing:1}},problems:['5m missing']}),evaluate:()=>assert.fail('evaluated stale data'),send:async()=>assert.fail('sent stale data')});assert.match(j.status,/DATA HOLD/);assert.equal(j.decision,null);assert.equal(j.audit['5m'].missing,1);});
test('push failure retained and never retried in same slot',async()=>{const s=new Store();let n=0;const d={...deps(),send:async()=>{n++;throw Error('mock failure');}};const j=await runShared(s,d);assert.match(j.candidates[0].delivery,/failed/);await runShared(s,d);assert.equal(n,1);});
test('shared candidate lock blocks opposing plan in next slot',async()=>{const s=new Store();await runShared(s,deps());let n=0;const j=await runShared(s,{...deps(t+300000),evaluate:(_c,a)=>mockDecision(a,'BUY','id-2'),send:async()=>{n++;}});assert.equal(j.decision.signal,'WAIT');assert.match(j.decision.reason,/tracked/);assert.equal(n,0);assert.equal(j.candidates.length,1);});
test('no push when durable decision commit fails',async()=>{const s=new Store();s.failAt=2;let sends=0;await assert.rejects(runShared(s,{...deps(),send:async()=>{sends++;}}),/lease superseded/);assert.equal(sends,0);});
test('foreground-only decision is shared without a push',async()=>{const s=new Store();const j=await runShared(s,{...deps(),getSubscription:async()=>null,send:async()=>assert.fail('unexpected push')});assert.equal(j.background,false);assert.equal(j.candidates[0].delivery,'foreground only');});
test('old or disabled subscription is not sent',async()=>{const s=new Store();let n=0;const j=await runShared(s,{...deps(),getSubscription:async()=>++n===1?{endpoint:'old'}:null,send:async()=>assert.fail('unexpected push')});assert.match(j.candidates[0].delivery,/subscription changed/);});
test('bounded recovery allows one additional data-lag attempt after +3m',async()=>{
 const s=new Store();let time=t,count=0;const d={...deps(),clock:()=>time,snapshot:async()=>{count++;return{candles:{}};},auditFeed:()=>({candles:{},audit:{},problems:['5m latest closed candle missing']})};
 const a=await runShared(s,d);assert.equal(a.attempt,1);assert.equal(count,1);
 await runShared(s,d);assert.equal(count,1);
 time+=60000;const b=await runShared(s,d);assert.equal(b.attempt,2);assert.equal(count,2);
 await runShared(s,d);assert.equal(count,2);
});
test('manual shared pause blocks candidates, including cached plans',async()=>{
 const s=new Store();let until=t+180000;const d={...deps(),getPause:async()=>until,evaluate:()=>assert.fail('evaluated during pause')};const j=await runShared(s,d);assert.match(j.status,/PAUSED/);assert.equal(j.candidates.length,0);
 const s2=new Store();until=0;const d2={...deps(),getPause:async()=>until};await runShared(s2,d2);until=t+180000;const j2=await runShared(s2,d2);assert.equal(j2.decision.plan,null);assert.equal(j2.decision.signal,'WAIT');
});
test('provider credit errors are never retried in same window',async()=>{
 const s=new Store();let time=t,count=0;const d={...deps(),clock:()=>time,snapshot:async()=>{count++;throw Error('API rate or credit limit');}};
 await runShared(s,d);time+=60000;await runShared(s,d);assert.equal(count,1);
});
test('scheduled versus app scan origin is recorded without repeating provider calls in a window',async()=>{
 const s=new Store();let calls=0;const d={...deps(),snapshot:async()=>{calls++;return{candles:{}};},trigger:'scheduled'};
 const a=await runShared(s,d);assert.equal(a.revision,'8.5');assert.equal(a.events.at(-1).source,'scheduled');
 const b=await runShared(s,{...d,trigger:'app'});assert.equal(calls,1);assert.deepEqual(b.events,a.events);
});
const mockWatch=(at,id='watch-1')=>({signal:'WAIT',score:70,at:at-60000,reason:'BUY watch — not an entry',mode:'Adaptive',opportunities:[],observed:[],plan:null,watch:{id,side:'BUY',strategy:'FVG mitigation',level:3650,reason:'Retest observation — not an entry'}});
test('distinct watch updates are not time-throttled; each ID is claimed once and never opens paper candidate',async()=>{
 const s=new Store();let sent=[];const d={...deps(),evaluate:(_c,at,mode)=>{assert.equal(mode,'Responsive');return mockWatch(at);},send:async(_sub,p)=>sent.push(p)};
 const j=await runShared(s,d);assert.equal(j.watches.length,1);assert.equal(j.watches[0].delivery,'push service accepted');assert.equal(j.paper.length,0);assert.equal(j.candidates.length,0);assert.match(sent[0].title,/WATCH — not an entry/);
 await runShared(s,d);assert.equal(sent.length,1);
 const next=await runShared(s,{...d,clock:()=>t+300000,evaluate:(_c,at)=>mockWatch(at,'watch-2')});assert.equal(next.watches.length,2);assert.equal(sent.length,2);
 const later=await runShared(s,{...d,clock:()=>t+1800000,evaluate:(_c,at)=>mockWatch(at,'watch-3')});assert.equal(later.watches.length,3);assert.equal(sent.length,3);
});
test('cached watch disappears during shared manual pause',async()=>{
 const s=new Store();let until=0;const d={...deps(),evaluate:(_c,at)=>mockWatch(at),getPause:async()=>until};
 await runShared(s,d);until=t+180000;const j=await runShared(s,d);assert.equal(j.decision.watch,null);assert.equal(j.decision.plan,null);
});
test('expired watch never claims push',async()=>{
 const s=new Store();const j=await runShared(s,{...deps(),evaluate:(_c,at)=>({...mockWatch(at),at:at-151000}),send:async()=>assert.fail('expired watch')});assert.equal(j.watches.length,0);
});

test('after an observed stop or 2R the next distinct qualifying setup opens immediately, without cooldown',async()=>{
 for(const hit of ['stop','target']){
  const s=new Store();await runShared(s,deps());let sent=0;
  const now=t+300000;
  const observed=[{time:new Date(t+60000).toISOString(),open:3650,close:3650,low:hit==='target'?3640:3649,high:hit==='stop'?3655:3651}];
  const j=await runShared(s,{...deps(now),evaluate:(_c,at)=>({...mockDecision(at,'BUY','id-2'),observed}),send:async()=>{sent++;}});
  assert.equal(j.decision.signal,'BUY');assert.equal(j.candidates.length,2);assert.equal(sent,1);
 }
});
test('legacy cooldown is cleared on next valid scan but duplicate candidate is not delivered or relocked',async()=>{
 const s=new Store();await runShared(s,deps());const old=await s.getWithMetadata(KEY);
 old.data.lock.cooldown=true;old.data.lock.until=t+900000;await s.setJSON(KEY,old.data,{onlyIfMatch:old.etag});
 const a=await runShared(s,{...deps(t+300000),send:async()=>assert.fail('duplicate sent')});
 assert.equal(a.candidates.length,1);assert.match(a.decision.reason,/already recorded/);assert.equal((await s.getWithMetadata(KEY)).data.lock,null);
 const b=await runShared(s,{...deps(t+600000),evaluate:(_c,at)=>mockDecision(at,'BUY','id-2')});assert.equal(b.decision.signal,'BUY');
});
test('unfinished minute cannot prematurely release the active candidate lock',async()=>{
 const s=new Store();await runShared(s,deps());const now=t+300000,observed=[{time:new Date(now-1000).toISOString(),open:3650,close:3640,low:3639,high:3651}];
 const j=await runShared(s,{...deps(now),evaluate:(_c,at)=>({...mockDecision(at,'BUY','id-2'),observed}),send:async()=>assert.fail('active duplicate')});
 assert.match(j.decision.reason,/tracked/);assert.equal(j.candidates.length,1);
});
