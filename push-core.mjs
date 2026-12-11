import { timingSafeEqual } from 'node:crypto';
import { session } from './public/engine.mjs';
export function authorised(token,secret){if(typeof secret!=='string'||secret.length<24||typeof token!=='string')return false;const a=Buffer.from(token),b=Buffer.from(secret);return a.length===b.length&&timingSafeEqual(a,b);}
export function validSubscription(s){try{const u=new URL(s.endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com'))&&s.endpoint.length<=2048&&typeof s.keys?.p256dh==='string'&&/^[A-Za-z0-9_-]{87}$/.test(s.keys.p256dh)&&typeof s.keys?.auth==='string'&&/^[A-Za-z0-9_-]{22}$/.test(s.keys.auth);}catch{return false;}}
export function shouldScan(now=Date.now()){const day=new Date(now).getUTCDay();return day>0&&day<6&&session(now)!=='Outside preferred window';}
export function candidatePayload(s,last){if(!s.plan||!['BUY','SELL'].includes(s.signal)||s.plan.id===last)return null;return {title:'AURUM V5 · '+s.signal+' demo candidate',body:`XAUUSD ${s.price.toFixed(2)} · score ${s.score}/100. Open app to verify fresh data, news and risk.`,tag:'aurum-candidate'};}
