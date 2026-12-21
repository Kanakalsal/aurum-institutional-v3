import {authorised,validSubscription,subscriptionFingerprint,sameSubscription,pushFailure} from '../../push-core.mjs';
import {store,read,keys,send} from '../../push-store.mjs';
import {KEY} from '../../shared-scan-v10.mjs';
import {queueBackgroundTest,TEST_KEY} from '../../push-test.mjs';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default async req=>{
 if(!authorised(req.headers.get('x-aurum-push-token'),process.env.AURUM_PUSH_TOKEN?.trim()))return reply({error:'Set a private AURUM_PUSH_TOKEN (at least 24 characters) in Netlify and enter it in the app.'},401);
 try{const s=store();if(req.method==='GET'){const k=await keys(s),sub=await read(s,'subscription-v8');const device=subscriptionFingerprint(sub),attempt=await read(s,'last-push-attempt-v84'),job=await read(s,TEST_KEY);return reply({publicKey:k.publicKey,enabled:!!device,device,status:await read(s,'status'),scan:(await read(s,KEY))?.events?.at(-1)??null,lastAttempt:attempt?.device===device?attempt:null,backgroundTest:job?.device===device?job:null});}
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const txt=await req.text();if(txt.length>5000)return reply({error:'Request too large'},413);let data;try{data=JSON.parse(txt)}catch{return reply({error:'Invalid request'},400)}
 if(data.action==='subscribe'){if(!validSubscription(data.subscription))return reply({error:'Invalid Apple Web Push subscription'},400);await s.setJSON('subscription-v8',data.subscription);await s.setJSON('status',{at:Date.now(),message:'Background scanning enabled (Structure & timing V10 demo candidates and watch alerts).'});return reply({ok:true});}
 if(data.action==='disable'){await s.delete('subscription-v8');await s.setJSON('status',{at:Date.now(),message:'Background scanner disabled.'});return reply({ok:true});}
 if(['test','background-test'].includes(data.action)){
 const sub=await read(s,'subscription-v8');
 if(!sameSubscription(sub,data.subscription))return reply({error:'This iPhone is not registered with the server. Check status, then Enable background alerts.'},409);
 if(data.action==='background-test')return reply({ok:true,job:await queueBackgroundTest(s,sub)});
 try{await send(s,sub,{title:'SNOWRAIN · Test',body:'Immediate server push test. No trading signal.',tag:'test-'+Date.now(),kind:'immediate-test',ttl:300});}
 catch(e){return reply({error:pushFailure(e).message},502);}
 return reply({ok:true});
 }
 return reply({error:'Unknown action'},400);
 }catch(e){console.error('Push operation failed',e.statusCode||e.name);return reply({error:'Push service unavailable. Check Netlify function logs and configuration.'},503);}
};
