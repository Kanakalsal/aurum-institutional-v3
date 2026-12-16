import test from 'node:test';import assert from 'node:assert/strict';
import {reconcile} from '../public/feed.mjs';
const ts=Date.parse('2026-12-16T08:00:00Z');
const row=(t,p=100)=>({time:new Date(t).toISOString(),open:p,high:p+1,low:p-1,close:p+.5});
const make=()=>({'1m':Array.from({length:10},(_,i)=>row(ts+i*60000,100+i)),'5m':[{time:new Date(ts).toISOString(),open:100,high:105,low:99,close:104.5}],'15m':[],'1h':[],'4h':[]});
test('only complete lower-timeframe interval reconstructed',()=>{const q=reconcile(make(),ts+600000);assert.equal(q.audit['5m'].derived,1);assert.equal(q.candles['5m'].at(-1).close,109.5);assert.equal(q.audit['5m'].matches,1);});
test('missing minute prevents derivation',()=>{const raw=make();raw['1m'].splice(6,1);const q=reconcile(raw,ts+600000);assert.equal(q.audit['5m'].derived,0);assert.ok(q.problems.includes('5m latest closed candle missing'));});
test('recent inconsistent provider OHLC blocks analysis',()=>{const raw=make();raw['5m'][0].high+=1;const q=reconcile(raw,ts+600000);assert.equal(q.audit['5m'].recentMismatch,1);assert.ok(q.problems.includes('5m disagrees with lower-timeframe candles'));});
