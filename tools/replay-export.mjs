// Offline integration replay of an exported OHLC JSON; no live API calls.
// Usage: node tools/replay-export.mjs /path/to/export.json 2026-12-16T08:02:05Z 2026-12-16T18:57:05Z 120
import fs from 'node:fs';
import {snapshot} from '../provider.mjs';
import {runShared} from '../shared-scan.mjs';
import {closeTime} from '../public/engine.mjs';
const [file,start,end,wait='120']=process.argv.slice(2),delay=Number(wait);
if(!file||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||!Number.isFinite(delay)||delay<0||delay>300||Date.parse(end)<Date.parse(start)||Date.parse(end)-Date.parse(start)>7*86400000)throw Error('Usage: node tools/replay-export.mjs EXPORT.json START_ISO END_ISO [delay seconds 0–300; range up to 7 days]');
const json=JSON.parse(fs.readFileSync(file,'utf8')),data=json.candles??json;let now=Date.parse(start),calls=0,sends=0,entry=null,rev=0,holds=0,errors=0,scans=0,last;
const realNow=Date.now,realFetch=globalThis.fetch,old=process.env.TWELVE_DATA_API_KEY;Date.now=()=>now;process.env.TWELVE_DATA_API_KEY='offline-mock';
const store={getWithMetadata:async()=>structuredClone(entry),setJSON:async(k,v,o)=>{if(o.onlyIfNew&&entry||o.onlyIfMatch&&o.onlyIfMatch!==entry?.etag)return{modified:false};entry={data:structuredClone(v),etag:String(++rev)};return{modified:true,etag:entry.etag};}};
globalThis.fetch=async u=>{calls++;const tf=({'1min':'1m','5min':'5m','15min':'15m','1h':'1h','4h':'4h'})[u.searchParams.get('interval')],max=+u.searchParams.get('outputsize'),values=(data[tf]??[]).filter(x=>closeTime(x,tf)<=now-delay*1000).slice(-max).reverse().map(x=>({datetime:x.time.slice(0,19).replace('T',' '),open:String(x.open),high:String(x.high),low:String(x.low),close:String(x.close)}));return Response.json({meta:{symbol:'XAU/USD'},values});};
try{for(;now<=Date.parse(end);now+=300000){last=await runShared(store,{snapshot,clock:()=>now,getSubscription:async()=>({endpoint:'offline-mock'}),send:async()=>{sends++;}});scans++;if(last.status.startsWith('DATA HOLD'))holds++;if(last.status.startsWith('SCAN ERROR'))errors++;}
 console.log(JSON.stringify({scans,calls,baselineFivePerScan:scans*5,holdScans:holds,errorScans:errors,mockPushClaims:sends,stats:last.stats,paperStats:last.paperStats,candidates:last.candidates,watches:last.watches,paper:last.paper},null,2));
}finally{Date.now=realNow;globalThis.fetch=realFetch;if(old===undefined)delete process.env.TWELVE_DATA_API_KEY;else process.env.TWELVE_DATA_API_KEY=old;}
