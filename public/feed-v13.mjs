// Keep fully observed aggregates, plus the separate provider daily candle.
import {reconcileV9} from './feed-v9.mjs?v=90';
import {cleanRows} from './quality.mjs?v=90';
import {previousDay} from './engine-v13.mjs?v=130';
export function reconcileV13(raw,now){
 const q=reconcileV9(raw,now);
 q.candles['1d']=cleanRows(raw['1d']??[],'1d',1440,now).rows;
 if(!previousDay(q.candles['1d'],now))q.warnings.push('Previous-day provider candle unavailable; daily-break strategy held only');
 return q;
}
