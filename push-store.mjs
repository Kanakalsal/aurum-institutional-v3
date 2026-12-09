import {getStore} from '@netlify/blobs';
import webpush from 'web-push';
export const store=()=>getStore({name:'aurum-private-push-v1',consistency:'strong'});
export const read=(s,k)=>s.get(k,{type:'json'});
export async function keys(s){let k=await read(s,'vapid');if(!k){await s.setJSON('vapid',webpush.generateVAPIDKeys(),{onlyIfNew:true});k=await read(s,'vapid');}if(!k)throw Error('Push keys unavailable');return k;}
export async function send(s,subscription,payload){const k=await keys(s);const subject=process.env.URL;if(!subject||!subject.startsWith('https://'))throw Error('Production HTTPS URL required');return webpush.sendNotification(subscription,JSON.stringify(payload),{vapidDetails:{subject,publicKey:k.publicKey,privateKey:k.privateKey},TTL:120,urgency:'normal',timeout:8000});}
