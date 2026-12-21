// Keep entry freshness separate from the scheduled analysis window.
export const CANDIDATE_TTL_MS=150000;
export const SCAN_PERIOD_MS=300000;
export const SCAN_OFFSET_MS=120000;
export const SCAN_GRACE_MS=75000; // +3m recovery and a short execution allowance
export function nextWindow(now){
 return (Math.floor((now-SCAN_OFFSET_MS)/SCAN_PERIOD_MS)+1)*SCAN_PERIOD_MS+SCAN_OFFSET_MS;
}
export function isExpired(at,now){return !Number.isFinite(at)||!Number.isFinite(now)||now-at>CANDIDATE_TTL_MS;}
export function waitingState(now,nextAt,hadCandidate){
 if(!Number.isFinite(nextAt)||now>nextAt+SCAN_GRACE_MS)return 'SCAN DELAY';
 if(hadCandidate)return 'EXPIRED';
 return 'NEXT SCAN';
}
// One shared server window may already be complete; do not request provider data independently.
export function nextPoll(now,nextAt,stage,failed=false){
 if(failed)return now+30000;
 if(stage==='running')return now+8000;
 if(Number.isFinite(nextAt))return nextAt>now?nextAt+5000:now+15000;
 return nextWindow(now)+5000;
}
export function countdown(now,nextAt){
 if(!Number.isFinite(nextAt))return '—';
 const secs=Math.max(0,Math.ceil((nextAt-now)/1000));
 return secs?Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'):'Due now';
}
