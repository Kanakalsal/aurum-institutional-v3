// Conservative research calendar: New York time; excludes the weekly closure.
// Not an exchange holiday calendar or a guarantee of broker trading hours.
const ny=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function weeklyOpen(t){const p=Object.fromEntries(ny.formatToParts(t).map(x=>[x.type,x.value]));const m=+p.hour*60+ +p.minute;return p.weekday!=='Sat'&&!(p.weekday==='Sun'&&m<1080)&&!(p.weekday==='Fri'&&m>=1020);}
export function cleanRows(rows,tf,minutes,now){
 if(!Array.isArray(rows))throw Error('Missing '+tf+' data');
 const seen=new Map();let weekend=0,unfinished=0,duplicates=0;
 for(const x of rows){const t=Date.parse(x?.time);if(!Number.isFinite(t)||![x.open,x.high,x.low,x.close].every(v=>Number.isFinite(v)&&v>0)||x.high<Math.max(x.open,x.close,x.low)||x.low>Math.min(x.open,x.close))throw Error('Invalid '+tf+' OHLC');
 if(t>now+60000)throw Error('Future '+tf+' timestamp');
 if(t+minutes*60000>now){unfinished++;continue;}
 // Drop bars starting in the weekly closure, including partially reopened higher-timeframe bars.
 if(!weeklyOpen(t)){weekend++;continue;}
 const old=seen.get(t);if(old){if(['open','high','low','close'].some(k=>old[k]!==x[k]))throw Error('Conflicting duplicate '+tf+' timestamp');duplicates++;continue;}
 seen.set(t,{time:new Date(t).toISOString(),open:x.open,high:x.high,low:x.low,close:x.close});}
 return {rows:[...seen.values()].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)),weekend,unfinished,duplicates};
}
export function checkRecent(rows,tf){const limit={'1m':12,'5m':6,'15m':4}[tf];if(!limit)return;const a=rows.slice(-limit);if(a.length===limit&&a.every(x=>x.open===a[0].open))throw Error('Suspicious repeated '+tf+' opening prices — verify provider feed');}
