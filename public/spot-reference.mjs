export const SPOT_URL='https://api.gold-api.com/price/XAU';
export const POLL_MS=30000,MAX_AGE_MS=90000;
export function parseSpot(data,now=Date.now()){
 if(data?.symbol!=='XAU'||data.currency!=='USD'||typeof data.price!=='number'||!Number.isFinite(data.price)||data.price<=0)throw Error('Invalid gold reference');
 const at=Date.parse(data.updatedAt);
 if(!Number.isFinite(at)||at>now+5000)throw Error('Invalid reference timestamp');
 return {price:data.price,at};
}
export function spotStatus(q,now=Date.now()){
 if(!q)return 'unavailable';
 return now-q.at>MAX_AGE_MS||q.at>now+5000?'stale':'fresh';
}
export function compareSpot(q,decision,now=Date.now()){
 if(spotStatus(q,now)!=='fresh'||!decision||!Number.isFinite(decision.price)||!Number.isFinite(decision.at)||Math.abs(q.at-decision.at)>180000)return null;
 const delta=q.price-decision.price,p=decision.plan;
 const drift=p&&Number.isFinite(p.maxDrift)?Math.abs(q.price-p.entry)>p.maxDrift:false;
 return {delta,drift};
}

export function referenceMovement(previous,next,now=Date.now()){
 if(spotStatus(previous,now)!=='fresh'||spotStatus(next,now)!=='fresh'||next.at<=previous.at||next.at-previous.at>90000)return null;
 return {delta:next.price-previous.price,seconds:Math.round((next.at-previous.at)/1000)};
}
