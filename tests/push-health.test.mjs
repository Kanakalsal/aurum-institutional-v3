import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionFingerprint,sameSubscription,pushFailure} from '../push-core.mjs';
import {queueBackgroundTest,runBackgroundTest,TEST_KEY} from '../push-test.mjs';
const sub=id=>({endpoint:'https://web.push.apple.com/'+id,keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}});
class Store{
 constructor(){this.map=new Map();this.rev=0;}
 async getWithMetadata(k){return structuredClone(this.map.get(k)??null);}
 async setJSON(k,data,o={}){const old=this.map.get(k);if(o.onlyIfNew&&old||o.onlyIfMatch&&old?.etag!==o.onlyIfMatch)return{modified:false};const etag=String(++this.rev);this.map.set(k,{data:structuredClone(data),etag});return{modified:true,etag};}
}
const t=Date.parse('2026-12-18T09:02:00Z');
test('server device identity requires matching endpoint and encryption keys',()=>{
 const a=sub('device-a'),b=sub('device-b');
 assert.equal(subscriptionFingerprint(a).length,64);assert.ok(sameSubscription(a,structuredClone(a)));
 assert.equal(sameSubscription(a,b),false);assert.equal(sameSubscription(a,{...a,keys:{...a.keys,auth:'C'.repeat(22)}}),false);
 assert.equal(subscriptionFingerprint({endpoint:'https://example.com'}),null);
});
test('known Apple push errors produce helpful safe messages without endpoint or raw error body',()=>{
 assert.match(pushFailure({statusCode:410,message:'secret endpoint'}).message,/expired/);
 assert.match(pushFailure({statusCode:403}).message,/authentication/);
 assert.match(pushFailure({statusCode:429}).message,/rate limit/);
 assert.equal(pushFailure({message:'secret endpoint'}).status,null);
 assert.doesNotMatch(pushFailure({message:'secret endpoint'}).message,/secret/);
});
test('closed-app test sends only after due time, once, with duplicate queue prevention',async()=>{
 const s=new Store(),a=sub('device-a'),sent=[];
 const job=await queueBackgroundTest(s,a,t);
 assert.equal((await queueBackgroundTest(s,a,t+1000)).id,job.id);
 const send=async(_sub,p)=>sent.push(p);
 await runBackgroundTest(s,a,send,t+10000);assert.equal(sent.length,0);
 await Promise.all([runBackgroundTest(s,a,send,t+60000),runBackgroundTest(s,a,send,t+60000)]);
 assert.equal(sent.length,1);assert.equal(sent[0].kind,'background-test');
 assert.match(sent[0].title,/Background test/);assert.equal((await s.getWithMetadata(TEST_KEY)).data.stage,'accepted');
 await runBackgroundTest(s,a,send,t+120000);assert.equal(sent.length,1);
});
test('expired or replaced subscription test is never delivered',async()=>{
 const a=sub('a'),b=sub('b');const s=new Store();
 await queueBackgroundTest(s,a,t);
 await runBackgroundTest(s,b,()=>assert.fail('sent wrong device'),t+30000);
 assert.equal((await s.getWithMetadata(TEST_KEY)).data.stage,'cancelled');
 await queueBackgroundTest(s,b,t+40000);
 await runBackgroundTest(s,b,()=>assert.fail('sent expired test'),t+700000);
 assert.equal((await s.getWithMetadata(TEST_KEY)).data.stage,'expired');
});
test('failed background delivery reports actionable failure without retrying',async()=>{
 const a=sub('a'),s=new Store();await queueBackgroundTest(s,a,t);let sends=0;
 const send=async()=>{sends++;throw {statusCode:410};};
 await runBackgroundTest(s,a,send,t+30000);await runBackgroundTest(s,a,send,t+60000);
 const job=(await s.getWithMetadata(TEST_KEY)).data;
 assert.equal(sends,1);assert.equal(job.stage,'failed');assert.match(job.message,/reset this iPhone/);
});
