import test from 'node:test';
import assert from 'node:assert/strict';
import {analyse,TF,atr,priceActionSetups,priceActionContext,guard,checkQuote} from '../public/engine.mjs';
const now=Date.parse('2026-12-17T15:02:05Z');
const key='PA momentum breakout / breakdown';
const sign=side=>side==='BUY'?1:-1;
function fixture(side='BUY',{oppHour=false,opp15=false,drift=0}={}){
 const raw={};
 for(const [tf,m] of Object.entries(TF)){
  const step=m*60000,end=Math.floor(now/step)*step;
  raw[tf]=Array.from({length:180},(_,i)=>{
   const close=4400+(i-179)*((tf==='1h'&&oppHour||tf==='15m'&&opp15||tf==='4h')?-.12:.12);
   return {time:new Date(end-(180-i)*step).toISOString(),open:close-.1,close,high:close+.25,low:close-.35};
  });
 }
 const m=raw['5m'],last=m.at(-1),edge=Math.max(...m.slice(-7,-1).map(x=>x.high));
 Object.assign(last,{open:edge-.10,close:edge+.42,high:edge+.47,low:edge-.18});
 // Current minute candles are closed, on the new side of the level and close to the confirmation.
 const one=raw['1m'];
 for(let i=0;i<3;i++){
  const p=last.close+drift+(i-2)*.015;
  Object.assign(one[one.length-3+i],{open:p-.04,close:p,high:p+.04,low:p-.07});
 }
 // reflect OHLC around the price center to prove SELL parity.
 if(side==='SELL')for(const rows of Object.values(raw))for(const x of rows)Object.assign(x,{open:8800-x.open,close:8800-x.close,high:8800-x.low,low:8800-x.high});
 return raw;
}
for(const side of ['BUY','SELL'])test('V8.3 catches a closed '+side+' momentum move without waiting for retest',()=>{
 const raw=fixture(side),old=analyse(raw,now,'Adaptive'),s=analyse(raw,now,'Price Action');
 assert.equal(old.plan,null,'original mode must wait in this fixture');
 assert.equal(s.plan?.strategy,key,JSON.stringify(s.opportunities.slice(0,3)));
 assert.equal(s.signal,side);assert.equal(s.opportunities.length,32);assert.ok(s.checks.every(x=>x.ok));
 const p=s.plan,d=sign(side),risk=(p.entry-p.stop)*d;assert.ok(risk>0);
 for(let i=0;i<3;i++)assert.ok(Math.abs((p.targets[i]-p.entry)*d-(i+1)*risk)<.011);
 assert.equal(checkQuote(p,s,p.entry).ok,true);
});
test('do not chase a move which has already run beyond the confirmation price',()=>{
 const s=analyse(fixture('SELL',{drift:1}),now,'Price Action');
 assert.equal(s.plan,null);assert.match(s.opportunities.find(o=>o.name===key&&o.side==='SELL').reason,/Fresh non-chasing/);
});
test('opposing 1h or 15m blocks the new momentum strategy',()=>{
 for(const opt of [{oppHour:true},{opp15:true}]){
  const s=analyse(fixture('BUY',opt),now,'Price Action');assert.equal(s.opportunities.find(o=>o.name===key&&o.side==='BUY').plan,null);
 }
});
test('global continuity and time window still block price action',()=>{
 const raw=fixture('SELL');raw['1m'].splice(-2,1);const s=analyse(raw,now,'Price Action');assert.equal(s.plan,null);assert.equal(s.watch,null);
 const a=fixture();const delta=-8*3600000;for(const rows of Object.values(a))for(const x of rows)x.time=new Date(Date.parse(x.time)+delta).toISOString();
 const t=analyse(a,now+delta,'Price Action');assert.equal(t.plan,null);
});
test('intrabar failure of breakout/reclaim after confirmation invalidates PA entry',()=>{
 const raw=fixture(),one=raw['1m'];const last=one.at(-2);
 Object.assign(last,{open:4399.6,close:4399.6,low:4399.5,high:4399.8});
 const s=analyse(raw,now,'Price Action');assert.equal(s.opportunities.find(o=>o.name===key&&o.side==='BUY').plan,null);
});
test('wick break without directional close is not a momentum trade',()=>{
 const a=fixture()['5m'],x=a.at(-1),edge=Math.max(...a.slice(-7,-1).map(b=>b.high));
 Object.assign(x,{open:edge-.07,close:edge-.05,high:edge+.6,low:edge-.18});
 assert.equal(priceActionSetups(a,1,atr(a))[key],undefined);
});
test('engulfing pullback and sweep rejection are detected in both directions',()=>{
 const base=fixture()['5m'];const p=base.at(-2),x=base.at(-1);
 // Explicitly anchor the two-bar pullback around a prior EMA20.
 const engulf=base.map(z=>({...z})),ep=engulf.at(-2),ex=engulf.at(-1);
 // EMA20 of linear prices ends ~1.28 below the final close.
 Object.assign(ep,{open:4399.05,close:4398.64,low:4398.54,high:4399.08});
 Object.assign(ex,{open:4398.59,close:4399.25,low:4398.52,high:4399.30});
 const sweep=base.map(z=>({...z})),edge=Math.min(...sweep.slice(-7,-1).map(z=>z.low)),sx=sweep.at(-1),sp=sweep.at(-2);
 Object.assign(sx,{open:edge-.1,close:sp.close+.1,low:edge-.22,high:sp.close+.14});
 for(const [arr,name] of [[engulf,'PA pullback engulfing'],[sweep,'PA sweep / rejection']]){
  for(const d of [1,-1]){
   const rows=d===1?arr:arr.map(z=>({...z,open:8800-z.open,close:8800-z.close,high:8800-z.low,low:8800-z.high}));
   assert.ok(priceActionSetups(rows,d,atr(rows))[name],name+' '+d);
  }
 }
});
test('volatility gate and existing candidate lock remain active',()=>{
 const mode={name:'HIGH VOLATILITY',volatile:true},bias={'1h':1,'15m':1,'5m':1};
 assert.equal(priceActionContext(key,1,bias,mode),false);
 const first=analyse(fixture(),now,'Price Action'),g=guard(first,null,now);
 const next=guard(analyse(fixture('SELL'),now,'Price Action'),g.lock,now+10000);
 assert.equal(next.snapshot.plan,null);assert.match(next.snapshot.reason,/tracked/);
});
test('nearby structure levels are on the target side and not previously breached',async()=>{
 const {priceActionLevels}=await import('../public/engine.mjs');
 const h=[4401,4402,4405,4403,4402,4403,4404,4402,4401,4400];
 const rows=h.map((high,i)=>({time:new Date(now+i*300000).toISOString(),open:high-.4,high,low:high-.8,close:high-.5}));
 const older={ '5m':rows,'15m':[],'1h':[] };
 const levels=priceActionLevels(older,{side:'BUY',entry:4400});
 assert.deepEqual(levels.map(l=>l.price),[4404,4405]);
 const newer=rows.concat([{time:new Date(now+rows.length*300000).toISOString(),open:4401,close:4406,high:4406.1,low:4400.9}]);
 assert.equal(priceActionLevels({...older,'5m':newer},{side:'BUY',entry:4400}).length,0);
});
test('shared scanner uses V8.3 PA mode and sends numerical entry, stop and 3 targets once',async()=>{
 const {runShared}=await import('../shared-scan.mjs');
 let record=null,etag=0;const pushes=[];
 const store={getWithMetadata:async()=>structuredClone(record),setJSON:async(_k,data,o)=>{
  if(o.onlyIfNew&&record||o.onlyIfMatch&&record?.etag!==o.onlyIfMatch)return {modified:false};
  record={data:structuredClone(data),etag:String(++etag)};return {modified:true,etag:record.etag};
 }};
 const d={clock:()=>now,snapshot:async()=>({candles:fixture('SELL')}),auditFeed:c=>({candles:c,audit:{},problems:[]}),getSubscription:async()=>({endpoint:'mock'}),send:async(_sub,p)=>pushes.push(p)};
 const j=await runShared(store,d);assert.equal(j.mode,'Responsive');assert.equal(j.decision.signal,'SELL');assert.equal(j.candidates[0].targets.length,3);assert.equal(j.candidates[0].strategy,key);
 assert.match(pushes[0].title,/SELL demo candidate/);
 const p=j.decision.plan;
 for(const value of [p.entry,p.stop,...p.targets])assert.ok(pushes[0].body.includes(value.toFixed(2)));
 await runShared(store,d);assert.equal(pushes.length,1);
});

test('Lite direction observation is rising or falling with mirrored fixtures; all 32 live checks remain',()=>{
 for(const side of ['BUY','SELL']){
  const s=analyse(fixture(side),now,'Price Action');
  assert.equal(s.marketDirection,sign(side));
  assert.equal(s.opportunities.length,32);
  assert.equal(s.signal,side);
 }
});

for(const side of ['BUY','SELL'])test('Responsive catches a fresh '+side+' break when only 1h is opposite, keeping all 32 checks',()=>{
 const raw=fixture(side,{oppHour:true}),old=analyse(raw,now,'Price Action'),next=analyse(raw,now,'Responsive');
 assert.equal(old.opportunities.find(o=>o.name===key&&o.side===side).plan,null);
 assert.equal(next.plan?.strategy,key);assert.equal(next.signal,side);assert.equal(next.opportunities.length,32);
});
test('Responsive still rejects opposing 15m, entry drift and missing data',()=>{
 for(const raw of [fixture('SELL',{opp15:true}),fixture('SELL',{drift:1})]){
  const s=analyse(raw,now,'Responsive');assert.equal(s.opportunities.find(o=>o.name===key&&o.side==='SELL').plan,null);
 }
 const raw=fixture('BUY');raw['1m'].splice(-2,1);const s=analyse(raw,now,'Responsive');assert.equal(s.plan,null);assert.equal(s.watch,null);
});
