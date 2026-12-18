import {snapshot} from '../../provider.mjs';
import {store,read,send} from '../../push-store.mjs';
import {validSubscription} from '../../push-core.mjs';
import {runBackgroundTest} from '../../push-test.mjs';
import {runShared,eligible,KEY,PAUSE_KEY,bucket} from '../../shared-scan.mjs';
// First check at +2 minutes; +3 is a recovery check (no new provider call after a completed non-retryable scan).
export const config={schedule:'2,3,7,8,12,13,17,18,22,23,27,28,32,33,37,38,42,43,47,48,52,53,57,58 7-19 * * 1-5'};
export default async()=>{
 if(!process.env.AURUM_PUSH_TOKEN||process.env.AURUM_PUSH_TOKEN.trim().length<24)return new Response(null,{status:204});
 try{
  const s=store(),getSubscription=async()=>{const sub=await read(s,'subscription-v8');return validSubscription(sub)?sub:null;};
  const sub=await getSubscription();if(!sub)return new Response(null,{status:204});
  // Process a queued background test even outside the preferred strategy session.
  try{await runBackgroundTest(s,sub,(active,p)=>send(s,active,p));}catch(e){console.warn('Background test unavailable',e?.name);}
  const now=Date.now(),old=await read(s,KEY);
  if(!eligible(now)&&!old?.paper?.some(x=>x.status==='pending'||x.status==='active'))return new Response(null,{status:204});
  if(old?.slot===bucket(now)&&old.stage==='done'&&!old.retryable)return new Response(null,{status:204});
  await runShared(s,{snapshot,trigger:"scheduled",getSubscription,getPause:async()=>Number((await read(s,PAUSE_KEY))?.until)||0,send:(sub,p)=>send(s,sub,p)});
 }catch(e){console.warn('Scheduled scan unavailable',e?.name);}
 return new Response(null,{status:204});
};
