// Forward-only paper record. No order execution or broker fills.
const M=60000, dt=x=>Date.parse(x.time), finite=Number.isFinite;
const final=new Set(['closed','skipped','unresolved']);
export const openPaper=(p,s,now)=>({
 id:p.id,tf:p.tf,sessionExpiry:p.expiresAt,absoluteTargets:/^v1[345]:/.test(p.id??'')?p.targets:undefined,structureLevels:p.structureLevels,roomBuffer:p.roomBuffer,context:p.context,side:p.side,strategy:p.strategy,status:'pending',createdAt:now,
 entryExpected:p.entry,stop:p.stop,level:p.level,atr5:s.atr5,atr15:s.atr15,minRisk:p.minRisk,maxRisk:p.maxRisk,maxDrift:p.maxDrift,
 dueAt:(Math.floor(now/M)+1)*M,cost:.30,ratios:p.ratios??[1,1.5,2],hits:[]
});
export function updatePaper(records,rows,now){
 const closed=rows.filter(x=>dt(x)+M<=now).sort((a,b)=>dt(a)-dt(b)), byTime=new Map(closed.map(x=>[dt(x),x])),last=closed.length?dt(closed.at(-1)):-Infinity;
 return records.map(p=>{
  if(final.has(p.status))return p;
  let r={...p},d=r.side==='BUY'?1:-1;
  if(r.status==='pending'){
   if(Number.isFinite(r.sessionExpiry)&&r.dueAt+M>r.sessionExpiry)return {...r,status:'skipped',reason:'Session ended before demo entry',closedAt:now};
   if(now<r.dueAt+M)return r;
   const bar=byTime.get(r.dueAt);
   if(!bar){if(last>r.dueAt)return {...r,status:'unresolved',reason:'Missing entry minute',closedAt:now};return r;}
   const risk=(bar.open-r.stop)*d;
   if(!finite(risk)||!finite(r.atr5)||!finite(r.atr15)||risk<(r.minRisk??r.atr5*.5)||risk>(r.maxRisk??r.atr15*3)||Math.abs(bar.open-r.entryExpected)>(r.maxDrift??r.atr5*.25)||(finite(r.level)&&(bar.open-r.level)*d<0))return {...r,status:'skipped',reason:'Entry moved beyond allowed structure or slippage',closedAt:r.dueAt+M};
   if(/^v1[45]:/.test(r.id??'')&&r.structureLevels?.some(l=>l.major&&(l.price-bar.open)*d>0&&(l.price-bar.open)*d<risk+(r.roomBuffer??0)))return {...r,status:'skipped',reason:'Fill leaves insufficient room before major structure',closedAt:r.dueAt+M};
   if(r.absoluteTargets?.some((t,i)=>(t-bar.open)*d/risk<[1,1.5,2][i]-.02))return {...r,status:'skipped',reason:'Fill reduced reward to mapped targets',closedAt:r.dueAt+M};
   Object.assign(r,{status:'active',entry:bar.open,risk,target:r.absoluteTargets?.[2]??bar.open+d*risk*2,nextAt:r.dueAt,expiresAt:Number.isFinite(r.sessionExpiry)?Math.min(r.sessionExpiry,r.dueAt+480*M):r.dueAt+120*M});
  }
  for(let at=r.nextAt;at<r.expiresAt&&at+M<=now;at+=M){
   const x=byTime.get(at);
   if(!x){if(last>at)return {...r,status:'unresolved',reason:'Missing minute while tracking',closedAt:now};break;}
   let result,reason;
   if((x.open-r.stop)*d<=0){result=(x.open-r.entry)*d/r.risk;reason='Stop gap';}
   else if(d===1?x.low<=r.stop:x.high>=r.stop){result=-1;reason='Stop (stop first on ambiguity)';}
   else {
    if(r.absoluteTargets)r.targetHits=[...new Set([...(r.targetHits??[]),...r.absoluteTargets.flatMap((t,i)=>(d===1?x.high>=t:x.low<=t)?[i]:[])])];
    else r.hits=[...new Set([...(r.hits??[]),...(r.ratios??[1,1.5,2]).filter(v=>v<=2&&(d===1?x.high>=r.entry+r.risk*v:x.low<=r.entry-r.risk*v))])].sort((a,b)=>a-b);
    if(d===1?x.high>=r.target:x.low<=r.target){result=(r.target-r.entry)*d/r.risk;reason=r.absoluteTargets?'Mapped TP3 target':'2R target';}
    else if(at+M===r.expiresAt){result=(x.close-r.entry)*d/r.risk;reason=Number.isFinite(r.sessionExpiry)?'Intraday observation expiry':'120-minute expiry';}
   }
   r.nextAt=at+M;
   if(result!==undefined)return {...r,status:'closed',closedAt:at+M,r:result-r.cost/r.risk,reason};
  }
  return r;
 });
}
export function paperStats(records){
 const closed=records.filter(x=>x.status==='closed'&&finite(x.r)).sort((a,b)=>a.closedAt-b.closedAt);
 let net=0,peak=0,drawdown=0;
 for(const x of closed){net+=x.r;peak=Math.max(net,peak);drawdown=Math.max(drawdown,peak-net);}
 return {tpHits:[1,1.5,2].map((v,i)=>records.filter(x=>x.absoluteTargets?x.targetHits?.includes(i):x.hits?.includes(v)).length),total:records.length,completed:closed.length,wins:closed.filter(x=>x.r>0).length,net,drawdown,active:records.filter(x=>x.status==='pending'||x.status==='active').length,skipped:records.filter(x=>x.status==='skipped').length,unresolved:records.filter(x=>x.status==='unresolved').length};
}
