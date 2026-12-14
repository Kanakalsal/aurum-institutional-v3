import {cleanRows,checkRecent} from '../../public/quality.mjs';
const minutes={'1m':1,'5m':5,'15m':15,'1h':60,'4h':240};
const intervals={'1m':'1min','5m':'5min','15m':'15min','1h':'1h','4h':'4h'};
let cached=null,inflight=null;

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
async function load(tf,interval,key,cutoff){
 const u=new URL('https://api.twelvedata.com/time_series');
 Object.entries({symbol:'XAU/USD',interval,outputsize:tf==='1m'?'1000':'350',timezone:'utc',apikey:key}).forEach(([k,v])=>u.searchParams.set(k,v));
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
export async function snapshot(){
 if(cached&&Date.now()-cached.fetchedAt<55000)return cached;
 if(inflight)return inflight;
 inflight=(async()=>{
  const key=process.env.TWELVE_DATA_API_KEY?.trim();
  if(!key)throw new Error('Set TWELVE_DATA_API_KEY in Netlify environment variables');
  const cutoff=Date.now();const entries=Object.entries(intervals);
  const results=await Promise.allSettled(entries.map(([tf,interval])=>load(tf,interval,key,cutoff)));
  const failures=results.filter(r=>r.status==='rejected');
  if(failures.length){const message=failures.map(r=>r.reason?.message||'Unknown provider failure').join(' | ');console.warn('Market snapshot rejected:',message);throw new Error(message);}
  const candles=Object.fromEntries(entries.map(([tf],i)=>[tf,results[i].value.rows]));
  const quality=Object.fromEntries(entries.map(([tf],i)=>{const {weekend,unfinished,duplicates}=results[i].value;return [tf,{weekend,unfinished,duplicates}];}));
  return cached={symbol:'XAUUSD',candles,quality,cutoff,fetchedAt:Date.now(),source:'Twelve Data OHLC; not executable bid/ask'};
 })();
 try{return await inflight;}finally{inflight=null;}
}
export default async req=>{
 if(process.env.AURUM_ACCESS_TOKEN&&req.headers.get('x-aurum-token')!==process.env.AURUM_ACCESS_TOKEN)return Response.json({error:'Access token required'},{status:401,headers:{'Cache-Control':'no-store'}});
 try{return Response.json(await snapshot(),{headers:{'Cache-Control':'no-store'}});}catch(e){return Response.json({error:e.message},{status:503,headers:{'Cache-Control':'no-store'}});}
};
