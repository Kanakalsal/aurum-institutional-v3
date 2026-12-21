// Same V10 strategy library, with independent timing/extension evidence gates.
// These are research parameters, not statistical estimates of accuracy.
import {analyseV10} from './engine-v10.mjs?v=100';
export {tradingWindow,RATIOS} from './engine-v10.mjs?v=100';
export const MODE='Structure & timing V11';
export const MINUTE_FRESH_MS=90000;
export function timingEvidence(plan,at,now,atr5){
 const d=plan.side==='BUY'?1:-1,risk=(plan.entry-plan.stop)*d;
 const age=now-at,confirmationAge=now-plan.confirmationAt;
 const extension=(plan.entry-plan.level)*d;
 const maxAge=plan.tf==='1m'?90000:150000;
 const maxExtension=Math.min(1.5*atr5,.70*risk);
 return {
  timely:Number.isFinite(age)&&age>=0&&age<=MINUTE_FRESH_MS&&Number.isFinite(confirmationAge)&&confirmationAge>=0&&confirmationAge<=maxAge,
  notExtended:Number.isFinite(extension)&&Number.isFinite(maxExtension)&&extension>=0&&maxExtension>0&&extension<=maxExtension,
  age,confirmationAge,extension,maxExtension
 };
}
const check=(name,ok,weight)=>({name,ok:!!ok,weight});
export function analyseV11(raw,now=Date.now()){
 const original=analyseV10(raw,now),s={...original,mode:MODE,plan:null,watch:null,signal:'WAIT',candidate:'WAIT'};
 const baseConflict=/Opposing qualified/.test(original.reason);
 const context=original.market?.['5m']?.available&&original.market?.['15m']?.available;
 const fresh=now-original.at>=0&&now-original.at<=MINUTE_FRESH_MS;
 const opportunities=original.opportunities.map(o=>{
  if(!o.setup)return o;
  const e=o.plan?timingEvidence(o.plan,original.at,now,original.atr5):null;
  // Existing rules retain 80% of evidence, plus explicit timing and extension checks.
  const checks=[...o.checks.map(x=>({...x,weight:x.weight*.8})),
    check('Fresh M1 close / recent confirmation',e?e.timely:fresh&&now-o.setup.at>=0&&now-o.setup.at<=(o.tf==='1m'?90000:150000),10),
    check('Entry not stretched from trigger',e?e.notExtended:Math.abs(original.price-o.setup.level)<=original.atr5*1.5,10)];
  const plan=e&&e.timely&&e.notExtended?{...o.plan,id:o.plan.id.replace('v10:','v11:'),timing:e}:null;
  const score=checks.reduce((a,b)=>a+(b.ok?b.weight:0),0);
  return {...o,checks,score,rank:score+(o.setup.extra??0)+(o.tf==='5m'?6:0)+(original.bias['15m']===o.setup.d?5:0),
    plan,reason:plan?'Confirmed pattern, recent close and bounded distance from trigger; demo only':checks.filter(k=>!k.ok).map(k=>k.name).join('; ')||o.reason};
 });
 opportunities.sort((a,b)=>Number(!!b.plan)-Number(!!a.plan)||(b.rank??0)-(a.rank??0));
 const passing=opportunities.filter(o=>o.plan),conflict=baseConflict||new Set(passing.map(o=>o.side)).size>1;
 const plan=!conflict?passing[0]?.plan??null:null;
 // A watch is a *developing* version of an existing strategy: no new entry
 // merely because price is moving, and no watch if both directions compete.
 const watchable=opportunities.filter(o=>o.setup&&!o.setup.confirmed&&o.checks[1]?.ok&&o.checks[5]?.ok&&o.checks[6]?.ok&&
  Math.abs(original.price-o.setup.level)<=original.atr5*.65);
 const watchConflict=new Set(watchable.map(o=>o.side)).size>1;
 const w=!plan&&!conflict&&!watchConflict&&context&&fresh&&original.session!=='Outside preferred window'?watchable[0]:null;
 const watch=w?{id:'v11-watch:'+w.tf+':'+w.setup.name+':'+w.setup.anchor+':'+w.side,side:w.side,strategy:w.name,level:w.setup.level,at:w.setup.at,reason:'Approaching setup — wait for a closed confirmation; not an entry'}:null;
 const best=opportunities[0]??{score:0,checks:[]};
 const perTf={...original.perTf};
 for(const tf of ['1m','5m']){
  const os=opportunities.filter(o=>o.tf===tf),q=os.find(o=>o.plan),b=os[0];
  if(!b||!perTf[tf]?.available||original.session==='Outside preferred window')continue;
  perTf[tf]={...perTf[tf],status:conflict?'CONFLICT':!fresh?'DATA HOLD':q?'QUALIFIED '+q.side:watch?.strategy===b.name?watch.side+' WATCH':'WAIT',reason:b.reason,setup:b.name,score:b.score};
 }
 return {...s,opportunities,perTf,plan,watch,signal:plan?.side??'WAIT',candidate:plan?.side??watch?.side??'WAIT',
  score:best.score,checks:best.checks,
  reason:conflict?'Opposing qualified strategies — WAIT':!fresh?'Data hold — latest M1 close exceeds 90 seconds; no new entry':
   plan?plan.strategy+' · technical demo candidate':watch?watch.strategy+' · '+watch.reason:original.plan?'WAIT — confirmation too old or entry too stretched; do not chase':original.watch?'WAIT — developing pattern is outside the early-watch bounds or conflicts':original.reason};
}
