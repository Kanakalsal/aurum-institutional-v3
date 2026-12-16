import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
test('frontend scanner renders mock server data and persists opt-in',async()=>{
 const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(new Set(ids).size,ids.length);
 const elements=new Map(),listeners={};
 class E{constructor(){this.value='';this.textContent='';this.children=[];this.classList={toggle(){}};}replaceChildren(){this.children=[];this.textContent='';}append(...a){this.children.push(...a);}setAttribute(){}addEventListener(){}scrollIntoView(){}}
 for(const id of ids)elements.set(id,new E());const $=id=>{assert.ok(elements.has(id),'missing ID '+id);return elements.get(id);};
 const storage=new Map();const descriptors={document:{getElementById:$,createElement:()=>new E(),createElementNS:()=>new E(),addEventListener:(k,v)=>listeners[k]=v,hidden:false},navigator:{},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},window:{},setInterval:()=>0,setTimeout:()=>0,clearTimeout:()=>{}};
 const prior={};for(const [k,v]of Object.entries(descriptors)){prior[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 const realFetch=globalThis.fetch;
 try{
 const now=Date.now(),q={actual:now-60000,expected:now-60000,missing:0,derived:1,recentMismatch:0};
 const state={version:8,stage:'done',background:true,at:now,nextAt:now+300000,status:'WAIT · no setup',decision:{signal:'WAIT',score:35,price:3632.29,at:now-60000,reason:'WAIT',opportunities:[{name:'AMD',side:'SELL',score:35,checks:[],reason:'No confirmation'}],bias:{'1m':0,'5m':0,'15m':-1,'1h':-1,'4h':-1},chart:[{open:3630,high:3635,low:3629,close:3632}],checks:[],range:{high:3650,low:3620},atr15:8,atr5:4,regime:'BEAR TREND',mode:'Conservative',session:'London',candidate:'WAIT'},snapshot:{candles:{'15m':[2,3,6,4,2,5,7].map((v,i)=>({time:new Date(now-(7-i)*900000).toISOString(),open:v,high:v+.3,low:v-.3,close:v}))}},audit:{'5m':q},events:[],candidates:[],problems:[]};
 globalThis.fetch=async()=>Response.json(state);
 await import('../public/app.js');
 $('token').value='fake-password';await $('refresh').onclick();
 assert.equal($('price').textContent,'3632.29');assert.equal($('signal').textContent,'WAIT');assert.equal($('scanState').textContent,'Server + phone');assert.ok($('chart').children.length>0);assert.match($('structureStatus').textContent,/STRUCTURE|UNCONFIRMED/);assert.equal($('quizOptions').children.length,3);$('quizOptions').children[0].onclick();assert.match($('quizResult').textContent,/Correct/);$('quizNext').onclick();assert.match($('quizQuestion').textContent,/wick/);
 $('auto').onclick();assert.equal(JSON.parse(storage.get('snowrain-v8-scanning')),true);assert.equal($('auto').textContent,'Scanner ON');
 await new Promise(r=>setImmediate(r));
 state.decision=null;state.status='DATA HOLD — 5m missing';state.problems=['5m missing'];await $('refresh').onclick();assert.equal($('signal').textContent,'DATA HOLD');assert.equal($('usePlan').disabled,true);
 $('auto').onclick();assert.equal(JSON.parse(storage.get('snowrain-v8-scanning')),false);
 }finally{globalThis.fetch=realFetch;for(const [k,v]of Object.entries(prior)){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}}
});
