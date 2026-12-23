// Intraday research engine: M15, H1, H4 patterns only. M1 is a fresh reference
// close and forward observation stream, never an entry-pattern timeframe.
import {TF,closed,closeTime,atr,ema,session,patterns,sessionPatterns} from './engine.mjs?v=130';
import {structure,contiguousTail} from './structure.mjs?v=90';
import {detect,tradingWindow} from './engine-v9.mjs?v=130';
import {cleanRows,weeklyOpen} from './quality.mjs?v=90';
export {tradingWindow};
export const MODE='Day trading V13';
export const FRAMES=['15m','1h','4h'],RATIOS=[1,1.5,2];
export const MAX_CLOSE_AGE=120000, TRIGGER_AGE=180000;
const M=60000,dt=x=>Date.parse(x.time),round=x=>+x.toFixed(2),hi=a=>Math.max(...a.map(x=>x.high)),lo=a=>Math.min(...a.map(x=>x.low));
const side=d=>d===1?'BUY':'SELL',edge=(a,d)=>d===1?hi(a):lo(a),opp=(a,d)=>d===1?lo(a):hi(a),check=(name,ok,weight)=>({name,ok:!!ok,weight});
const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'});
// Missing historical intervals may bridge known weekly or daily maintenance
// windows, but not unexplained missing data during open hours. No synthetic bars.
export function historyTail(rows,tf){
 const span=TF[tf]*M;let i=rows.length-1;
 if(i<0)return [];
 for(;i>0;i--){
  const a=dt(rows[i-1]),b=dt(rows[i]),gap=b-a;
  if(gap===span)continue;
  if(gap<span||gap%span!==0||gap>3*86400000)break;
  let permitted=true;
  for(let t=a+span;t<b;t+=span){
   let closure=false;for(let j=t;j<t+span;j+=15*M)if(!weeklyOpen(j)||+ny.format(j)===17){closure=true;break;}
   if(!closure){permitted=false;break;}
  }
  if(!permitted)break;
 }
 return rows.slice(i);
}
function direction(a){
 if(a.length<24)return 0;
 const f=ema(a,9),s=ema(a,21),p=a.at(-1).close;
 return p>f&&f>s?1:p<f&&f<s?-1:0;
}
// Provider UTC-labelled daily candle. The prior weekday must be available;
// no partial intraday substitute or weekend guess.
export function previousDay(raw,now){
 const rows=cleanRows(raw??[],'1d',1440,now).rows;
 const target=new Date(now);target.setUTCHours(0,0,0,0);target.setUTCDate(target.getUTCDate()-1);
 while([0,6].includes(target.getUTCDay()))target.setUTCDate(target.getUTCDate()-1);
 const date=target.toISOString().slice(0,10),x=rows.findLast(b=>b.time.slice(0,10)===date);
 return x?{date,high:x.high,low:x.low,open:x.open,close:x.close}:null;
}
// Support/resistance from prior range and independently confirmed swing pivots;
// Fibonacci from an ordered, already-observed directional impulse (no future pivot).
export function focusPatterns(rows,tf,day){
 const a=rows.slice(-150),out=[];if(a.length<24)return out;
 const x=a.at(-1),h=a.slice(0,-1),prev=h.at(-1),v=atr(h),st=structure(h),range=x.high-x.low;
 if(!(v>0&&range>0))return out;
 for(const d of [1,-1]){
  const body=(x.close-x.open)*d,finish=(edge([x],d)-x.close)*d,wick=opp([x],d);
  const rejection=body>=v*.12&&finish<=range*.40;
  const add=(name,anchor,level,ref,confirmed=true,extra=18)=>out.push({name,tf,d,side:side(d),anchor,level,ref,confirmed,extra,at:closeTime(x,tf),close:x.close,v});
  const reclaim=l=>rejection&&(x.close-l)*d>=v*.04;
  const retest=l=>reclaim(l)&&(wick-l)*d<=v*.18&&(wick-l)*d>=-v*.50;
  const type=d===1?'L':'H',name=d===1?'Support':'Resistance',prior=h.slice(-20);
  const levels=[...st.pivots.filter(p=>p.type===type&&p.index>=h.length-55&&!p.broken).slice(-4).map(p=>({price:p.price,anchor:p.time})),{price:opp(prior,d),anchor:prior[0].time}];
  for(const l of levels){
   const touches=prior.filter(z=>Math.abs(opp([z],d)-l.price)<=v*.25).length;
   if(touches>=2&&retest(l.price))add(name+' rejection / bounce',x.time+'|'+round(l.price),l.price,wick,true,25);
   else if(touches>=2&&Math.abs(x.close-l.price)<=v*.4)add(name+' near zone',x.time+'|'+round(l.price),l.price,wick,false,15);
  }
  const breakType=d===1?'H':'L';
  for(const p of st.pivots.filter(p=>p.type===breakType&&p.index>=h.length-50).slice(-5)){
   const k=h.findIndex((b,i)=>i>p.confirmedAt&&(b.close-p.price)*d>=v*.08);
   if(k<0&&(prev.close-p.price)*d<=0&&(x.close-p.price)*d>=v*.08&&body>=v*.35&&finish<=range*.35)
    add((d===1?'Resistance':'Support')+' breakout',p.time,p.price,wick,true,24);
   if(k>=h.length-7&&k>=0&&!h.slice(k+1).some(z=>(z.close-p.price)*d<0)&&retest(p.price))
    add((d===1?'Resistance':'Support')+' breakout retest',p.time+'|'+h[k].time,p.price,wick,true,27);
  }
  const impulse=h.slice(-24,-2),start=opp(impulse,d),end=edge(impulse,d),dist=(end-start)*d;
  const i=impulse.findIndex(z=>opp([z],d)===start),j=impulse.findIndex(z=>edge([z],d)===end);
  if(j>i&&dist>=v*2.5){
   const after=h.slice(h.indexOf(impulse[j])+1);
   if(!after.some(z=>(opp([z],d)-start)*d<=0)){
    for(const ratio of [.382,.5,.618,.786]){
     const l=end-d*dist*ratio;
     if(retest(l)&&(prev.close-start)*d>0&&(wick-start)*d>0)
      add('Fibonacci '+(ratio*100).toFixed(1)+'% rejection',impulse[i].time+'|'+impulse[j].time+'|'+ratio,l,wick,true,24);
     else if(Math.abs(x.close-l)<=v*.25&&(x.close-start)*d>0)
      add('Fibonacci '+(ratio*100).toFixed(1)+'% watch',impulse[j].time+'|'+ratio,l,wick,false,12);
    }
   }
  }
  if(day){
   const l=d===1?day.high:day.low,label=d===1?'Previous-day high':'Previous-day low';
   // Only triggers after this prior candle close; H4 and H1 work on their own bars.
   const today=h.filter(z=>dt(z)>=Date.parse(day.date+'T00:00:00Z')+86400000);
   const k=today.findIndex(z=>(z.close-l)*d>=v*.05);
   if((prev.close-l)*d<=0&&(x.close-l)*d>=v*.07&&body>=v*.30&&finish<=range*.4)
    add(label+' breakout',day.date+'|'+x.time,l,wick,true,35);
   if(k>=0&&today.length-1-k<=8&&!today.slice(k+1).some(z=>(z.close-l)*d<-v*.08)&&retest(l))
    add(label+' breakout retest',day.date+'|'+today[k].time,l,wick,true,38);
   // An actual sweep and reclaim of the opposite prior-day level, not a false breakout entry.
   const other=d===1?day.low:day.high;
   if((other-wick)*d>=v*.06&&reclaim(other))
    add('Previous-day '+(d===1?'low':'high')+' sweep / reversal',day.date+'|'+x.time,other,wick,true,27);
   else if(Math.abs(x.close-l)<=v*.35)add(label+' approach',day.date+'|'+x.time,l,wick,false,18);
  }
 }
 return out;
}
function levels(tails,day,p,d){
 const out=[];
 for(const tf of FRAMES){
  const rows=tails[tf].slice(-100);
  for(const z of structure(rows).pivots){
   if(z.type!==(d===1?'H':'L')||(z.price-p)*d<=0||z.broken)continue;
   if(rows.slice(z.index+1).some(b=>(edge([b],d)-z.price)*d>.02))continue;
   out.push({tf,price:z.price});
  }
 }
 const l=d===1?day?.high:day?.low;if(Number.isFinite(l)&&(l-p)*d>0)out.push({tf:'1d',price:l});
 return out.sort((a,b)=>(a.price-b.price)*d).filter((x,i,a)=>!i||Math.abs(x.price-a[i-1].price)>.02).slice(0,4);
}
export function marketTargets(p,d,risk,v,rows,nearby){
 const hist=rows.slice(-28,-1),start=opp(hist,d),end=edge(hist,d),span=(end-start)*d;
 const i=hist.findIndex(z=>opp([z],d)===start),j=hist.findIndex(z=>edge([z],d)===end);
 const buffer=Math.max(.02,v*.04);
 const pool=nearby.map(l=>({price:l.price-d*buffer,source:l.tf+' confirmed structure'}));
 if(j>i&&span>=v*2)for(const ratio of [1.272,1.618,2,2.618])pool.push({price:start+d*span*ratio,source:'Fibonacci '+ratio.toFixed(3)+' extension'});
 const targets=[],targetSources=[];
 for(const floor of RATIOS){
  const minimum=Math.max(floor*risk,targets.length?(targets.at(-1)-p)*d+risk*.35:0);
  const candidates=pool.filter(z=>(z.price-p)*d>=minimum&&(z.price-p)*d<=minimum+risk*.40).sort((a,b)=>(a.price-b.price)*d);
  const pick=candidates[0],value=pick?.price??p+d*minimum;
  targets.push((d===1?Math.ceil(value*100):Math.floor(value*100))/100);
  targetSources.push(pick?.source??'Risk projection (no nearby mapped level)');
 }
 return {targets,targetSources,ratios:targets.map(t=>((t-p)*d)/risk)};
}
function expiry(now,tf){
 const cap=now+({'15m':120,'1h':240,'4h':480}[tf])*M;
 let end=Math.ceil(now/M)*M;
 while(end<cap&&tradingWindow(end))end+=M;
 return Math.floor(Math.min(cap,end)/M)*M;
}
export function analyseV13(raw,now=Date.now()){
 const c=closed(Object.fromEntries(Object.keys(TF).map(k=>[k,raw[k]??[]])),now),one=contiguousTail(c['1m'],'1m'),latest=one.at(-1);
 if(!latest||one.length<3||now-closeTime(latest,'1m')>150000)throw Error('Current price reference unavailable');
 const p=latest.close,at=closeTime(latest,'1m'),closeFresh=now-at>=0&&now-at<=MAX_CLOSE_AGE;
 const tails={},bias={},market={},ctx={},vol={};
 for(const tf of FRAMES){
  const rows=tails[tf]=historyTail(c[tf],tf),last=rows.at(-1),end=last?closeTime(last,tf):null;
  const expected=Math.floor((now-150000)/(TF[tf]*M))*TF[tf]*M;
  const fresh=!!last&&rows.length>=24&&end>=expected;
  const st=structure(rows.slice(-150));ctx[tf]={fresh,st};bias[tf]=fresh?direction(rows):0;vol[tf]=rows.length>=14?atr(rows):NaN;
  market[tf]={bias:bias[tf],structure:st.bias,high:st.high?.label??'—',low:st.low?.label??'—',lastEvent:st.events.at(-1)?.kind??'—',close:last?.close??null,at:end,available:fresh};
 }
 const day=previousDay(raw['1d'],now),open=tradingWindow(now),sess=session(now),opportunities=[],contextReady=FRAMES.every(tf=>ctx[tf].fresh&&vol[tf]>0);
 function assess(o){
  const tf=o.tf,d=o.d,v=o.v,rows=tails[tf],x=rows.at(-1),st=ctx[tf].st;
  // H4 trend is the primary filter; M15 entries also require H1 agreement.
  // H1/H4 setups use their own confirmation; an opposing H1 prevents H4 entries.
  const context=contextReady&&bias['4h']===d&&(tf==='15m'?bias['1h']===d:bias['1h']!==-d)&&bias[tf]!==-d;
  const riskFloor=Math.max(v*.80,.50),riskCeiling=v*3.2;
  const recentSwing=(d===1?st.low:st.high)?.price;
  const swingUsable=Number.isFinite(recentSwing)&&(p-recentSwing)*d>0&&(p-recentSwing)*d<=v*2.6;
  const refs=[o.ref,opp(rows.slice(-2),d),...(swingUsable?[recentSwing]:[])];
  const ref=d===1?Math.min(...refs):Math.max(...refs);
  const stop=(d===1?Math.floor(Math.min(ref-Math.max(.10,v*.10),p-riskFloor)*100):Math.ceil(Math.max(ref+Math.max(.10,v*.10),p+riskFloor)*100))/100;
  const risk=(p-stop)*d,maxDrift=Math.min(v*.30,risk*.25),valid=Number.isFinite(risk)&&risk>=riskFloor-1e-8&&risk<=riskCeiling;
  const age=now-o.at,extension=(p-o.level)*d;
  // M1 is used only as a reference price and to invalidate a level/stop AFTER
  // the higher-frame trigger; it cannot originate any signal.
  const since=one.filter(z=>dt(z)>=o.at),held=!since.some(z=>(z.close-o.level)*d<-v*.08||(opp([z],d)-stop)*d<=0);
  const fresh=closeFresh&&age>=0&&age<=TRIGGER_AGE&&Math.abs(p-o.close)<=maxDrift&&extension>=0&&held;
  const stretch=valid&&extension<=Math.min(v*1.5,risk*.85)&&extension>=0;
  const normal=x.high-x.low<=v*4;
  const nearby=levels(tails,day,p,d),room=!nearby.some(l=>(l.price-p)*d<risk);
  const checks=[check('Closed '+tf+' setup',o.confirmed,25),check('H4 direction and H1 context',context,20),check('Fresh confirmation / level holds',fresh,15),check('Structure and ATR stop',valid,10),check('Room to TP1 before opposing structure',room,10),check('London / New York; normal candle',open&&normal,10),check('Entry not stretched',stretch,10)];
  const score=checks.reduce((s,k)=>s+(k.ok?k.weight:0),0),ready=checks.every(k=>k.ok);
  const targetMap=valid?marketTargets(p,d,risk,v,rows,nearby):null;
  const plan=ready?{id:'v13:'+tf+':'+o.name+':'+o.anchor+':'+o.side,side:o.side,strategy:tf+' '+o.name,tf,entry:p,stop,...targetMap,stopSource:'Confirmed setup zone / recent swing + ATR buffer',level:o.level,confirmationAt:o.at,setupAt:o.at,timing:tf+' closed confirmation',minRisk:riskFloor,maxRisk:riskCeiling,maxDrift,structureLevels:nearby,roomToTarget:nearby.length?round((nearby[0].price-p)*d/risk):null,expiresAt:expiry(now,tf)}:null;
  opportunities.push({name:tf+' '+o.name,tf,side:o.side,score,checks,plan,setup:o,developing:true,rank:score+(o.extra??0)+(st.bias===(d===1?'UP STRUCTURE':'DOWN STRUCTURE')?5:0),reason:ready?'Closed '+tf+' confirmation; demo research only':checks.filter(k=>!k.ok).map(k=>k.name).join('; ')});
 }
 for(const tf of FRAMES)if(ctx[tf].fresh){
  const rows=tails[tf],higher=tails[tf==='15m'?'1h':'4h'];
  for(const o of [...focusPatterns(rows,tf,day),...detect(rows,tf,true)])assess(o);
  // Same prior strategy library, evaluated on the actual chosen higher frame.
  // No synthetic time shifting and no M1/M5 strategy fallback.
  if(rows.length>=24&&higher.length>=24)for(const d of [1,-1]){
   const set=patterns({'5m':rows,'15m':higher},d,tf,tf==='15m'?'1h':'4h');
   const supplemental=tf==='15m'?sessionPatterns({'5m':rows},d,now,set,tf):{};
   for(const [name,q] of Object.entries({...set,...supplemental}))assess({name,tf,d,side:side(d),anchor:q.anchor,level:q.level,ref:q.ref,confirmed:true,extra:5,at:closeTime(rows.at(-1),tf),close:rows.at(-1).close,v:vol[tf]});
  }
 }
 opportunities.sort((a,b)=>Number(!!b.plan)-Number(!!a.plan)||b.rank-a.rank);
 const passing=opportunities.filter(o=>o.plan),conflict=new Set(passing.map(o=>o.side)).size>1,plan=conflict?null:passing[0]?.plan??null;
 const watchable=opportunities.filter(o=>o.checks[1]?.ok&&o.checks[5]?.ok&&now-o.setup.at<=TRIGGER_AGE&&Math.abs(p-o.setup.level)<=o.setup.v*.5&&o.score>=50);
 const developing=new Set(watchable.map(o=>o.side)).size===1?watchable[0]:null;
 const watch=!plan&&!conflict&&closeFresh&&contextReady&&open&&developing?{id:'v13-watch:'+developing.tf+':'+developing.setup.name+':'+developing.setup.anchor+':'+developing.side,side:developing.side,strategy:developing.name,level:developing.setup.level,at:developing.setup.at,reason:developing.reason+' — not an entry'}:null;
 const perTf={};for(const tf of FRAMES){
  const os=opportunities.filter(o=>o.tf===tf),ready=os.filter(o=>o.plan),b=os[0];
  const status=!contextReady||!closeFresh?'DATA HOLD':!open?'SESSION CLOSED':conflict?'CONFLICT':plan?.tf===tf?'QUALIFIED '+plan.side:ready.length?'ALIGNED '+ready[0].side+' (not separate entry)':watch?.strategy===b?.name&&watch?'WATCH '+watch.side:'WAIT';
  perTf[tf]={...market[tf],status,setup:b?.name??'No confirmed pattern',reason:b?.reason??'Watching next closed candle',score:b?.score??0,level:b?.setup?.level??null};
 }
 const best=opportunities[0]??{name:'No confirmed pattern',side:'WAIT',score:0,checks:[],reason:'Waiting for a closed pattern'};
 const blockers=Object.entries(opportunities.flatMap(o=>o.checks.filter(k=>!k.ok).map(k=>k.name)).reduce((a,k)=>(a[k]=(a[k]??0)+1,a),{})).sort((a,b)=>b[1]-a[1]);
 const range=tails['15m'].slice(-12),r=range.length?range:one;
 return {at,price:p,atr5:vol['15m'],atr15:vol['15m'],atr1h:vol['1h'],atr4h:vol['4h'],bias,marketDirection:bias['1h'],market,perTf,previousDay:day,signal:plan?.side??'WAIT',candidate:plan?.side??watch?.side??'WAIT',plan,watch,score:best.score,checks:best.checks,opportunities:opportunities.length?opportunities:[best],observed:one,range:{high:hi(r),low:lo(r)},diagnostics:{evaluated:opportunities.length,qualified:passing.length,blockers},session:sess,regime:bias['1h']&&bias['1h']===bias['4h']?(bias['1h']===1?'BULL TREND':'BEAR TREND'):'MIXED / TRANSITION',mode:MODE,reason:!open?'Outside preferred signal window':!closeFresh?'Data hold — price reference stale':!contextReady?'Data hold — waiting for current M15, H1 and H4 history':conflict?'Opposing qualified strategies — WAIT':plan?plan.strategy+' · technical demo candidate':watch?watch.strategy+' · '+watch.reason:opportunities.length?'WAIT — '+best.name+': '+best.reason:'WAIT — no closed setup'};
}
