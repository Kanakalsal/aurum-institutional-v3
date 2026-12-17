import test from 'node:test';
import assert from 'node:assert/strict';
import {analyse,TF,selectWatch,displayStatus,guard,adaptiveContext} from '../public/engine.mjs';
const now=Date.parse('2026-12-17T15:02:05Z');
function fixture({mirror=false,opposingHour=false}={}){
 const raw={};
 for(const [tf,m] of Object.entries(TF)){
  const step=m*60000,end=Math.floor(now/step)*step;
  raw[tf]=Array.from({length:180},(_,i)=>{
   const close=3600+(i-179)*(tf==='4h'||opposingHour&&tf==='1h'?-.12:.12);
   return {time:new Date(end-(180-i)*step).toISOString(),open:close-.1,close,high:close+.25,low:close-.35};
  });
 }
 const m=raw['5m'],i=m.length-2,level=Math.max(...m.slice(i-6,i).map(x=>x.high));
 Object.assign(m[i],{open:level-.15,close:level+.6,high:level+.75,low:level-.2});
 Object.assign(m[i+1],{open:level+.15,close:level+.45,high:level+.6,low:level-.04});
 Object.assign(raw['1m'].at(-1),{open:level+.4,close:level+.45,high:level+.55,low:level+.3});
 if(mirror)for(const rows of Object.values(raw))for(const x of rows)Object.assign(x,{open:7200-x.open,close:7200-x.close,high:7200-x.low,low:7200-x.high});
 return raw;
}
for(const mirror of [false,true])test('transition fixture: 70/100 alignment-only block becomes separate confirmed '+(mirror?'SELL':'BUY')+' demo candidate',()=>{
 const raw=fixture({mirror}),old=analyse(raw,now,'Conservative'),s=analyse(raw,now,'Adaptive');
 assert.equal(old.score,70);assert.equal(old.plan,null);assert.match(old.reason,/Regime \/ mode alignment/);
 assert.equal(s.regime,'TRANSITION');assert.equal(s.signal,mirror?'SELL':'BUY');assert.equal(s.score,100);assert.ok(s.checks.every(c=>c.ok));assert.ok(s.plan);assert.equal(s.watch,null);
});
test('opposing 1h remains a block; confirmed pattern can show watch without an entry plan',()=>{
 const s=analyse(fixture({opposingHour:true}),now,'Adaptive');
 assert.equal(s.signal,'WAIT');assert.equal(s.plan,null);assert.equal(s.watch.side,'BUY');assert.equal(displayStatus(s),'BUY WATCH');assert.equal(s.watch.entry,undefined);assert.equal(s.watch.stop,undefined);
});
test('watch after fresh displacement is separate from retest and suppressed on conflict or failed data gate',()=>{
 const m=fixture()['5m'].slice(0,-1),x=m.at(-1);
 const w=selectWatch([],m,.6,now-300000,true,false);
 assert.equal(w.side,'BUY');assert.match(w.reason,/waiting for a separate retest/);
 assert.equal(selectWatch([],m,.6,now-300000,false,false),null);
 assert.equal(selectWatch([],m,.6,now-300000,true,true),null);
 assert.equal(selectWatch([],m,.6,now+300000,true,false),null);
});
test('entry drift cannot be bypassed by adaptive context',()=>{
 const raw=fixture(),x=raw['1m'].at(-1);Object.assign(x,{open:3604,close:3604.5,high:3605,low:3603});
 const s=analyse(raw,now,'Adaptive');assert.equal(s.plan,null);assert.match(s.opportunities.find(o=>o.name==='BOS / momentum retest'&&o.side==='BUY').reason,/Fresh non-chasing entry/);
});
test('gap in latest minutes blocks adaptive entry and watch',()=>{
 const raw=fixture();raw['1m'].splice(-2,1);const s=analyse(raw,now,'Adaptive');assert.equal(s.plan,null);assert.equal(s.watch,null);
});
test('adaptive range, trend, reversal context respects volatility and opposition',()=>{
 const b={'1h':1,'4h':-1,'15m':1,'5m':1},a=(tf,d)=>b[tf]===d;
 assert.equal(adaptiveContext('trend',1,b,a,{name:'TRANSITION',volatile:false}),true);
 assert.equal(adaptiveContext('trend',1,b,a,{name:'HIGH VOLATILITY',volatile:true}),false);
 assert.equal(adaptiveContext('reversal',-1,b,a,{name:'TRANSITION',volatile:false}),false);
 assert.equal(adaptiveContext('range',1,b,a,{name:'RANGE',volatile:false}),false);
});
test('shared candidate lock removes watch as well as opposing new entries',()=>{
 const s=analyse(fixture(),now,'Adaptive'),g=guard(s,null,now),w=analyse(fixture({opposingHour:true}),now,'Adaptive');
 const next=guard(w,g.lock,now+60000);assert.equal(next.snapshot.watch,null);assert.equal(next.snapshot.plan,null);assert.match(next.snapshot.reason,/tracked/);
});
test('closed 15m sweep precursor is a watch only, and later invalidation removes it',()=>{
 const raw=fixture(),a=raw['15m'],m=raw['5m'];const z=a.at(-1),level=Math.min(...a.slice(-13,-1).map(b=>b.low));
 Object.assign(z,{open:level+.1,close:level+.2,high:level+.4,low:level-.5});
 // No momentum break in final 5m row.
 const w=selectWatch([],m,100,now,true,false,a,.7);
 assert.equal(w.side,'BUY');assert.match(w.strategy,/liquidity sweep/);assert.equal(w.stop,undefined);
 const later={...m.at(-1),time:new Date(Date.parse(z.time)+900000).toISOString(),low:level-.6};
 assert.equal(selectWatch([],m.concat(later),100,now+300000,true,false,a,.7),null);
});
