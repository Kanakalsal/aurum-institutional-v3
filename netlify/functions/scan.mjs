import { snapshot } from './market.mjs';
import { analyse } from '../../public/engine.mjs';
import { shouldScan,candidatePayload,validSubscription } from '../../push-core.mjs';
import {store,read,send} from '../../push-store.mjs';
export const config={schedule:'*/5 7-17 * * 1-5'};
export default async()=>{
 if(!process.env.AURUM_PUSH_TOKEN||process.env.AURUM_PUSH_TOKEN.length<24||!shouldScan())return new Response(null,{status:204});
 const s=store();const sub=await read(s,'subscription');if(!validSubscription(sub))return new Response(null,{status:204});
 const status=async message=>s.setJSON('status',{at:Date.now(),message});
 try{const snap=await snapshot(),result=analyse(snap.candles);const last=await s.getWithMetadata('last',{type:'json'});const p=candidatePayload(result,last?.data?.id);if(!p){await status(`${result.signal} · score ${result.score}/100 · ${p===null&&result.plan?'candidate already alerted':'no new candidate'}`);return new Response(null,{status:204});}
 // Recheck opt-in after provider call. Claim ID atomically to avoid repeat alerts from overlapping invocations.
 const active=await read(s,'subscription');if(!active||active.endpoint!==sub.endpoint)return new Response(null,{status:204});
 const claim=await s.setJSON('last',{id:result.plan.id},last?{onlyIfMatch:last.etag}:{onlyIfNew:true});if(!claim.modified)return new Response(null,{status:204});
 try{await send(s,active,p);await status(`${result.signal} candidate · push service accepted alert · score ${result.score}/100`);}catch(e){await status('Push failed; candidate not retried to avoid duplicate alerts. Check notification permission and re-enable.');console.error('Push send failed',e.statusCode||e.name);}
 }catch(e){await status('Scan unavailable — no signal sent. Check market provider quota and Netlify logs.');console.error('Scheduled scan failed',e.name);}
 return new Response(null,{status:204});
};
