// Intraday research engine: M15, H1, H4 patterns only. M1 is a fresh reference
// close and forward observation stream, never an entry-pattern timeframe.
import {TF,closed,closeTime,atr,ema,patterns,sessionPatterns} from './engine.mjs?v=130';
import {structure,contiguousTail} from './structure.mjs?v=90';
import {detect} from './engine-v9.mjs?v=130';
import {tradingWindow,marketSession} from './session-v15.mjs?v=150';
import {historyTail,previousDay,focusPatterns,marketTargets} from './engine-v13.mjs?v=130';
export {tradingWindow};
export const MODE='Day trading V15';
export const FRAMES=['15m','1h','4h'],RATIOS=[1,1.5,2];
export const MAX_CLOSE_AGE=90000;
export const TRIGGER_AGE={'15m':14*60000,'1h':40*60000,'4h':60*60000};
const M=60000,dt=x=>Date.parse(x.time),round=x=>+x.toFixed(2),hi=a=>Math.max(...a.map(x=>x.high)),lo=a=>Math.min(...a.map(x=>x.low));
const side=d=>d===1?'BUY':'SELL',edge=(a,d)=>d===1?hi(a):lo(a),opp=(a,d)=>d===1?lo(a):hi(a),check=(name,ok,weight)=>({name,ok:!!ok,weight});
function direction(a){
 if(a.length<24)return 0;
 const f=ema(a,9),s=ema(a,21),p=a.at(-1).close;
 return p>f&&f>s?1:p<f&&f<s?-1:0;
}
// Higher-timeframe trend is context, not compulsory triple-EMA alignment.
// A locally supported closed setup can pass mixed context; both parent frames
// opposing a M15 setup remain a hard hold. Reversal against H4 requires a
// confirmed reversal pattern and supportive confirmed local swing structure.
export function assessContext(o,bias,localStructure,contextReady=true){
 if(!contextReady)return {ok:false,label:'Higher-frame data unavailable'};
 const d=o.d,tf=o.tf,struct=localStructure===(d===1?'UP STRUCTURE':'DOWN STRUCTURE');
 const reversal=/sweep|choch|rejection|bounce/i.test(o.name)&&o.confirmed;
 const local=bias[tf]===d||struct||(reversal&&bias[tf]!==-d);
 const higher=tf==='15m'?[bias['1h'],bias['4h']]:tf==='1h'?[bias['4h']]:[bias['1h']];
 if(!local||tf==='15m'&&higher.every(x=>x===-d))return {ok:false,label:'Local structure or parent direction opposes'};
 if(higher.every(x=>x===d)&&bias[tf]!==-d)return {ok:true,label:'Aligned'};
 if(higher.some(x=>x===d)||higher.every(x=>x===0))return {ok:true,label:'Mixed context — local confirmation'};
 if(reversal&&struct)return {ok:true,label:'Countertrend reversal — local structure confirmed'};
 return {ok:false,label:'Opposing context needs confirmed reversal'};
}
// Distinguish isolated M15 pivots from higher-frame or clustered barriers.
// All levels remain visible; a major barrier before TP1 is a hard veto.
export function classifyLevels(levels,p,d,v){
 const tol=Math.max(.02,v*.20);
 const a=levels.filter(z=>Number.isFinite(z.price)&&(z.price-p)*d>0);
 return a.map(z=>({...z,major:z.tf!=='15m'||a.some(other=>other!==z&&Math.abs(other.price-z.price)<=tol&&(other.tf!==z.tf||other.time!==z.time))}))
  .sort((a,b)=>(a.price-b.price)*d);
}
export function roomToTP1(levels,p,d,risk,v){
 const buffer=Math.max(.02,v*.04);
 return !levels.some(l=>l.major&&(l.price-p)*d>0&&(l.price-p)*d<risk+buffer);
}
// Require continuous actual post-trigger minute history; a late observation
// may qualify only if the original closed pattern is still valid and unchased.
export function freshTrigger(o,one,now,p,stop,maxDrift,closeFresh){
 const d=o.d,v=o.v,age=now-o.at;
 const since=one.filter(z=>dt(z)>=o.at);
 const coverage=age<M||(since.length>0&&dt(since[0])===o.at&&since.every((z,i)=>i===0||dt(z)-dt(since[i-1])===M));
 return closeFresh&&age>=0&&age<=TRIGGER_AGE[o.tf]&&coverage&&Math.abs(p-o.close)<=maxDrift&&(p-o.level)*d>=0&&!since.some(z=>(z.close-o.level)*d<-v*.08||(opp([z],d)-stop)*d<=0);
}
function levels(tails,day,p,d){
 const out=[];
 for(const tf of FRAMES){
  const rows=tails[tf].slice(-100);
  for(const z of structure(rows).pivots){
   if(z.type!==(d===1?'H':'L')||(z.price-p)*d<=0||z.broken)continue;
   if(rows.slice(z.index+1).some(b=>(edge([b],d)-z.price)*d>.02))continue;
   out.push({tf,price:z.price,time:z.time});
  }
 }
 const l=d===1?day?.high:day?.low;if(Number.isFinite(l)&&(l-p)*d>0)out.push({tf:'1d',price:l,time:day.date});
 return out;
}
function expiry(now,tf){
 const cap=now+({'15m':120,'1h':240,'4h':480}[tf])*M;
 let end=Math.ceil(now/M)*M;
 while(end<cap&&tradingWindow(end))end+=M;
 return Math.floor(Math.min(cap,end)/M)*M;
}
export function analyseV15(raw,now=Date.now()){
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
 const day=previousDay(raw['1d'],now),sessionInfo=marketSession(now),open=sessionInfo.open,sess=sessionInfo.label,opportunities=[],contextReady=FRAMES.every(tf=>ctx[tf].fresh&&vol[tf]>0);
 const levelCache=new Map();
 function assess(o){
  const tf=o.tf,d=o.d,v=o.v,rows=tails[tf],x=rows.at(-1),st=ctx[tf].st;
  const context=assessContext(o,bias,st.bias,contextReady);
  const riskFloor=Math.max(v*.80,.50),riskCeiling=v*3.2;
  const recentSwing=(d===1?st.low:st.high)?.price;
  const swingUsable=Number.isFinite(recentSwing)&&(p-recentSwing)*d>0&&(p-recentSwing)*d<=v*2.6;
  const refs=[o.ref,opp(rows.slice(-2),d),...(swingUsable?[recentSwing]:[])];
  const ref=d===1?Math.min(...refs):Math.max(...refs);
  const stop=(d===1?Math.floor(Math.min(ref-Math.max(.10,v*.10),p-riskFloor)*100):Math.ceil(Math.max(ref+Math.max(.10,v*.10),p+riskFloor)*100))/100;
  const risk=(p-stop)*d,maxDrift=Math.min(v*.40,risk*.32),valid=Number.isFinite(risk)&&risk>=riskFloor-1e-8&&risk<=riskCeiling;
  const extension=(p-o.level)*d;
  const fresh=freshTrigger(o,one,now,p,stop,maxDrift,closeFresh);
  const stretch=valid&&extension<=Math.min(v*1.7,risk)&&extension>=0;
  const normal=x.high-x.low<=v*4;
  if(!levelCache.has(d))levelCache.set(d,classifyLevels(levels(tails,day,p,d),p,d,vol['15m']));
  const mapped=levelCache.get(d);
  const room=roomToTP1(mapped,p,d,risk,v);
  // Keep a compact nearest-level view, including nearest major barrier.
  const nearby=mapped.filter((l,i,a)=>!a.slice(0,i).some(k=>Math.abs(k.price-l.price)<=.02&&k.major>=l.major)).slice(0,8);
  const major=mapped.find(l=>l.major);
  if(major&&!nearby.includes(major))nearby.push(major);
  const enoughTime=expiry(now,tf)>=(Math.floor(now/M)+2)*M;
  const checks=[check('Closed '+tf+' setup',o.confirmed,25),check('Compatible trend / local structure',context.ok,20),check('Fresh held trigger / no chase',fresh,15),check('Structure and ATR stop',valid,10),check('Room to TP1 before major structure',room,10),check('Active market window / time to enter',open&&enoughTime,5),check('Normal candle size',normal,5),check('Entry not stretched',stretch,10)];
  const score=checks.reduce((s,k)=>s+(k.ok?k.weight:0),0),ready=checks.every(k=>k.ok);
  const targetMap=valid?marketTargets(p,d,risk,v,rows,nearby):null;
  const plan=ready?{id:'v15:'+tf+':'+o.name+':'+o.anchor+':'+o.side,side:o.side,strategy:tf+' '+o.name,tf,entry:p,stop,...targetMap,stopSource:'Confirmed setup zone / recent swing + ATR buffer',level:o.level,confirmationAt:o.at,setupAt:o.at,timing:tf+' closed confirmation',context:context.label,session:sess,preferredSession:sessionInfo.preferred,majorRoom:major?round((major.price-p)*d/risk):null,roomBuffer:Math.max(.02,v*.04),minRisk:riskFloor,maxRisk:riskCeiling,maxDrift,structureLevels:nearby,roomToTarget:nearby.length?round((nearby[0].price-p)*d/risk):null,expiresAt:expiry(now,tf)}:null;
  opportunities.push({name:tf+' '+o.name,tf,side:o.side,score,checks,plan,setup:o,developing:true,rank:score+(context.label==='Aligned'?5:0)+(o.extra??0)+(st.bias===(d===1?'UP STRUCTURE':'DOWN STRUCTURE')?5:0),reason:ready?'Closed '+tf+' confirmation; '+context.label+'; demo research only':checks.filter(k=>!k.ok).map(k=>k.name).join('; ')});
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
 const watchable=opportunities.filter(o=>o.checks[1]?.ok&&o.checks[5]?.ok&&o.checks[6]?.ok&&now-o.setup.at<=TRIGGER_AGE[o.tf]&&Math.abs(p-o.setup.level)<=o.setup.v*.5&&o.score>=50);
 const developing=new Set(watchable.map(o=>o.side)).size===1?watchable[0]:null;
 const watch=!plan&&!conflict&&closeFresh&&contextReady&&open&&developing?{id:'v15-watch:'+developing.tf+':'+developing.setup.name+':'+developing.setup.anchor+':'+developing.side,side:developing.side,strategy:developing.name,level:developing.setup.level,at:developing.setup.at,reason:developing.reason+' — not an entry'}:null;
 const perTf={};for(const tf of FRAMES){
  const os=opportunities.filter(o=>o.tf===tf),ready=os.filter(o=>o.plan),b=os[0];
  const status=!contextReady||!closeFresh?'DATA HOLD':!open?'SESSION CLOSED':conflict?'CONFLICT':plan?.tf===tf?'QUALIFIED '+plan.side:ready.length?'ALIGNED '+ready[0].side+' (not separate entry)':watch?.strategy===b?.name&&watch?'WATCH '+watch.side:'WAIT';
  perTf[tf]={...market[tf],status,setup:b?.name??'No confirmed pattern',reason:b?.reason??'Watching next closed candle',score:b?.score??0,level:b?.setup?.level??null};
 }
 const best=opportunities[0]??{name:'No confirmed pattern',side:'WAIT',score:0,checks:[],reason:'Waiting for a closed pattern'};
 const blockers=Object.entries(opportunities.flatMap(o=>o.checks.filter(k=>!k.ok).map(k=>k.name)).reduce((a,k)=>(a[k]=(a[k]??0)+1,a),{})).sort((a,b)=>b[1]-a[1]);
 const range=tails['15m'].slice(-12),r=range.length?range:one;
 return {at,price:p,atr5:vol['15m'],atr15:vol['15m'],atr1h:vol['1h'],atr4h:vol['4h'],bias,marketDirection:bias['1h'],market,perTf,previousDay:day,signal:plan?.side??'WAIT',candidate:plan?.side??watch?.side??'WAIT',plan,watch,score:best.score,checks:best.checks,opportunities:opportunities.length?opportunities:[best],observed:one,range:{high:hi(r),low:lo(r)},diagnostics:{evaluated:opportunities.length,qualified:passing.length,blockers},session:sess,preferredSession:sessionInfo.preferred,regime:bias['1h']&&bias['1h']===bias['4h']?(bias['1h']===1?'BULL TREND':'BEAR TREND'):'MIXED / TRANSITION',mode:MODE,reason:!open?'Market closed / rollover hold — '+sess:!closeFresh?'Data hold — price reference stale':!contextReady?'Data hold — waiting for current M15, H1 and H4 history':conflict?'Opposing qualified strategies — WAIT':plan?plan.strategy+' · '+plan.context+' · technical demo candidate':watch?watch.strategy+' · '+watch.reason:opportunities.length?'WAIT — '+best.name+': '+best.reason:'WAIT — no closed setup'};
}
