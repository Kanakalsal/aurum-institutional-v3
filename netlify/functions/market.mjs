import {snapshot} from '../../provider-v13.mjs';
import {store,read,send} from '../../push-store.mjs';
import {authorised,validSubscription} from '../../push-core.mjs';
import {runShared,PAUSE_KEY,bucket} from '../../shared-scan-v15.mjs';
import {makeSession,verifySession,readCookie,sessionCookie,clearCookie} from '../../session-auth.mjs';
const reply=(data,status=200,cookie=null)=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})}});
export default async req=>{
 const access=process.env.AURUM_ACCESS_TOKEN?.trim(),push=process.env.AURUM_PUSH_TOKEN?.trim(),provided=req.headers.get('x-aurum-token');
 // Explicit same-origin logout can clear even an expired cookie; it cannot write market state.
 if(req.method==='POST'&&req.headers.get('x-snowrain-forget')==='1')return reply({ok:true},200,clearCookie());
 if(!access&&!push)return reply({error:'Set a private AURUM_ACCESS_TOKEN (24+ characters) or AURUM_PUSH_TOKEN in Netlify.'},503);
 const secret=authorised(provided,access)?access:authorised(provided,push)?push:null;
 const sessionOK=!provided&&verifySession(readCookie(req.headers.get('cookie')),[access,push]);
 if(!secret&&!sessionOK)return reply({error:'Enter your private access or push password (24+ characters). Saved login may have expired.'},401);
 try{
  const s=store(),getPause=async()=>Number((await read(s,PAUSE_KEY))?.until)||0;
  if(req.method==='POST'){
   const text=await req.text();if(text.length>1000)return reply({error:'Request too large'},413);
   let j;try{j=JSON.parse(text);}catch{return reply({error:'Invalid JSON'},400);}
   if(![0,30,60,120].includes(j.pauseMinutes))return reply({error:'Invalid pause duration'},400);
   const requested=Date.now()+j.pauseMinutes*60000;const until=(bucket(requested)+1)*60000;await s.setJSON(PAUSE_KEY,{until});return reply({version:15,revision:"15.0",pauseUntil:until});
  }
  if(req.method!=='GET')return reply({error:'Method not allowed'},405);
  const result=await runShared(s,{snapshot,getPause,getSubscription:async()=>{if(!push||push.length<24)return null;const x=await read(s,'subscription-v8');return validSubscription(x)?x:null;},send:(sub,p)=>send(s,sub,p)});
  const cookie=secret&&req.headers.get('x-snowrain-remember')==='1'?sessionCookie(makeSession(secret)):null;
  return reply({...result,sessionRemembered:!!cookie||sessionOK},200,cookie);
 }catch(e){console.warn('Shared scanner unavailable',e?.name);return reply({error:'Shared scanner unavailable; check Netlify Blobs and function logs. No uncoordinated signal.'},503);}
};
