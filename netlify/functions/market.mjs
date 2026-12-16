import {snapshot} from '../../provider.mjs';
import {store,read,send} from '../../push-store.mjs';
import {authorised,validSubscription} from '../../push-core.mjs';
import {runShared,PAUSE_KEY,bucket} from '../../shared-scan.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default async req=>{
 const access=process.env.AURUM_ACCESS_TOKEN?.trim(),push=process.env.AURUM_PUSH_TOKEN?.trim(),provided=req.headers.get('x-aurum-token');
 if(!access&&!push)return reply({error:'Set a private AURUM_ACCESS_TOKEN (24+ characters) or AURUM_PUSH_TOKEN in Netlify.'},503);
 if(!authorised(provided,access)&&!authorised(provided,push))return reply({error:'Enter your private access or push password (24+ characters).'},401);
 try{
  const s=store(),getPause=async()=>Number((await read(s,PAUSE_KEY))?.until)||0;
  if(req.method==='POST'){
   const text=await req.text();if(text.length>1000)return reply({error:'Request too large'},413);
   let j;try{j=JSON.parse(text);}catch{return reply({error:'Invalid JSON'},400);}
   if(![0,30,60,120].includes(j.pauseMinutes))return reply({error:'Invalid pause duration'},400);
   const requested=Date.now()+j.pauseMinutes*60000;const until=(bucket(requested)+1)*300000+120000;await s.setJSON(PAUSE_KEY,{until});return reply({version:8,pauseUntil:until});
  }
  if(req.method!=='GET')return reply({error:'Method not allowed'},405);
  return reply(await runShared(s,{snapshot,getPause,getSubscription:async()=>{if(!push||push.length<24)return null;const x=await read(s,'subscription-v8');return validSubscription(x)?x:null;},send:(sub,p)=>send(s,sub,p)}));
 }catch(e){console.warn('Shared scanner unavailable',e?.name);return reply({error:'Shared scanner unavailable; check Netlify Blobs and function logs. No uncoordinated signal.'},503);}
};
