import test from 'node:test';import assert from 'node:assert/strict';import {structure} from '../public/structure.mjs';
const M=60000,t=Date.parse('2026-12-16T08:00:00Z');
const rows=values=>values.map((v,i)=>({time:new Date(t+i*M).toISOString(),open:v,high:v+.3,low:v-.3,close:v}));
test('pivot requires two right-hand closed bars',()=>{const a=rows([1,2,5,3,2]);assert.equal(structure(a.slice(0,4)).pivots.length,0);const p=structure(a).pivots[0];assert.equal(p.index,2);assert.equal(p.confirmedAt,4);assert.equal(p.label,'H');});
test('classifies HH and HL from confirmed prior same-side swing',()=>{const a=rows([2,3,6,4,2,4,5,8,6,4,5,7]);const r=structure(a);assert.ok(r.pivots.some(p=>p.label==='HH'));assert.ok(r.pivots.some(p=>p.label==='HL'));assert.equal(r.bias,'UP STRUCTURE');});
test('classifies LH and LL in downward structure',()=>{const a=rows([10,9,6,8,10,8,7,4,6,8,7,5]);const r=structure(a);assert.ok(r.pivots.some(p=>p.label==='LH'));assert.ok(r.pivots.some(p=>p.label==='LL'));assert.equal(r.bias,'DOWN STRUCTURE');});
test('wick through a confirmed swing with close back inside = sweep, later close = neutral BREAK',()=>{const a=rows([2,3,6,4,2,5,7]);a[5].high=7;a[5].close=5;const s=structure(a);assert.ok(s.events.some(e=>e.index===5&&e.kind==='SWEEP'));assert.ok(s.events.some(e=>e.index===6&&e.kind==='BREAK'));assert.ok(!structure(a.slice(0,5)).events.length);});
import {sessionLevels} from '../public/structure.mjs';
test('session ranges use London dates and observed candles',()=>{const r=[{time:'2026-07-01T23:00:00Z',high:2,low:1},{time:'2026-07-02T07:00:00Z',high:4,low:2},{time:'2026-07-02T08:00:00Z',high:5,low:3}];const q=sessionLevels(r,Date.parse('2026-07-02T09:00:00Z'));assert.equal(q.today,'2026-07-02');assert.equal(q.asia.high,2);assert.equal(q.london.high,5);});
test('confirmed break sequence distinguishes neutral break, BOS and potential CHoCH',()=>{const a=rows([2,3,6,4,2,4,5,8,6,4,5,9,7,6,5,7,4,2]);const e=structure(a).events;assert.deepEqual(e.map(x=>x.kind),['BREAK','BOS','CHoCH?']);assert.deepEqual(e.map(x=>x.dir),[1,1,-1]);});
import {fairValueGaps,candlePressure} from '../public/structure.mjs';
function candles(prices){return prices.map(([open,high,low,close],i)=>({time:new Date(t+i*M).toISOString(),open,high,low,close}));}
test('fair value gap forms only at the third closed contiguous candle and tracks partial/full fills',()=>{
 const a=candles([[10,11,9,10],[10,15,10,14],[14,16,13,15],[15,16,12,13],[13,14,10.5,11]]);
 assert.equal(fairValueGaps(a.slice(0,2),'1m').length,0);
 const z=fairValueGaps(a.slice(0,3),'1m')[0];assert.deepEqual([z.side,z.low,z.high,z.fill],['BULL',11,13,0]);
 const p=fairValueGaps(a.slice(0,4),'1m').find(z=>z.index===2);assert.equal(p.remainingHigh,12);assert.equal(p.fill,.5);
 assert.ok(!fairValueGaps(a,'1m').some(z=>z.index===2));
});
test('bearish FVG and history discontinuity handled without inventing gaps',()=>{
 const a=candles([[15,16,14,15],[15,15,10,11],[11,12,9,10]]);
 const z=fairValueGaps(a,'1m')[0];assert.deepEqual([z.side,z.low,z.high],['BEAR',12,14]);
 a[2].time=new Date(t+3*M).toISOString();assert.deepEqual(fairValueGaps(a,'1m'),[]);
});
test('candle pressure is an OHLC body metric, not trade volume',()=>{
 const a=candles(Array.from({length:6},()=>[10,14,9,13]));
 const r=candlePressure(a,'1m');assert.equal(r.label,'BUYING PRESSURE');assert.equal(r.up,6);assert.ok(Math.abs(r.net-.6)<1e-9);
 assert.equal(candlePressure(a.slice(0,3),'1m').label,'INSUFFICIENT');
 const b=candles(Array.from({length:6},()=>[13,14,9,10]));assert.equal(candlePressure(b,'1m').label,'SELLING PRESSURE');
});
