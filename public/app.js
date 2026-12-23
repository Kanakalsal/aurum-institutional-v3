import {analyseV14} from './engine-v14.mjs?v=140';
import {SPOT_URL,POLL_MS,parseSpot,spotStatus,compareSpot,referenceMovement} from './spot-reference.mjs?v=110';
import {engineSelfTest} from './sample-v13.mjs?v=130';
import {orderBlocks} from './zones-v9.mjs?v=90';
import {structure,sessionLevels,fairValueGaps,candlePressure} from './structure.mjs?v=90';
import {replay} from './replay.mjs?v=140';
import {size,displayStatus,checkQuote,session} from './engine.mjs?v=140';
import {isExpired,nextWindow,nextPoll,waitingState,countdown} from './scan-clock-v12.mjs?v=120';
const $=id=>document.getElementById(id),fmt=x=>Number(x).toFixed(2),money=x=>'$'+fmt(x);let raw=null,current=null,reg=null,busy=false,timer=null,riskResult=null,lastServer=null,pollAt=null,phoneError=null,lastFetchAt=null,expiredDecision=null,authBlocked=false,fetchingToken=null;
const get=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
const mode=$('mode');mode.value=get('snowrain-v140-replay-mode','Day trading V14');if(!['Day trading V14','Day trading V13','Structure & timing V12','Structure & timing V11','Structure & timing V10','Multi-timeframe V9','Responsive','Price Action','Adaptive','Conservative','Balanced','Aggressive'].includes(mode.value))mode.value='Day trading V14';mode.onchange=()=>{put('snowrain-v140-replay-mode',mode.value);$('testout').textContent='Replay mode changed. Run a new replay.';};
let mappedRiskPlan=null;
let signalLog=[],lastRecorded=get('snowrain-v130-last-entry',null);
const validPlan=p=>p&&['BUY','SELL'].includes(p.side)&&[p.entry,p.stop,...(p.targets??[])].every(Number.isFinite)&&p.targets?.length===3;
function retainPlan(p,at=Date.now()){if(!validPlan(p))return;if(lastRecorded&&Number(lastRecorded.at)>at)return;lastRecorded={id:p.id,side:p.side,tf:p.tf,strategy:p.strategy,entry:p.entry,stop:p.stop,targets:p.targets,ratios:p.ratios,targetSources:p.targetSources,at};put('snowrain-v130-last-entry',lastRecorded);}

function historicalText(x){
 return `${new Date(x.at).toLocaleString()} · ${x.side} · ${x.strategy}\nEntry ${fmt(x.entry)} | SL ${fmt(x.stop)}\nTP1 ${fmt(x.targets?.[0])} · TP2 ${fmt(x.targets?.[1])} · TP3 ${fmt(x.targets?.[2])}\n${x.delivery??'Delivery unknown'}`;
}
function showSignals(){
 $('signalLog').textContent=signalLog.length?signalLog.slice(-30).reverse().map(historicalText).join('\n\n'):'No recorded server demo candidates yet.';
 $('latestSignal').textContent=signalLog.length?historicalText(signalLog.at(-1)):'No recorded candidates yet.';
}
showSignals();
function paintEntry(p){
 const active=!!p;
 if(active)retainPlan(p,p.confirmationAt??Date.now());
 const shown=active?p:validPlan(lastRecorded)?lastRecorded:null;
 for(const [id,val] of [['entryValue',shown?.entry],['stopValue',shown?.stop],['tp1Value',shown?.targets?.[0]],['tp2Value',shown?.targets?.[1]],['tp3Value',shown?.targets?.[2]]])$(id).textContent=shown&&Number.isFinite(val)?fmt(val):'—';
 for(const [id,v] of [['stopDistance',shown?.stop],['tp1Distance',shown?.targets?.[0]],['tp2Distance',shown?.targets?.[1]],['tp3Distance',shown?.targets?.[2]]])$(id).textContent=shown&&Number.isFinite(v)?fmt(Math.abs(v-shown.entry))+' USD/oz'+(id.startsWith('tp')&&shown.targetSources?.[Number(id[2])-1]?' · '+shown.targetSources[Number(id[2])-1]:''):'—';
 const room=$('roomNote');room.hidden=!active||!Number.isFinite(p.roomToTarget)||p.roomToTarget>=(p.ratios?.[2]??2);room.textContent=room.hidden?'':'Nearby historical level before TP3 ('+fmt(p.roomToTarget)+'R). '+(p.roomToTarget<1?'Minor structure before TP1; price may react. ':'')+'Targets are projections, not guaranteed. ';
 $('entryGrid').classList.toggle('inactive',!shown);$('lastCandidate').hidden=!!shown;
 $('planFreshness').textContent=active?p.side+' · '+(p.timing??'demo candidate')+' · stop '+fmt(Math.abs(p.entry-p.stop))+' USD/oz · '+(p.stopSource??'Structure stop')+(p.context?' · '+p.context:''):shown?'HISTORICAL · '+shown.side+' · '+(shown.strategy??shown.tf??'Last setup')+' · '+new Date(shown.at).toLocaleString()+' · '+(lastServer?.paper?.find(x=>x.id===shown.id)?.status?.toUpperCase()??'RECORDED / EXPIRED')+' · Not a new entry':'No recorded candidate yet';
}
paintEntry(null);
function paintDirection(d,historical=false){
 const e=$('marketDirection');
 e.textContent=d===1?'RISING':d===-1?'FALLING':d===0?'SIDEWAYS / MIXED':'—';
 if(historical&&Number.isFinite(d))e.textContent+=' · last scan';
 e.className=d===1?'buy':d===-1?'sell':'';
}
function simpleNote(s,status=''){
 if(status.startsWith('PAUSED'))return 'Alerts paused manually.';
 if(s.plan)return s.plan.strategy+' · Confirmed technical demo candidate. Check MT5 quote, news, open exposure and risk; not an instruction to add a trade.';
 if(s.reason?.includes('candidate tracked'))return 'Tracking one demo candidate until stop, TP3 or expiry.'+(s.watch?' '+s.watch.side+' WATCH: '+s.watch.strategy+' — not a new entry.':'');
 if(s.reason?.includes('already recorded'))return 'Duplicate / same-side cooldown. Waiting for a distinct setup.';
 if(s.reason?.includes('Opposing'))return 'BUY and SELL setups conflict. Waiting.';
 if(s.watch)return s.watch.side+' WATCH · Possible setup, not a confirmed entry. '+(s.watch.strategy??'')+' · '+(s.watch.reason??'');
 if(s.session==='Outside preferred window')return 'Outside the preferred signal session.';
 if(s.reason?.includes('Fresh non-chasing')||s.reason?.includes('non-chasing entry'))return 'Waiting — setup is absent or entry is no longer within bounds.';
 return s.reason??'No confirmed entry yet. Next scan will check again.';
}
$('navHealth').onclick=()=>{$('healthDrawer').open=true;};$('navMore').onclick=()=>{$('advanced').open=true;};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>reg=r).catch(()=>{});
function paintTimeframes(s){const el=$('tfCards');el.replaceChildren();for(const tf of ['15m','1h','4h']){const q=s?.perTf?.[tf],b=document.createElement('div'),h=document.createElement('strong'),k=document.createElement('span'),p=document.createElement('small'),r=document.createElement('small');b.className='tf-card';h.textContent={'15m':'15m · Entry','1h':'1h · Setup','4h':'4h · Direction / setup'}[tf];k.textContent=q?.status??'—';k.className=q?.status?.includes('BUY')?'buy':q?.status?.includes('SELL')?'sell':'';p.textContent=q?(q.available?((q.bias===1?'RISING':q.bias===-1?'FALLING':'MIXED')+' · '+q.structure+' · '+q.high+'/'+q.low):'Data unavailable'):'Awaiting validated data';r.textContent=q?q.setup+(Number.isFinite(q.level)?' @ '+fmt(q.level):'')+' · '+q.reason:'';b.append(h,k,p,r);el.append(b);}}
function clearMarket(message){paintTimeframes(null);paintDirection(null);current=null;expiredDecision=null;$('price').textContent='—';$('stamp').textContent='No current market data';$('signal').textContent='WAIT';$('signal').className='pill';$('marketnote').textContent=message;$('chart').replaceChildren();renderStructure();if(raw)$('structureStatus').textContent='Unvalidated for signals · '+$('structureStatus').textContent;$('bias').replaceChildren();$('score').textContent='— / 100';$('meter').value=0;$('checks').replaceChildren();$('opportunities').replaceChildren();$('details').textContent='No validated snapshot.';$('plan').textContent='';paintEntry(null);$('usePlan').disabled=true;$('brokerQuote').disabled=true;$('quoteResult').textContent='No fresh demo candidate.';$('test').disabled=!raw;}
const obToggle=$('showOB');obToggle.checked=get('snowrain-v90-ob',true)!==false;obToggle.onchange=()=>{put('snowrain-v90-ob',obToggle.checked);renderStructure();};
const tfSelect=$('chartTf');const fvgToggle=$('showFvg');fvgToggle.checked=get('snowrain-v81-fvg',true)!==false;fvgToggle.onchange=()=>{put('snowrain-v81-fvg',fvgToggle.checked);renderStructure();};
function renderLevels(){const rows=raw?.["15m"];if(!rows?.length){$("sessionLevels").textContent="Refresh market to see observed session ranges.";return;}const q=sessionLevels(rows,Date.now()),pd=current?.previousDay??lastServer?.decision?.previousDay;const target=$("sessionLevels");target.replaceChildren();for(const [name,r] of [["Previous daily candle (UTC) "+(pd?.date??""),pd],["Observed prior session "+(q.priorDate??""),q.prior],["Asia 00:00–08:00 UK",q.asia],["London 08:00–16:00 UK",q.london],["Today observed",q.day]]){const e=document.createElement("div"),a=document.createElement("strong"),b=document.createElement("span");e.className="level-row";a.textContent=name;b.textContent=r?fmt(r.low)+" – "+fmt(r.high)+(Number.isFinite(r.count)?" ("+r.count+" bars)":""):"—";e.append(a,b);target.append(e);}}
function renderStructure(){
 renderLevels();
 const tf=tfSelect.value||'15m',full=raw?.[tf],svg=$('chart');svg.replaceChildren();
 if(!full?.length){$('obList').textContent='Awaiting closed candles.';$('fvgList').textContent='Awaiting closed candles.';$('pressureResult').textContent='Awaiting closed candles.';$('pressureFill').style.width='0';$('structureStatus').textContent='Refresh market to see confirmed swings.';$('structureEvents').textContent='No structure events.';return;}
 const data=full.slice(-80),start=full.length-data.length,st=structure(full),max=Math.max(...data.map(x=>x.high)),min=Math.min(...data.map(x=>x.low)),span=max-min||1,y=v=>22+146*(max-v)/span,x=i=>5+i*278/Math.max(1,data.length-1);
 const add=(tag,attrs,label)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);if(label)n.textContent=label;svg.append(n);return n;};
 const zones=fairValueGaps(full,tf).filter(z=>z.index>=start).slice(-5);
 if(fvgToggle.checked)for(const z of zones){const xx=x(z.index-start),top=y(z.remainingHigh),bot=y(z.remainingLow),col=z.side==='BULL'?'#51d6a0':'#ff858b';add('rect',{x:xx,y:top,width:Math.max(3,289-xx),height:Math.max(1,bot-top),fill:col,'fill-opacity':.14,stroke:col,'stroke-opacity':.55,'stroke-width':.5});}
 const obs=orderBlocks(full,tf).filter(z=>z.index>=start).slice(-5);if(obToggle.checked)for(const z of obs){const xx=x(z.index-start),top=y(z.high),bot=y(z.low),col=z.side==='BULL'?'#68b9ed':'#e6a377';add('rect',{x:xx,y:top,width:Math.max(3,289-xx),height:Math.max(1,bot-top),fill:col,'fill-opacity':.09,stroke:col,'stroke-dasharray':'2 2','stroke-width':.8});}const obTarget=$('obList');obTarget.replaceChildren();if(!obs.length)obTarget.textContent='No active order blocks in displayed history.';for(const z of [...obs].reverse()){const e=document.createElement('div'),a=document.createElement('strong'),b=document.createElement('span');e.className='level-row';a.className=z.side==='BULL'?'buy':'sell';a.textContent=(z.side==='BULL'?'Bullish':'Bearish')+' OB';b.textContent=fmt(z.low)+' – '+fmt(z.high)+' · '+z.touches+' touched bars';e.append(a,b);obTarget.append(e);}
 const gapTarget=$('fvgList');gapTarget.replaceChildren();
 if(!zones.length)gapTarget.textContent='No active gaps in the displayed candle window.';
 for(const z of [...zones].reverse()){const e=document.createElement('div'),a=document.createElement('strong'),b=document.createElement('span');e.className='level-row';a.className=z.side==='BULL'?'buy':'sell';a.textContent=(z.side==='BULL'?'Bullish':'Bearish')+' FVG';b.textContent=fmt(z.remainingLow)+' – '+fmt(z.remainingHigh)+' · '+Math.round(z.fill*100)+'% filled';e.append(a,b);gapTarget.append(e);}
 const pressure=candlePressure(full,tf);$('pressureResult').textContent=pressure.label+' · '+pressure.up+' up / '+pressure.down+' down / '+pressure.flat+' flat · '+pressure.count+' candles';const fill=$('pressureFill');fill.style.width=(Math.abs(pressure.net)*50)+'%';fill.style.left=(pressure.net<0?50+pressure.net*50:50)+'%';fill.style.background=pressure.net<0?'#ff8d99':'#63ddb0';
 for(let i=0;i<4;i++){const yy=22+146*i/3;add('line',{x1:0,x2:289,y1:yy,y2:yy,stroke:'#2A3B4B','stroke-dasharray':'3 4'});add('text',{x:293,y:yy+3,fill:'#aab6c6','font-size':8},fmt(max-span*i/3));}
 data.forEach((c,i)=>{const co=c.close>=c.open?'#51d6a0':'#ff858b',xx=x(i);add('line',{x1:xx,x2:xx,y1:y(c.high),y2:y(c.low),stroke:co,'stroke-width':.9});add('rect',{x:xx-1.3,y:Math.min(y(c.close),y(c.open)),width:2.6,height:Math.max(1,Math.abs(y(c.close)-y(c.open))),fill:co});});
 for(const p of [st.high,st.low])if(p&&p.price>=min&&p.price<=max){add('line',{x1:0,x2:289,y1:y(p.price),y2:y(p.price),stroke:'#dab772','stroke-dasharray':'4 3','stroke-opacity':.65});}
 const labels=st.pivots.filter(p=>p.index>=start).slice(-9);
 for(const p of labels){const xx=x(p.index-start),yy=y(p.price),col=p.label==='HH'||p.label==='HL'?'#7bedb7':p.label==='LH'||p.label==='LL'?'#ff9f9f':'#e4c47f';add('circle',{cx:xx,cy:yy,r:2.3,fill:col});add('text',{x:Math.max(9,Math.min(272,xx)),y:p.type==='H'?Math.max(10,yy-5):Math.min(185,yy+11),fill:col,'font-size':9,'text-anchor':'middle','font-weight':700,stroke:'#0b111a','stroke-width':2,'paint-order':'stroke'},p.label);}
 for(const e of st.events.filter(e=>e.index>=start).slice(-6)){const c=data[e.index-start];if(c)add('circle',{cx:x(e.index-start),cy:y(c.close),r:2.6,fill:e.kind==='SWEEP'?'#eac77c':'#9dbdff',stroke:'#111a25','stroke-width':1});}
 add('text',{x:5,y:199,fill:'#a6b5c6','font-size':9},tf+' · closed candles · confirmed swings');
 $('structureStatus').textContent=(expiredDecision?'Historical · ':!current?'Unvalidated · ':'')+st.bias+' · last confirmed H '+(st.high?fmt(st.high.price)+' ('+st.high.label+')':'—')+' · L '+(st.low?fmt(st.low.price)+' ('+st.low.label+')':'—');
 $('structureEvents').textContent=st.events.slice(-5).reverse().map(e=>date(Date.parse(e.time))+' · '+(e.kind==='SWEEP'?'Sweep '+(e.levelType==='H'?'high':'low'):e.kind+(e.dir===1?' ↑':' ↓'))+' · '+fmt(e.price)).join('\n')||'No confirmed break or sweep in available history.';
}
tfSelect.onchange=renderStructure;
function render(s){paintTimeframes(s);current=s;expiredDecision=null;paintEntry(s.plan);paintDirection(s.marketDirection??s.bias?.['1h']);$('price').textContent=fmt(s.price);$('stamp').textContent='Reference price close · '+new Date(s.at).toLocaleString();$('signal').textContent=displayStatus(s);$('signal').className='pill '+s.signal.toLowerCase();$('marketnote').textContent=(s.plan?'':`${s.opportunities.filter(o=>o.plan).length} of ${s.opportunities.length} directional setups passed · `)+s.reason+' · '+s.regime+' · '+s.mode+' · '+s.session+' · Twelve Data candle close, not a broker quote';renderStructure();$('bias').replaceChildren();for(const [tf,b] of Object.entries(s.bias)){const box=document.createElement('div');box.className='metric';box.textContent=tf;const el=document.createElement('b');el.textContent=b===1?'BULL':b===-1?'BEAR':'FLAT';el.className=b===1?'buy':b===-1?'sell':'';box.append(el);$('bias').append(box)}$('score').textContent=s.score+' / 100';$('meter').value=s.score;$('checks').replaceChildren();for(const c of s.checks){const row=document.createElement('div');row.className='check';const a=document.createElement('span'),b=document.createElement('strong');a.textContent=c.name;b.textContent=(c.ok?'✓ ':'— ')+(c.ok?c.weight:0)+'/'+c.weight;b.className=c.ok?'buy':'';row.append(a,b);$('checks').append(row)}$('opportunities').replaceChildren();for(const o of s.opportunities){const r=document.createElement('div');r.className='check';const a=document.createElement('span'),b=document.createElement('strong');a.textContent=o.name+' · '+o.side+' — '+(o.plan?'TECHNICAL PASS':o.developing?'WATCH':'WAIT')+' · '+o.reason;b.textContent=o.score+'/100';b.className=o.plan&&s.plan?(o.side==='BUY'?'buy':'sell'):'';r.append(a,b);$('opportunities').append(r)}$('details').textContent=`Directional bias (not a signal): ${s.bias['4h']===s.bias['1h']&&s.bias['1h']!==0?(s.bias['1h']===1?'BULLISH':'BEARISH'):'MIXED'}\n15m range ${fmt(s.range.low)} – ${fmt(s.range.high)}\nPrevious UTC day H/L: ${s.previousDay?fmt(s.previousDay.high)+' / '+fmt(s.previousDay.low)+' ('+s.previousDay.date+')':'Unavailable'}\nATR 15m ${fmt(s.atr15)} · H1 ${fmt(s.atr1h)} · H4 ${fmt(s.atr4h)}\nRegime: ${s.regime} · ${s.mode}\nTop setup: ${s.opportunities[0].name} · ${s.opportunities[0].side}\nWatch direction: ${s.candidate} (not an entry signal)`;$('plan').textContent=s.plan?`${s.plan.side} demo candidate · Entry ${fmt(s.plan.entry)} · SL ${fmt(s.plan.stop)} · TP1 (${s.plan.ratios?fmt(s.plan.ratios[0]):'1'}R) ${fmt(s.plan.targets[0])} · TP2 (${s.plan.ratios?fmt(s.plan.ratios[1]):'1.5'}R) ${fmt(s.plan.targets[1])} · TP3 (${s.plan.ratios?fmt(s.plan.ratios[2]):'2'}R) ${fmt(s.plan.targets[2])}${s.plan.structureLevels?.length?' · Nearby historical '+(s.plan.side==='BUY'?'resistance':'support')+': '+s.plan.structureLevels.map(l=>fmt(l.price)+' ('+l.tf+')').join(' / ')+' · context only':''}`:'';$('usePlan').disabled=!s.plan;$('brokerQuote').disabled=!s.plan;$('brokerQuote').value='';$('quoteResult').textContent=s.plan?'Enter current MT5 '+(s.plan.side==='BUY'?'ask':'bid')+' quote to check entry bounds.':'No fresh demo candidate.';$('test').disabled=false;}
async function notify(title,body,tag='aurum-test'){if(!reg||!('Notification' in window)||Notification.permission!=='granted')return;try{await reg.showNotification(title,{body,tag,icon:'icon.png'});}catch(e){$('notifyStatus').textContent='Notification failed: '+e.message;}}
let remembered=get('snowrain-v81-remembered',false)===true;
const rememberDevice=$('rememberDevice');rememberDevice.checked=remembered;
const credentials=()=> $('token').value.trim()||(remembered?'':$('pushToken').value.trim());
const canAuthenticate=()=>!!credentials()||remembered;
$('loginDrawer').open=!canAuthenticate();
const authHeaders=(extra={})=>({...extra,...(credentials()?{'x-aurum-token':credentials()}:{}),...(rememberDevice.checked&&credentials()?{'x-snowrain-remember':'1'}:{})});
function paintLogin(){ rememberDevice.disabled=busy;$('forgetLogin').disabled=busy||!remembered;$('loginStatus').textContent=remembered?'Saved session · expires within 7 days':authBlocked?'Sign in again':lastFetchAt?'Signed in for this visit':'Not signed in';}
async function forgetLogin(){$('loginDrawer').open=true;
 if(busy){rememberDevice.checked=remembered;return;}busy=true;clearTimeout(timer);timer=null;pollAt=null;paintClock();
 try{const r=await fetch('/api/market/snapshot',{method:'POST',credentials:'same-origin',headers:{'x-snowrain-forget':'1'},cache:'no-store'});if(!r.ok)throw Error('Could not clear saved login');remembered=false;phoneError=null;put('snowrain-v81-remembered',false);rememberDevice.checked=false;$('token').value='';$('pushToken').value='';authBlocked=false;lastFetchAt=null;lastServer=null;raw=null;clearMarket('Saved session cleared. Enter your private password to reconnect.');$('signal').textContent='CONNECT';clearTimeout(timer);pollAt=null;paintClock();}
 catch(e){rememberDevice.checked=remembered;phoneError=e.message;}
 finally{busy=false;paintClock();scheduleScan(!!phoneError);}
}
$('forgetLogin').onclick=forgetLogin;rememberDevice.onchange=()=>{if(!rememberDevice.checked&&remembered)void forgetLogin();};

const date=t=>t==null?'—':new Date(t).toLocaleString('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
function renderDiagnostics(j){
 lastServer=j;signalLog=j.candidates??[];const recorded=signalLog.at(-1);if(recorded)retainPlan(recorded,recorded.at);showSignals();paintEntry(null);
 $('watchLog').textContent=(j.watches??[]).slice(-25).reverse().map(w=>date(w.at)+' · '+w.side+' WATCH · '+w.strategy+' · '+w.reason+' · '+w.delivery).join('\n\n')||'No server watches recorded yet.';
 const stats=j.stats??{},snap=j.snapshot;
 $('feedMode').textContent=snap?.mode??'—';$('fullCheck').textContent=date(snap?.lastFullAt);$('apiCount').textContent=String(stats.requests??0);$('retryCount').textContent=String(stats.retries??0);
 $('pauseStatus').textContent=j.pauseUntil>Date.now()?'Paused until '+date(j.pauseUntil):'No manual pause';
 const p=j.paperStats??{};$('paperStats').textContent=`${p.completed??0} completed · ${p.wins??0} wins · ${p.active??0} pending/open\nNet observation R ${Number(p.net??0).toFixed(2)} · Sequential drawdown ${Number(p.drawdown??0).toFixed(2)}R\nSkipped ${p.skipped??0} · Unresolved ${p.unresolved??0}\n${(p.completed??0)<50?'Collecting evidence — insufficient sample to judge an edge.':'Review outcomes across market regimes; historical or paper results are not a guarantee.'}\nTP1 / TP2 / TP3 reached: ${(p.tpHits??[0,0,0]).join(' / ')}\nV14 tracks distinct demo setups independently; outcomes use the full mapped TP3 position. Overlapping observations are NOT portfolio results.`;
 $('paperLog').textContent=(j.paper??[]).slice(-25).reverse().map(t=>date(t.createdAt)+' · '+t.side+' · '+t.strategy+' · '+(t.mode??'Legacy')+' · '+t.status+(Number.isFinite(t.r)?' · '+t.r.toFixed(2)+'R':'')+(t.reason?' · '+t.reason:'')).join('\n')||'No tracked forward demo candidates yet.';

 $('scanState').textContent=j.stage==='running'?'Scanning':j.background?'Server push configured':'Foreground only';
 $('lastScheduled').textContent=date((j.events??[]).filter(x=>x.source==='scheduled').at(-1)?.at);
 $('lastScan').textContent=date(j.at);$('nextScan').textContent=date(j.nextAt);
 $('scanHistory').textContent=(j.events??[]).slice(-24).reverse().map(x=>date(x.at)+' · '+(x.source==='scheduled'?'SERVER':x.source==='app'?'APP':'LEGACY')+' · '+(x.mode??'Legacy')+(x.topSetup?' · '+x.topSide+' '+x.topSetup:'')+' · '+x.status+(x.score===null?'':' · '+x.score+'/100')).join('\n')||'No server scans recorded.';
 const target=$('freshness');target.replaceChildren();
 for(const [tf,q] of Object.entries(j.audit??{})){if(tf==='5m')continue;const row=document.createElement('div');row.className='fresh-row';const a=document.createElement('strong'),b=document.createElement('span'),c=document.createElement('span');a.textContent=tf==='1m'?'Ref.':tf;b.textContent=date(q.actual)+' / '+date(q.expected);c.className=(q.missing||q.recentMismatch?'warning':'buy');c.textContent=q.recentMismatch?'Rebuilt / diff':q.missing?'Lag '+q.missing:q.derived?'Rebuilt '+q.derived:'OK';row.append(a,b,c);target.append(row);}
 if(!target.children.length)target.textContent='Awaiting audited market data.';
 const d=j.decision?.diagnostics;
 const f=j.audit?.['1m'];$('setupStatus').textContent=d?d.evaluated+' setups checked · '+d.qualified+' technical passes'+(d.blockers?.length?' · Main blocker: '+d.blockers[0][0]:''):j.status??'Awaiting first validated scan';
 $('setupHealth').textContent=(f?'Reference feed age: '+(f.ageSec??'—')+'s · '+(f.missing??'—')+' candle(s) behind. ':'')+(d?d.evaluated+' setups assessed; '+d.qualified+' passed. '+(d.blockers?.length?d.blockers.map(([name,count])=>name+' ('+count+')').join('; '):'No failed technical checks.'):j.status??'No decision yet')+' · Recovery retries today: '+(j.retriesToday??0)+'/24';
 $('qualityNote').textContent=[...(j.problems??[]),...(j.warnings??[])].join(' · ')||'Reference feed checked; M15/H1/H4 closed candles drive all signals.';
}
// One foreground timer, one in-flight request. Resume on app wake or connection recovery.
let scanning=get('snowrain-v8-scanning',get('aurum-v7-scanning',true))===true;
function paintScanner(){ $('auto').textContent='Scanner '+(scanning?'ON':'OFF');$('auto').classList.toggle('active',scanning);$('auto').setAttribute('aria-pressed',String(scanning));}
let spot=null,priorSpot=null,spotError=null,spotBusy=false,spotLastAttempt=-Infinity,spotGeneration=0;
const spotToggle=$('spotEnabled');spotToggle.checked=get('snowrain-v11-spot-monitor',true)!==false;
function paintSpot(){
 const now=Date.now(),status=spotStatus(spot,now),cmp=compareSpot(spot,current,now),move=referenceMovement(priorSpot,spot,now);
 $('spotPrice').textContent=spotToggle.checked&&status==='fresh'?fmt(spot.price):'—';
 $('spotAge').textContent=!spotToggle.checked?'Reference OFF':status==='fresh'?'Source age '+Math.max(0,Math.floor((now-spot.at)/1000))+'s · '+date(spot.at)+(move?' · '+(move.delta>=0?'+':'')+fmt(move.delta)+' in '+move.seconds+'s':''):spotError??(status==='stale'?'Reference stale — hidden':'Awaiting reference');
 $('spotDelta').textContent=cmp&&spotToggle.checked?'Difference from scanned close: '+(cmp.delta>=0?'+':'')+fmt(cmp.delta)+' USD/oz'+(cmp.drift?' · Price outside candidate drift bound: recheck MT5, do not chase.':' · Independent feed, not a trade quote.'):'Reference only; does not generate entries.';
}
async function refreshSpot(){
 if(!spotToggle.checked||document.hidden||spotBusy||Date.now()-spotLastAttempt<POLL_MS)return;
 spotLastAttempt=Date.now();spotBusy=true;const gen=spotGeneration;
 try{
  const r=await fetch(SPOT_URL,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('Reference request unavailable');
  const q=parseSpot(await r.json());
  if(gen===spotGeneration){if(spot&&q.at<spot.at)throw Error("Out-of-order reference");if(spot&&q.at>spot.at)priorSpot=spot;spot=q;spotError=null;}
 }catch{if(gen===spotGeneration){spot=null;spotError='Reference temporarily unavailable';}}
 finally{spotBusy=false;paintSpot();}
}
spotToggle.onchange=()=>{put('snowrain-v11-spot-monitor',spotToggle.checked);spotGeneration++;spot=null;priorSpot=null;spotError=null;paintSpot();void refreshSpot();};

function paintClock(){
 const now=Date.now(),nextAt=lastServer?.nextAt??nextWindow(now),at=current?.at??expiredDecision?.at??lastServer?.audit?.["1m"]?.actual;
 $('countdown').textContent=countdown(now,nextAt);
 $('dataAge').textContent=Number.isFinite(at)?Math.max(0,Math.floor((now-at)/60000))+'m '+String(Math.max(0,Math.floor((now-at)/1000))%60).padStart(2,'0')+'s':'—';
 const w=session(now),weekday=new Date(now).getUTCDay();
 $('sessionStatus').textContent=weekday===0||weekday===6?'Weekend · no new demo entries':w==='Outside preferred window'?'Outside preferred signal window · background scan may be idle':w+' session · new demo candidates permitted by other checks';
 paintSpot();
 paintLogin();
 $('phoneStatus').textContent=busy?'Checking…':!canAuthenticate()?'Password required':authBlocked?'Access rejected':phoneError?'Retry pending / unavailable':lastFetchAt?'Last retrieved '+date(lastFetchAt):'Ready';
}
function expireMarket(){
 if(current){expiredDecision={at:current.at,hadCandidate:!!current.plan,direction:current.marketDirection??current.bias?.['1h']};current=null;}
 if(!expiredDecision)return;paintTimeframes(null);
 const now=Date.now(),nextAt=lastServer?.nextAt;
 $('setupStatus').textContent='Last decision expired — awaiting next validated scan.';
 const state=waitingState(now,nextAt,expiredDecision.hadCandidate);
 if(expiredDecision.shown===state)return;expiredDecision.shown=state;paintDirection(expiredDecision.direction,true);
 $('signal').textContent=state;$('signal').className='pill';
 $('marketnote').textContent=(state==='SCAN DELAY'?'Expected scan window overdue. No current decision. Check Health.':state==='EXPIRED'?'Previous candidate expired. No current entry.': 'Between scheduled scans · previous analysis only.')+' Next window '+date(nextAt)+'.';
 $('plan').textContent='';paintEntry(null);$('usePlan').disabled=true;$('brokerQuote').disabled=true;$('quoteResult').textContent='No fresh demo candidate.';
 $('opportunities').replaceChildren();$('checks').replaceChildren();$('score').textContent='— / 100';$('meter').value=0;$('details').textContent='Previous analysis expired. Await next validated scan.';
 // Keep the chart visibly historical, never present a stale price as a quote.
 if(!$('structureStatus').textContent.startsWith('Historical'))$('structureStatus').textContent='Historical · '+$('structureStatus').textContent;
 const stamp='Reference price close · '+new Date(expiredDecision.at).toLocaleString()+' · historical';
 $('stamp').textContent=stamp;
}
$('selfTest').onclick=()=>{const e=$('selfTestResult');e.hidden=false;try{const checks=engineSelfTest(analyseV14);e.textContent='SAMPLE DATA ONLY · '+checks.map(x=>x.expected+' '+(x.pass?'PASS':'FAIL')+' ('+x.tf+')').join(' · ')+' · This tests the algorithm, not your live connection or profitability.';}catch(err){e.textContent='Sample test failed: '+err.message;}};
function scheduleScan(failed=false){
 clearTimeout(timer);timer=null;pollAt=null;
 if(!scanning||!canAuthenticate()||authBlocked||document.hidden)return;
 const now=Date.now();
 if(session(now)==='Outside preferred window'||[0,6].includes(new Date(now).getUTCDay())){timer=setTimeout(()=>scheduleScan(),60000);return;}
 pollAt=nextPoll(now,failed?null:lastServer?.nextAt,lastServer?.stage,failed);
 timer=setTimeout(()=>{if(scanning&&!document.hidden&&canAuthenticate()&&!authBlocked)void refresh();},Math.max(100,pollAt-now));
}
async function refresh(){
 if(busy)return;
 if(!canAuthenticate()){ $('loginDrawer').open=true;$('marketnote').textContent='Enter your private access or push password, then refresh.';paintClock();return; }
 clearTimeout(timer);timer=null;pollAt=null;
 if(current&&isExpired(current.at,Date.now()))expireMarket();
 busy=true;fetchingToken=credentials();$('refresh').disabled=true;$('marketnote').textContent='Checking shared scanner…';paintClock();
 let failed=false;
 try{
  const r=await fetch('/api/market/snapshot',{cache:'no-store',credentials:'same-origin',headers:authHeaders(),signal:AbortSignal.timeout(35000)}),j=await r.json();
  if(r.status===401||r.status===403){$('loginDrawer').open=true;authBlocked=true;if(!fetchingToken&&remembered){remembered=false;put('snowrain-v81-remembered',false);}}
  if(!r.ok)throw Error(j.error||'Server error');
  if(j.version!==14||j.revision!=='14.0')throw Error('Deploy all SNOWRAIN PRO V14 files, including the Netlify backend.');
  phoneError=null;authBlocked=false;lastFetchAt=Date.now();
  if(j.sessionRemembered){$('loginDrawer').open=false;remembered=true;put('snowrain-v81-remembered',true);rememberDevice.checked=true;if($('token').value.trim()===fetchingToken)$('token').value='';}
  raw=j.snapshot?.candles??null;renderDiagnostics(j);
  if(j.stage==='running'){clearMarket(j.status);$('signal').textContent='SCANNING';return;}
  const s=j.decision;
  if(!s){clearMarket(j.status);if(j.problems?.length)$('marketnote').textContent=j.status+' · Open Health for feed details.';$('signal').textContent=j.status.startsWith('DATA')?'DATA HOLD':j.status.startsWith('PAUSED')?'PAUSED':j.status.startsWith('SESSION CLOSED')?'SESSION CLOSED':j.status.includes('ERROR')?'SCAN ERROR':'WAIT';return;}
  if(/^Data hold/i.test(s.reason??'')){
   clearMarket(s.reason+' · Open Health for exact candle timestamps.');$('signal').textContent='DATA HOLD';return;
  }
  render(s);
  if(j.status.startsWith('PAUSED')){paintTimeframes(null);paintDirection(s.marketDirection??s.bias?.['1h'],true);$('signal').textContent='PAUSED';$('usePlan').disabled=true;$('brokerQuote').disabled=true;$('plan').textContent='';paintEntry(null);}
  $('marketnote').textContent=simpleNote(s,j.status);
  if(j.status.startsWith('PAUSED')){current=null;return;}
  if(j.expired||isExpired(s.at,Date.now())){expireMarket();return;}
  if(s.watch&&!j.background&&(j.watches??[]).some(w=>w.id===s.watch.id&&w.delivery==='foreground only')&&s.watch.id!==get('snowrain-v82-last-watch','')){
   if(put('snowrain-v82-last-watch',s.watch.id))await notify('SNOWRAIN · '+s.watch.side+' WATCH — not an entry',s.watch.strategy+' · check for confirmation in app.',s.watch.id);
  }
  if(s.plan&&!j.background&&s.plan.id!==get('snowrain-v8-last-alert','')){if(put('snowrain-v8-last-alert',s.plan.id))await notify('SNOWRAIN · '+s.signal,'Demo · '+s.plan.strategy+' · Entry '+fmt(s.plan.entry)+' · SL '+fmt(s.plan.stop)+' · TP '+s.plan.targets.map(fmt).join(' / ')+' · verify in app.',s.plan.id);}
 }catch(e){failed=true;phoneError=e.message;raw=null;$('setupStatus').textContent='Connection unavailable';clearMarket('CONNECTION — '+e.message);$('signal').textContent=authBlocked?'ACCESS':'CONNECTION';}
 finally{const changed=credentials()&&credentials()!==fetchingToken;busy=false;fetchingToken=null;$('refresh').disabled=false;if(changed)authBlocked=false;paintClock();if(changed&&scanning&&!document.hidden)void refresh();else scheduleScan(failed);}
}
$('refresh').onclick=refresh;
$('auto').onclick=()=>{scanning=!scanning;put('snowrain-v8-scanning',scanning);paintScanner();if(scanning&&canAuthenticate()){authBlocked=false;void refresh();}else {clearTimeout(timer);pollAt=null;paintClock();}};
function credentialChanged(){authBlocked=false;if(scanning&&canAuthenticate()&&!document.hidden)void refresh();else paintClock();}
$('token').addEventListener('change',credentialChanged);
$('pushToken').addEventListener('change',credentialChanged);
function wake(){if(document.hidden)return;if(scanning&&canAuthenticate())void refreshSpot();if(current&&isExpired(current.at,Date.now()))expireMarket();paintClock();if(scanning&&canAuthenticate()&&!authBlocked&&!busy&&(!lastFetchAt||Date.now()-lastFetchAt>10000))void refresh();}
document.addEventListener('visibilitychange',wake);
window.addEventListener?.('focus',wake);
window.addEventListener?.('online',wake);
paintScanner();paintClock();if(scanning&&remembered&&!document.hidden)void refresh();else scheduleScan();
setInterval(()=>{
 if(current&&isExpired(current.at,Date.now())||expiredDecision)expireMarket();
 paintClock();
 if(scanning&&!document.hidden&&canAuthenticate()&&!authBlocked&&!busy&&Number.isFinite(pollAt)&&Date.now()>pollAt+2000)void refresh();
 if(scanning&&canAuthenticate())void refreshSpot();
},1000);
const fields=['initial','equity','daily','overall','used','other','riskPct','side','entry','stop','contract','cost','step'];const defaults=get('aurum-v4-prefs',{});for(const k of ['initial','contract','cost','step','riskPct'])if(defaults[k]!=null)$(k).value=defaults[k];
for(const side of ['BUY','SELL'])$('manual'+side).onclick=()=>{$('side').value=side;$('entry').value='';$('stop').value='';$('newsClear').checked=false;invalidateRisk();$('advanced').open=true;$('risk').scrollIntoView({behavior:'smooth'});};
function invalidateRisk(){riskResult=null;$('result').textContent='Inputs changed — calculate again.';}
for(const k of [...fields,'newsClear'])$(k).addEventListener('input',invalidateRisk);
$('brokerQuote').addEventListener('input',()=>{if(!current?.plan||isExpired(current.at,Date.now())){$('quoteResult').textContent='Candidate expired.';return;}const q=checkQuote(current.plan,current,Number($('brokerQuote').value));$('quoteResult').textContent=q.reason+(q.ok?' · drift '+fmt(q.drift)+' / max '+fmt(q.maxDrift):'');});
$('usePlan').onclick=()=>{if(!current?.plan||isExpired(current.at,Date.now())){expireMarket();return;}const p=current.plan,quote=Number($('brokerQuote').value),q=checkQuote(p,current,quote);$('quoteResult').textContent=q.reason;if(!q.ok)return;$('entry').value=quote;$('stop').value=p.stop;$('side').value=p.side;mappedRiskPlan={entry:quote,stop:p.stop,side:p.side,targets:q.targets};$('newsClear').checked=false;invalidateRisk();$('advanced').open=true;$('risk').scrollIntoView({behavior:'smooth'});};
$('calc').onclick=()=>{try{const values=Object.fromEntries(fields.map(k=>[k,$(k).value]));const s=size({...values,ratios:[1,1.5,2],newsClear:$('newsClear').checked});const mapped=mappedRiskPlan&&+values.entry===mappedRiskPlan.entry&&+values.stop===mappedRiskPlan.stop&&values.side===mappedRiskPlan.side;const target=mapped?mappedRiskPlan.targets:s.targets;riskResult=s;$('result').textContent=`Lot size: ${s.lots}\nStop distance: ${fmt(s.distance)} USD/oz\nEstimated loss at SL: ${money(s.loss)}\nMaximum budget: ${money(s.budget)}\nTP1 ${mapped?'(mapped)':'(1R)'}: ${fmt(target[0])}\nTP2 ${mapped?'(mapped)':'(1.5R)'}: ${fmt(target[1])}\nTP3 ${mapped?'(mapped)':'(2R)'}: ${fmt(target[2])}\nTargets exclude costs. Slippage can increase losses.`;put('aurum-v4-prefs',Object.fromEntries(['initial','contract','cost','step','riskPct'].map(k=>[k,values[k]])));}catch(e){riskResult=null;$('result').textContent='BLOCKED — '+e.message;}};
function runReplay(history){const b=replay(history,Date.now(),mode.value,Number($('replayCost').value),Number($('replayDelay').value));$('testout').textContent=`Mode: ${b.mode} · assumed data delay: ${b.delay}s\nEligible: ${b.eligible} · data holds: ${b.reason.hold}\nCandidates: ${b.candidates} · skipped fills: ${b.reason.skipped}\nCompleted: ${b.completed} · wins: ${b.wins}\nNet: ${b.net.toFixed(2)}R · drawdown: ${b.drawdown.toFixed(2)}R\nUnresolved: ${b.unresolved} · no setup: ${b.reason.noSetup}\n${b.trades.map(t=>new Date(t.at).toLocaleString()+' · '+t.side+' · '+t.strategy+' · '+t.r.toFixed(2)+'R').join('\n')}\nIllustrative only. Provider arrival and executable broker prices are not recorded.`;}
$('test').onclick=()=>{try{if(!raw)throw Error('Load market data');runReplay(raw);}catch(e){$('testout').textContent=e.message;}};
let journal=get('aurum-v4-journal',[]);if(!Array.isArray(journal))journal=[];function showJournal(){const e=$('journal');e.replaceChildren();const stats=document.createElement('p');stats.textContent=`${journal.length} trades · Net ${journal.reduce((s,x)=>s+x.r,0).toFixed(2)}R`;e.append(stats);for(const item of journal.slice(-10).reverse()){const p=document.createElement('div');p.className='jr';p.textContent=`${new Date(item.time).toLocaleString()} · ${item.r}R · ${item.note}`;e.append(p);}}showJournal();$('save').onclick=()=>{const r=Number($('journalR').value);if(!$('journalR').value||!Number.isFinite(r)||Math.abs(r)>100){alert('Enter a valid result in R');return;}const next=[...journal,{time:Date.now(),r,note:$('journalNote').value}];if(!put('aurum-v4-journal',next)){alert('Device storage unavailable');return;}journal=next;$('journalR').value='';$('journalNote').value='';showJournal();};$('export').onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify(journal,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='aurum-v4-journal.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
$('notify').onclick=async()=>{try{if(!('Notification' in window)||!reg)throw Error('Install on Home Screen, then reopen the app and retry.');if(await Notification.requestPermission()!=='granted')throw Error('Permission not granted');await reg.showNotification('SNOWRAIN',{body:'Local notification test successful.',icon:'icon.png'});$('notifyStatus').textContent='Local alert test sent. If server push is enabled, it handles candidate notifications instead.';}catch(e){$('notifyStatus').textContent=e.message;}};

// Private single-device Web Push controls. Verify the current Home Screen
// registration, not merely the existence of a server-side subscription.
const pushInfo=$('pushInfo');let pushBusy=false;
async function pushAPI(action,subscription){const token=$('pushToken').value.trim();if(token.length<24)throw Error('Enter your private Netlify push password (24+ characters).');const r=await fetch('/.netlify/functions/push',{method:action?'POST':'GET',headers:{'x-aurum-push-token':token,'Content-Type':'application/json'},...(action?{body:JSON.stringify({action,subscription})}:{}),cache:'no-store',signal:AbortSignal.timeout(20000)});const j=await r.json();if(!r.ok)throw Error(j.error||'Push service error');return j;}
const decodeKey=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const installed=()=>!!(navigator.standalone||typeof matchMedia==='function'&&matchMedia('(display-mode: standalone)').matches);
function assertInstalled(){
 if(!installed())throw Error('Open SNOWRAIN from the iPhone Home Screen icon, not Safari or Netlify Preview. Add to Home Screen first if needed.');
 if(!('Notification' in window)||!('serviceWorker' in navigator))throw Error('Web Push is unavailable in this window.');
}
const fingerprint=async sub=>{
 if(!sub)return null;const j=sub.toJSON(),data=new TextEncoder().encode(JSON.stringify([j.endpoint,j.keys?.p256dh,j.keys?.auth]));
 const digest=await crypto.subtle.digest('SHA-256',data);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
};
async function pushAction(fn){if(pushBusy)return;pushBusy=true;try{await fn();}catch(e){pushInfo.textContent=e.message;}finally{pushBusy=false;}}
let preparedKey=null,preparedReg=null,preparedSub=null,preparedToken='';
function clearPrepared(){preparedKey=null;preparedReg=null;preparedSub=null;preparedToken='';$('pushEnable').disabled=true;}
$('pushToken').addEventListener('input',()=>{clearPrepared();pushInfo.textContent='Tap Check status first to unlock Enable background alerts.';});
$('pushEnable').disabled=true;
async function checkPush(){
 assertInstalled();
 const j=await pushAPI();if(!Object.hasOwn(j,'device'))throw Error('Deploy the updated push function too.');
 preparedKey=decodeKey(j.publicKey);preparedReg=await navigator.serviceWorker.getRegistration();preparedToken=$('pushToken').value.trim();
 if(!preparedReg?.active)throw Error('Service worker not active yet. Reopen the installed app and retry.');
 preparedSub=await preparedReg.pushManager.getSubscription();
 const local=await fingerprint(preparedSub),same=!!local&&local===j.device;
 $('pushEnable').disabled=Notification.permission==='denied';
 const lines=[same?'This iPhone matches the server registration.':j.enabled?'Server is registered to a different or old subscription. Tap Enable background alerts to register this iPhone.':'No valid server registration. Tap Enable background alerts.',
 'iPhone permission: '+Notification.permission];
 if(Notification.permission==='denied')lines.push('Allow SNOWRAIN notifications in iPhone Settings, then reopen the Home Screen app.');
 if(j.lastAttempt)lines.push('Last push ('+j.lastAttempt.kind+'): '+date(j.lastAttempt.at)+' · '+(j.lastAttempt.status?'HTTP '+j.lastAttempt.status+' · ':'')+j.lastAttempt.message);
 if(j.backgroundTest)lines.push('Closed-app test: '+j.backgroundTest.stage+' · '+j.backgroundTest.message);
 if(j.scan)lines.push('Last scan '+date(j.scan.at)+' · '+j.scan.status);
 pushInfo.textContent=lines.join('\n');
}
$('pushEnable').onclick=()=>pushAction(async()=>{
 assertInstalled();
 if(!preparedKey||!preparedReg||preparedToken!==$('pushToken').value.trim())throw Error('Tap Check status first, then Enable background alerts.');
 if(Notification.permission==='denied')throw Error('Allow SNOWRAIN notifications in iPhone Settings first.');
 // The actual subscribe call takes place directly on a button gesture.
 if(preparedSub?.options?.applicationServerKey){
  const old=new Uint8Array(preparedSub.options.applicationServerKey);
  if(old.length!==preparedKey.length||old.some((x,i)=>x!==preparedKey[i]))throw Error('This subscription uses an old key. Tap Reset this iPhone subscription, then Enable.');
 }
 const sub=preparedSub||await preparedReg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:preparedKey});
 await pushAPI('subscribe',sub.toJSON());preparedSub=sub;
 pushInfo.textContent='This iPhone is registered. Tap Send server test, then Queue closed-app test to verify that you receive alerts while SNOWRAIN is closed.';
 if(scanning)refresh();
});
$('pushReset').onclick=()=>pushAction(async()=>{
 assertInstalled();
 const ready=await navigator.serviceWorker.getRegistration(),sub=await ready?.pushManager.getSubscription();
 if(sub&&!await sub.unsubscribe())throw Error('Could not reset this subscription. Reopen the app and try again.');
 clearPrepared();await checkPush();
 pushInfo.textContent='Local subscription reset. Tap Enable background alerts to reconnect this iPhone. No change to API key or password.';
});
$('pushDisable').onclick=()=>pushAction(async()=>{assertInstalled();await pushAPI('disable');const ready=await navigator.serviceWorker.getRegistration(),sub=await ready?.pushManager.getSubscription();if(sub)await sub.unsubscribe();clearPrepared();pushInfo.textContent='Background scanner disabled.';});
async function localSubscription(){
 assertInstalled();
 if(Notification.permission!=='granted')throw Error('Enable notifications first.');
 const r=await navigator.serviceWorker.getRegistration(),sub=await r?.pushManager.getSubscription();
 if(!sub)throw Error('This iPhone has no active subscription. Check status and Enable background alerts.');
 return sub.toJSON();
}
$('pushTest').onclick=()=>pushAction(async()=>{await pushAPI('test',await localSubscription());pushInfo.textContent='Push service accepted the immediate test. Confirm that it actually appears on your iPhone.';});
$('pushClosedTest').onclick=()=>pushAction(async()=>{const j=await pushAPI('background-test',await localSubscription());pushInfo.textContent=j.job?.message??'Queued. Close the app and wait for the next scheduled server check.';});
$('pushStatus').onclick=()=>pushAction(checkPush);

$('importReplay').onchange=async()=>{try{const f=$('importReplay').files[0];if(!f)return;if(f.size>20*1024*1024)throw Error('History file exceeds 20 MB');const j=JSON.parse(await f.text());runReplay(j.candles??j);}catch(e){$('testout').textContent='Import failed — '+e.message;}};

$('exportHistory').onclick=()=>{if(!raw){$('testout').textContent='Refresh market first to export candles.';return;}const u=URL.createObjectURL(new Blob([JSON.stringify({candles:raw,diagnostic:lastServer?{at:lastServer.at,status:lastServer.status,audit:lastServer.audit,events:lastServer.events}:null},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='snowrain-candles-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};

$('pauseApply').onclick=async()=>{if(!canAuthenticate()){$('pauseStatus').textContent='Enter your private password in Market Desk.';return;}try{const r=await fetch('/api/market/snapshot',{method:'POST',credentials:'same-origin',headers:authHeaders({'Content-Type':'application/json'}),body:JSON.stringify({pauseMinutes:Number($('pauseDuration').value)}),cache:'no-store'}),j=await r.json();if(!r.ok)throw Error(j.error||'Pause unavailable');$('pauseStatus').textContent=j.pauseUntil>Date.now()?'Paused until '+date(j.pauseUntil):'Resumed; next scan window';if(j.pauseUntil>Date.now()&&current){current=null;expiredDecision=null;$('signal').textContent='PAUSED';$('usePlan').disabled=true;$('brokerQuote').disabled=true;$('plan').textContent='';paintEntry(null);}await refresh();}catch(e){$('pauseStatus').textContent=e.message;}};
$('exportReport').onclick=()=>{if(!lastServer){$('paperStats').textContent='Refresh market first.';return;}const j=lastServer;const u=URL.createObjectURL(new Blob([JSON.stringify({version:14,at:j.at,stats:j.stats,events:j.events,candidates:j.candidates,watches:j.watches,paper:j.paper,paperStats:j.paperStats,adaptivePaperStats:j.adaptivePaperStats,priceActionPaperStats:j.priceActionPaperStats,responsivePaperStats:j.responsivePaperStats},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='snowrain-v14-research-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
