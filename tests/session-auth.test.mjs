import test from 'node:test';import assert from 'node:assert/strict';
import {makeSession,verifySession,readCookie,sessionCookie,clearCookie,TTL_SECONDS,COOKIE} from '../session-auth.mjs';
const secret='a-random-test-secret-1234567890',other='a-different-test-secret-123456';
const now=Date.parse('2026-12-17T08:00:00Z');
test('remembered session is signed, expiring, randomized, and does not contain the password',()=>{
 const s=makeSession(secret,now);assert.notEqual(s,makeSession(secret,now));assert.ok(!s.includes(secret));
 assert.ok(verifySession(s,[secret,other],now));assert.ok(verifySession(s,[secret],now+TTL_SECONDS*1000-1000));
 assert.ok(!verifySession(s,[secret],now+TTL_SECONDS*1000));assert.ok(!verifySession(s,[other],now));assert.ok(!verifySession(s.slice(0,-1)+(s.endsWith('a')?'b':'a'),[secret],now));assert.ok(!verifySession(secret,[secret],now));assert.throws(()=>makeSession('short',now));
});
test('secure host-only cookie and logout settings',()=>{
 const s=makeSession(secret,now),cookie=sessionCookie(s);
 for(const flag of ['HttpOnly','Secure','SameSite=Strict','Path=/','Max-Age='+TTL_SECONDS])assert.ok(cookie.includes(flag));
 assert.ok(!cookie.includes('Domain='));assert.equal(readCookie('foo=x; '+COOKIE+'='+s+'; bar=y'),s);assert.match(clearCookie(),/Max-Age=0/);
});
