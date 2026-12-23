import {TF,closed,closeTime,atr,ema,trend,session,priceActionLevels,analyse} from './engine.mjs?v=90';
import {structure,contiguousTail,sessionLevels} from './structure.mjs?v=90';
import {activeZones} from './zones-v9.mjs?v=90';
import {weeklyOpen} from './quality.mjs?v=90';
const dt=x=>Date.parse(x.time), hi=a=>Math.max(...a.map(x=>x.high)),lo=a=>Math.min(...a.map(x=>x.low)),round=x=>+x.toFixed(2),edge=(a,d)=>d===1?hi(a):lo(a),op=(a,d)=>d===1?lo(a):hi(a);
const side=d=>d===1?'BUY':'SELL',check=(name,ok,weight)=>({name,ok:!!ok,weight});
function direction(a){if(a.length<24)return 0;const f=ema(a,9),s=ema(a,21),p=a.at(-1).close;return p>f&&f>s?1:p<f&&f<s?-1:0;}
export function tradingWindow(now){return weeklyOpen(now)&&session(now)!=='Outside preferred window';}
export function detect(rows,tf,validatedHistory=false){
 const a=(validatedHistory?rows:contiguousTail(rows,tf)).slice(-180),out=[];if(a.length<24)return out;
 const n=a.length-1,x=a[n],prev=a[n-1],hist=a.slice(0,-1),v=atr(hist,14);if(!(v>0))return out;
 const st=structure(hist),zones=activeZones(hist,tf),recent=a.slice(-9,-1),range=x.high-x.low;
 for(const d of [1,-1]){
  const body=(x.close-x.open)*d,finish=(edge([x],d)-x.close)*d,level=edge(recent,d),floor=op(recent,d),wick=op([x],d),momentum=body>=v*.40&&finish<=range*.40,local=direction(hist);
  const add=(name,anchor,level,ref,confirmed,extra=0)=>out.push({name,tf,d,side:side(d),anchor,level,ref,confirmed,extra,at:closeTime(x,tf),close:x.close,v});
  // New break: real closed break, not merely EMA direction.
  if((x.close-level)*d>v*.04&&momentum)add('Momentum breakout',x.time,level,wick,true);
  else if((level-x.close)*d>=0&&(level-x.close)*d<=v*.35&&body>v*.15&&local===d)add('Breakout approaching',new Date(Math.floor(closeTime(x,tf)/(TF[tf]*60000*5))*TF[tf]*60000*5).toISOString(),level,wick,false);
  // Swing sweep/reclaim, including AMD-style local range liquidity.
  const pivot=d===1?st.low:st.high;
  for(const [label,l] of [['Liquidity sweep / reclaim',floor],['Confirmed swing sweep',pivot?.price]]){
   if(Number.isFinite(l)&&(l-wick)*d>v*.06&&(x.close-l)*d>v*.08&&finish<=range*.55)add(label,x.time,l,wick,true,8);
  }
  // Confirmed BOS retest: find last already-confirmed swing break, and hold its level.
  const breaks=st.events.filter(e=>e.kind!=='SWEEP'&&e.dir===d&&e.index>=hist.length-12);
  for(const b of breaks.slice(-2)){
   if(hist.slice(b.index+1).some(z=>(z.close-b.price)*d<-v*.12))continue;
   if((wick-b.price)*d<=v*.20&&(wick-b.price)*d>=-v*.55&&(x.close-b.price)*d>=v*.06&&body>v*.10)add(b.kind==='CHoCH?'?'CHoCH / retest':'BOS / retest',b.time,b.price,wick,true,8);
   else if(Math.abs(x.close-b.price)<=v*.65)add('BOS retest watch',b.time,b.price,wick,false,4);
  }
  // Order blocks and FVGs are mapped independently of candidate generation.
  for(const z of zones.filter(z=>z.side===(d===1?'BULL':'BEAR')).slice(-15)){
   const l=d===1?z.high:z.low,far=d===1?z.low:z.high,touch=x.low<=z.high&&x.high>=z.low;
   if(z.high-z.low<v*.10||Math.abs(x.close-l)>v*1.5)continue;
   if(touch&&(x.close-l)*d>=v*.04&&body>=v*.12&&(wick-far)*d>=-v*.35)add(z.kind+' reclaim',z.id,l,d===1?Math.min(wick,far):Math.max(wick,far),true,8);
   else if((x.close-far)*d>=0&&Math.abs(x.close-l)<=v*.55)add(z.kind+' approach',z.id,l,far,false,3);
  }
  // AMD: compact prior range -> sweep -> displacement/reclaim. Distinct closed bars.
  for(let i=Math.max(12,n-7);i<n;i++){
   const sweep=a[i],box=a.slice(i-12,i),l=op(box,d),ext=op([sweep],d);
   if(hi(box)-lo(box)>v*7||(l-ext)*d<v*.05||(sweep.close-l)*d<v*.02)continue;
   const trigger=edge(a.slice(Math.max(i-4,0),i+1),d);
   if(a.slice(i+1,n).some(z=>(op([z],d)-ext)*d<=0))continue;
   if((x.close-trigger)*d>v*.06&&momentum)add('AMD sweep / displacement',sweep.time,trigger,ext,true,10);
   else if(Math.abs(x.close-trigger)<=v*.65)add('AMD sweep watch',sweep.time,trigger,ext,false,4);
  }
  const e=ema(hist,20);
  if(local===d&&(wick-e)*d<=v*.18&&(wick-e)*d>=-v*.55&&(x.close-e)*d>v*.07&&body>=v*.2)add('Trend pullback',x.time,e,wick,true);
  if((prev.close-prev.open)*d<0&&body>=v*.45&&(x.close-edge([prev],d))*d>v*.02&&local===d)add('Pullback engulf / break',x.time,edge([prev],d),wick,true);
 }
 return out;
}
// Score is an evidence checklist, not a probability. Every plan still needs
// a confirmed pattern, current price, context, structure stop and session.
export function analyseV9(raw,now=Date.now()){
 const c=closed(Object.fromEntries(Object.keys(TF).map(k=>[k,raw[k]??[]])),now),one=c['1m'],latest=one.at(-1);
 if(!latest||now-closeTime(latest,'1m')>150000||contiguousTail(one,'1m').length<24)throw Error('Current continuous 1m data unavailable');
 const p=latest.close,at=closeTime(latest,'1m'),bias={},market={},ctx={};
 for(const tf of Object.keys(TF)){
  const a=c[tf],last=a.at(-1),fresh=!!last&&now-closeTime(last,tf)<=(TF[tf]*60000+150000),tail=contiguousTail(a,tf);
  bias[tf]=fresh?direction(tail):0;
  const st=structure(tail.slice(-150));ctx[tf]={fresh:fresh&&tail.length>=24,st};
  market[tf]={bias:bias[tf],structure:st.bias,high:st.high?.label??'—',low:st.low?.label??'—',lastEvent:st.events.at(-1)?.kind??'—',close:last?.close??null,at:last?closeTime(last,tf):null,available:ctx[tf].fresh};
 }
 const v1=atr(one),m=c['5m'],a=c['15m'],v5=m.length>=14?atr(m):v1*Math.sqrt(5),v15=a.length>=14?atr(a):v5*Math.sqrt(3);
 if(!(v1>0&&v5>0&&v15>0))throw Error('Invalid volatility');
 const sess=session(now),open=tradingWindow(now),opportunities=[];
 for(const tf of ['1m','5m','15m']){
  if(!ctx[tf].fresh)continue;
  for(const o of detect(c[tf],tf)){
   const d=o.d,v=o.v,context= tf==='1m'?ctx['5m'].fresh&&bias['5m']!==-d&&(bias['5m']===d||bias['15m']===d):tf==='5m'?ctx['15m'].fresh&&bias['15m']!==-d&&(bias['15m']===d||bias['5m']===d):ctx['1h'].fresh&&bias['1h']!==-d&&(bias['1h']===d||bias['15m']===d);
   const counter=/sweep|CHoCH/i.test(o.name);const structureAgree=ctx[tf].st.bias===(d===1?'UP STRUCTURE':'DOWN STRUCTURE');
   const reversalContext=counter&&bias[tf]===d&&(tf==='1m'?ctx['5m'].fresh&&bias['5m']!==-d:tf==='5m'?ctx['15m'].fresh&&bias['15m']!==-d:ctx['1h'].fresh&&bias['1h']!==-d);
   const stop=d===1?Math.floor((o.ref-Math.max(.1,v*.15))*100)/100:Math.ceil((o.ref+Math.max(.1,v*.15))*100)/100,risk=(p-stop)*d;
   const since=one.filter(z=>dt(z)>=o.at),held=!since.some(z=>(z.close-o.level)*d<-v*.10||(op([z],d)-stop)*d<=0);
   const fresh=now-o.at<=TF[tf]*60000+150000&&Math.abs(p-o.close)<=v*.40&&(p-o.level)*d>=0&&held;
   // Use a common minimum risk bound for the existing quote check and paper ledger.
   const minRisk=Math.max(.30,v*.50),maxRisk=Math.min(v15*3,v*3),maxDrift=v*.30;
   const validStop=risk>=minRisk&&risk<=maxRisk;
   const abnormal=(c[tf].at(-1).high-c[tf].at(-1).low)>v*4;
   const checks=[check('Closed pattern confirmation',o.confirmed,35),check('Compatible higher-timeframe context',context||reversalContext,25),check('Fresh entry; level still holds',fresh,15),check('Structural stop within volatility bounds',validStop,15),check('London / NY session; no exceptional candle',open&&!abnormal,10)];
   const score=checks.reduce((s,k)=>s+(k.ok?k.weight:0),0),ready=checks.every(k=>k.ok);
   const plan=ready?{id:'v9:'+tf+':'+o.name+':'+o.anchor+':'+o.side,side:o.side,strategy:tf+' '+o.name,tf,entry:p,stop,targets:[1,2,3].map(r=>round(p+d*risk*r)),level:o.level,confirmationAt:o.at,minRisk,maxRisk,maxDrift}:null;
   opportunities.push({name:tf+' '+o.name,tf,side:o.side,score,checks,plan,setup:o,developing:true,rank:score+o.extra+(structureAgree?4:0)+(bias['1h']===d?3:0),reason:ready?'All technical checks passed; demo only':checks.filter(k=>!k.ok).map(k=>k.name).join('; ')});
  }
 }
 // Preserve prior AMD/ICT/SMC, OTE, range and session strategy library as a
 // supplementary 5m engine. Optional HTF history never vetoes independent V9 engines.
 try{
  const legacy=analyse(c,now,'Responsive');
  for(const o of legacy.opportunities.filter(o=>o.plan&&open)){
   const p=o.plan,tf='5m',id='v9-legacy:'+p.id;
   opportunities.push({...o,name:'5m '+o.name,tf,rank:o.score+2,plan:{...p,id,tf,strategy:'5m '+p.strategy,minRisk:v5*.5,maxRisk:v15*3,maxDrift:v5*.25},setup:{...(o.setup??{}),name:o.name,anchor:p.id,level:p.level,at:p.confirmationAt,confirmed:true}});
  }
 }catch{/* supplementary data or history unavailable; V9 remains independent */}
 opportunities.sort((a,b)=>Number(!!b.plan)-Number(!!a.plan)||b.rank-a.rank);
 const passing=opportunities.filter(o=>o.plan),conflict=new Set(passing.map(o=>o.side)).size>1,plan=conflict?null:passing[0]?.plan??null;
 if(plan)plan.structureLevels=priceActionLevels(c,plan);
 const perTf={};for(const tf of ['1m','5m','15m']){
  const os=opportunities.filter(o=>o.tf===tf),ready=os.filter(o=>o.plan);
  const opposite=new Set(ready.map(o=>o.side)).size>1,b=os[0];
  perTf[tf]={...market[tf],status:!ctx[tf].fresh?'DATA HOLD':!open?'SESSION CLOSED':opposite?'CONFLICT':ready.length?'QUALIFIED '+ready[0].side:b?b.side+' WATCH':'WAIT',setup:b?.name??'No qualifying setup',reason:b?.reason??'No closed setup or nearby zone',score:b?.score??0,level:b?.setup?.level??null};
 }
 const best=opportunities[0]??{name:'No qualifying pattern',side:'WAIT',score:0,checks:[],reason:'No closed breakout, sweep, retest or zone approach'};
 const candidate=opportunities.find(o=>o.developing&&(o.setup.confirmed||o.score>=25));
 const watch=!plan&&!conflict&&open&&candidate?{id:'v9-watch:'+candidate.tf+':'+candidate.setup.name+':'+candidate.setup.anchor+':'+candidate.side,side:candidate.side,strategy:candidate.name,level:candidate.setup.level,at:candidate.setup.at,reason:candidate.reason+' — not an entry'}:null;
 const rangeRows=a.slice(-12).length?a.slice(-12):one.slice(-60);
 return {at,price:p,atr5:v5,atr15:v15,bias,marketDirection:bias['5m'],market,perTf,signal:plan?.side??'WAIT',candidate:plan?.side??watch?.side??'WAIT',plan,watch,score:best.score,checks:best.checks,opportunities:opportunities.length?opportunities:[best],observed:one,range:{high:hi(rangeRows),low:lo(rangeRows)},session:sess,regime:bias['5m']&&bias['5m']===bias['15m']?(bias['5m']===1?'BULL TREND':'BEAR TREND'):'MIXED / TRANSITION',mode:'Multi-timeframe V9',reason:!open?'Outside preferred signal window':conflict?'Opposing qualified strategies — WAIT':plan?plan.strategy+' · technical demo candidate':watch?watch.strategy+' · '+watch.reason:'No qualifying setup; watching closed candles'};
}
