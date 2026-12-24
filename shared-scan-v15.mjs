// Durable scan lease, shared candidate deduplication, bounded retry and forward paper ledger.
import {weeklyOpen} from './public/quality.mjs';
import {displayStatus} from './public/engine.mjs';
import {analyseV15,tradingWindow,MODE} from './public/engine-v15.mjs';
import {reconcileV13} from './public/feed-v13.mjs';
import {isExpired,CANDIDATE_TTL_MS} from './public/scan-clock-v12.mjs';
import {pushFailure} from './push-core.mjs';
import {openPaper,updatePaper,paperStats} from './paper.mjs';
export const KEY='scan-state-v14', PAUSE_KEY='scan-pause-v8', LEASE=45000;
export const bucket=t=>Math.floor(t/60000);
export const eligible=tradingWindow;
const opts=x=>x?{onlyIfMatch:x.etag}:{onlyIfNew:true}, meta=s=>s.getWithMetadata(KEY,{type:'json'}),trim=(a,n)=>a.slice(-n);
const retryAt=slot=>slot*60000+35000;
const utcDay=t=>new Date(t).toISOString().slice(0,10);
export const SAME_SIDE_COOLDOWN_MS=15*60000;
// A technical research candidate is not permission to add a real position.
// Record distinct opportunities independently, capped at one per scan and
// one per side every fifteen minutes. Never force a candidate.
export function repeatedCandidate(candidates,p,now){
 return candidates.some(x=>String(x.id).replace(/^v1[45]:/,'v:')===String(p.id).replace(/^v1[45]:/,'v:')||(x.side===p.side&&x.tf===p.tf&&now-x.at<SAME_SIDE_COOLDOWN_MS));
}
const retryAllowed=(state,now)=>process.env.SNOWRAIN_FAST_RETRY!=='0'&&state.attempt===1&&now<retryAt(state.slot)+15000&&
 (state.retryDay===utcDay(now)?state.retriesToday:0)<24;
const response=(state,now,pause=0)=>{
 const paused=pause>now;
 const decision=paused&&state.decision?{...state.decision,signal:'WAIT',plan:null,watch:null,candidate:'WAIT',reason:'PAUSED — manual news / safety hold'}:state.decision??null;
 return {version:15,revision:'15.0',mode:MODE,at:state.finishedAt??state.startedAt,stage:state.stage,background:state.background??false,
 status:paused?'PAUSED — manual news / safety hold':state.status,decision,snapshot:state.snapshotReady?state.snapshot??null:null,audit:state.audit??null,problems:state.problems??[],warnings:state.warnings??[],
 events:state.events??[],candidates:state.candidates??[],watches:state.watches??[],paper:state.paper??[],paperStats:paperStats(state.paper??[]),adaptivePaperStats:paperStats((state.paper??[]).filter(p=>p.mode==='Adaptive')),priceActionPaperStats:paperStats((state.paper??[]).filter(p=>p.mode==='Price Action')),responsivePaperStats:paperStats((state.paper??[]).filter(p=>p.mode==='Responsive')),pauseUntil:pause||0,
 stats:state.stats??{attempts:0,requests:0,full:0,incremental:0,retries:0},retriesToday:state.retryDay===utcDay(now)?state.retriesToday:0,attempt:state.attempt??1,
 nextAt:state.backoffUntil>now?state.backoffUntil:state.retryable&&state.attempt===1?retryAt(state.slot):(state.slot+1)*60000,expired:!!decision&&isExpired(decision.at,now)};
};
export async function runShared(s,{snapshot,getSubscription,send,clock=Date.now,evaluate=analyseV15,auditFeed=reconcileV13,getPause=async()=>0,trigger="app"}){
 const start=clock(),slot=bucket(start);let base,claim;
 const respond=async state=>response(state,clock(),await getPause());
 for(let i=0;i<4;i++){
  base=await meta(s);const old=base?.data;
  if(old?.backoffUntil>start)return respond(old);
  if(old?.slot===slot&&old.stage==='claimed')return respond(old);
  if(old?.engineVersion===15&&old?.slot===slot&&old.stage==='done'&&!(old.retryable&&old.attempt===1&&start>=retryAt(slot)))return respond(old);
  if(old?.stage==='running'&&old.leaseUntil>start)return respond({...old,decision:null,snapshotReady:false,audit:null,status:'Scan already in progress — refresh shortly'});
  // A failed lease may retry once in the same slot, never more than two attempts.
  if(old?.slot===slot&&old.stage==='running'&&old.attempt>=2)return respond({...old,stage:'done',snapshotReady:false,status:'SCAN ERROR — interrupted second attempt; wait for next window'});
  const attempt=old?.engineVersion===15&&old?.slot===slot?(old.attempt??0)+1:1;
  const state={engineVersion:15,slot,stage:'running',attempt,startedAt:start,leaseUntil:start+LEASE,background:old?.background??false,lock:old?.lock??null,
   snapshot:old?.snapshot??null,snapshotReady:false,events:old?.events??[],candidates:old?.candidates??[],watches:old?.watches??[],paper:old?.paper??[],
   retryDay:utcDay(start),retriesToday:old?.retryDay===utcDay(start)?old.retriesToday??0:0,
   stats:{...(old?.stats??{attempts:0,requests:0,full:0,incremental:0,retries:0})},status:'Checking market feed'};
  const w=await s.setJSON(KEY,state,opts(base));
  if(w.modified){claim={data:state,etag:w.etag};break;}
 }
 if(!claim)throw Error('Shared scan busy; retry shortly');
 let state=claim.data,sub=null,delivery=null;
 state.stats.attempts++;if(state.attempt>1){state.stats.retries++;state.retriesToday++;}
 try{
  sub=await getSubscription();state.background=!!sub;
  if(!tradingWindow(start)){state.status='SESSION CLOSED — weekly closure or daily rollover; no provider request';state.decision=null;state.snapshotReady=false;state.retryable=false;}else{
  const snap=await snapshot(state.snapshot), now=clock(),q=auditFeed(snap.candles,now);
  state.stats.requests+=snap.requests??0;if(snap.mode==='M1 + HTF SEED')state.stats.full++;else if(snap.mode==='M1 INCREMENTAL')state.stats.incremental++;
  state.snapshot={...snap,candles:q.candles,needsFull:!!snap.needsFull||Object.values(q.audit).some(a=>a.recentMismatch>0)};
  state.snapshotReady=true;state.audit=q.audit;state.problems=q.problems;state.warnings=[...(snap.warnings??[]),...(q.warnings??[])];
  // Track only real closed minute bars; do not settle outcomes on conflicting data.
  if(!q.problems.length&&Array.isArray(q.candles['1m']))state.paper=updatePaper(state.paper,q.candles['1m'],now);
  if(q.problems.length){
   state.status='DATA HOLD — '+q.problems.join('; ');
   state.retryable=retryAllowed(state,now)&&q.problems.every(x=>/stale/.test(x))&&q.audit?.['1m']?.missing<=2;
  }else if(await getPause()>now){
   state.status='PAUSED — manual news / safety hold';
  }else{
   const result=evaluate(q.candles,now,MODE);
   let decision=result;
   let p=result.plan;
   if(p&&repeatedCandidate(state.candidates,p,now)){
    const alternative=result.opportunities.find(o=>o.plan&&!repeatedCandidate(state.candidates,o.plan,now));
    if(alternative){p=alternative.plan;decision={...result,plan:p,signal:p.side,candidate:p.side,reason:p.strategy+' · separate timeframe demo candidate'};decision.perTf=Object.fromEntries(Object.entries(result.perTf).map(([tf,b])=>[tf,{...b,status:tf===p.tf?'QUALIFIED '+p.side:b.status.startsWith('QUALIFIED')?'ALREADY RECORDED':b.status}]));}
   }
   const duplicate=p&&repeatedCandidate(state.candidates,p,now);
   if(duplicate){
    decision={...result,signal:'WAIT',plan:null,watch:null,candidate:'WAIT',reason:'WAIT — this setup was already recorded or is within its 15-minute same-side cooldown'};
   }
   state.lock=null;
   const {observed,...compact}=decision;state.decision=compact;
   state.status=displayStatus(compact)+' · '+compact.reason;
   if(retryAllowed(state,now)&&!compact.plan&&q.audit?.['1m']?.missing===1)state.retryable=true;
   if(compact.plan&&!isExpired(compact.at,now)){
    const p=compact.plan;delivery={id:p.id,kind:'candidate',mode:compact.mode??MODE,at:now,side:p.side,tf:p.tf,strategy:p.strategy,entry:p.entry,stop:p.stop,targets:p.targets,ratios:p.ratios,targetSources:p.targetSources,structureLevels:p.structureLevels??[],context:p.context,session:p.session,preferredSession:p.preferredSession,roomToTarget:p.roomToTarget,majorRoom:p.majorRoom,expiresAt:p.expiresAt,delivery:sub?'claimed':'foreground only'};
    state.candidates=trim([...state.candidates,delivery],1000);
    state.paper=trim([...state.paper,{...openPaper(p,compact,now),mode:compact.mode??MODE,session:p.session,preferredSession:p.preferredSession}],1000);
   }else if(!state.retryable&&compact.watch&&!isExpired(compact.at,now)&&!state.watches.some(w=>String(w.id).replace(/^v1[45]-watch:/,'v-watch:')===String(compact.watch.id).replace(/^v1[45]-watch:/,'v-watch:')||(w.side===compact.watch.side&&w.strategy===compact.watch.strategy&&now-w.at<10*60000))){
    const w=compact.watch;
    delivery={id:w.id,kind:'watch',mode:compact.mode??MODE,at:now,side:w.side,strategy:w.strategy,level:w.level,reason:w.reason,delivery:sub?'claimed':'foreground only'};
    state.watches=trim([...state.watches,delivery],1000);
   }
  }
  }
 }catch(e){
  const message=e instanceof Error?e.message:'Unknown failure';
  state.status='SCAN ERROR — '+message;state.decision=null;state.snapshotReady=false;
  if(/credit|rate limit|quota|authentication|permission|plan restriction|API key/i.test(message)){state.backoffUntil=clock()+15*60000;state.status+=' · retry paused 15 minutes';}
  state.retryable=retryAllowed(state,clock())&&/network connection failed|request timed out|provider server error/i.test(message)&&!/credit|authentication|permission|plan restriction/i.test(message);
 }
 state.finishedAt=clock();state.events=trim([...state.events,{at:state.finishedAt,status:state.status,score:state.decision?.score??null,mode:state.decision?.mode??MODE,topSetup:state.decision?.opportunities?.[0]?.name??null,topSide:state.decision?.opportunities?.[0]?.side??null,session:state.decision?.session??null,diagnostics:state.decision?.diagnostics??null,source:trigger==='scheduled'?'scheduled':'app',attempt:state.attempt,fetch:state.snapshotReady?state.snapshot.mode:null,requests:state.snapshotReady?state.snapshot.requests:null}],900);
 state.stage=delivery&&sub?'claimed':'done';
 const committed=await s.setJSON(KEY,state,{onlyIfMatch:claim.etag});
 if(!committed.modified)throw Error('Scan lease superseded; no alert sent');
 if(state.stage==='claimed'){
  let message='not sent — subscription changed';
  try{
   const active=await getSubscription();
   if(await getPause()>clock())message='not sent — manual safety hold';
   else if(active&&active.endpoint===sub.endpoint&&!isExpired(state.decision.at,clock())){
    const watch=delivery.kind==='watch';
    await send(active,{title:'SNOWRAIN · '+delivery.side+(watch?' WATCH — not an entry':' demo candidate'),body:watch?delivery.strategy+' · check for confirmation in app; no entry plan':'Demo · '+delivery.strategy+' · Entry '+delivery.entry.toFixed(2)+' · SL '+delivery.stop.toFixed(2)+' · TP1 / TP2 / TP3: '+delivery.targets.map(t=>t.toFixed(2)).join(' / ')+' · verify in app',tag:delivery.id,kind:delivery.kind,ttl:Math.max(1,Math.floor((state.decision.at+CANDIDATE_TTL_MS-clock())/1000))});message='push service accepted';
   }else if(active&&active.endpoint===sub.endpoint)message='not sent — expired';
  }catch(e){message='push failed — '+pushFailure(e).message;}
  const list=delivery.kind==='watch'?'watches':'candidates';state[list]=state[list].map(c=>c.id===delivery.id?{...c,delivery:message}:c);state.stage='done';
  await s.setJSON(KEY,state,{onlyIfMatch:committed.etag});
 }
 return respond(state);
}
