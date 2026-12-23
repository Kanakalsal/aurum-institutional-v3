import {previousDay} from './public/engine-v13.mjs';
import {cleanRows,checkRecent} from './public/quality.mjs';
const minutes={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240,'1d':1440};
const intervals={'1m':'1min','5m':'5min','15m':'15min','1h':'1h','4h':'4h','1d':'1day'};
const FULL_INTERVAL=60*60000;
const CAPPED={"1m":1500,"5m":350,"15m":350,"1h":350,"4h":350};

// Only expose fixed descriptions and numeric status codes. Never expose URLs,
// credentials, or untrusted provider messages to the browser or logs.
function providerError(tf,r,j){
 const http=r.status;
 const code=Number(j?.code);
 const validCode=Number.isInteger(code)&&code>=100&&code<=599?code:null;
 const status=validCode??http;
 const msg=typeof j?.message==='string'?j.message.toLowerCase():'';
 let reason;
 if(http===429||status===429||/credit|rate limit|too many requests|quota/.test(msg))reason='API rate or credit limit';
 else if(http===401||status===401||/invalid api key|api key.*invalid|api key.*missing/.test(msg))reason='API authentication rejected';
 else if(http===403||status===403||/subscription|upgrade|plan|permission|not authorized/.test(msg))reason='Provider access or plan restriction';
 else if(/timezone|time zone/.test(msg))reason='Provider rejected timezone';
 else if(http===400||status===400||status===422)reason='Provider rejected request parameters';
 else if(http>=500||status>=500)reason='Provider server error';
 else if(status===404)reason='Provider data or symbol unavailable';
 else reason='Provider returned no valid candle array';
 return new Error(`${tf}: ${reason} (HTTP ${http}${validCode===null?'':`, API ${validCode}`})`);
}
async function load(tf,interval,key,cutoff,size){
 const u=new URL('https://api.twelvedata.com/time_series');
 Object.entries({symbol:'XAU/USD',interval,outputsize:String(size),timezone:'utc',apikey:key}).forEach(([k,v])=>u.searchParams.set(k,v));
 let r;
 try{r=await fetch(u,{signal:AbortSignal.timeout(10000)});}catch(e){throw new Error(`${tf}: ${['AbortError','TimeoutError'].includes(e?.name)?'Provider request timed out':'Provider network connection failed'}`);}
 let j;
 try{j=await r.json();}catch{throw new Error(`${tf}: Provider returned non-JSON response (HTTP ${r.status})`);}
 if(!r.ok||j?.status==='error'||!Array.isArray(j?.values)||!j.values.length)throw providerError(tf,r,j);
 if(j.meta?.symbol&&j.meta.symbol!=='XAU/USD')throw new Error(`${tf}: Unexpected provider symbol`);
 const candles=j.values.map(x=>({time:typeof x?.datetime==='string'?(x.datetime.length===10?x.datetime+'T00:00:00':x.datetime.replace(' ','T').replace(/Z$/,''))+'Z':'',open:Number(x?.open??NaN),high:Number(x?.high??NaN),low:Number(x?.low??NaN),close:Number(x?.close??NaN)}));
 if(candles.some(c=>!Number.isFinite(Date.parse(c.time))||![c.open,c.high,c.low,c.close].every(n=>Number.isFinite(n)&&n>0)||c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close)))throw new Error(`${tf}: Invalid provider candle data`);
 const q=cleanRows(candles,tf,minutes[tf],cutoff);if(q.rows.length<(tf==='1m'?24:1))throw Error(`${tf}: Insufficient closed history after filtering`);if(tf==='1m')checkRecent(q.rows,tf);return q;
}
const priceKeys=['open','high','low','close'];
// Latest provider values replace prior minute values; substantive revisions
// trigger an independent full verification before any new candidate.
export function mergeMinutes(previous,fresh){
 const old=new Map((previous??[]).map(x=>[x.time,x]));let overlap=0,revised=0;
 for(const x of fresh){const p=old.get(x.time);if(p){overlap++;if(priceKeys.some(k=>Math.abs(p[k]-x[k])>.02))revised++;}old.set(x.time,x);}
 return {rows:[...old.values()].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)).slice(-CAPPED['1m']),overlap,revised};
}
export async function snapshot(previous=null){
 const key=process.env.TWELVE_DATA_API_KEY?.trim();if(!key)throw Error('Set TWELVE_DATA_API_KEY in Netlify environment variables');
 const cutoff=Date.now(),old=previous?.candles??{},reuse=Array.isArray(old['1m'])&&old['1m'].length>=24;
 const full=!reuse||!Number.isFinite(previous?.lastFullAt)||cutoff-previous.lastFullAt>=FULL_INTERVAL;
 let requests=1;
 const one=await load('1m','1min',key,cutoff,full?1000:180);
 const merged=mergeMinutes(reuse?old['1m']:[],one.rows);
 const candles=Object.fromEntries(Object.keys(intervals).map(k=>[k,k==='1m'?merged.rows:old[k]??[]]));
 const warnings=[],quality={'1m':{weekend:one.weekend,unfinished:one.unfinished,duplicates:one.duplicates}};
 if(full){
  // M5 and M15 are derived from M1; higher history seeds longer context.
  const tfs=['15m','1h','4h'];if(!previousDay(old['1d'],cutoff))tfs.push('1d');requests+=tfs.length;
  const results=await Promise.allSettled(tfs.map(tf=>load(tf,intervals[tf],key,cutoff,350)));
  results.forEach((r,i)=>{const tf=tfs[i];if(r.status==='fulfilled'){candles[tf]=r.value.rows;quality[tf]={weekend:r.value.weekend,unfinished:r.value.unfinished,duplicates:r.value.duplicates};}else warnings.push(r.reason?.message??tf+' unavailable');});
 }
 if(merged.revised)warnings.push('Provider revised minute history; latest observed values used for new scans');
 return {symbol:'XAUUSD',candles,quality,warnings,cutoff,fetchedAt:Date.now(),lastFullAt:full?cutoff:previous.lastFullAt,mode:full?'M1 + HTF SEED':'M1 INCREMENTAL',requests,minuteOverlap:merged.overlap,revised:merged.revised,source:'Twelve Data closed OHLC, M15/H1/H4 reconstructed where complete; daily candle from provider; no executable bid/ask'};
}
