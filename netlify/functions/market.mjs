export default async () => {
 const key=process.env.TWELVE_DATA_API_KEY;
 try {
 if(!key) throw Error('Set TWELVE_DATA_API_KEY in Netlify environment variables');
 const candles={};
 for(const [tf,interval] of Object.entries({'5m':'5min','15m':'15min','1h':'1h','4h':'4h'})){
 const u=new URL('https://api.twelvedata.com/time_series'); Object.entries({symbol:'XAU/USD',interval,outputsize:'60',timezone:'UTC',apikey:key}).forEach(([k,v])=>u.searchParams.set(k,v));
 const r=await fetch(u); const j=await r.json(); if(!r.ok||!Array.isArray(j.values))throw Error('Provider unavailable or plan/rate limit does not support gold candles');
 candles[tf]=j.values.reverse().map(x=>({time:x.datetime.replace(' ','T')+'Z',open:+x.open,high:+x.high,low:+x.low,close:+x.close}));
 }
 return Response.json({symbol:'XAUUSD',candles,source:'Twelve Data candle closes; not executable bid/ask'}, {headers:{'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:e.message},{status:503});}
};
