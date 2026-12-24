import {analyseV10,tradingWindow,MODE} from './engine-v10.mjs?v=100';
import {reconcileV9} from './feed-v9.mjs?v=90';
import {closed,closeTime,TF} from './engine.mjs?v=90';
import {openPaper,updatePaper,paperStats} from './paper-v10.mjs?v=150';
const ms=60000;
export function replayV10(raw,now,cost=.3,delay=0,engine=analyseV10,mode=MODE,independent=false,auditFeed=reconcileV9,extraFrames=[],cooldown=5,window=tradingWindow){
 if(!Number.isFinite(cost)||cost<0||!Number.isFinite(delay)||delay<0||delay>300)throw Error('Check cost and simulated delay (0–300 seconds)');
 const c=closed(raw,now),minute=c['1m'],seen=new Set(),candidates=[];
 let paper=[],eligible=0;
 const reason={outside:0,unavailable:0,hold:0,noSetup:0,skipped:0,locked:0};
 for(const bar of minute.slice(-600)){
  const at=closeTime(bar,'1m')+(independent?12000:5000);if(at>now)break;
  const available=Object.fromEntries([...Object.keys(TF),...extraFrames].map(k=>[k,(c[k]??raw[k]??[]).filter(x=>(k==='1d'?Date.parse(x.time)+86400000:closeTime(x,k))<=at-delay*1000)]));
  const q=auditFeed(available,at);
  if(q.problems.length){reason.hold++;continue;}
  // Model the same sequential forward ledger as the live scanner. Never use future candles.
  paper=updatePaper(paper,q.candles['1m'],at);
  if(!window(at)){reason.outside++;continue;}
  if(!independent&&paper.some(x=>x.status==='active'||x.status==='pending')){reason.locked++;continue;}
  let s;try{s=engine(q.candles,at);eligible++;}catch{reason.hold++;continue;}
  const used=p=>seen.has(p.id)||candidates.some(x=>x.side===p.side&&(['Day trading V13','Day trading V14','Day trading V15'].includes(mode)?x.tf===p.tf:independent||x.strategy===p.strategy)&&at-x.at<cooldown*ms);
  let p=s.plan;
  if(['Day trading V13','Day trading V14','Day trading V15'].includes(mode)&&p&&used(p))p=s.opportunities.find(o=>o.plan&&!used(o.plan))?.plan;
  if(!p||used(p)){reason.noSetup++;continue;}
  seen.add(p.id);candidates.push({...p,at});
  paper.push({...openPaper(p,s,at),createdAt:at,cost,mode});
 }
 const stats=paperStats(paper),trades=paper.filter(x=>x.status==='closed').map(x=>({...x,at:x.createdAt}));
 reason.skipped=stats.skipped;
 return {...stats,mode,delay,cost,eligible,candidates:candidates.length,unresolved:stats.unresolved+stats.active,reason,trades};
}
