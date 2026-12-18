import { timingSafeEqual } from 'node:crypto';
export function authorised(token,secret){if(typeof secret!=='string'||secret.length<24||typeof token!=='string')return false;const a=Buffer.from(token),b=Buffer.from(secret);return a.length===b.length&&timingSafeEqual(a,b);}
export function validSubscription(s){try{const u=new URL(s.endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com'))&&s.endpoint.length<=2048&&typeof s.keys?.p256dh==='string'&&/^[A-Za-z0-9_-]{87}$/.test(s.keys.p256dh)&&typeof s.keys?.auth==='string'&&/^[A-Za-z0-9_-]{22}$/.test(s.keys.auth);}catch{return false;}}

import {createHash} from 'node:crypto';
export const subscriptionFingerprint=s=>validSubscription(s)?createHash('sha256').update(JSON.stringify([s.endpoint,s.keys.p256dh,s.keys.auth])).digest('hex'):null;
export const sameSubscription=(a,b)=>{const x=subscriptionFingerprint(a);return !!x&&x===subscriptionFingerprint(b);};
export function pushFailure(e){
 const code=Number(e?.statusCode);
 const status=Number.isInteger(code)&&code>=400&&code<=599?code:null;
 const message=status===410||status===404?'Subscription expired or invalid — reset this iPhone subscription and enable again.'
 :status===401||status===403?'Push authentication rejected — reset subscription; if it persists, check server VAPID configuration.'
 :status===429?'Push service rate limit — try again later.'
 :status===413?'Push payload too large.'
 :status>=500?'Push service temporarily unavailable.'
 :'Delivery unconfirmed — check server configuration or connection.';
 return {status,message};
}
