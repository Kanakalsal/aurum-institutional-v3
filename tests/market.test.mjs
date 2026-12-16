import test from 'node:test';import assert from 'node:assert/strict';
import {snapshot,mergeMinutes} from '../provider.mjs';
test('bootstrap filters open bars; incremental uses one request; hourly full verifies again',async()=>{
 const oldFetch=globalThis.fetch,oldKey=process.env.TWELVE_DATA_API_KEY,oldNow=Date.now;
 let now=Date.parse('2026-12-16T09:13:00Z'),calls=0,revise=false;Date.now=()=>now;process.env.TWELVE_DATA_API_KEY='mock';
 try{
  globalThis.fetch=async u=>{calls++;const tf=u.searchParams.get('interval'),m={'1min':1,'5min':5,'15min':15,'1h':60,'4h':240}[tf],base=Math.floor(now/(m*60000))*m*60000,size=Number(u.searchParams.get('outputsize'));
   const values=Array.from({length:size},(_,i)=>{const t=base-i*m*60000,p=100+((t/60000)%1000)*.001+(revise&&tf==='1min'?1:0);return {datetime:new Date(t).toISOString().slice(0,19).replace('T',' '),open:String(p),high:String(p+2),low:String(p-1),close:String(p+1)};});return Response.json({meta:{symbol:'XAU/USD'},values});};
  const a=await snapshot();assert.equal(calls,5);assert.equal(a.mode,'FULL VERIFY');assert.equal(a.requests,5);
  for(const [k,m]of Object.entries({'1m':1,'5m':5,'15m':15,'1h':60,'4h':240})){assert.ok(a.candles[k].every(x=>Date.parse(x.time)+m*60000<=now));assert.ok(a.quality[k].unfinished>=1);}
  now+=300000;const b=await snapshot(a);assert.equal(calls,6);assert.equal(b.mode,'INCREMENTAL');assert.equal(b.requests,1);assert.ok(b.minuteOverlap>0);assert.equal(b.lastFullAt,a.lastFullAt);
  now+=3600000;const c=await snapshot(b);assert.equal(calls,11);assert.equal(c.mode,'FULL VERIFY');assert.ok(c.lastFullAt>a.lastFullAt);
  now+=300000;revise=true;const d=await snapshot(c);assert.equal(calls,16);assert.equal(d.mode,'FULL VERIFY');assert.ok(d.revised>0);
 }finally{Date.now=oldNow;globalThis.fetch=oldFetch;if(oldKey===undefined)delete process.env.TWELVE_DATA_API_KEY;else process.env.TWELVE_DATA_API_KEY=oldKey;}
});
test('merge preserves history and detects substantial provider revisions',()=>{const a={time:'2026-12-16T01:00:00Z',open:100,high:102,low:99,close:101},b={...a,time:'2026-12-16T01:01:00Z'};const r=mergeMinutes([a],[{...a,close:101.1},b]);assert.equal(r.overlap,1);assert.equal(r.revised,1);assert.equal(r.rows.length,2);assert.equal(r.rows[0].close,101.1);});
