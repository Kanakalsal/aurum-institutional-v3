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
// Each strategy evaluates independently, using only completed candles. Scores are rule agreement, not win probability.
export function analyse(raw,now=Date.now()){
 const c=closed(raw,now);
 for(const tf of Object.keys(TF)){const a=c[tf];if(a.length<55)throw Error('Insufficient '+tf+' history');if(now-closeTime(a.at(-1),tf)>TF[tf]*60000+90000)throw Error('Stale '+tf+' candles');}
 const a=c['15m'],m=c['5m'],one=c['1m'],price=one.at(-1).close,atr15=atr(a),atr5=atr(m),sess=session(now);
 if(!(atr15>0&&atr5>0))throw Error('Invalid volatility');
 const bias=Object.fromEntries(Object.keys(TF).map(tf=>[tf,trend(c[tf])]));
 const weekday=new Date(now).getUTCDay()>0&&new Date(now).getUTCDay()<6, inSession=weekday&&sess!=='Outside preferred window';
 const prior=a.slice(-13,-1),range={high:hi(prior),low:lo(prior)}, opportunities=[];
 const side=d=>d===1?'BUY':'SELL';
 const check=(name,ok,weight)=>({name,ok:!!ok,weight});
 function evaluate({name,dir,trigger,anchor,stopRef,checks,required,detail}){
  const score=checks.reduce((s,x)=>s+(x.ok?x.weight:0),0),buffer=Math.max(.1,atr5*.2);
  const stop=dir===1?Math.floor((stopRef-buffer)*100)/100:Math.ceil((stopRef+buffer)*100)/100;
  const distance=(price-stop)*dir,valid=Number.isFinite(distance)&&distance>=atr5*.3&&distance<=atr15*3;
  const fresh=trigger&&now-closeTime(trigger,'5m')<=15*60000;
  const ready=!!(required&&fresh&&valid&&score>=65&&inSession);
  const plan=ready?{side:side(dir),entry:price,stop,targets:[1,2,3].map(r=>+(price+dir*distance*r).toFixed(2)),id:`${name}:${anchor.time}:${side(dir)}`,strategy:name}:null;
  opportunities.push({name,side:side(dir),score,checks,plan,developing:!!(score>=40&&valid),reason:plan?'Rules met; verify execution and risk':!inSession?'Outside preferred weekday window':!required?detail:!fresh?'Trigger not fresh':!valid?'Stop invalid or too distant':score<65?'More confirmation needed':'No candidate'});
 }
 for(const dir of [1,-1]){
  let sweep=null;
  for(let i=a.length-1;i>=a.length-4;i--){const x=a[i],p=a.slice(i-12,i),low=lo(p),high=hi(p);if(dir===1?x.low<low&&x.close>low:x.high>high&&x.close<high){sweep={x,low,high,at:closeTime(x,'15m')};break;}}
  const last=m.at(-1),prev=m.slice(-7,-1);
  const direction=x=>(x.close-x.open)*dir>0;
  const impulse=x=>direction(x)&&Math.abs(x.close-x.open)>=atr5*.35;
  const br=(x,p)=>dir===1?x.close>hi(p):x.close<lo(p);
  const withTrend=bias['15m']===dir||bias['1h']===dir;
  const notAgainst=!(bias['1h']===-dir&&bias['4h']===-dir);
  const sessionCheck=check('Preferred session',inSession,10);
  let confirmation=null,gap=null;
  if(sweep){for(let i=m.length-1;i>=m.length-6;i--){const x=m[i];if(closeTime(x,'5m')<sweep.at)continue;if(!confirmation&&impulse(x)&&br(x,m.slice(i-4,i)))confirmation=x;const g=dir===1?x.low>m[i-2].high:x.high<m[i-2].low;if(!gap&&g)gap=x;}}
  evaluate({name:'AMD sweep / reclaim',dir,trigger:confirmation,anchor:sweep?.x??last,stopRef:sweep?(dir===1?sweep.x.low:sweep.x.high):NaN,required:!!(sweep&&confirmation&&notAgainst),detail:'Needs sweep and post-sweep structure break; avoid opposing higher timeframes',checks:[check('15m sweep / reclaim',sweep,35),check('5m displacement / break',confirmation,30),check('FVG present',gap,10),check('1h or 4h alignment',bias['1h']===dir||bias['4h']===dir,10),check('1m alignment',bias['1m']===dir,5),sessionCheck]});
  let breakout=null,breakPrev=null;
  for(let i=m.length-1;i>=m.length-3;i--){const x=m[i],p=m.slice(i-8,i);if(br(x,p)&&impulse(x)){breakout=x;breakPrev=p;break;}}
  const breakoutHeld=breakout&&(dir===1?price>hi(breakPrev):price<lo(breakPrev));
  evaluate({name:'5m momentum / structure break',dir,trigger:breakout,anchor:breakout??last,stopRef:breakout?(dir===1?Math.min(breakout.low,lo(breakPrev.slice(-3))):Math.max(breakout.high,hi(breakPrev.slice(-3)))):NaN,required:!!(breakoutHeld&&withTrend&&notAgainst),detail:'Needs a held 5m breakout and 15m or 1h trend alignment',checks:[check('5m impulse breakout',breakout,35),check('Breakout level held',breakoutHeld,20),check('15m or 1h trend alignment',withTrend,20),check('4h alignment',bias['4h']===dir,10),check('1m alignment',bias['1m']===dir,5),sessionCheck]});
  const ema20=ema(m.slice(0,-1),20),ema50=ema(m.slice(0,-1),50);
  const trend5=(ema20-ema50)*dir>0;
  const pull=m.slice(-5,-1),touch=pull.some(x=>dir===1?x.low<=ema20+atr5*.2:x.high>=ema20-atr5*.2);
  const resume=impulse(last)&&(last.close-ema20)*dir>0&&(last.close-m.at(-2).close)*dir>0;
  evaluate({name:'EMA trend pullback',dir,trigger:resume?last:null,anchor:last,stopRef:dir===1?lo(m.slice(-5)):hi(m.slice(-5)),required:!!(trend5&&touch&&resume&&withTrend&&notAgainst),detail:'Needs 5m EMA trend, pullback, resumption and higher-timeframe support',checks:[check('5m EMA trend',trend5,20),check('Recent EMA pullback',touch,20),check('Directional resumption',resume,25),check('15m or 1h support',withTrend,20),check('1m alignment',bias['1m']===dir,5),sessionCheck]});
  // Three-candle gap formed before retest; only a later closed bar may confirm.
  let fvg=null;
  for(let i=m.length-2;i>=m.length-7;i--){const x=m[i],first=m[i-2],low=dir===1?first.high:x.high,high=dir===1?x.low:first.low;if(high-low<atr5*.1)continue;const between=m.slice(i+1,-1);if(between.some(v=>dir===1?v.close<low:v.close>high))continue;const touched=dir===1?last.low<=high&&last.low>=low-atr5*.2:last.high>=low&&last.high<=high+atr5*.2;const reclaimed=direction(last)&&(dir===1?last.close>high:last.close<low);if(touched&&reclaimed){fvg={x,low,high};break;}}
  evaluate({name:'FVG retest / continuation',dir,trigger:fvg?last:null,anchor:fvg?.x??last,stopRef:fvg?(dir===1?Math.min(fvg.low,last.low):Math.max(fvg.high,last.high)):NaN,required:!!(fvg&&withTrend&&notAgainst),detail:'Needs a closed FVG retest and trend alignment',checks:[check('Closed FVG retest / reclaim',fvg,50),check('15m or 1h support',withTrend,25),check('4h alignment',bias['4h']===dir,10),check('1m alignment',bias['1m']===dir,5),sessionCheck]});
 }
 opportunities.sort((x,y)=>Number(!!y.plan)-Number(!!x.plan)||y.score-x.score);
 const both=opportunities.some(x=>x.plan?.side==='BUY')&&opportunities.some(x=>x.plan?.side==='SELL');
 const best=opportunities[0],plan=both?null:best.plan,watch=opportunities.find(x=>x.developing);
 return {signal:plan?plan.side:'WAIT',candidate:plan?.side??watch?.side??'WAIT',score:best.score,checks:best.checks,bias,session:sess,price,at:closeTime(one.at(-1),'1m'),atr15,atr5,range,plan,opportunities,reason:both?'Conflicting BUY and SELL setups — no candidate':plan?`${plan.strategy} · research candidate`:!inSession?'Outside preferred weekday window — watch only':watch?`${watch.name}: ${watch.reason}`:'No independent setup meets the rules',chart:a.slice(-50)};
}
export function size(v){const required=['initial','equity','daily','overall','used','other','entry','stop','contract','cost','step','riskPct'];for(const k of required)if(v[k]===''||v[k]==null||!Number.isFinite(Number(v[k]))||Number(v[k])<0)throw Error('Enter valid '+k);const q=Object.fromEntries(required.map(k=>[k,+v[k]]));const {initial,equity,daily,overall,used,other,entry,stop,contract,cost,step,riskPct}=q;const dir=v.side==='BUY'?1:v.side==='SELL'?-1:0;if(!dir||Math.min(initial,equity,entry,stop,contract,step,riskPct)<=0||riskPct>.5||(entry-stop)*dir<=0)throw Error('Check side, stop, contract and risk (maximum 0.5%)');if(!v.newsClear)throw Error('Confirm news and account restrictions first');const d=Math.abs(entry-stop);const budget=Math.max(0,Math.min(equity*riskPct/100,initial*.01-used,daily,overall)-other);const unit=d*contract+cost;const lots=Math.floor((budget/unit+1e-10)/step)*step;if(lots<step||lots*unit>budget+1e-7)throw Error('Insufficient risk budget for minimum lot');return {lots:+lots.toFixed(8),budget,loss:lots*unit,distance:d,targets:[1,2,3].map(r=>+(entry+dir*d*r).toFixed(2))};}
// No lookahead: only candles closed at decision time; enter next 5m open, stop-first on ambiguity.
export function backtest(raw,now=Date.now()){
 const c=closed(raw,now),m=c['5m'];let trades=[],skipUntil=0,eligible=0,candidates=0,skipped=0;const start=Math.max(55,m.length-350);
 for(let i=start;i<m.length-1;i++){const at=closeTime(m[i],'5m');if(at<skipUntil)continue;let s;try{s=analyse(c,at);eligible++;}catch{continue;}if(!s.plan)continue;candidates++;const p=s.plan,dir=p.side==='BUY'?1:-1,entry=m[i+1].open,d=(entry-p.stop)*dir;if(d<=0||d>s.atr15*3){skipped++;continue;}const tp=entry+dir*2*d;let result=null,j=i+1;for(;j<Math.min(i+25,m.length);j++){const x=m[j];if(dir===1?x.low<=p.stop:x.high>=p.stop){result=-1;break;}if(dir===1?x.high>=tp:x.low<=tp){result=2;break;}}if(result===null){if(j>=m.length)break;j--;result=(m[j].close-entry)*dir/d;}skipUntil=closeTime(m[j],'5m')+1;trades.push({at,side:p.side,r:result});}
 return {eligible,candidates,skipped,trades,net:trades.reduce((s,x)=>s+x.r,0),wins:trades.filter(x=>x.r>0).length};
}
