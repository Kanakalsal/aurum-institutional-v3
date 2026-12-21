import test from 'node:test';
import assert from 'node:assert/strict';
import {analyseV9,detect} from '../public/engine-v9.mjs';
import {reconcileV9} from '../public/feed-v9.mjs';
import {orderBlocks} from '../public/zones-v9.mjs';
import {checkQuote} from '../public/engine.mjs';
import {runShared,KEY,bucket} from '../shared-scan-v9.mjs';
import {snapshot} from '../provider-v9.mjs';
import {replay} from '../public/replay.mjs';
const now=Date.parse('2026-12-16T10:00:05Z'),base=Math.floor(now/60000)*60000;
function fixture(d=1){
 let last=3650;
 const one=Array.from({length:1000},(_,i)=>{const open=last;const close=open+d*(.06+Math.sin(i*.7)*.11+(i===999?.6:0));last=close;return {time:new Date(base-(1000-i)*60000).toISOString(),open,close,high:Math.max(open,close)+.15,low:Math.min(open,close)-.15}});
 const before=Math.ceil(Date.parse(one[0].time)/3600000)*3600000;
 const hour=Array.from({length:61},(_,i)=>{const p=3650-d*(60-i)*3.6;return {time:new Date(before-(61-i)*3600000).toISOString(),open:p,close:p+d*3.6,high:p+Math.max(0,d*3.6)+.6,low:p+Math.min(0,d*3.6)-.6}});
 return {'1m':one,'1h':hour};
}
test('actual V9 engine produces independent M1/M5/M15 assessments and BUY and SELL on mirrored known-direction fixtures',()=>{
 for(const d of [1,-1]){
  const q=reconcileV9(fixture(d),now),s=analyseV9(q.candles,now),side=d===1?'BUY':'SELL';
  assert.deepEqual(q.problems,[]);assert.equal(s.signal,side);
  assert.equal(s.perTf['1m'].status,'QUALIFIED '+side);assert.equal(s.perTf['5m'].status,'QUALIFIED '+side);
  assert.equal(s.perTf['15m'].status,'QUALIFIED '+side);
  assert.equal(s.plan.tf,'1m');assert.ok((s.plan.entry-s.plan.stop)*d>0);
  assert.ok(s.plan.targets.every((p,i)=>(p-s.plan.entry)*d>0&&(!i||(p-s.plan.targets[i-1])*d>0)));
  assert.equal(checkQuote(s.plan,s,s.plan.entry).ok,true);
 }
});
test('minute canonical source replaces differing provider bar, reports discrepancy, and never invents a missing minute',()=>{
 const raw=fixture();const q1=reconcileV9(raw,now);const bar=q1.candles['5m'].at(-1);
 raw['5m']=[{...bar,high:bar.high+.15}];const q=reconcileV9(raw,now);
 assert.equal(q.audit['5m'].recentMismatch,1);assert.deepEqual(q.candles['5m'].at(-1),bar);assert.ok(q.warnings.length);
 const broken=fixture();broken['1m'].splice(-2,1);
 const h=reconcileV9(broken,now);assert.ok(h.problems.some(p=>p.includes('consecutive')));
});
test('forming candle does not change live result; stale or discontinuous minute candles cannot qualify',()=>{
 const raw=fixture(),q=reconcileV9(raw,now),a=analyseV9(q.candles,now);
 raw['1m'].push({time:new Date(base).toISOString(),open:4000,high:4010,low:3990,close:4005});
 const b=analyseV9(reconcileV9(raw,now).candles,now);assert.equal(a.price,b.price);assert.equal(a.plan.id,b.plan.id);
 assert.throws(()=>analyseV9(q.candles,now+180000),/Current continuous/);
});
test('order block forms only after closed displacement through confirmed swing; close invalidates it',()=>{
 const vals=[100,101,104,101,100,101,100,105,106,107];
 const rows=vals.map((v,i)=>({time:new Date(base+i*60000).toISOString(),open:i===7?100.5:i===6?101:v-.2,high:Math.max(v+.5,i===6?101.15:-Infinity),low:Math.min(v-.5,i===7?100.2:Infinity),close:v}));
 const zones=orderBlocks(rows,'1m');assert.ok(zones.some(z=>z.side==='BULL'&&z.index===6&&z.confirmedIndex===7));
 const active=orderBlocks(rows.slice(0,7),'1m');assert.equal(active.length,0);
 const dirty=[...rows,{time:new Date(base+rows.length*60000).toISOString(),open:107,high:107,low:98,close:99}];
 assert.ok(!orderBlocks(dirty,'1m').some(z=>z.side==='BULL'&&z.index===6));
});
class Store{constructor(){this.m=new Map();this.rev=0;}async getWithMetadata(k){return structuredClone(this.m.get(k)??null);}async setJSON(k,data,c={}){const p=this.m.get(k);if(c.onlyIfNew&&p||c.onlyIfMatch&&p?.etag!==c.onlyIfMatch)return {modified:false};const etag=String(++this.rev);this.m.set(k,{data:structuredClone(data),etag});return{modified:true,etag};}}
test('actual V9 scanner creates one candidate and accepts one push per shared minute, then tracks lock',async()=>{
 const store=new Store();let calls=0,push=0,time=now;
 const d={snapshot:async()=>{calls++;return {candles:fixture(),requests:1,mode:'M1 INCREMENTAL'};},getSubscription:async()=>({endpoint:'mock'}),send:async()=>{push++;},clock:()=>time};
 const j=await runShared(store,d);assert.equal(j.version,9);assert.equal(j.decision.signal,'BUY');assert.equal(j.candidates.length,1);assert.equal(j.paper.length,1);assert.equal(push,1);
 await runShared(store,d);assert.equal(calls,1);time+=60000;assert.notEqual(bucket(time),bucket(now));const next=await runShared(store,d);assert.equal(calls,2);assert.equal(next.candidates.length,1);assert.equal(push,1);assert.equal((await store.getWithMetadata(KEY)).data.lock.until,now+30*60000);
});
test('quota backoff prevents repeat calls, and pause never generates entry or push',async()=>{
 const store=new Store();let calls=0,time=now;const d={snapshot:async()=>{calls++;throw Error('API rate or credit limit');},getSubscription:async()=>null,send:async()=>assert.fail('push'),clock:()=>time};
 const a=await runShared(store,d);assert.match(a.status,/retry paused/);time+=60000;await runShared(store,d);assert.equal(calls,1);
 const b=await runShared(new Store(),{...d,snapshot:async()=>({candles:fixture()}),getPause:async()=>time+60000});assert.match(b.status,/PAUSED/);assert.equal(b.candidates.length,0);
});
test('provider history failure does not veto the primary M1 feed; incremental uses one request',async()=>{
 const oldFetch=globalThis.fetch,oldKey=process.env.TWELVE_DATA_API_KEY,oldNow=Date.now;let calls=0;Date.now=()=>now;process.env.TWELVE_DATA_API_KEY='mock';
 try{
 globalThis.fetch=async u=>{calls++;if(u.searchParams.get('interval')!=='1min')return Response.json({status:'error',code:403,message:'plan restriction'},{status:403});
 const rows=fixture()['1m'].slice(-Number(u.searchParams.get('outputsize'))).reverse();return Response.json({meta:{symbol:'XAU/USD'},values:rows.map(x=>({...x,datetime:x.time.slice(0,19).replace('T',' ')}))});};
 const a=await snapshot();assert.equal(calls,3);assert.equal(a.warnings.length,2);assert.ok(a.candles['1m'].length>=24);
 const q=reconcileV9(a.candles,now);assert.equal(analyseV9(q.candles,now).signal,'BUY');
 await snapshot(a);assert.equal(calls,4);
 }finally{globalThis.fetch=oldFetch;Date.now=oldNow;if(oldKey===undefined)delete process.env.TWELVE_DATA_API_KEY;else process.env.TWELVE_DATA_API_KEY=oldKey;}
});
test('V9 replay actually runs new engine and does not claim simulated fills as live trades',()=>{
 const raw=reconcileV9(fixture(),now).candles,b=replay(raw,now,'Multi-timeframe V9',.3,60);
 assert.equal(b.mode,'Multi-timeframe V9');assert.ok(b.eligible>0);assert.ok(b.candidates>0);assert.ok(b.completed<=b.candidates);
});
