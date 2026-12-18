import {getStore} from '@netlify/blobs';
import webpush from 'web-push';
import {subscriptionFingerprint,pushFailure} from './push-core.mjs';
export const store=()=>getStore({name:'aurum-private-push-v1',consistency:'strong'});
export const read=(s,k)=>s.get(k,{type:'json'});
export async function keys(s){let k=await read(s,'vapid');if(!k){await s.setJSON('vapid',webpush.generateVAPIDKeys(),{onlyIfNew:true});k=await read(s,'vapid');}if(!k)throw Error('Push keys unavailable');return k;}
export async function send(s,subscription,payload){
 const record={at:Date.now(),device:subscriptionFingerprint(subscription),kind:payload.kind??'market alert'};
 const save=async outcome=>{try{await s.setJSON('last-push-attempt-v84',{...record,...outcome});}catch{/* don't reinterpret an accepted push as failed */}};
 try{
  const k=await keys(s),subject=process.env.URL;
  if(!subject||!subject.startsWith('https://'))throw Error('Production HTTPS URL required');
  // High urgency for time-sensitive alerts; candidate expiry is bounded by the caller.
  const {kind,ttl,...notification}=payload;
  const result=await webpush.sendNotification(subscription,JSON.stringify(notification),{vapidDetails:{subject,publicKey:k.publicKey,privateKey:k.privateKey},TTL:Math.max(1,Math.min(300,Number.isFinite(ttl)?Math.floor(ttl):120)),urgency:'high',timeout:8000});
  await save({accepted:true,status:result.statusCode??null,message:'Push service accepted the request; device receipt still unconfirmed.'});return result;
 }catch(e){await save({accepted:false,...pushFailure(e)});throw e;}
}
