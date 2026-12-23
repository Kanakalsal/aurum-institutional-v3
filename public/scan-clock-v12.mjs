export const CANDIDATE_TTL_MS=90000,SCAN_PERIOD_MS=60000,SCAN_OFFSET_MS=12000,SCAN_GRACE_MS=45000;
export const nextWindow=now=>(Math.floor(now/60000)+1)*60000;
export const isExpired=(at,now)=>!Number.isFinite(at)||!Number.isFinite(now)||now-at>CANDIDATE_TTL_MS;
export function waitingState(now,nextAt,hadCandidate){return !Number.isFinite(nextAt)||now>nextAt+SCAN_GRACE_MS?'SCAN DELAY':hadCandidate?'EXPIRED':'NEXT SCAN';}
export function nextPoll(now,nextAt,stage,failed=false){if(failed)return now+30000;if(stage==='running')return now+8000;return Number.isFinite(nextAt)?Math.max(now+5000,nextAt+12000):nextWindow(now)+12000;}
export function countdown(now,nextAt){if(!Number.isFinite(nextAt))return '—';const s=Math.max(0,Math.ceil((nextAt-now)/1000));return s?Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):'Due now';}
