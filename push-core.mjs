import { timingSafeEqual } from 'node:crypto';
import { session } from './public/engine.mjs';
export function authorised(token,secret){if(typeof secret!=='string'||secret.length<24||typeof token!=='string')return false;const a=Buffer.from(token),b=Buffer.from(secret);return a.length===b.length&&timingSafeEqual(a,b);}
export function validSubscription(s){try{const u=new URL(s.endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com'))&&s.endpoint.length<=2048&&typeof s.keys?.p256dh==='string'&&/^[A-Za-z0-9_-]{87}$/.test(s.keys.p256dh)&&typeof s.keys?.auth==='string'&&/^[A-Za-z0-9_-]{22}$/.test(s.keys.auth);}catch{return false;}}
// V6: pause background market scanning until the server lock is integrated.
export function shouldScan(){return false;}
export function candidatePayload(){return null;}
