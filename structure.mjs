// Confirmed swing structure only: each pivot needs two closed candles on its right.
// Event history is evaluated sequentially; the algorithm never labels an earlier break
// with a pivot that was not yet confirmed then.
const tolerance=.02;
export function structure(rows,wing=2){
 if(!Array.isArray(rows)||!Number.isInteger(wing)||wing<1)return {pivots:[],events:[],bias:'UNDEFINED'};
 const pivots=[],events=[],latest={H:null,L:null};let breakDir=0;
 const bodyBias=()=>{const h=latest.H?.label,l=latest.L?.label;return h==='HH'&&l==='HL'?1:h==='LH'&&l==='LL'?-1:0;};
 for(let i=0;i<rows.length;i++){
  const x=rows[i];if(i>=wing*2){
   const k=i-wing,p=rows[k],neighbors=rows.slice(k-wing,k+wing+1).filter((_,j)=>j!==wing);
   for(const type of ['H','L']){
    const field=type==='H'?'high':'low',is=type==='H'?neighbors.every(z=>p.high>z.high):neighbors.every(z=>p.low<z.low);
    if(!is)continue;const prev=latest[type],delta=prev?p[field]-prev.price:0;
    const label=!prev?type:Math.abs(delta)<=tolerance?(type==='H'?'EH':'EL'):type==='H'?(delta>0?'HH':'LH'):(delta>0?'HL':'LL');
    const point={index:k,confirmedAt:i,time:p.time,price:p[field],type,label,broken:false,swept:false};pivots.push(point);latest[type]=point;
   }
  }
  for(const type of ['H','L']){
   const p=latest[type];if(!p||p.broken||i<=p.confirmedAt)continue;
   const dir=type==='H'?1:-1,closeBreak=(x.close-p.price)*dir>tolerance,wickBreak=((type==='H'?x.high:x.low)-p.price)*dir>tolerance;
   if(closeBreak){const prior=breakDir||bodyBias();const kind=prior?(prior!==dir?'CHoCH?':'BOS'):'BREAK';events.push({index:i,time:x.time,kind,dir,price:p.price,levelType:type});p.broken=true;breakDir=dir;}
   else if(wickBreak&&!p.swept){events.push({index:i,time:x.time,kind:'SWEEP',dir,price:p.price,levelType:type});p.swept=true;}
  }
 }
 const b=bodyBias();
 return {pivots,events,bias:b===1?'UP STRUCTURE':b===-1?'DOWN STRUCTURE':'MIXED / UNCONFIRMED',high:latest.H,low:latest.L,lastBreak:breakDir===1?'UP':breakDir===-1?'DOWN':'NONE'};
}
// Observed session levels from the available 15m history, in London local time.
// No inferred candles and no assertion that provider sessions are complete.
const london=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clock=t=>Object.fromEntries(london.formatToParts(t).map(x=>[x.type,x.value]));
const day=p=>p.year+'-'+p.month+'-'+p.day;
const range=rows=>rows.length?{high:Math.max(...rows.map(x=>x.high)),low:Math.min(...rows.map(x=>x.low)),count:rows.length}:null;
export function sessionLevels(rows,now){
 const today=day(clock(now)),groups=new Map();
 for(const x of rows){const p=clock(Date.parse(x.time)),d=day(p),min=Number(p.hour)*60+Number(p.minute);if(d>today)continue;const g=groups.get(d)??[];g.push({x,min});groups.set(d,g);}
 const current=groups.get(today)??[],prior=[...groups.keys()].filter(d=>d<today).sort().at(-1);
 return {today,priorDate:prior??null,prior:range((groups.get(prior)??[]).map(x=>x.x)),asia:range(current.filter(x=>x.min<480).map(x=>x.x)),london:range(current.filter(x=>x.min>=480&&x.min<960).map(x=>x.x)),day:range(current.map(x=>x.x))};
}

// Three closed, contiguous candles. Only zones still unfilled/partly filled are shown.
// A gap in history resets the zone set (the intervening fills are unknown).
const barMs={'1m':60000,'5m':300000,'15m':900000,'1h':3600000,'4h':14400000};
function validBar(c){return c&&[c.open,c.high,c.low,c.close].every(Number.isFinite)&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high)&&Number.isFinite(Date.parse(c.time));}
export function contiguousTail(rows,tf){
 if(!Array.isArray(rows)||!barMs[tf])return [];
 let start=rows.length;
 for(let i=rows.length-1;i>=0;i--){
  if(!validBar(rows[i])||(i<rows.length-1&&Date.parse(rows[i+1].time)-Date.parse(rows[i].time)!==barMs[tf]))break;
  start=i;
 }
 return rows.slice(start);
}
export function fairValueGaps(rows,tf){
 const tail=contiguousTail(rows,tf),offset=rows.length-tail.length;
 let zones=[];
 for(let i=0;i<tail.length;i++){
  const c=tail[i];
  zones=zones.map(z=>{
   const remaining=z.side==='BULL'?Math.min(z.remainingHigh,c.low):Math.max(z.remainingLow,c.high);
   return z.side==='BULL'?{...z,remainingHigh:remaining}:{...z,remainingLow:remaining};
  }).filter(z=>z.remainingHigh-z.remainingLow>1e-8);
  if(i<2)continue;
  const a=tail[i-2];let side,low,high;
  if(c.low>a.high+1e-8){side='BULL';low=a.high;high=c.low;}
  else if(c.high<a.low-1e-8){side='BEAR';low=c.high;high=a.low;}
  else continue;
  zones.push({side,low,high,remainingLow:low,remainingHigh:high,index:offset+i,time:c.time});
 }
 return zones.map(z=>({...z,fill:Math.max(0,Math.min(1,1-(z.remainingHigh-z.remainingLow)/(z.high-z.low)))}));
}
// OHLC-only candle pressure: directional body divided by total candle range.
// No volume, trades, order book, bid/ask or delta is inferred.
export function candlePressure(rows,tf,lookback=20){
 const a=contiguousTail(rows,tf).slice(-lookback);
 if(a.length<5)return {count:a.length,net:0,up:0,down:0,flat:a.length,label:'INSUFFICIENT'};
 const net=a.reduce((s,c)=>s+(c.high>c.low?(c.close-c.open)/(c.high-c.low):0),0)/a.length;
 const up=a.filter(c=>c.close>c.open).length,down=a.filter(c=>c.close<c.open).length;
 return {count:a.length,net,up,down,flat:a.length-up-down,label:net>.15?'BUYING PRESSURE':net<-.15?'SELLING PRESSURE':'MIXED PRESSURE'};
}
