// Rule-based order-block proxy: last opposite candle before a displacement
// through an already-confirmed swing. Track touches and close invalidation.
import {structure,contiguousTail,fairValueGaps} from './structure.mjs?v=90';
export function orderBlocks(rows,tf){
 const tail=contiguousTail(rows,tf),offset=rows.length-tail.length,st=structure(tail),zones=[];
 for(const e of st.events){
  if(e.kind==='SWEEP'||e.index<5)continue;
  const i=e.index,b=tail[i],prior=tail.slice(Math.max(0,i-14),i),v=prior.reduce((s,x)=>s+x.high-x.low,0)/prior.length;
  if(!(v>0)||(b.close-b.open)*e.dir<v*.65)continue;
  let j=i-1;for(;j>=Math.max(0,i-5);j--)if((tail[j].close-tail[j].open)*e.dir<0)break;
  if(j<Math.max(0,i-5))continue;
  const ob=tail[j],side=e.dir===1?'BULL':'BEAR',low=ob.low,high=ob.high;
  let touches=0,invalid=false;for(const x of tail.slice(i+1)){
   if(e.dir===1?x.close<low:x.close>high){invalid=true;break;}
   if(x.low<=high&&x.high>=low)touches++;
  }
  if(!invalid)zones.push({side,low,high,index:offset+j,confirmedIndex:offset+i,time:ob.time,confirmedAt:b.time,touches});
 }
 return zones;
}
export function activeZones(rows,tf){return [...fairValueGaps(rows,tf).map(z=>({...z,kind:'FVG',low:z.remainingLow,high:z.remainingHigh,id:'FVG:'+z.time})),...orderBlocks(rows,tf).map(z=>({...z,kind:'Order block',id:'OB:'+z.confirmedAt+':'+z.time}))];}
