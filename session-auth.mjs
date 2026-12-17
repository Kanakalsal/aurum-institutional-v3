import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
export const COOKIE='__Host-snowrain-session';
export const TTL_SECONDS=7*24*60*60;
const good=s=>typeof s==='string'&&s.length>=24;
const mac=(body,secret)=>createHmac('sha256',secret).update('snowrain-market-v81:'+body).digest('base64url');
export function makeSession(secret,now=Date.now()){
 if(!good(secret))throw Error('Invalid login configuration');
 const body=Math.floor(now/1000+TTL_SECONDS)+'.'+randomBytes(24).toString('base64url');
 return body+'.'+mac(body,secret);
}
export function verifySession(token,secrets,now=Date.now()){
 if(typeof token!=='string'||!/^\d{10,12}\.[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/.test(token))return false;
 const [exp,nonce,sig]=token.split('.'),n=Math.floor(now/1000);
 if(Number(exp)<=n||Number(exp)>n+TTL_SECONDS)return false;
 const input=Buffer.from(sig);
 return secrets.filter(good).some(s=>{const expected=Buffer.from(mac(exp+'.'+nonce,s));return expected.length===input.length&&timingSafeEqual(expected,input);});
}
export function readCookie(header){
 return (header??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)??'';
}
export function sessionCookie(token){
 return COOKIE+'='+token+'; Path=/; Max-Age='+TTL_SECONDS+'; HttpOnly; Secure; SameSite=Strict';
}
export function clearCookie(){
 return COOKIE+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict';
}
