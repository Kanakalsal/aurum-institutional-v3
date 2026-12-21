// Demo research: M15 context, M5 structure and M1 timing. Closed candles only.
import {TF,closed,closeTime,atr,ema,session,priceActionLevels,analyse} from './engine.mjs?v=90';
import {structure,contiguousTail} from './structure.mjs?v=90';
import {detect,tradingWindow} from './engine-v9.mjs?v=90';
export {tradingWindow};
export const MODE='Structure & timing V10';
export const RATIOS=[1,1.5,2];
const round=x=>+x.toFixed(2),dt=x=>Date.parse(x.time),hi=a=>Math.max(...a.map(x=>x.high)),lo=a=>Math.min(...a.map(x=>x.low));
const side=d=>d===1?'BUY':'SELL',op=(a,d)=>d===1?lo(a):hi(a);
const check=(name,ok,weight)=>({name,ok:!!ok,weight});
function direction(a){
 if(a.length<24)return 0;
 const f=ema(a,9),s=ema(a,21),p=a.at(-1).close;
 return p>f&&f>s?1:p<f&&f<s?-1:0;
}
// Stops protect the trigger AND recent M5 structure; the volatility floor is
// a research parameter, not a broker instruction. Reject an excessively wide stop.
export function structureStop(o,p,m,v5,v15){
 const d=o.d,minRisk=Math.max(.6*v5,.30*v15,.50),maxRisk=Math.min(3.2*v5,2*v15);
 const ref=d===1?Math.min(o.ref,lo(m.slice(-3))):Math.max(o.ref,hi(m.slice(-3)));
 const raw=d===1?Math.min(ref-Math.max(.10,v5*.12),p-minRisk):Math.max(ref+Math.max(.10,v5*.12),p+minRisk);
 const stop=(d===1?Math.floor(raw*100):Math.ceil(raw*100))/100,risk=(p-stop)*d;
 return {stop,risk,minRisk,maxRisk,maxDrift:Math.min(v5*.28,risk*.25),valid:Number.isFinite(risk)&&risk>=minRisk-1e-8&&risk<=maxRisk};
}
export function analyseV10(raw,now=Date.now()){
 const c=closed(Object.fromEntries(Object.keys(TF).map(k=>[k,raw[k]??[]])),now);
 const tails=Object.fromEntries(Object.keys(TF).map(tf=>[tf,contiguousTail(c[tf],tf)]));
 const one=tails['1m'],latest=one.at(-1);
 if(!latest||now-closeTime(latest,'1m')>150000||one.length<24)throw Error('Current continuous 1m data unavailable');
 const p=latest.close,at=closeTime(latest,'1m'),bias={},market={},ctx={};
 for(const tf of Object.keys(TF)){
  const a=tails[tf],last=a.at(-1),end=last?closeTime(last,tf):null;
  // Latest expected closed timeframe only, allowing the primary feed's two-minute delay.
  const fresh=!!last&&a.length>=24&&end>=Math.floor((now-150000)/(TF[tf]*60000))*TF[tf]*60000;
  const st=structure(a.slice(-150));ctx[tf]={fresh,st};
  bias[tf]=fresh?direction(a):0;
  market[tf]={bias:bias[tf],structure:st.bias,high:st.high?.label??'—',low:st.low?.label??'—',lastEvent:st.events.at(-1)?.kind??'—',close:last?.close??null,at:end,available:fresh};
 }
 const m=tails['5m'],h=tails['15m'],v1=atr(one),v5=m.length>=14?atr(m):NaN,v15=h.length>=14?atr(h):NaN;
 const contextReady=ctx['5m'].fresh&&ctx['15m'].fresh&&v5>0&&v15>0;
 const open=tradingWindow(now),sess=session(now),opportunities=[];
 function assess(o){
  const tf=o.tf,d=o.d,v=o.v;
  const higherAgree=contextReady&&bias['15m']!==-d&&bias['5m']!==-d&&(bias['5m']===d||bias['15m']===d);
  // M1 is an entry-timing tool: requires directional M5, and non-opposing M15.
  // M5 can also qualify during a neutral M5 transition with directional M15.
  const context=higherAgree&&(tf!=='1m'||bias['5m']===d);
  const bounds=contextReady?structureStop(o,p,m,v5,v15):{valid:false};
  const since=one.filter(z=>dt(z)>=o.at);
  const held=!since.some(z=>(z.close-o.level)*d<-v*.10||(op([z],d)-bounds.stop)*d<=0);
  const fresh=contextReady&&now-o.at<=TF[tf]*60000+90000&&Math.abs(p-o.close)<=Math.min(v5*.40,bounds.maxDrift*1.4)&&(p-o.level)*d>=0&&held;
  const abnormal=c[tf].at(-1).high-c[tf].at(-1).low>v*4;
  let plan=null,levels=[],room=false;
  if(contextReady&&bounds.valid){
   plan={id:'v10:'+tf+':'+o.name+':'+o.anchor+':'+o.side,side:o.side,strategy:tf+' '+o.name,tf,entry:p,stop:bounds.stop,ratios:RATIOS,targets:RATIOS.map(r=>round(p+d*bounds.risk*r)),level:o.level,confirmationAt:o.at,minRisk:bounds.minRisk,maxRisk:bounds.maxRisk,maxDrift:bounds.maxDrift};
   levels=priceActionLevels(c,plan);
   // Do not qualify an entry with confirmed M5/M15 resistance/support inside TP1.
   const blocker=levels.find(l=>(l.price-p)*d<bounds.risk&&l.tf!=='1h');
   room=!blocker;
   plan.structureLevels=levels;plan.roomToTarget=levels.length?round((levels[0].price-p)*d/bounds.risk):null;
  }
  const checks=[check('Closed setup / trigger',o.confirmed,25),check('M5 + M15 direction agree or neutral',context,25),check('Fresh entry; level holds',fresh,15),check('M5 structure / volatility stop',bounds.valid,15),check('Room to TP1 beyond nearby structure',room,10),check('Preferred session; normal candle',open&&!abnormal,10)];
  const score=checks.reduce((s,k)=>s+(k.ok?k.weight:0),0),ready=checks.every(k=>k.ok);
  opportunities.push({name:tf+' '+o.name,tf,side:o.side,score,checks,plan:ready?plan:null,setup:o,developing:true,
   rank:score+(o.extra??0)+(tf==='5m'?16:0)+(bias['15m']===d?5:0),reason:ready?'Confirmed with M5 structure + M15 context; demo only':checks.filter(k=>!k.ok).map(k=>k.name).join('; ')});
 }
 for(const tf of ['5m','1m'])if(ctx[tf].fresh)for(const o of detect(c[tf],tf))assess(o);
 // Preserve supplementary legacy strategy library, but it cannot bypass the V10 gates.
 if(contextReady)try{
  const legacy=analyse(c,now,'Responsive');
  for(const o of legacy.opportunities.filter(o=>o.plan)){
   const q=o.plan,d=q.side==='BUY'?1:-1,last=m.at(-1);
   assess({name:o.name,tf:'5m',d,side:q.side,anchor:q.id,level:q.level,ref:q.stop,confirmed:true,extra:0,at:q.confirmationAt,close:last.close,v:v5});
  }
 }catch{/* optional legacy context is not necessary */}
 opportunities.sort((a,b)=>Number(!!b.plan)-Number(!!a.plan)||b.rank-a.rank);
 const passing=opportunities.filter(o=>o.plan),conflict=new Set(passing.map(o=>o.side)).size>1,plan=conflict?null:passing[0]?.plan??null;
 const perTf={};
 for(const tf of ['1m','5m']){
  const os=opportunities.filter(o=>o.tf===tf),ready=os.filter(o=>o.plan),b=os[0];
  perTf[tf]={...market[tf],status:!ctx[tf].fresh?'DATA HOLD':!open?'SESSION CLOSED':new Set(ready.map(o=>o.side)).size>1?'CONFLICT':ready.length?'QUALIFIED '+ready[0].side:b?b.side+' WATCH':'WAIT',setup:b?.name??'No setup',reason:b?.reason??'Waiting for a closed pattern',score:b?.score??0,level:b?.setup?.level??null};
 }
 const b15=bias['15m'];perTf['15m']={...market['15m'],status:!ctx['15m'].fresh?'DATA HOLD':b15===1?'BUY BIAS':b15===-1?'SELL BIAS':'NEUTRAL',setup:'Market direction',reason:'15m confirms context; does not open an entry by itself',score:0,level:null};
 const best=opportunities[0]??{name:'No qualifying pattern',side:'WAIT',score:0,checks:[],reason:'Waiting for a closed pattern'};
 const developing=opportunities.find(o=>o.developing&&o.score>=50&&o.checks[1]?.ok);
 const watch=!plan&&!conflict&&open&&contextReady&&developing?{id:'v10-watch:'+developing.tf+':'+developing.setup.name+':'+developing.setup.anchor+':'+developing.side,side:developing.side,strategy:developing.name,level:developing.setup.level,at:developing.setup.at,reason:developing.reason+' — not an entry'}:null;
 const rows=h.length?h.slice(-12):one.slice(-60);
 return {at,price:p,atr5:v5,atr15:v15,bias,marketDirection:bias['5m'],market,perTf,signal:plan?.side??'WAIT',candidate:plan?.side??watch?.side??'WAIT',plan,watch,score:best.score,checks:best.checks,opportunities:opportunities.length?opportunities:[best],observed:one,range:{high:hi(rows),low:lo(rows)},session:sess,regime:bias['5m']&&bias['5m']===bias['15m']?(bias['5m']===1?'BULL TREND':'BEAR TREND'):'MIXED / TRANSITION',mode:MODE,reason:!open?'Outside preferred signal window':!contextReady?'Data hold — waiting for continuous M5 and M15 history':conflict?'Opposing qualified strategies — WAIT':plan?plan.strategy+' · technical demo candidate':watch?watch.strategy+' · '+watch.reason:'No qualifying setup; watching closed candles'};
}
