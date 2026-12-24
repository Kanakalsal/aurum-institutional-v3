import {cleanRows,checkRecent} from './quality.mjs?v=90';
import {structure,contiguousTail} from './structure.mjs?v=90';
export const TF={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240};
const hi=a=>Math.max(...a.map(x=>x.high)),lo=a=>Math.min(...a.map(x=>x.low)),mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
export const closeTime=(x,tf)=>Date.parse(x.time)+TF[tf]*60000;
export function closed(raw,now=Date.now()){
 const out={};for(const [tf,minutes] of Object.entries(TF)){
 // Historical replay supplies future history; only inspect candles completed at this decision.
 const rows=raw?.[tf];if(!Array.isArray(rows))throw Error('Missing '+tf+' data');
 out[tf]=cleanRows(rows.filter(x=>!Number.isFinite(Date.parse(x?.time))||Date.parse(x.time)<=now),tf,minutes,now).rows;
 }return out;
}
export function ema(a,p){let v=a[0].close;for(const x of a.slice(1))v=x.close*2/(p+1)+v*(1-2/(p+1));return v;}
export function atr(a,p=14){return mean(a.slice(-p).map((x,i)=>{const prev=a[a.length-Math.min(p,a.length)+i-1]?.close??x.open;return Math.max(x.high-x.low,Math.abs(x.high-prev),Math.abs(x.low-prev));}));}
export function trend(a){const fast=ema(a,20),slow=ema(a,50);return fast>slow&&a.at(-1).close>fast?1:fast<slow&&a.at(-1).close<fast?-1:0;}
function localHour(t,zone){return +new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(t);}
export function session(now){const l=localHour(now,'Europe/London'),n=localHour(now,'America/New_York');return l>=8&&l<16&&n>=8&&n<12?'Overlap':n>=8&&n<12?'New York':l>=8&&l<16?'London':'Outside preferred window';}
// V5: only a trend-aligned, closed AMD sweep + displacement + later retest can qualify.
// This is a deterministic research rule, not a validated probability model.
export function strictAMD(raw,now=Date.now()){
 const c=closed(raw,now);
 for(const tf of Object.keys(TF)){const a=c[tf];if(a.length<56)throw Error('Insufficient '+tf+' history after quality filtering');checkRecent(a,tf);if(now-closeTime(a.at(-1),tf)>TF[tf]*60000+90000)throw Error('Stale '+tf+' candles');}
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
export function size(v){const required=['initial','equity','daily','overall','used','other','entry','stop','contract','cost','step','riskPct'];for(const k of required)if(v[k]===''||v[k]==null||!Number.isFinite(Number(v[k]))||Number(v[k])<0)throw Error('Enter valid '+k);const q=Object.fromEntries(required.map(k=>[k,+v[k]]));const {initial,equity,daily,overall,used,other,entry,stop,contract,cost,step,riskPct}=q;const dir=v.side==='BUY'?1:v.side==='SELL'?-1:0;if(!dir||Math.min(initial,equity,entry,stop,contract,step,riskPct)<=0||riskPct>.5||(entry-stop)*dir<=0)throw Error('Check side, stop, contract and risk (maximum 0.5%)');if(!v.newsClear)throw Error('Confirm news and account restrictions first');const d=Math.abs(entry-stop);const budget=Math.max(0,Math.min(equity*riskPct/100,initial*.01-used,daily,overall)-other);const unit=d*contract+cost;const lots=Math.floor((budget/unit+1e-10)/step)*step;if(lots<step||lots*unit>budget+1e-7)throw Error('Insufficient risk budget for minimum lot');return {lots:+lots.toFixed(8),budget,loss:lots*unit,distance:d,targets:(v.ratios??[1,2,3]).map(r=>+(entry+dir*d*r).toFixed(2))};}
// V6 research hypotheses: candle proxies, not institutional order flow.
export const MODES=['Conservative','Balanced','Aggressive','Adaptive','Price Action','Responsive'];
const check=(name,ok,weight)=>({name,ok:!!ok,weight});
const extreme=(a,d)=>d===1?hi(a):lo(a), opposite=(a,d)=>d===1?lo(a):hi(a);
const directional=(x,d)=>(x.close-x.open)*d;
const gap=(a,i,d)=>d===1?[a[i-2].high,a[i].low]:[a[i].high,a[i-2].low];
const cross=(x,level,d)=>d===1?x.low<=level:x.high>=level;
const zoneTouch=(x,l,h)=>x.low<=h&&x.high>=l;
const dt=x=>Date.parse(x.time);
const consecutive=(a,tf,n)=>a.slice(-n).every((x,i,z)=>!i||dt(x)-dt(z[i-1])===TF[tf]*60000);
export function regimeOf(c){const a=c['15m'],b=trend(c['1h']),h=trend(c['4h']),t=trend(a),v=atr(a),base=atr(a.slice(0,-14),28);const volatile=v>base*1.65;const width=hi(a.slice(-12))-lo(a.slice(-12));return {name:volatile?'HIGH VOLATILITY':b&&b===h&&t===b?(b===1?'BULL TREND':'BEAR TREND'):!b&&!h&&width<=v*6?'RANGE':'TRANSITION',dir:b&&b===h&&t===b?b:0,volatile};}
// A setup can qualify only after a later closed retest. Each detector returns its own anchor and stop.
export function patterns(c,d,entryTf="5m",higherTf="15m"){const a=c['15m'],m=c['5m'],x=m.at(-1),v=atr(m),av=atr(a),out={};const n=m.length-1;
 const reclaim=level=>(x.close-level)*d>=v*.08&&directional(x,d)>=v*.12;
 const retest=level=>cross(x,level+d*v*.18,d)&&(d===1?x.low>=level-v*.4:x.high<=level+v*.4)&&reclaim(level);
 const stop=level=>d===1?Math.min(level,x.low):Math.max(level,x.high);
 const add=(key,anchor,level,ref)=>{if(!out[key])out[key]={anchor,level,ref};};
 // Momentum/BOS: close beyond preceding six bars, then separate retest.
 for(let i=n-1;i>=n-6;i--){const b=m[i],level=extreme(m.slice(i-6,i),d);if((b.close-level)*d<v*.12||directional(b,d)<v*.65||m.slice(i+1).some(z=>(z.close-level)*d<0)||!retest(level))continue;add('BOS / momentum retest',b.time,level,stop(level));
 // Last opposite candle before displacement (order-block proxy), separate zone touch and reclaim.
 const ob=m.slice(i-4,i).reverse().find(z=>directional(z,d)<0);if(ob&&zoneTouch(x,ob.low,ob.high)&&reclaim(d===1?ob.high:ob.low)&&!m.slice(i+1).some(z=>(z.close-opposite([ob],d))*d<0))add('Order block reclaim',b.time,d===1?ob.high:ob.low,stop(opposite([ob],d)));
 }
 // EMA pullback: preceding bars established on trend side; latest candle touches and reclaims EMA20.
 const e=ema(m.slice(0,-1),20);if(trend(m.slice(0,-1))===d&&m.slice(-5,-1).every(z=>(z.close-e)*d>0)&&retest(e))add('EMA20 pullback',x.time,e,stop(e));
 // FVG and inverted FVG: three-candle imbalance, later mitigation; avoid gaps already invalidated.
 for(let i=n-1;i>=n-10;i--){for(const gd of [d,-d]){const [l,h]=gap(m,i,gd);if(h-l<v*.18||directional(m[i-1],gd)<v*.6)continue;const level=d===1?h:l,far=d===1?l:h;
 if(gd===d&&zoneTouch(x,l,h)&&reclaim(level)&&!m.slice(i+1).some(z=>(z.close-far)*d<0))add('FVG mitigation',m[i].time,level,stop(far));
 if(gd!==d){const j=m.findIndex((z,k)=>k>i&&k<n&&(z.close-level)*d>v*.12&&directional(z,d)>v*.45);if(j>=0&&zoneTouch(x,l,h)&&reclaim(level)&&!m.slice(j+1).some(z=>(z.close-far)*d<0))add('Inverse FVG / breaker proxy',m[j].time,level,stop(far));}
 }}
 // Reversal: earlier 15m sweep with reclaim, then current 5m swing reversal and retest.
 for(let i=a.length-1;i>=a.length-4;i--){const b=a[i],level=opposite(a.slice(i-12,i),d),wick=opposite([b],d);if((level-wick)*d<av*.12||(b.close-level)*d<av*.05)continue;
 const after=m.filter(z=>dt(z)>=closeTime(b,higherTf));if(after.length<2||after.some(z=>(opposite([z],d)-wick)*d<=0))continue;
 const bos=out['BOS / momentum retest'];if(bos&&Date.parse(bos.anchor)>=closeTime(b,higherTf)){add('Liquidity sweep / CHoCH proxy',b.time,bos.level,stop(wick));const range=a.slice(i-12,i);if(hi(range)-lo(range)<=av*6)add('Range sweep reversal',b.time,bos.level,stop(wick));}
 }
 // Support/resistance: repeated earlier touches of the same 15m range edge then 5m reclaim.
 const r=a.slice(-17,-1),level=opposite(r,d),touches=r.filter(z=>Math.abs(opposite([z],d)-level)<=av*.25).length;
 if(touches>=2&&retest(level))add('Support / resistance bounce',a.at(-2).time,level,stop(level));
 // Fibonacci OTE proxy: prior impulse, retrace into 62–79% band, directional reclaim.
 const impulse=m.slice(-15,-4),end=extreme(impulse,d),begin=opposite(impulse,d),span=Math.abs(end-begin);const endIndex=impulse.findIndex(z=>extreme([z],d)===end),beginIndex=impulse.findIndex(z=>opposite([z],d)===begin);
 if(endIndex>beginIndex&&span>=v*3){const z1=end-d*span*.62,z2=end-d*span*.79;if(zoneTouch(x,Math.min(z1,z2),Math.max(z1,z2))&&reclaim(z1))add('Fibonacci OTE pullback',impulse[endIndex].time,z1,stop(begin));}
 return out;
}
const clockParts=(t,zone)=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(t).map(p=>[p.type,p.value]));
const clock=(t,zone)=>{const p=clockParts(t,zone);return {date:`${p.year}-${p.month}-${p.day}`,min:+p.hour*60+ +p.minute};};
export function sessionPatterns(c,d,now,p,entryTf='5m'){const m=c['5m'],x=m.at(-1),v=atr(m),l=clock(now,'Europe/London'),ny=clock(now,'America/New_York');const out={};
 // London opening range: actual local 08:00–08:30 candles, breakout then retest.
 if(l.min>=510&&l.min<660){const opening=m.filter(z=>{const q=clock(dt(z),'Europe/London');return q.date===l.date&&q.min>=480&&q.min<510;});const bos=p['BOS / momentum retest'];if(opening.length===30/TF[entryTf]&&consecutive(opening,entryTf,30/TF[entryTf])&&bos){const edge=extreme(opening,d);if(Date.parse(bos.anchor)>=closeTime(opening.at(-1),entryTf)&&(x.close-edge)*d>v*.08&&cross(x,edge+d*v*.2,d)&&Math.abs(bos.level-edge)<=v*.5)out['London opening range retest']={...bos,anchor:l.date,level:edge};}}
 // NY reversal and Silver Bullet-style timing filters are explicitly proxies, not full ICT definitions.
 if(ny.min>=480&&ny.min<660&&p['Liquidity sweep / CHoCH proxy'])out['New York sweep reversal']={...p['Liquidity sweep / CHoCH proxy']};
 if(ny.min>=600&&ny.min<660&&p['FVG mitigation']&&p['Liquidity sweep / CHoCH proxy'])out['ICT Silver Bullet-style sweep + FVG']={...p['FVG mitigation']};
 return out;
}
const families={'BOS / momentum retest':'trend','Order block reclaim':'trend','EMA20 pullback':'trend','FVG mitigation':'trend','Inverse FVG / breaker proxy':'reversal','Liquidity sweep / CHoCH proxy':'reversal','Range sweep reversal':'range','Support / resistance bounce':'range','Fibonacci OTE pullback':'trend','London opening range retest':'trend','New York sweep reversal':'reversal','ICT Silver Bullet-style sweep + FVG':'reversal'};
export function resolve(opportunities){const ready=opportunities.filter(o=>o.plan);const conflict=new Set(ready.map(o=>o.side)).size>1;return {conflict,best:ready[0]??opportunities[0],plan:conflict?null:ready[0]?.plan??null};}
// V8.4: distinguish trend continuation from range/reversal. No score threshold
// substitutes for a confirmed closed pattern, fresh entry, stop or data gate.
export function adaptiveContext(family,d,bias,aligned,regime){
 if(regime.volatile)return false;
 if(family==='trend')return aligned('15m',d)&&((aligned('4h',d)&&aligned('1h',d))||
  (aligned('5m',d)&&(aligned('1h',d)||(bias['1h']===0&&aligned('4h',d)))));
 if(family==='range')return regime.name==='RANGE'&&bias['1h']!==-d&&bias['4h']!==-d;
 return aligned('5m',d)&&bias['15m']!==-d&&bias['1h']!==-d&&
  (regime.name==='TRANSITION'||regime.name==='RANGE'||regime.dir===d);
}
export function adaptiveRegime(c,regime){
 const a=c['15m'],v=atr(a),b=trend(c['1h']),h=trend(c['4h']);
 if(!regime.volatile&&regime.name==='TRANSITION'&&trend(a)===0&&
  !(b&&b===h)&&hi(a.slice(-12))-lo(a.slice(-12))<=v*6)return {...regime,name:'RANGE'};
 return regime;
}
// A watch never carries a trade plan. A newly closed momentum break is a
// precursor only; a later retest and all mandatory gates are still required.
export function selectWatch(opportunities,m,v,now,global,conflict,a=[],av=NaN){
 if(!global||conflict||opportunities.some(o=>o.plan)||now-closeTime(m.at(-1),'5m')>330000)return null;
 const watchable=opportunities.filter(o=>!o.plan&&o.setup&&o.checks.some(c=>['Closed pattern and retest','Closed price-action confirmation'].includes(c.name)&&c.ok));
 const ready=watchable.filter(o=>o.checks.some(c=>c.name==='Fresh non-chasing entry'&&c.ok)&&o.checks.some(c=>c.name==='Structural stop within volatility limits'&&c.ok));
 if(new Set(ready.map(o=>o.side)).size>1)return null;
 if(ready.length){
  const o=ready[0];return {id:`watch:pattern:${o.name}:${o.setup.anchor}:${o.side}`,side:o.side,strategy:o.name,level:o.setup.level,at:closeTime(m.at(-1),'5m'),reason:'Closed setup detected; '+o.reason+' — not an entry'};
 }
 const x=m.at(-1),prior=m.slice(-7,-1);
 const dirs=[1,-1].filter(d=>(x.close-extreme(prior,d))*d>=v*.12&&directional(x,d)>=v*.65);
 const possible=dirs.map(d=>({d,kind:'break',anchor:x.time,at:closeTime(x,'5m'),level:extreme(prior,d),strategy:'5m displacement / break',reason:'Momentum break closed; waiting for a separate retest and confirmation — not an entry'}));
 if(a.length>=13&&av>0){
  const z=a.at(-1),at=closeTime(z,'15m'),range=a.slice(-13,-1);
  if(now-at<=17*60000&&consecutive(a,'15m',13))for(const d of [1,-1]){
   const level=opposite(range,d),wick=opposite([z],d);
   if((level-wick)*d>=av*.12&&(z.close-level)*d>=av*.05&&!m.some(b=>dt(b)>=at&&(opposite([b],d)-wick)*d<=0)){
    possible.push({d,kind:'sweep',anchor:z.time,at,level,strategy:'15m liquidity sweep',reason:'Liquidity swept and reclaimed; waiting for later displacement and retest — not an entry'});
   }
  }
 }
 if(new Set(possible.map(w=>w.d)).size!==1)return null;
 const w=possible[0],side=w.d===1?'BUY':'SELL';
 return {id:`watch:${w.kind}:${w.anchor}:${side}`,side,strategy:w.strategy,level:w.level,at:w.at,reason:w.reason};
}
// V8.4: additional closed-candle price-action hypotheses. These are
// technical demo candidates, not a calibrated likelihood of success.
const PA_NAMES=['PA momentum breakout / breakdown','PA pullback engulfing','PA sweep / rejection'];
export function priceActionSetups(m,d,v){
 const x=m.at(-1),prev=m.at(-2),prior=m.slice(-7,-1),out={};
 if(prior.length!==6||!Number.isFinite(v)||v<=0||!consecutive(m,'5m',8))return out;
 const body=directional(x,d),range=x.high-x.low,edge=extreme(prior,d),floor=opposite(prior,d);
 const finish=(extreme([x],d)-x.close)*d;
 const add=(name,level,ref)=>out[name]={anchor:x.time,level,ref};
 // Momentum continuation: a meaningful close beyond the recent range, not just a wick.
 if(range>0&&range<=1.8*v&&body>=.55*v&&body/range>=.55&&finish<=.25*range&&(x.close-edge)*d>=.08*v)
  add(PA_NAMES[0],edge,opposite([x],d));
 // Two-bar pullback and engulfing confirmation. The counter-candle has to
 // reach the trailing EMA20 area, then the new candle closes through its extreme.
 const ema20=ema(m.slice(0,-2),20),level=extreme([prev],d);
 if(directional(prev,d)<=-.08*v&&Math.abs(opposite([prev],d)-ema20)<=.65*v&&
    body>=.35*v&&body>=Math.abs(directional(prev,d))*.8&&(x.close-level)*d>=.03*v&&finish<=.35*range)
  add(PA_NAMES[1],level,opposite([prev,x],d));
 // A sweep of the preceding six bars with a close back inside, directional
 // rejection body and a close through the previous candle's midpoint.
 const wick=opposite([x],d),mid=(prev.open+prev.close)/2;
 if((floor-wick)*d>=.12*v&&(x.close-floor)*d>=.12*v&&body>=.25*v&&
    (x.close-mid)*d>=.03*v&&finish<=.30*range&&range<=2.5*v)
  add(PA_NAMES[2],floor,wick);
 return out;
}
export function priceActionContext(name,d,bias,regime){
 if(regime.volatile||bias['1h']===-d||bias['15m']===-d)return false;
 if(name===PA_NAMES[2])return bias['5m']===d||bias['15m']===d||bias['1h']===d;
 // Require lower-timeframe directional agreement, or 15m neutral with 1h support.
 return bias['5m']===d&&(bias['15m']===d||(bias['15m']===0&&bias['1h']===d));
}
// Nearby confirmed, not subsequently breached, historical swing levels.
export function priceActionLevels(c,plan){
 const d=plan.side==='BUY'?1:-1,levels=[];
 for(const tf of ['5m','15m','1h']){
  const rows=contiguousTail(c[tf],tf).slice(-100);
  for(const p of structure(rows).pivots){
   if(p.type!==(d===1?'H':'L')||(p.price-plan.entry)*d<=0)continue;
   if(rows.slice(p.index+1).some(z=>(extreme([z],d)-p.price)*d>.02))continue;
   levels.push({tf,price:p.price});
  }
 }
 return levels.sort((a,b)=>(a.price-b.price)*d).filter((p,i,a)=>i===0||Math.abs(p.price-a[i-1].price)>.02).slice(0,3);
}
export function priceActionOpportunities(c,base,regime,global,now,responsive=false){
 const m=c['5m'],x=m.at(-1),v=base.atr5,av=base.atr15,at=closeTime(x,'5m'),out=[];
 for(const d of [1,-1]){
  const side=d===1?'BUY':'SELL',setups=priceActionSetups(m,d,v);
  for(const name of PA_NAMES){
   const setup=setups[name],context=priceActionContext(name,d,base.bias,regime)||responsive&&responsiveContext(name,d,base.bias,shortDirection(m,v),regime);
   const stop=setup?(d===1?Math.floor((setup.ref-Math.max(.1,v*.2))*100)/100:Math.ceil((setup.ref+Math.max(.1,v*.2))*100)/100):NaN;
   const dist=(base.price-stop)*d;
   const since=c['1m'].filter(z=>dt(z)>=at);
   const holds=!!setup&&!since.some(z=>(z.close-setup.level)*d<0||(opposite([z],d)-stop)*d<=0);
   const fresh=!!setup&&now-at<=330000&&Math.abs(base.price-x.close)<=v*.25&&(base.price-setup.level)*d>=0&&holds;
   const checks=[check(responsive?'5m / 15m responsive price-action context':'15m / 5m price-action context; no opposing 1h',context,30),check('Closed price-action confirmation',setup,35),check('Fresh non-chasing entry',fresh,15),check('Structural stop within volatility limits',dist>=v*.5&&dist<=av*3,10),check('Session / data / volatility gate',global,10)];
   const ready=checks.every(z=>z.ok),score=checks.reduce((n,z)=>n+(z.ok?z.weight:0),0);
   const plan=ready?{side,entry:base.price,stop,targets:[1,2,3].map(r=>+(base.price+d*dist*r).toFixed(2)),id:`v83:${name}:${setup.anchor}:${side}`,strategy:name,level:setup.level,confirmationAt:at}:null;
   out.push({name,side,score,checks,setup:setup??null,plan,developing:!!setup&&context,reason:ready?'Closed price-action rules met; demo candidate only':checks.filter(z=>!z.ok).map(z=>z.name).join('; ')});
  }
 }
 return out;
}
// Intraday observation for display and the additional Responsive context.
// Price Action replay preserves the original rules for comparison.
export function shortDirection(rows,volatility){
 if(rows.length<22||!(volatility>0))return 0;
 const fast=ema(rows,9),slow=ema(rows,21),last=rows.at(-1).close;
 const move=last-rows.at(-4).close;
 return fast>slow&&last>fast&&move>=volatility*.15?1:
        fast<slow&&last<fast&&move<=-volatility*.15?-1:0;
}
// Only the three PA patterns gain this alternate context in Responsive mode.
// The other 26 checks and all fresh-entry/data/stop gates remain unchanged.
export function responsiveContext(name,d,bias,local,regime){
 if(regime.volatile||bias['15m']===-d)return false;
 return name===PA_NAMES[2]?(local===d||local===0&&bias['15m']===d):local===d;
}
export function analyse(raw,now=Date.now(),mode='Conservative'){
 if(!MODES.includes(mode))throw Error('Unknown research mode');const base=strictAMD(raw,now),c=closed(raw,now),m=c['5m'],x=m.at(-1),v=base.atr5,av=base.atr15,initialRegime=regimeOf(c),regime=['Adaptive','Price Action','Responsive'].includes(mode)?adaptiveRegime(c,initialRegime):initialRegime,sess=base.session;
 const aligned=(tf,d)=>trend(c[tf])===d&&trend(c[tf].slice(0,-1))===d;
 const global=consecutive(m,'5m',16)&&consecutive(c['15m'],'15m',17)&&consecutive(c['1m'],'1m',3)&&new Date(now).getUTCDay()>0&&new Date(now).getUTCDay()<6&&sess!=='Outside preferred window'&&!regime.volatile;
 const opportunities=base.opportunities.map(o=>{const checks=o.checks.map(z=>z.name==='Session and continuous data'?{...z,name:'Session / data / volatility gate',ok:z.ok&&global}:z);return {...o,checks,score:checks.reduce((n,z)=>n+(z.ok?z.weight:0),0),plan:global?o.plan:null,reason:global?o.reason:'Global volatility, session or continuity gate'};});
 for(const d of [1,-1]){const side=d===1?'BUY':'SELL',p=patterns(c,d),all={...p,...sessionPatterns(c,d,now,p)};
 for(const [name,family] of Object.entries(families)){const setup=all[name],higher=aligned('4h',d)&&aligned('1h',d)&&aligned('15m',d),noOpp=![base.bias['4h'],base.bias['1h']].includes(-d),lowTrend=aligned('15m',d)&&aligned('5m',d);
 const context=['Adaptive','Price Action','Responsive'].includes(mode)?adaptiveContext(family,d,base.bias,aligned,regime):family==='trend'?(mode==='Conservative'?higher:mode==='Balanced'?noOpp&&aligned('1h',d)&&lowTrend:noOpp&&lowTrend):family==='range'?regime.name==='RANGE'&&mode!=='Conservative':mode!=='Conservative'&&noOpp&&lowTrend&&(mode==='Aggressive'||aligned('1h',d));
 const stop=setup?(d===1?Math.floor((setup.ref-Math.max(.1,v*.2))*100)/100:Math.ceil((setup.ref+Math.max(.1,v*.2))*100)/100):NaN,dist=(base.price-stop)*d;
 const fresh=!!setup&&now-closeTime(x,'5m')<=330000&&Math.abs(base.price-x.close)<=v*(mode==='Aggressive'?.35:.25)&&(base.price-setup.level)*d>=0;
 const checks=[check('Regime / mode alignment',context,30),check('Closed pattern and retest',setup,35),check('Fresh non-chasing entry',fresh,15),check('Structural stop within volatility limits',dist>=v*.5&&dist<=av*3,10),check('Session / data / volatility gate',global,10)];const score=checks.reduce((s,z)=>s+(z.ok?z.weight:0),0),ready=checks.every(z=>z.ok);
 const plan=ready?{side,entry:base.price,stop,targets:[1,2,3].map(r=>+(base.price+d*dist*r).toFixed(2)),id:`v6:${name}:${setup.anchor}:${side}`,strategy:name,level:setup.level,confirmationAt:closeTime(x,'5m')}:null;
 opportunities.push({name,side,score,checks,plan,setup:setup??null,developing:!!setup&&context,reason:ready?'Technical rules met; demo only':checks.filter(z=>!z.ok).map(z=>z.name).join('; ')});
 }}
 if(['Price Action','Responsive'].includes(mode))opportunities.push(...priceActionOpportunities(c,base,regime,global,now,mode==='Responsive'));
 opportunities.sort((a,b)=>Number(!!b.plan)-Number(!!a.plan)||b.score-a.score||a.name.localeCompare(b.name));const {best,plan,conflict}=resolve(opportunities);
 if(['Price Action','Responsive'].includes(mode)&&plan)plan.structureLevels=priceActionLevels(c,plan);
 const watch=['Adaptive','Price Action','Responsive'].includes(mode)&&!plan?selectWatch(opportunities,m,v,now,global,conflict,c['15m'],av):null;
 return {...base,marketDirection:shortDirection(m,v),signal:plan?.side??'WAIT',candidate:plan?.side??watch?.side??(conflict?'WAIT':opportunities.find(o=>o.developing)?.side??'WAIT'),watch,plan,score:best.score,checks:best.checks,opportunities,observed:c['1m'],regime:regime.name,mode,reason:conflict?'Opposing qualified strategies — WAIT':plan?`${plan.strategy} · demo candidate; verify news, spread and risk`:watch?`${watch.side} watch — ${watch.reason}`:`WAIT — ${best.reason}`};
}
// Keep one outstanding technical candidate until observed stop/2R or expiry.
// V8.4: release immediately; legacy cooldown records also release on the next valid scan.
export function guard(s,state,now=Date.now()){
 let lock=state&&typeof state==='object'&&['BUY','SELL'].includes(state.side)&&Number.isFinite(state.until)&&Number.isFinite(state.stop)&&Number.isFinite(state.target)?{...state}:null;
 if(lock&&(lock.cooldown||now>=lock.until))lock=null;
 if(lock){
  const observed=(s.observed??[]).filter(x=>closeTime(x,'1m')<=now&&closeTime(x,'1m')>lock.at&&dt(x)>=lock.at);
  const d=lock.side==='BUY'?1:-1;
  if(observed.some(x=>d===1?x.low<=lock.stop||x.high>=lock.target:x.high>=lock.stop||x.low<=lock.target))lock=null;
 }
 if(lock){
  if(s.plan?.id===lock.id&&s.at===lock.snapshotAt&&s.plan.entry===lock.entry)return {snapshot:s,lock};
  return {snapshot:{...s,signal:'WAIT',plan:null,watch:null,candidate:'WAIT',reason:`WAIT — ${lock.side} candidate tracked until stop, 2R or expiry`},lock};
 }
 if(s.plan){const p=s.plan;lock={id:p.id,side:p.side,stop:p.stop,target:p.targets[1],at:now,snapshotAt:s.at,entry:p.entry,until:now+2*3600000,cooldown:false};}
 return {snapshot:s,lock};
}
export function backtest(raw,now=Date.now(),mode='Conservative',cost=.3){
 if(!Number.isFinite(cost)||cost<0)throw Error('Invalid round-trip cost');const c=closed(raw,now),m=c['5m'];let trades=[],skipUntil=0,eligible=0,candidates=0,skipped=0;const seen=new Set();let unresolved=0;
 for(let i=Math.max(55,m.length-350);i<m.length-1;i++){const at=closeTime(m[i],'5m');if(at<skipUntil)continue;let s;try{s=analyse(c,at,mode);eligible++;}catch{continue;}if(!s.plan||seen.has(s.plan.id))continue;const p=s.plan;seen.add(p.id);candidates++;const d=p.side==='BUY'?1:-1,entry=m[i+1].open,risk=(entry-p.stop)*d;if(dt(m[i+1])!==at||risk<s.atr5*.5||risk>s.atr15*3||Math.abs(entry-p.entry)>s.atr5*.25||(entry-p.level)*d<0){skipped++;continue;}const tp=entry+d*risk*2;let r=null,j=i+1;for(;j<Math.min(i+25,m.length);j++){const x=m[j];if(j>i+1&&dt(x)!==closeTime(m[j-1],'5m'))break;if((x.open-p.stop)*d<=0){r=(x.open-entry)*d/risk;break;}if(d===1?x.low<=p.stop:x.high>=p.stop){r=-1;break;}if(d===1?x.high>=tp:x.low<=tp){r=2;break;}}if(r===null){if(j<i+25){unresolved++;break;}j--;r=(m[j].close-entry)*d/risk;}skipUntil=closeTime(m[j],'5m');trades.push({at,side:p.side,strategy:p.strategy,r:r-cost/risk});}
 let net=0,peak=0,drawdown=0,gain=0,loss=0;const byStrategy={};for(const t of trades){net+=t.r;peak=Math.max(peak,net);drawdown=Math.max(drawdown,peak-net);gain+=Math.max(0,t.r);loss+=Math.max(0,-t.r);const z=byStrategy[t.strategy]??={n:0,net:0,wins:0};z.n++;z.net+=t.r;z.wins+=Number(t.r>0);}return {eligible,candidates,skipped,unresolved,trades,net,wins:trades.filter(x=>x.r>0).length,drawdown,profitFactor:loss?gain/loss:null,byStrategy};
}

// V6.1: align automatic refresh with candle boundaries, allowing a short provider delay.
export function nextScanDelay(now,minutes=5){
 if(![1,5].includes(minutes)||!Number.isFinite(now))throw Error('Invalid scan schedule');
 const period=minutes*60000,offset=15000;
 return (Math.floor((now-offset)/period)+1)*period+offset-now;
}
export function displayStatus(s){
 if(s.plan&&['BUY','SELL'].includes(s.signal))return s.signal;
 if(s.reason?.includes('candidate tracked'))return 'TRACKING';
 if(s.reason?.includes('cooldown'))return 'COOLDOWN';
 if(['Structure & timing V12','Day trading V13','Day trading V14','Day trading V15'].includes(s.mode)&&/^Data hold/i.test(s.reason??''))return 'DATA HOLD';
 if(s.watch)return s.watch.side+' WATCH';
 if(s.mode==='Structure & timing V10'||s.mode==='Structure & timing V12'||s.mode==='Day trading V13'||s.mode==='Day trading V14'||s.mode==='Day trading V15')return /^Data hold/i.test(s.reason??'')?'DATA HOLD':'WAIT';
 if(!['Adaptive','Price Action','Responsive'].includes(s.mode)&&s.opportunities?.some(o=>o.developing)&&!s.reason?.includes('Device storage unavailable')&&!s.reason?.includes('Opposing qualified')&&!s.opportunities.every(o=>o.checks?.some(c=>c.name.includes('gate')&&!c.ok)))return 'WATCH';
 return 'WAIT';
}
export function checkQuote(plan,decision,quote){
 if(!plan||!Number.isFinite(quote)||quote<=0)return {ok:false,reason:'Enter a valid current MT5 executable quote.'};
 const d=plan.side==='BUY'?1:-1,drift=Math.abs(quote-plan.entry),maxDrift=plan.maxDrift??decision.atr5*.25,risk=(quote-plan.stop)*d;
 if(!Number.isFinite(maxDrift)||!Number.isFinite(decision.atr15))return {ok:false,reason:'Volatility data unavailable.'};
 if(drift>maxDrift)return {ok:false,reason:'Quote moved beyond allowed entry drift; do not chase this candidate.',drift,maxDrift};
 if(risk<(plan.minRisk??decision.atr5*.5)||risk>(plan.maxRisk??decision.atr15*3)||(!Number.isNaN(Number(plan.level))&&plan.level!=null&&(quote-plan.level)*d<0))return {ok:false,reason:'Quote no longer meets structural stop or level rules.',drift,maxDrift};
 if(plan.ratios&&plan.structureLevels?.some(l=>(/^v1[45]:/.test(plan.id??'')?l.major:(plan.id?.startsWith('v13:')||l.tf!=='1h'))&&(l.price-quote)*d>0&&(l.price-quote)*d<risk+(plan.roomBuffer??0)))return {ok:false,reason:'Updated quote leaves insufficient room before nearby structure.',drift,maxDrift};
 if(/^v1[345]:/.test(plan.id??'')){
  if(!Array.isArray(plan.targets)||plan.targets.length!==3||plan.targets.some((t,i)=>(t-quote)*d/risk<[1,1.5,2][i]-.02))return {ok:false,reason:'Current quote leaves insufficient reward to the original market-based targets.'};
  return {ok:true,reason:'Manual quote fits the original structure-based targets. Not verified against MT5.',drift,maxDrift,risk,targets:plan.targets};
 }
 return {ok:true,reason:'Manual quote fits the demo candidate’s technical entry bounds. Not verified against MT5.',drift,maxDrift,risk,targets:(plan.ratios??[1,2,3]).map(r=>+(quote+d*r*risk).toFixed(2))};
}
