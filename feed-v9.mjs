// Minute candles are the canonical source. Rebuild complete UTC intervals instead
// of comparing separately sampled OHLC with a universal 2-cent veto.
import {TF,closeTime,closed} from './engine.mjs?v=90';
import {contiguousTail} from './structure.mjs?v=90';
const dt=x=>Date.parse(x.time);
export function reconcileV9(raw,now){
 const c=closed(Object.fromEntries(Object.keys(TF).map(k=>[k,raw[k]??[]])),now),audit={},warnings=[],problems=[];
 for(const tf of Object.keys(TF))audit[tf]={derived:0,matches:0,mismatches:0,recentMismatch:0};
 for(const [child,parent] of [['1m','5m'],['5m','15m'],['15m','1h'],['1h','4h']]){
  const step=TF[child]*60000,span=TF[parent]*60000,n=span/step,children=new Map(c[child].map(x=>[dt(x),x])),existing=new Map(c[parent].map(x=>[dt(x),x]));
  if(children.size){
   const start=Math.ceil(dt(c[child][0])/span)*span;
   for(let t=start;t+span<=now;t+=span){
    const seq=Array.from({length:n},(_,i)=>children.get(t+i*step));if(seq.some(x=>!x))continue;
    const z={time:new Date(t).toISOString(),open:seq[0].open,high:Math.max(...seq.map(x=>x.high)),low:Math.min(...seq.map(x=>x.low)),close:seq.at(-1).close},p=existing.get(t);
    if(p){const diff=Math.max(...['open','high','low','close'].map(k=>Math.abs(p[k]-z[k])));
     if(diff>.02){audit[parent].mismatches++;if(t+span>=now-3*span)audit[parent].recentMismatch++;}else audit[parent].matches++;
    }
    existing.set(t,z);audit[parent].derived++;
   }
  }
  c[parent]=[...existing.values()].sort((a,b)=>dt(a)-dt(b)).slice(-350);
  if(audit[parent].recentMismatch)warnings.push(parent+' provider OHLC differed; complete lower-timeframe aggregate used');
 }
 for(const [tf,m] of Object.entries(TF)){
  const a=c[tf],last=a.at(-1),actual=last?closeTime(last,tf):null,expected=Math.floor(now/(m*60000))*m*60000;
  const tail=contiguousTail(a,tf),ageSec=actual===null?null:Math.max(0,Math.round((now-actual)/1000));
  Object.assign(audit[tf],{count:a.length,actual,expected,ageSec,missing:actual===null?null:Math.max(0,Math.round((expected-actual)/(m*60000))),continuous:tail.length});
  if(tf==='1m'){
   if(ageSec===null||ageSec>150)problems.push('1m feed stale (over 150 seconds)');
   if(tail.length<24)problems.push('1m needs 24 consecutive closed bars');
  }else if(a.length<24||actual===null||actual<expected-m*60000)warnings.push(tf+' context unavailable or delayed');
 }
 return {candles:c,audit,problems,warnings};
}
