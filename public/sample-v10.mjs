// Deterministic artificial candles. Never sent to the market scanner, paper ledger,
// candidate panel, broker, or notifications. Only for a local diagnostic test.
import {analyseV10} from './engine-v10.mjs?v=100';
import {reconcileV9} from './feed-v9.mjs?v=90';
export function engineSelfTest(engine=analyseV10){
 const now=Date.parse('2026-12-16T10:00:05Z'),base=Math.floor(now/60000)*60000;
 return [1,-1].map(d=>{
  let last=3650;const one=Array.from({length:1000},(_,i)=>{const open=last,close=open+d*(.06+Math.sin(i*.7)*.11+(i===999?.6:0));last=close;return {time:new Date(base-(1000-i)*60000).toISOString(),open,close,high:Math.max(open,close)+.15,low:Math.min(open,close)-.15};});
  const q=reconcileV9({'1m':one},now),s=engine(q.candles,now),expected=d===1?'BUY':'SELL';
  return {expected,actual:s.signal,pass:s.signal===expected,tf:s.plan?.tf??'none'};
 });
}
