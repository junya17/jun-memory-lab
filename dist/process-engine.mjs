const MAX_INPUT=8_000_000, MAX_SNAPSHOTS=120, MAX_ROWS=20000;
const safeInt=s=>/^\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;
const startPattern=/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2} \d{2}:\d{2}:\d{2} \d{4}$/;
export function parseProcessHistory(text,source='imported'){
 if(typeof text!=='string'||text.length>MAX_INPUT)throw Error('入力は8 MB以内にしてください。');
 const blocks=[...text.matchAll(/JUN_PROCESS_LAB_V1\s*\r?\n([\s\S]*?)\[END\]/g)];
 if(!blocks.length||blocks.length>MAX_SNAPSHOTS)throw Error('完全な計測ブロックを1〜120件入力してください。');
 if((text.match(/JUN_PROCESS_LAB_V1/g)||[]).length!==blocks.length)throw Error('途中で切れている計測ブロックがあります。');
 return blocks.map((m)=>{
  const raw=m[1],date=raw.match(/^captured_at=(.+)$/m)?.[1]?.trim(),boot=raw.match(/^boot=(\d+)\s*$/m)?.[1];
  const t=Date.parse(date);
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(date||'')||!Number.isFinite(t)||safeInt(boot||'')===null)throw Error('時刻または起動情報が不正です。');
  const data=raw.split('[processes]')[1];if(!data)throw Error('processesセクションがありません。');
  const rows=[],seen=new Set();
  for(const line of data.trim().split(/\r?\n/)){
   if(!line.trim())continue;
   const fields=line.split('\t');
   if(fields.length!==6)throw Error('プロセス行の形式が不正です。');
   const [pid,ppid,rss,vsz]=fields.slice(0,4).map(safeInt),start=fields[4].trim().replace(/\s+/g,' '),name=fields[5].trim().split('/').pop();
   if([pid,ppid,rss,vsz].some(n=>n===null)||!pid||rss>Number.MAX_SAFE_INTEGER/1024||vsz>Number.MAX_SAFE_INTEGER/1024||!startPattern.test(start)||!name||name.length>300||seen.has(pid))throw Error('プロセス行の値が不正または重複しています。');
   seen.add(pid);rows.push({pid,ppid,rssKiB:rss,vszKiB:vsz,start,name});
   if(rows.length>MAX_ROWS)throw Error('プロセス数が上限を超えました。');
  }
  if(!rows.length)throw Error('プロセス情報がありません。');
  return {source,t,boot,rows};
 }).sort((a,b)=>a.t-b.t);
}
export function serializeHistory(history){
 return history.map(s=>['JUN_PROCESS_LAB_V1','captured_at='+new Date(s.t).toISOString().replace('.000',''),'boot='+s.boot,'[processes]',...s.rows.map(r=>[r.pid,r.ppid,r.rssKiB,r.vszKiB,r.start,r.name].join('\t')),'[END]'].join('\n')).join('\n');
}
export function mergeHistories(old,added){
 if(old.length&&added.some(s=>s.source!==old[0].source))return added;
 const all=new Map(old.map(s=>[s.boot+':'+s.t,s]));
 for(const s of added)all.set(s.boot+':'+s.t,s);
 const merged=[...all.values()].sort((a,b)=>a.t-b.t).slice(-MAX_SNAPSHOTS);
 if(serializeHistory(merged).length>MAX_INPUT)throw Error('履歴が8 MBを超えます。保存後に履歴を消去してください。');
 return merged;
}
export function identity(row){return [row.pid,row.start,row.name].join('|')}
export function processSeries(history,selected,boot){
 return history.filter(s=>s.boot===boot).map(s=>({t:s.t,row:s.rows.find(r=>identity(r)===identity(selected))||null}));
}
export function growthSignal(series,{minMiB=64,minPercent=25}={}){
 // Only uninterrupted final segment, never interpolate a missing process or PID reuse.
 const latest=series.slice(series.findLastIndex(p=>!p.row)+1);
 if(latest.length<2)return{kind:'insufficient',deltaMiB:null,percent:null};
 const first=latest[0].row.rssKiB,last=latest.at(-1).row.rssKiB,deltaMiB=(last-first)/1024,percent=first>0?(last-first)/first*100:null;
 const consecutive=latest.slice(-4);
 const monotonic=consecutive.length===4&&consecutive.every((p,i)=>i===0||p.row.rssKiB>consecutive[i-1].row.rssKiB);
 const sustained=monotonic&&(consecutive.at(-1).row.rssKiB-consecutive[0].row.rssKiB)/1024>=minMiB;
 const rapid=(last-latest.at(-2).row.rssKiB)/1024>=minMiB&&latest.at(-2).row.rssKiB>0&&(last-latest.at(-2).row.rssKiB)/latest.at(-2).row.rssKiB*100>=minPercent;
 return{kind:sustained?'sustained':rapid?'jump':'none',deltaMiB,percent};
}
export function parseVMMap(text){
 if(typeof text!=='string'||text.length>MAX_INPUT)throw Error('vmmapの入力は8 MB以内です。');
 const aggregates=new Map();let matched=0,skipped=0;
 // macOS region tables contain a region type, hex range, bracketed size columns and current/max protections.
 for(const line of text.split(/\r?\n/)){
  const m=line.match(/^\s*(.*?)\s+(?:0x)?([0-9a-fA-F]{6,16})\s*-\s*(?:0x)?([0-9a-fA-F]{6,16})\s+\[[^\]]*\]\s+([r-][w-][x-])\/([r-][w-][x-])/);
  if(!m){if(/\b[0-9a-fA-F]{6,16}-[0-9a-fA-F]{6,16}\b/.test(line))skipped++;continue}
  const begin=BigInt('0x'+m[2]),end=BigInt('0x'+m[3]);if(end<=begin){skipped++;continue}
  // Keep only bounded region labels and protection flags, discard addresses and trailing paths.
  const type=m[1].trim().slice(0,100)||'Unknown',current=m[4],max=m[5],key=JSON.stringify([type,current,max]);
  const row=aggregates.get(key)||{type,current,max,count:0,bytes:0n};
  row.bytes+=end-begin;row.count++;aggregates.set(key,row);matched++;
 }
 if(!matched)throw Error('対応するvmmap領域行がありません。権限拒否や出力形式を確認してください。');
 return{matched,skipped,groups:[...aggregates.values()].sort((a,b)=>a.bytes>b.bytes?-1:a.bytes<b.bytes?1:0)};
}
const syntheticStart='Sat Dec 26 09:00:00 2026';
export const sampleHistory=[0,1,2,3,4,5].map((n)=>['JUN_PROCESS_LAB_V1','captured_at=2026-12-26T10:00:'+String(n*5).padStart(2,'0')+'Z','boot=1798243200','[processes]',[111,1,102400+n*40960,8000000,syntheticStart,'Demo Renderer'].join('\t'),[222,1,256000+n*2048,16000000,syntheticStart,'Demo Editor'].join('\t'),[333,1,64000,3000000,syntheticStart,'Demo Agent'].join('\t'),'[END]'].join('\n')).join('\n');
export const sampleVMMap='REGION TYPE START - END [ VSIZE RSDNT DIRTY SWAP ] PRT/MAX\n__TEXT 100000000-100040000 [ 256K 0K 0K 0K] r-x/r-x SM=COW\nMALLOC_SMALL 110000000-110100000 [ 1M 0K 0K 0K] rw-/rwx SM=PRV\nSTACK 120000000-120020000 [ 128K 0K 0K 0K] rw-/rw- SM=PRV\nGUARD 120020000-120024000 [ 16K 0K 0K 0K] ---/--- SM=NUL';
