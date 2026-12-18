// Test a real background notification via the *scheduled* Netlify function.
// This never creates a trade, calls the market provider, or sends twice.
import {subscriptionFingerprint,pushFailure} from './push-core.mjs';
import {randomUUID} from 'node:crypto';
export const TEST_KEY='background-test-v84';
const condition=old=>old?{onlyIfMatch:old.etag}:{onlyIfNew:true};
export async function queueBackgroundTest(store,sub,now=Date.now()){
 const device=subscriptionFingerprint(sub);if(!device)throw Error('No valid device subscription');
 const old=await store.getWithMetadata(TEST_KEY,{type:'json'});
 if(old?.data?.device===device&&['queued','claimed'].includes(old.data.stage)&&old.data.expiresAt>now)return old.data;
 const job={id:randomUUID(),device,stage:'queued',createdAt:now,dueAt:now+20000,expiresAt:now+10*60000,message:'Queued — close the app; wait for the next scheduled server check.'};
 const result=await store.setJSON(TEST_KEY,job,condition(old));
 if(!result.modified)throw Error('Background test already being updated. Check status and try again.');
 return job;
}
export async function runBackgroundTest(store,sub,send,now=Date.now()){
 const old=await store.getWithMetadata(TEST_KEY,{type:'json'}),job=old?.data;
 if(!job||job.stage!=='queued'||now<job.dueAt)return null;
 const save=async(stage,message)=>store.setJSON(TEST_KEY,{...job,stage,message,finishedAt:now},{onlyIfMatch:old.etag});
 if(now>=job.expiresAt){await save('expired','Test expired before a scheduled server check. Try during weekday scanner hours.');return null;}
 if(job.device!==subscriptionFingerprint(sub)){await save('cancelled','Device registration changed. Queue a new test.');return null;}
 const claim=await store.setJSON(TEST_KEY,{...job,stage:'claimed',message:'Scheduled server claimed test.'},{onlyIfMatch:old.etag});
 if(!claim.modified)return null;
 let stage='accepted',message='Scheduled server sent test; confirm it arrived on your iPhone.';
 try{await send(sub,{title:'SNOWRAIN · Background test',body:'Your scheduled server sent this while the app can be closed. No trading signal.',tag:'test-'+job.id,kind:'background-test'});}
 catch(e){stage='failed';message=pushFailure(e).message;}
 // Claim before send guarantees no duplicate test if the function is interrupted.
 await store.setJSON(TEST_KEY,{...job,stage,message,finishedAt:Date.now()},{onlyIfMatch:claim.etag});
 return stage;
}
