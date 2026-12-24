import {analyseV15,MODE as MODE15,tradingWindow as windowV15} from './engine-v15.mjs?v=150';
import {analyseV14,MODE as MODE14} from './engine-v14.mjs?v=140';
import {analyseV13,MODE as MODE13} from './engine-v13.mjs?v=130';
import {reconcileV13} from './feed-v13.mjs?v=130';
import {analyseV12,MODE as MODE12} from './engine-v12.mjs?v=120';
import {analyseV11,MODE as MODE11} from './engine-v11.mjs?v=110';
import {replayV10} from './replay-v10.mjs?v=150';
import {analyseV9,tradingWindow} from './engine-v9.mjs?v=90';
import {reconcileV9} from './feed-v9.mjs?v=90';
// Live-paced historical research: not a forecast. No historical feed-arrival or bid/ask data;
// the delay setting is a sensitivity assumption applied to all timeframe closes.
import {analyse,closed,closeTime,TF,session} from './engine.mjs?v=90';
import {reconcile} from './feed.mjs?v=90';
const ms=60000,dt=x=>Date.parse(x.time);
export function replay(raw,now,mode,cost=.3,delay=0){
 if(mode===MODE15)return replayV10(raw,now,cost,delay,analyseV15,MODE15,true,reconcileV13,['1d'],15,windowV15);
 if(mode===MODE14)return replayV10(raw,now,cost,delay,analyseV14,MODE14,true,reconcileV13,['1d'],15);
 if(mode===MODE13)return replayV10(raw,now,cost,delay,analyseV13,MODE13,true,reconcileV13,['1d'],15);
 if(mode===MODE12)return replayV10(raw,now,cost,delay,analyseV12,MODE12,true);
 if(mode===MODE11)return replayV10(raw,now,cost,delay,analyseV11,MODE11);
 if(mode==='Structure & timing V10')return replayV10(raw,now,cost,delay);
 if(!Number.isFinite(cost)||cost<0||!Number.isFinite(delay)||delay<0||delay>300)throw Error('Check cost and simulated delay (0–300 seconds)');
 const c=closed(raw,now),minute=c['1m'],m=c['5m'],seen=new Set(),trades=[],reason={outside:0,unavailable:0,hold:0,noSetup:0,skipped:0,locked:0};
 let candidates=0,eligible=0,unresolved=0,skipUntil=0;
 const lookup=new Map(minute.map((x,i)=>[dt(x),i])),v9=mode==='Multi-timeframe V9';
 for(const bar of (v9?minute.slice(-600):m.slice(-350))){
  const at=v9?closeTime(bar,'1m')+5000:closeTime(bar,'5m')+125000;if(at>now)break;
  if(at<skipUntil){reason.locked++;continue;}
  const day=new Date(at).getUTCDay();if(v9?!tradingWindow(at):day===0||day===6||session(at)==='Outside preferred window'){reason.outside++;continue;}
  // Need the observation and sufficient minute history actually present.
  if(!minute.length||at<dt(minute[0])+56*ms||at>closeTime(minute.at(-1),'1m')+150000){reason.unavailable++;continue;}
  const available=Object.fromEntries(Object.keys(TF).map(k=>[k,c[k].filter(x=>closeTime(x,k)<=at-delay*1000)]));
  let s;try{const q=v9?reconcileV9(available,at):reconcile(available,at);if(q.problems.length){reason.hold++;continue;}s=v9?analyseV9(q.candles,at):analyse(q.candles,at,mode);eligible++;}catch{reason.hold++;continue;}
  if(!s.plan||seen.has(s.plan.id)){reason.noSetup++;continue;}
  const p=s.plan,d=p.side==='BUY'?1:-1;seen.add(p.id);candidates++;
  const idx=lookup.get(Math.ceil(at/ms)*ms);if(idx===undefined){reason.skipped++;continue;}
  const entry=minute[idx].open,risk=(entry-p.stop)*d;
  if(risk<(p.minRisk??s.atr5*.5)||risk>(p.maxRisk??s.atr15*3)||Math.abs(entry-p.entry)>(p.maxDrift??s.atr5*.25)||(entry-p.level)*d<0){reason.skipped++;skipUntil=at;continue;}
  const tp=entry+d*risk*2;let r=null,j=idx;
  for(;j<Math.min(idx+120,minute.length);j++){
   const x=minute[j];if(j>idx&&dt(x)!==closeTime(minute[j-1],'1m'))break;
   if((x.open-p.stop)*d<=0){r=(x.open-entry)*d/risk;break;}
   if(d===1?x.low<=p.stop:x.high>=p.stop){r=-1;break;}
   if(d===1?x.high>=tp:x.low<=tp){r=2;break;}
  }
  if(r===null){if(j<idx+120){unresolved++;break;}j--;r=(minute[j].close-entry)*d/risk;}
  skipUntil=closeTime(minute[j],'1m');trades.push({at,side:p.side,strategy:p.strategy,r:r-cost/risk});
 }
 let net=0,peak=0,drawdown=0,gain=0,loss=0;
 for(const t of trades){net+=t.r;peak=Math.max(peak,net);drawdown=Math.max(drawdown,peak-net);if(t.r>=0)gain+=t.r;else loss-=t.r;}
 return {mode,delay,cost,eligible,candidates,completed:trades.length,wins:trades.filter(t=>t.r>0).length,net,drawdown,profitFactor:loss?gain/loss:null,unresolved,reason,trades};
}
