import {identity,growthSignal} from './process-engine.mjs';
// The newest contiguous run only; do not join separated collection sessions.
export function recentRun(history, maxGapMs=12000){
 const last=history.at(-1);if(!last)return [];
 let start=history.length-1;
 while(start>0 && history[start-1].boot===last.boot && history[start].t-history[start-1].t>0 && history[start].t-history[start-1].t<=maxGapMs)start--;
 return history.slice(start);
}
export function liveAnalysis(history){
 const run=recentRun(history),latest=run.at(-1);
 if(!latest)return {run,alerts:[],signals:new Map()};
 const tail=run.slice(-4).map(s=>({t:s.t,rows:new Map(s.rows.map(r=>[identity(r),r]))}));
 const alerts=[],signals=new Map();
 for(const row of latest.rows){
  const key=identity(row),series=tail.map(s=>({t:s.t,row:s.rows.get(key)||null})),signal=growthSignal(series);
  if(signal.kind==='jump')signal.deltaMiB=(row.rssKiB-series.at(-2).row.rssKiB)/1024;
  signals.set(key,signal);
  if(signal.kind==='jump'||signal.kind==='sustained')alerts.push({row,...signal});
 }
 alerts.sort((a,b)=>b.deltaMiB-a.deltaMiB);
 return {run,alerts,signals};
}
