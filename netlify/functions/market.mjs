const intervals={'1m':'1min','5m':'5min','15m':'15min','1h':'1h','4h':'4h'};
let cached=null,inflight=null;
export async function snapshot(){
 if(cached&&Date.now()-cached.fetchedAt<55000)return cached;
 if(inflight)return inflight;
 inflight=(async()=>{const key=process.env.TWELVE_DATA_API_KEY;if(!key)throw Error('Set TWELVE_DATA_API_KEY in Netlify environment variables');const candles={};
 await Promise.all(Object.entries(intervals).map(async([tf,interval])=>{const u=new URL('https://api.twelvedata.com/time_series');Object.entries({symbol:'XAU/USD',interval,outputsize:tf==='1m'?'1000':'350',timezone:'UTC',apikey:key}).forEach(([k,v])=>u.searchParams.set(k,v));let r,j;try{r=await fetch(u,{signal:AbortSignal.timeout(10000)});j=await r.json();}catch{throw Error('Provider connection failed ('+tf+')');}if(!r.ok||!Array.isArray(j.values))throw Error('Provider unavailable / plan or credit limit ('+tf+')');candles[tf]=j.values.map(x=>({time:x.datetime.replace(' ','T').replace(/Z$/,'')+'Z',open:+x.open,high:+x.high,low:+x.low,close:+x.close})).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));}));
 return cached={symbol:'XAUUSD',candles,fetchedAt:Date.now(),source:'Twelve Data OHLC; not executable bid/ask'};})();try{return await inflight;}finally{inflight=null;}
}
export default async req=>{if(process.env.AURUM_ACCESS_TOKEN&&req.headers.get('x-aurum-token')!==process.env.AURUM_ACCESS_TOKEN)return Response.json({error:'Access token required'},{status:401});try{return Response.json(await snapshot(),{headers:{'Cache-Control':'no-store'}});}catch(e){return Response.json({error:e.message},{status:503,headers:{'Cache-Control':'no-store'}});}};
