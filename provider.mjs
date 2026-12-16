import {cleanRows,checkRecent} from './public/quality.mjs';
const minutes={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240};
const intervals={'1m':'1min','5m':'5min','15m':'15min','1h':'1h','4h':'4h'};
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
 const candles=j.values.map(x=>({time:typeof x?.datetime==='string'?x.datetime.replace(' ','T').replace(/Z$/,'')+'Z':'',open:Number(x?.open??NaN),high:Number(x?.high??NaN),low:Number(x?.low??NaN),close:Number(x?.close??NaN)}));
 if(candles.some(c=>!Number.isFinite(Date.parse(c.time))||![c.open,c.high,c.low,c.close].every(n=>Number.isFinite(n)&&n>0)||c.high<Math.max(c.open,c.close,c.low)||c.low>Math.min(c.open,c.close)))throw new Error(`${tf}: Invalid provider candle data`);
 const q=cleanRows(candles,tf,minutes[tf],cutoff);if(q.rows.length<56)throw Error(`${tf}: Insufficient closed history after filtering`);checkRecent(q.rows,tf);return q;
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
 const cutoff=Date.now(),canReuse=previous?.candles&&Object.keys(intervals).every(k=>Array.isArray(previous.candles[k])&&previous.candles[k].length>=56)&&Number.isFinite(previous.lastFullAt)&&cutoff>=previous.lastFullAt;
 let full=!canReuse||previous.needsFull||cutoff-previous.lastFullAt>=FULL_INTERVAL;
 let one,merged,requests=0;
 const request=async tf=>{requests++;return load(tf,intervals[tf],key,cutoff,tf==='1m'?(full?1000:180):350);};
 // If a scheduled full verification is due, fetch all timeframes in parallel.
 let results={};
 if(full){
  const settled=await Promise.allSettled(Object.keys(intervals).map(async tf=>[tf,await request(tf)]));
  const failures=settled.filter(x=>x.status==='rejected');if(failures.length)throw Error(failures.map(x=>x.reason?.message||'Provider failure').join(' | '));
  results=Object.fromEntries(settled.map(x=>x.value));one=results['1m'];
 }else{
  one=await request('1m');merged=mergeMinutes(previous.candles['1m'],one.rows);
  // A non-overlapping response cannot safely bridge history. Verify all higher bars
  // and obtain a fresh larger minute window on the next invocation.
  if(!merged.overlap||merged.revised){full=true;const higher=Object.keys(intervals).filter(k=>k!=='1m');const settled=await Promise.allSettled(higher.map(async tf=>[tf,await request(tf)]));
   const failures=settled.filter(x=>x.status==='rejected');if(failures.length)throw Error(failures.map(x=>x.reason?.message||'Provider failure').join(' | '));results=Object.fromEntries(settled.map(x=>x.value));results['1m']=one;
  }else results={'1m':one};
 }
 merged=merged??mergeMinutes(canReuse?previous.candles['1m']:[],one.rows);
 const candles=Object.fromEntries(Object.keys(intervals).map(tf=>[tf,tf==='1m'?merged.rows:full?results[tf].rows:previous.candles[tf].slice(-CAPPED[tf])]));
 const quality=Object.fromEntries(Object.entries(results).map(([tf,{weekend,unfinished,duplicates}])=>[tf,{weekend,unfinished,duplicates}]));
 return {symbol:'XAUUSD',candles,quality,cutoff,fetchedAt:Date.now(),lastFullAt:full?cutoff:previous.lastFullAt,mode:full?'FULL VERIFY':'INCREMENTAL',requests,minuteOverlap:merged.overlap,revised:merged.revised,needsFull:!full&&!!merged.revised,source:'Twelve Data OHLC; not executable bid/ask'};
}
