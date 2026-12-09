export const TF={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240};
const hi=a=>Math.max(...a.map(x=>x.high)),lo=a=>Math.min(...a.map(x=>x.low)),mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
export const closeTime=(x,tf)=>Date.parse(x.time)+TF[tf]*60000;
export function closed(raw,now=Date.now()){
 const out={};for(const tf of Object.keys(TF)){
  const rows=raw?.[tf]; if(!Array.isArray(rows))throw Error('Missing '+tf+' data');
  const a=rows.filter(x=>Number.isFinite(Date.parse(x.time))&&closeTime(x,tf)<=now).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
  out[tf]=a.filter((x,i)=>!i||x.time!==a[i-1].time);
  if(out[tf].some(x=>![x.open,x.high,x.low,x.close].every(v=>Number.isFinite(v)&&v>0)||x.high<Math.max(x.open,x.close,x.low)||x.low>Math.min(x.open,x.close)))throw Error('Invalid '+tf+' OHLC');
 }return out;
}
export function ema(a,p){let v=a[0].close;for(const x of a.slice(1))v=x.close*2/(p+1)+v*(1-2/(p+1));return v;}
export function atr(a,p=14){return mean(a.slice(-p).map((x,i)=>{const prev=a[a.length-Math.min(p,a.length)+i-1]?.close??x.open;return Math.max(x.high-x.low,Math.abs(x.high-prev),Math.abs(x.low-prev));}));}
export function trend(a){const fast=ema(a,20),slow=ema(a,50);return fast>slow&&a.at(-1).close>fast?1:fast<slow&&a.at(-1).close<fast?-1:0;}
function localHour(t,zone){return +new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(t);}
export function session(now){const l=localHour(now,'Europe/London'),n=localHour(now,'America/New_York');return l>=8&&l<16&&n>=8&&n<12?'Overlap':n>=8&&n<12?'New York':l>=8&&l<16?'London':'Outside preferred window';}
export function analyse(raw,now=Date.now()){
 const c=closed(raw,now);const checks=[];const add=(name,ok,weight)=>{checks.push({name,ok:!!ok,weight});};
 for(const tf of Object.keys(TF)){const a=c[tf];if(a.length<55)throw Error('Insufficient '+tf+' history');if(now-closeTime(a.at(-1),tf)>TF[tf]*60000+90000)throw Error('Stale '+tf+' candles');}
 const a=c['15m'],m=c['5m'],z=m.at(-1),b=a.at(-1),atr15=atr(a),atr5=atr(m);if(!(atr15>0&&atr5>0))throw Error('Invalid volatility');
 // Search the last four completed 15m bars for a sweep of the preceding 12 bars.
 let sweep=null;for(let i=a.length-1;i>=a.length-4;i--){const x=a[i],p=a.slice(i-12,i),low=lo(p),high=hi(p),av=atr(a.slice(0,i));const up=x.low<low&&x.close>low&&x.close>x.open,down=x.high>high&&x.close<high&&x.close<x.open;if(up!==down){sweep={x,dir:up?1:-1,low,high,compression:(high-low)<=av*6,at:closeTime(x,'15m')};break;}}
 const dir=sweep?.dir??0, direction=dir===1?'BUY':dir===-1?'SELL':'WAIT';
 const bias=Object.fromEntries(Object.keys(TF).map(tf=>[tf,trend(c[tf])]));
 add('15m sweep and reclaim',dir,25);add('Range compression (AMD proxy)',sweep?.compression,10);add('1H trend alignment',dir&&bias['1h']===dir,10);add('4H trend alignment',dir&&bias['4h']===dir,10);
 // Confirmation must close after the sweep closes; search recent 5m bars.
 let structure=null,gap=null;for(let i=m.length-1;i>=m.length-6;i--){const x=m[i],p=m.slice(i-6,i);if(!dir||closeTime(x,'5m')<sweep.at)continue;const breakOk=dir===1?x.close>hi(p):x.close<lo(p);if(!structure&&breakOk&&Math.abs(x.close-x.open)>=atr5*.55&&(x.close-x.open)*dir>0)structure=x;const g=dir===1?x.low>m[i-2].high:x.high<m[i-2].low;if(!gap&&g)gap=dir===1?{low:m[i-2].high,high:x.low}:{low:x.high,high:m[i-2].low};}
 add('5m displacement / structure break',structure,20);add('5m three-candle FVG',gap,10);add('1m directional confirmation',dir&&bias['1m']===dir,10);const sess=session(now);add('London / NY window',sess!=='Outside preferred window',5);
 const score=checks.reduce((s,x)=>s+(x.ok?x.weight:0),0),price=c['1m'].at(-1).close;
 const invalidated=dir===1?price<=sweep.x.low:dir===-1?price>=sweep.x.high:false;
 const aligned=dir&&bias['1h']===dir&&bias['4h']===dir;const fresh=structure&&now-closeTime(structure,'5m')<=15*60000;
 const ready=!!(dir&&aligned&&fresh&&gap&&bias['1m']===dir&&sess!=='Outside preferred window'&&score>=80&&!invalidated);
 let plan=null;if(ready){const buffer=Math.max(.1,atr5*.2);const stop=dir===1?Math.floor((Math.min(sweep.x.low,structure.low)-buffer)*100)/100:Math.ceil((Math.max(sweep.x.high,structure.high)+buffer)*100)/100;const entry=price,d=Math.abs(entry-stop);if(d>0&&d<=atr15*4&&d>=atr5*.3)plan={side:direction,entry,stop,targets:[1,2,3].map(r=>Math.round((entry+dir*d*r)*100)/100),id:`${sweep.x.time}:${structure.time}:${direction}`};}
 const prior=a.slice(-13,-1);return {signal:plan?direction:'WAIT',candidate:direction,score,checks,bias,session:sess,price,at:closeTime(c['1m'].at(-1),'1m'),atr15,atr5,range:{high:hi(prior),low:lo(prior)},sweep,gap,structure,plan,reason:plan?'Rule-based research candidate':invalidated?'Sweep invalidated':'Required confirmations / volatility / session not met',chart:a.slice(-50)};
}
export function size(v){const required=['initial','equity','daily','overall','used','other','entry','stop','contract','cost','step','riskPct'];for(const k of required)if(v[k]===''||v[k]==null||!Number.isFinite(Number(v[k]))||Number(v[k])<0)throw Error('Enter valid '+k);const q=Object.fromEntries(required.map(k=>[k,+v[k]]));const {initial,equity,daily,overall,used,other,entry,stop,contract,cost,step,riskPct}=q;const dir=v.side==='BUY'?1:v.side==='SELL'?-1:0;if(!dir||Math.min(initial,equity,entry,stop,contract,step,riskPct)<=0||riskPct>.5||(entry-stop)*dir<=0)throw Error('Check side, stop, contract and risk (maximum 0.5%)');if(!v.newsClear)throw Error('Confirm news and account restrictions first');const d=Math.abs(entry-stop);const budget=Math.max(0,Math.min(equity*riskPct/100,initial*.01-used,daily,overall)-other);const unit=d*contract+cost;const lots=Math.floor((budget/unit+1e-10)/step)*step;if(lots<step||lots*unit>budget+1e-7)throw Error('Insufficient risk budget for minimum lot');return {lots:+lots.toFixed(8),budget,loss:lots*unit,distance:d,targets:[1,2,3].map(r=>+(entry+dir*d*r).toFixed(2))};}
// No lookahead: only candles closed at decision time; enter next 5m open, stop-first on ambiguity.
export function backtest(raw,now=Date.now()){
 const c=closed(raw,now),m=c['5m'];let trades=[],skipUntil=0,eligible=0;const start=Math.max(55,m.length-350);
 for(let i=start;i<m.length-1;i++){const at=closeTime(m[i],'5m');if(at<skipUntil)continue;let s;try{s=analyse(c,at);eligible++;}catch{continue;}if(!s.plan)continue;const p=s.plan,dir=p.side==='BUY'?1:-1,entry=m[i+1].open,d=(entry-p.stop)*dir;if(d<=0||d>s.atr15*4)continue;const tp=entry+dir*2*d;let result=null,j=i+1;for(;j<Math.min(i+25,m.length);j++){const x=m[j];if(dir===1?x.low<=p.stop:x.high>=p.stop){result=-1;break;}if(dir===1?x.high>=tp:x.low<=tp){result=2;break;}}if(result===null){if(j>=m.length)break;j--;result=(m[j].close-entry)*dir/d;}skipUntil=closeTime(m[j],'5m')+1;trades.push({at,side:p.side,r:result});}
 return {eligible,trades,net:trades.reduce((s,x)=>s+x.r,0),wins:trades.filter(x=>x.r>0).length};
}
