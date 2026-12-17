// Derive only fully closed intervals from contiguous complete child candles.
// Never estimate missing prices; compare provider bars with exact aggregation.
import {TF,closeTime} from './engine.mjs?v=82';
import {weeklyOpen} from './quality.mjs?v=82';
const dt=x=>Date.parse(x.time), keys=['open','high','low','close'];
export function reconcile(raw,now){
 const candles=Object.fromEntries(Object.keys(TF).map(k=>[k,(raw[k]??[]).slice()])), audit={};
 for(const tf of Object.keys(TF))audit[tf]={derived:0,matches:0,mismatches:0,recentMismatch:0};
 for(const [child,parent] of [['1m','5m'],['5m','15m'],['15m','1h'],['1h','4h']]){
  const step=TF[child]*60000, span=TF[parent]*60000,count=span/step, children=new Map(candles[child].map(x=>[dt(x),x]));
  const rows=candles[parent],existing=new Map(rows.map(x=>[dt(x),x])),tail=rows.length?dt(rows.at(-1)):-Infinity;
  const start=children.size?Math.ceil(dt(candles[child][0])/span)*span:now;
  for(let t=start;t+span<=now;t+=span){
   if(!weeklyOpen(t))continue;
   const seq=Array.from({length:count},(_,i)=>children.get(t+i*step));if(seq.some(x=>!x))continue;
   const aggregate={time:new Date(t).toISOString(),open:seq[0].open,close:seq.at(-1).close,high:Math.max(...seq.map(x=>x.high)),low:Math.min(...seq.map(x=>x.low))};
   const original=existing.get(t);
   if(original){
    if(keys.some(k=>Math.abs(original[k]-aggregate[k])>.02)){audit[parent].mismatches++;if(t+span>=now-3*span)audit[parent].recentMismatch++;}
    else audit[parent].matches++;
   }else if(t>tail){rows.push(aggregate);audit[parent].derived++;}
  }
  rows.sort((a,b)=>dt(a)-dt(b));
  candles[parent]=rows.slice(-350);
 }
 for(const [tf,m] of Object.entries(TF)){
  const rows=candles[tf],last=rows.at(-1),actual=last?closeTime(last,tf):null,expected=Math.floor(now/(m*60000))*m*60000;
  Object.assign(audit[tf],{count:rows.length,actual,expected,ageSec:actual===null?null:Math.max(0,Math.round((now-actual)/1000)),missing:actual===null?null:Math.max(0,Math.round((expected-actual)/(m*60000)))});
 }
 const problems=[];
 for(const [tf,a] of Object.entries(audit)){
  if(a.count<56)problems.push(tf+' insufficient history');
  if(a.recentMismatch)problems.push(tf+' disagrees with lower-timeframe candles');
  if(tf==='1m'?(a.ageSec===null||a.ageSec>150):(a.actual===null||a.actual<a.expected))problems.push(tf+' latest closed candle missing');
 }
 return {candles,audit,problems};
}
