import {authorised,validSubscription} from '../../push-core.mjs';
import {store,read,keys,send} from '../../push-store.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default async req=>{
 if(!authorised(req.headers.get('x-aurum-push-token'),process.env.AURUM_PUSH_TOKEN))return reply({error:'Set a private AURUM_PUSH_TOKEN (at least 24 characters) in Netlify and enter it in the app.'},401);
 try{const s=store();if(req.method==='GET'){const k=await keys(s),sub=await read(s,'subscription');return reply({publicKey:k.publicKey,enabled:!!sub,status:await read(s,'status')});}
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const txt=await req.text();if(txt.length>5000)return reply({error:'Request too large'},413);let data;try{data=JSON.parse(txt)}catch{return reply({error:'Invalid request'},400)}
 if(data.action==='subscribe'){if(!validSubscription(data.subscription))return reply({error:'Invalid Apple push subscription. Open the installed iPhone app.'},400);const {endpoint,keys}=data.subscription;await s.setJSON('subscription',{endpoint,keys:{p256dh:keys.p256dh,auth:keys.auth}});await s.setJSON('status',{at:Date.now(),message:'Background scanning enabled; first scheduled scan pending.'});return reply({ok:true});}
 if(data.action==='disable'){await s.delete('subscription');await s.setJSON('status',{at:Date.now(),message:'Background scanner disabled.'});return reply({ok:true});}
 if(data.action==='test'){const sub=await read(s,'subscription');if(!sub)return reply({error:'Enable background alerts first.'},409);await send(s,sub,{title:'AURUM V4.1 · Test',body:'Server push test. No trading signal.',tag:'aurum-test'});return reply({ok:true});}
 return reply({error:'Unknown action'},400);
 }catch(e){console.error('Push operation failed',e.statusCode||e.name);return reply({error:'Push service unavailable. Check Netlify function logs and configuration.'},503);}
};
