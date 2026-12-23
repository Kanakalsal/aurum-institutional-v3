import {snapshot} from '../../provider-v13.mjs';
import {store,read,send} from '../../push-store.mjs';
import {validSubscription} from '../../push-core.mjs';
import {runBackgroundTest} from '../../push-test.mjs';
import {runShared,eligible,KEY,PAUSE_KEY,bucket} from '../../shared-scan-v14.mjs';
// Once per minute in UTC envelope; DST-aware preferred sessions are checked below.
export const config={schedule:'* 7-19 * * 1-5'};
export default async()=>{
 if(!process.env.AURUM_PUSH_TOKEN||process.env.AURUM_PUSH_TOKEN.trim().length<24)return new Response(null,{status:204});
 try{
  const s=store(),getSubscription=async()=>{const sub=await read(s,'subscription-v8');return validSubscription(sub)?sub:null;};
  const sub=await getSubscription();if(!sub)return new Response(null,{status:204});
  // Process a queued background test even outside the preferred strategy session.
  try{await runBackgroundTest(s,sub,(active,p)=>send(s,active,p));}catch(e){console.warn('Background test unavailable',e?.name);}
  const now=Date.now(),old=await read(s,KEY);
  // Optional economy mode: a 5-minute background cadence; foreground can still scan once per minute.
  if(process.env.SNOWRAIN_BACKGROUND_MINUTES==='5'&&new Date(now).getUTCMinutes()%5!==2)return new Response(null,{status:204});
  if(!eligible(now)&&!old?.paper?.some(x=>x.status==='pending'||x.status==='active'))return new Response(null,{status:204});
  if(old?.slot===bucket(now)&&old.stage==='done'&&!old.retryable)return new Response(null,{status:204});
  const elapsed=Date.now()%60000;
  if(elapsed<8000&&old?.snapshot&&now-old.snapshot.lastFullAt<59*60000)await new Promise(resolve=>setTimeout(resolve,8000-elapsed));
  await runShared(s,{snapshot,trigger:"scheduled",getSubscription,getPause:async()=>Number((await read(s,PAUSE_KEY))?.until)||0,send:(sub,p)=>send(s,sub,p)});
 }catch(e){console.warn('Scheduled scan unavailable',e?.name);}
 return new Response(null,{status:204});
};
