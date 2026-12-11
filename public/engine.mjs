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
// V5: only a trend-aligned, closed AMD sweep + displacement + later retest can qualify.
// This is a deterministic research rule, not a validated probability model.
export function analyse(raw,now=Date.now()){
 const c=closed(raw,now);
 for(const tf of Object.keys(TF)){const a=c[tf];if(a.length<56)throw Error('Insufficient '+tf+' history');if(now-closeTime(a.at(-1),tf)>TF[tf]*60000+90000)throw Error('Stale '+tf+' candles');}
 const a=c['15m'],m=c['5m'],one=c['1m'],price=one.at(-1).close,atr15=atr(a),atr5=atr(m),sess=session(now);
 if(!(atr15>0&&atr5>0))throw Error('Invalid volatility');
 const bias=Object.fromEntries(Object.keys(TF).map(tf=>[tf,trend(c[tf])]));
 const weekday=new Date(now).getUTCDay()>0&&new Date(now).getUTCDay()<6, inSession=weekday&&sess!=='Outside preferred window';
 const prior=a.slice(-13,-1),range={high:hi(prior),low:lo(prior)},opportunities=[];
 const last=m.at(-1),lastAt=closeTime(last,'5m');
 const contiguous=(rows,tf,n)=>rows.slice(-n).every((x,i,z)=>!i||Date.parse(x.time)-Date.parse(z[i-1].time)===TF[tf]*60000);
 const coverage=contiguous(m,'5m',16)&&contiguous(a,'15m',16)&&contiguous(one,'1m',3);
 const aligned=(tf,dir)=>[0,1].every(n=>trend(n?c[tf].slice(0,-n):c[tf])===dir);
 for(const dir of [1,-1]){
  const side=dir===1?'BUY':'SELL',name='AMD sweep / break / retest';
  const higher=aligned('4h',dir)&&aligned('1h',dir),context=aligned('15m',dir);
  const check=(name,ok,weight)=>({name,ok:!!ok,weight});
  let sweep=null,broken=null,retest=null;
  // Recent 15m sweep of the preceding 12 completed bars; reclaim must be meaningful.
  for(let i=a.length-1;i>=a.length-4;i--){
   const x=a[i],p=a.slice(i-12,i),level=dir===1?lo(p):hi(p),extreme=dir===1?x.low:x.high;
   if((level-extreme)*dir>=atr15*.10&&(x.close-level)*dir>=atr15*.05){sweep={x,level,extreme,at:closeTime(x,'15m')};break;}
  }
  if(sweep&& !m.some(v=>Date.parse(v.time)>=sweep.at&&(dir===1?v.low<=sweep.extreme:v.high>=sweep.extreme))){
   for(let i=m.length-2;i>=m.length-8;i--){
    const x=m[i],at=closeTime(x,'5m');if(Date.parse(x.time)<sweep.at||at<=sweep.at)continue;
    const p=m.slice(i-4,i),level=dir===1?hi(p):lo(p),body=(x.close-x.open)*dir;
    if(body<atr5*.60||(x.close-level)*dir<atr5*.10)continue;
    // Retest must follow the displacement; no intervening closed failure or sweep invalidation.
    const after=m.slice(i+1),invalid=after.some(v=>(v.close-level)*dir<0||(dir===1?v.low<=sweep.extreme:v.high>=sweep.extreme));
    if(invalid)continue;
    if(!broken)broken={x,level};
    const touch=dir===1?last.low<=level+atr5*.20&&last.low>=level-atr5*.35:last.high>=level-atr5*.20&&last.high<=level+atr5*.35;
    const reclaim=(last.close-level)*dir>=atr5*.10&&(last.close-last.open)*dir>=atr5*.15;
    if(touch&&reclaim){broken={x,level};retest=last;break;}
   }
  }
  const fresh=now-lastAt<=TF['5m']*60000+30000;
  const entryOk=!!(broken&&retest&&Math.abs(price-retest.close)<=atr5*.25&&(price-broken.level)*dir>=atr5*.05);
  const buffer=Math.max(.1,atr5*.20),ref=sweep&&retest?(dir===1?Math.min(sweep.extreme,retest.low):Math.max(sweep.extreme,retest.high)):NaN;
  const stop=dir===1?Math.floor((ref-buffer)*100)/100:Math.ceil((ref+buffer)*100)/100;
  const distance=(price-stop)*dir,valid=Number.isFinite(distance)&&distance>=atr5*.5&&distance<=atr15*3;
  const checks=[check('4h + 1h alignment (two closed bars each)',higher,25),check('15m alignment (two closed bars)',context,10),check('15m sweep / reclaim',sweep,20),check('Later 5m displacement / break',broken,15),check('Latest 5m retest / reclaim',retest,15),check('Fresh, non-chasing entry',entryOk&&fresh,5),check('Valid structural stop',valid,5),check('Session and continuous data',inSession&&coverage,5)];
  const score=checks.reduce((s,x)=>s+(x.ok?x.weight:0),0),ready=checks.every(x=>x.ok);
  const plan=ready?{side,entry:price,stop,targets:[1,2,3].map(r=>+(price+dir*distance*r).toFixed(2)),id:`v5:AMD:${sweep.x.time}:${side}`,strategy:name,level:broken.level,confirmationAt:lastAt}:null;
  const reason=ready?'All mandatory technical checks met; demo candidate only':checks.filter(x=>!x.ok).map(x=>x.name).join('; ');
  opportunities.push({name,side,score,checks,plan,developing:!!(higher&&context&&sweep),reason});
 }
 opportunities.sort((x,y)=>Number(!!y.plan)-Number(!!x.plan)||y.score-x.score);
 const best=opportunities[0],both=opportunities.every(x=>x.plan),plan=both?null:best.plan;
 const watch=opportunities.find(x=>x.developing);
 return {signal:plan?plan.side:'WAIT',candidate:plan?.side??watch?.side??'WAIT',score:best.score,checks:best.checks,bias,session:sess,price,at:closeTime(one.at(-1),'1m'),atr15,atr5,range,plan,opportunities,reason:both?'Conflicting setups — WAIT':plan?'Strict AMD · demo candidate; verify news, spread and risk':!inSession?'Outside preferred weekday window — WAIT':`WAIT — ${best.reason}`,chart:a.slice(-50)};
}
export function size(v){const required=['initial','equity','daily','overall','used','other','entry','stop','contract','cost','step','riskPct'];for(const k of required)if(v[k]===''||v[k]==null||!Number.isFinite(Number(v[k]))||Number(v[k])<0)throw Error('Enter valid '+k);const q=Object.fromEntries(required.map(k=>[k,+v[k]]));const {initial,equity,daily,overall,used,other,entry,stop,contract,cost,step,riskPct}=q;const dir=v.side==='BUY'?1:v.side==='SELL'?-1:0;if(!dir||Math.min(initial,equity,entry,stop,contract,step,riskPct)<=0||riskPct>.5||(entry-stop)*dir<=0)throw Error('Check side, stop, contract and risk (maximum 0.5%)');if(!v.newsClear)throw Error('Confirm news and account restrictions first');const d=Math.abs(entry-stop);const budget=Math.max(0,Math.min(equity*riskPct/100,initial*.01-used,daily,overall)-other);const unit=d*contract+cost;const lots=Math.floor((budget/unit+1e-10)/step)*step;if(lots<step||lots*unit>budget+1e-7)throw Error('Insufficient risk budget for minimum lot');return {lots:+lots.toFixed(8),budget,loss:lots*unit,distance:d,targets:[1,2,3].map(r=>+(entry+dir*d*r).toFixed(2))};}
// No lookahead: only candles closed at decision time; enter next 5m open, stop-first on ambiguity.
export function backtest(raw,now=Date.now()){
 const c=closed(raw,now),m=c['5m'];let trades=[],skipUntil=0,eligible=0,candidates=0,skipped=0;const seen=new Set();const start=Math.max(55,m.length-350);
 for(let i=start;i<m.length-1;i++){const at=closeTime(m[i],'5m');if(at<skipUntil)continue;let s;try{s=analyse(c,at);eligible++;}catch{continue;}if(!s.plan||seen.has(s.plan.id))continue;seen.add(s.plan.id);candidates++;const p=s.plan,dir=p.side==='BUY'?1:-1,entry=m[i+1].open,d=(entry-p.stop)*dir;if(d<s.atr5*.5||d>s.atr15*3||Math.abs(entry-p.entry)>s.atr5*.25||(entry-p.level)*dir<s.atr5*.05){skipped++;continue;}const tp=entry+dir*2*d;let result=null,j=i+1;for(;j<Math.min(i+25,m.length);j++){const x=m[j];if(dir===1?x.low<=p.stop:x.high>=p.stop){result=-1;break;}if(dir===1?x.high>=tp:x.low<=tp){result=2;break;}}if(result===null){if(j>=m.length)break;j--;result=(m[j].close-entry)*dir/d;}skipUntil=closeTime(m[j],'5m')+1;trades.push({at,side:p.side,r:result});}
 return {eligible,candidates,skipped,trades,net:trades.reduce((s,x)=>s+x.r,0),wins:trades.filter(x=>x.r>0).length};
}
