// Research calendar, not an exchange holiday schedule or executable broker hours.
import {weeklyOpen} from './quality.mjs?v=90';
import {session} from './engine.mjs?v=150';
const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'});
const london=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',hourCycle:'h23'});
export function tradingWindow(now){
 return Number.isFinite(now)&&weeklyOpen(now)&&Number(ny.format(now))!==17;
}
export function marketSession(now){
 if(!weeklyOpen(now))return {open:false,label:'Weekly market closure',preferred:false};
 if(!tradingWindow(now))return {open:false,label:'Daily rollover hold',preferred:false};
 const s=session(now);
 if(s!=='Outside preferred window')return {open:true,label:s,preferred:true};
 const h=Number(london.format(now));
 return {open:true,label:h<8?'Asia / pre-London':'Outside peak London / New York',preferred:false};
}
