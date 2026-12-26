export const GiB=1024**3;
const MiB=1024**2;
export const currentMetrics=[
 {key:'Pages free',label:'Free',jp:'空きページ',color:'#6b8f95',desc:'現在空いている物理ページ。'},
 {key:'Pages active',label:'Active',jp:'アクティブ',color:'#78e7b9',desc:'最近アクセスされたページ。'},
 {key:'Pages inactive',label:'Inactive',jp:'非アクティブ',color:'#5ba5e2',desc:'最近使われていないが、必要になれば再利用できるページ。'},
 {key:'Pages speculative',label:'Speculative',jp:'先読み',color:'#a4b8c9',desc:'先読みなどで利用されるページ。'},
 {key:'Pages wired down',label:'Wired',jp:'固定メモリ',color:'#e2bf80',desc:'物理メモリに固定され、通常はページアウトできない領域。'},
 {key:'Pages occupied by compressor',label:'Compressor',jp:'圧縮メモリの占有',color:'#b0a3ee',desc:'圧縮データが実際に占有する物理ページ。'}
];
export const extraMetrics=[
 ['Pages purgeable','破棄可能'],['File-backed pages','ファイルバック'],['Anonymous pages','匿名ページ'],['Pages stored in compressor','圧縮前の論理ページ数（圧縮格納中）']
];
export const counterMetrics=[
 ['Translation faults','変換フォルト'],['Pages copy-on-write','コピーオンライト'],['Pages zero filled','ゼロ初期化'],['Pageins','ページイン'],['Pageouts','ページアウト'],['Swapins','スワップイン'],['Swapouts','スワップアウト'],['Compressions','圧縮'],['Decompressions','解凍']
];
function number(s){if(!/^\d+$/.test(String(s)))return null;const n=Number(s);return Number.isSafeInteger(n)&&n>=0?n:null}
function safeText(s,pattern){return s&&pattern.test(s)?s:null}
export function parseSnapshot(text,origin='imported'){
 if(typeof text!=='string'||text.length>200000)throw Error('入力は20万文字以内にしてください。');
 const page=text.match(/Mach Virtual Memory Statistics:\s*\(page size of\s+(\d+)\s+bytes\)/i);
 if(!page)throw Error('vm_stat の出力が見つかりません。Macのターミナルで計測コマンドを実行した結果を貼り付けてください。');
 const pageSize=number(page[1]);if(!pageSize||pageSize<512||pageSize>65536||(pageSize&(pageSize-1)))throw Error('ページサイズが不正です。');
 const values=Object.create(null);
 for(const line of text.split(/\r?\n/)){
  const m=line.match(/^\s*"?([A-Za-z][A-Za-z -]+)"?:\s*([\d,]+)\.?\s*$/);
  if(m){const n=number(m[2].replace(/,/g,''));if(n!==null&&n<=Math.floor(Number.MAX_SAFE_INTEGER/pageSize))values[m[1].trim()]=n;}
 }
 const count=currentMetrics.filter(m=>Object.hasOwn(values,m.key)).length;
 if(count<2||!Object.hasOwn(values,'Pages free'))throw Error('vm_stat のページ統計が不足しています。コマンド出力全体を貼り付けてください。');
 const meta=k=>text.match(new RegExp('^'+k+'=(.*)$','m'))?.[1]?.trim()||'';
 const rawRam=number(meta('ram_bytes'));const ramBytes=rawRam&&rawRam>=pageSize?rawRam:null;
 const rawDate=meta('captured_at'),timestamp=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(rawDate)&&Number.isFinite(Date.parse(rawDate))?Date.parse(rawDate):null;
 const boot=number(meta('boot_time').match(/\bsec\s*=\s*(\d+)/)?.[1]);
 const architecture=safeText(meta('architecture'),/^(arm64|arm64e|x86_64|i386)$/);
 const macos=safeText(meta('macos_version'),/^\d+(\.\d+){0,3}$/);
 const swapLine=text.match(/(?:^|\n)(?:vm\.swapusage:\s*)?\s*total\s*=\s*([\d.]+)\s*([KMGT]?)\s+used\s*=\s*([\d.]+)\s*([KMGT]?)\s+free\s*=\s*([\d.]+)\s*([KMGT]?)/i);
 const toBytes=(v,u)=>{const n=Number(v)*({K:1024,M:MiB,G:GiB,T:1024**4}[u.toUpperCase()]||1);return Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER?n:null};
 const swap=swapLine?{total:toBytes(swapLine[1],swapLine[2]),used:toBytes(swapLine[3],swapLine[4]),free:toBytes(swapLine[5],swapLine[6]),encrypted:/swap[^\n]*encrypted|\(encrypted\)/i.test(text)}:null;
 const pressureRaw=text.match(/System-wide memory free percentage:\s*(\d+(?:\.\d+)?)\s*%/i)?.[1];
 const freePercentage=pressureRaw!==undefined&&Number(pressureRaw)>=0&&Number(pressureRaw)<=100?Number(pressureRaw):null;
 return {origin,pageSize,values,ramBytes,timestamp,boot,architecture,macos,swap,freePercentage};
}
export function snapshotStats(s){
 const physical=currentMetrics.map(m=>({...m,pages:s.values[m.key]??null,bytes:Object.hasOwn(s.values,m.key)?s.values[m.key]*s.pageSize:null}));
 const total=physical.filter(m=>m.bytes!==null).reduce((sum,m)=>sum+m.bytes,0);
 return {physical,total,other:s.ramBytes!==null?Math.max(0,s.ramBytes-total):null,complete:physical.every(p=>p.bytes!==null),reportedExceedsRAM:s.ramBytes!==null&&total>s.ramBytes};
}
export function compareSnapshots(before,after){
 if(!before||!after)return {compatible:false,reason:'比較元を設定してください。'};
 if(before.origin!==after.origin)return {compatible:false,reason:'サンプルと取り込んだデータは比較できません。'};
 if(before.pageSize!==after.pageSize)return {compatible:false,reason:'ページサイズが異なるため比較できません。'};
 if((before.architecture&&after.architecture&&before.architecture!==after.architecture)||(before.ramBytes&&after.ramBytes&&before.ramBytes!==after.ramBytes))return {compatible:false,reason:'アーキテクチャまたはRAM容量が一致しません。'};
 const duration=before.timestamp!==null&&after.timestamp!==null?(after.timestamp-before.timestamp)/1000:null;
 const bootSame=before.boot!==null&&after.boot!==null&&before.boot===after.boot;
 const canRate=bootSame&&duration!==null&&duration>0;
 const gauge=currentMetrics.map(m=>({...m,delta:Object.hasOwn(before.values,m.key)&&Object.hasOwn(after.values,m.key)?(after.values[m.key]-before.values[m.key])*after.pageSize:null}));
 const counters=counterMetrics.map(([key,label])=>{
  const b=before.values[key],a=after.values[key];
  const delta=bootSame&&duration!==null&&duration>0&&b!==undefined&&a!==undefined&&a>=b?a-b:null;
  return {key,label,delta,rate:delta!==null&&canRate?delta/duration:null};
 });
 const reason=!bootSame?'起動時刻が不明または異なります。累積カウンタの差分は表示しません。':!canRate?'計測時刻の順序または情報が不足しています。累積カウンタの差分は表示しません。':'同一起動時刻・計測順序を確認。同じMacで計測したデータであることも確認してください。';
 return {compatible:true,canRate,duration,reason,gauge,counters};
}
export const sampleText=`JUN_MEMORY_LAB_V1
captured_at=2026-12-26T10:01:00Z
architecture=arm64
macos_version=15.7
ram_bytes=17179869184
boot_time={ sec = 1798243200, usec = 0 }

[vm_stat]
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                              90000.
Pages active:                            320000.
Pages inactive:                          210000.
Pages speculative:                       25000.
Pages wired down:                        160000.
Pages purgeable:                         18000.
"Translation faults":                    18045000.
Pages copy-on-write:                     250000.
Pages zero filled:                       3800000.
Pages stored in compressor:              220000.
Pages occupied by compressor:            85000.
File-backed pages:                       300000.
Anonymous pages:                         270000.
Compressions:                            600000.
Decompressions:                          300000.
Pageins:                                 200000.
Pageouts:                                25000.
Swapins:                                 2000.
Swapouts:                                6000.

[swap]
total = 3072.00M  used = 452.00M  free = 2620.00M  (encrypted)
[pressure]
System-wide memory free percentage: 67%
[END]`.replace('"Translation faults"','Translation faults');
const previousValues={
 'Pages free':110000,'Pages active':300000,'Pages occupied by compressor':75000,
 'Compressions':599200,'Decompressions':299500,'Pageins':199600,'Pageouts':24990,'Swapouts':5990,
 'Translation faults':18010000,'Pages copy-on-write':249700,'Pages zero filled':3798000
};
export const sampleBeforeText=sampleText.replace('10:01:00','10:00:00').split('\n').map(line=>{
 const key=line.split(':')[0].trim();
 return Object.hasOwn(previousValues,key)?line.replace(/\d+\.\s*$/,previousValues[key]+'.'):line;
}).join('\n');
