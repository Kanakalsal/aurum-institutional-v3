import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {subscriptionFingerprint} from '../push-core.mjs';
test('frontend scanner renders mock server data and persists opt-in',async()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length);
 const elements=new Map(),listeners={};let tick;let clock=Date.now();const originalNow=Date.now;Date.now=()=>clock;
 class E{constructor(){this.value='';this.textContent='';this.children=[];this.style={};this.classList={toggle(){}};}replaceChildren(){this.children=[];this.textContent='';}append(...a){this.children.push(...a);}setAttribute(){}addEventListener(){}scrollIntoView(){}}
 for(const id of ids)elements.set(id,new E());const $=id=>{assert.ok(elements.has(id),'missing ID '+id);return elements.get(id);};
 const storage=new Map([['snowrain-v8-scanning','false']]);const descriptors={document:{getElementById:$,createElement:()=>new E(),createElementNS:()=>new E(),addEventListener:(k,v)=>listeners[k]=v,hidden:false},navigator:{},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},window:{},Notification:{permission:'granted'},setInterval:fn=>{tick=fn;return 0;},setTimeout:()=>0,clearTimeout:()=>{}};
 const prior={};for(const [k,v]of Object.entries(descriptors)){prior[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 const realFetch=globalThis.fetch;
 try{
 const now=Date.now(),q={actual:now-60000,expected:now-60000,missing:0,derived:1,recentMismatch:0};
 const state={version:10,revision:'10.0',stage:'done',background:true,at:now,nextAt:now+300000,status:'WAIT · no setup',decision:{signal:'WAIT',score:35,price:3632.29,at:now-60000,reason:'WAIT',opportunities:[{name:'AMD',side:'SELL',score:35,checks:[],reason:'No confirmation'}],bias:{'1m':0,'5m':0,'15m':-1,'1h':-1,'4h':-1},chart:[{open:3630,high:3635,low:3629,close:3632}],checks:[],range:{high:3650,low:3620},atr15:8,atr5:4,regime:'BEAR TREND',mode:'Conservative',session:'London',candidate:'WAIT'},snapshot:{candles:{'15m':[2,3,6,4,2,5,7].map((v,i)=>({time:new Date(now-(7-i)*900000).toISOString(),open:v,high:v+.3,low:v-.3,close:v}))}},audit:{'5m':q},events:[{at:now,source:'scheduled',status:'WAIT',score:35}],candidates:[],problems:[]};
 let headers={};globalThis.fetch=async(_u,opts)=>{headers=opts.headers;return Response.json(state);};
 await import('../public/app.js');
 $('token').value='fake-password';await $('refresh').onclick();
 assert.equal($('price').textContent,'3632.29');assert.equal($('signal').textContent,'WAIT');assert.equal($('marketDirection').textContent,'SIDEWAYS / MIXED');assert.equal($('entryValue').textContent,'—');assert.equal($('scanState').textContent,'Server push configured');assert.ok($('chart').children.length>0);assert.match($('structureStatus').textContent,/STRUCTURE|UNCONFIRMED/);assert.ok(!ids.includes('learn'));assert.match($('pressureResult').textContent,/PRESSURE/);assert.match($('scanHistory').textContent,/SERVER/);assert.ok($('lastScheduled').textContent!=='—');
 clock=now+160000;tick();assert.equal($('signal').textContent,'NEXT SCAN');assert.match($('marketDirection').textContent,/last scan/);assert.equal($('usePlan').disabled,true);assert.match($('stamp').textContent,/historical/);assert.equal($('score').textContent,'— / 100');
 clock=now;state.decision.plan={side:'BUY',id:'1',entry:3632,stop:3627,targets:[3637,3639.5,3642]};state.decision.signal='BUY';await $('refresh').onclick();assert.equal($('signal').textContent,'BUY');assert.equal($('entryValue').textContent,'3632.00');assert.equal($('stopValue').textContent,'3627.00');assert.equal($('tp1Value').textContent,'3637.00');assert.equal($('tp2Value').textContent,'3639.50');assert.equal($('tp3Value').textContent,'3642.00');assert.equal($('usePlan').disabled,false);assert.match($('plan').textContent,/TP1 \(1R\) 3637.00.*TP2 \(1.5R\) 3639.50.*TP3 \(2R\) 3642.00/);clock=now+160000;tick();assert.equal($('signal').textContent,'EXPIRED');assert.equal($('usePlan').disabled,true);assert.equal($('plan').textContent,'');for(const id of ['entryValue','stopValue','tp1Value','tp2Value','tp3Value'])assert.equal($(id).textContent,'—');clock=now;state.decision.plan=null;state.decision.signal='WAIT';
 $('auto').onclick();assert.equal(JSON.parse(storage.get('snowrain-v8-scanning')),true);assert.equal($('auto').textContent,'Scanner ON');
 await new Promise(r=>setImmediate(r));
 $('rememberDevice').checked=true;state.sessionRemembered=true;await $('refresh').onclick();assert.equal(headers['x-snowrain-remember'],'1');assert.equal($('token').value,'');assert.equal(JSON.parse(storage.get('snowrain-v81-remembered')),true);assert.ok(![...storage.values()].includes('fake-password'));await $('refresh').onclick();assert.equal(headers['x-aurum-token'],undefined);
 state.decision.mode='Adaptive';state.decision.watch={id:'watch-1',side:'SELL',strategy:'5m displacement',reason:'No entry plan'};state.watches=[{...state.decision.watch,at:now,delivery:'push service accepted'}];state.status='SELL WATCH · no entry';await $('refresh').onclick();assert.equal($('signal').textContent,'SELL WATCH');assert.match($('marketnote').textContent,/SELL WATCH · Possible setup/);assert.match($('watchLog').textContent,/SELL WATCH/);assert.equal($('usePlan').disabled,true);assert.equal($('plan').textContent,'');
 state.candidates=[{side:'SELL',strategy:'FVG',at:now-100000,entry:3660,stop:3665,targets:[3655,3650,3645],delivery:'push service accepted'}];state.decision=null;state.status='DATA HOLD — 5m missing';state.problems=['5m missing'];await $('refresh').onclick();assert.equal($('signal').textContent,'DATA HOLD');assert.equal($('usePlan').disabled,true);assert.match($('latestSignal').textContent,/Entry 3660.00.*SL 3665.00[\s\S]*TP1 3655.00.*TP2 3650.00.*TP3 3645.00/);assert.match($('latestSignal').textContent,/push service accepted/);assert.equal($('marketDirection').textContent,'—');
 $('auto').onclick();assert.equal(JSON.parse(storage.get('snowrain-v8-scanning')),false);
 // Device check must distinguish an absent/mismatched Home Screen installation.
 $('pushToken').value='fake-push-token-1234567890';
 await $('pushStatus').onclick();assert.match($('pushInfo').textContent,/Home Screen/);
 const subscription={endpoint:'https://web.push.apple.com/iphone',keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}};
 const sub={toJSON:()=>subscription};navigator.standalone=true;window.Notification=Notification;
 navigator.serviceWorker={getRegistration:async()=>({active:true,pushManager:{getSubscription:async()=>sub}})};
 let device='wrong-device',body=null;
 globalThis.fetch=async(_url,opts)=>{body=opts.body?JSON.parse(opts.body):null;return Response.json(body?{ok:true,job:{message:'Queued — close the app'}}:{publicKey:'AA',enabled:true,device,lastAttempt:{kind:'market alert',at:now,status:410,message:'Subscription expired'}});};
 await $('pushStatus').onclick();assert.match($('pushInfo').textContent,/different or old subscription/);assert.match($('pushInfo').textContent,/HTTP 410/);assert.equal($('pushEnable').disabled,false);
 device=subscriptionFingerprint(subscription);await $('pushStatus').onclick();assert.match($('pushInfo').textContent,/This iPhone matches/);
 await $('pushTest').onclick();assert.equal(body.action,'test');assert.deepEqual(body.subscription,subscription);
 await $('pushClosedTest').onclick();assert.equal(body.action,'background-test');assert.match($('pushInfo').textContent,/Queued/);
 assert.ok(![...storage.values()].includes($('pushToken').value));

 }finally{Date.now=originalNow;globalThis.fetch=realFetch;for(const [k,v]of Object.entries(prior)){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}}
});
