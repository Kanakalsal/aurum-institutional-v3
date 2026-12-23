// Artificial data; never a market or performance claim.
import {analyseV13,FRAMES} from './engine-v13.mjs?v=130';
export function fixture(d=1,trigger='15m'){
 const now=Date.parse('2026-12-16T12:00:05Z'),end=Math.floor(now/60000)*60000,p=3650,raw={};
 const bar=(t,o,c,w)=>({time:new Date(t).toISOString(),open:o,close:c,high:Math.max(o,c)+w,low:Math.min(o,c)-w});
 for(const [tf,m] of Object.entries({'15m':15,'1h':60,'4h':240})){
  const n=60,v=tf==='15m'?2:tf==='1h'?5:12,span=m*60000;
  const endAt=Math.floor(end/span)*span;
  // Each trend finishes near the same reference price; one frame gets a
  // stronger last breakout. Data itself is intentionally synthetic.
  raw[tf]=Array.from({length:n},(_,i)=>{
   const k=n-1-i,c=p-d*(k*v*.30+(k&&tf===trigger?v*.45:0)),o=c-d*(i===n-1&&tf===trigger?v*.65:v*.30);
   return bar(endAt-(n-i)*span,o,c,v*.25);
  });
 }
 raw['1m']=Array.from({length:30},(_,i)=>bar(end-(30-i)*60000,p-d*(30-i)*.025,p-d*(29-i)*.025,.04));
 raw['1d']=[{time:'2026-12-15T00:00:00.000Z',open:p-d*30,close:p-d*20,high:p+100,low:p-100}];
 return {raw,now};
}
export function engineSelfTest(engine=analyseV13){
 return FRAMES.flatMap(tf=>[1,-1].map(d=>{const {raw,now}=fixture(d,tf);const s=engine(raw,now),expected=d===1?'BUY':'SELL';return {expected,actual:s.signal,pass:s.signal===expected&&s.plan?.tf===tf,tf};}));
}
