import test from 'node:test';import assert from 'node:assert/strict';
import {nextWindow,isExpired,waitingState,nextPoll,countdown,SCAN_GRACE_MS} from '../public/scan-clock.mjs';
const t=Date.parse('2026-12-17T07:32:00Z'),next=t+300000;
test('2.5 minute signal expiry remains strict while ordinary five-minute idle window is distinguished',()=>{
 assert.equal(isExpired(t,t+150000),false);assert.equal(isExpired(t,t+150001),true);
 assert.equal(waitingState(t+150001,next,false),'NEXT SCAN');
 assert.equal(waitingState(t+150001,next,true),'EXPIRED');
 assert.equal(waitingState(next+SCAN_GRACE_MS+1,next,false),'SCAN DELAY');
});
test('server window and delayed recovery determine foreground poll without more provider scans',()=>{
 assert.equal(nextWindow(t+1),next);assert.equal(nextPoll(t,next,'done'),next+5000);
 assert.equal(nextPoll(t,next,'running'),t+8000);assert.equal(nextPoll(t,null,null,true),t+30000);
 assert.equal(nextPoll(next+1000,next,'done'),next+16000);
 assert.equal(countdown(t,next),'5:00');assert.equal(countdown(next,next),'Due now');
});
