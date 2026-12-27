import {parseProcessHistory,serializeHistory,mergeHistories,identity,processSeries,growthSignal,parseVMMap,sampleHistory,sampleVMMap} from './process-engine.mjs';
import {command} from './process-command.mjs';
let host,active=false,history=[],selected=null,draft='',mapDraft='',maps=null,mapSource='',query='',sort='rssKiB',msg='',err=false,showCommand=false;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mib=n=>Number(n/1024).toLocaleString('ja-JP',{maximumFractionDigits:1})+' MiB';
const date=t=>new Date(t).toLocaleString('ja-JP');
const btn=(a,label,cls='',attrs='')=>'<button type="button" data-proc-act="'+a+'" class="'+cls+'" '+attrs+'>'+label+'</button>';
const panel=(t,b)=>'<section class="panel"><div class="panel-head"><h2>'+t+'</h2></div><div class="panel-body">'+b+'</div></section>';
const stat=(l,v,n='')=>'<div class="mac-stat"><span>'+l+'</span><strong>'+v+'</strong><small>'+n+'</small></div>';
const report=(s,isErr=false)=>{msg=s;err=isErr;};
export function chart(series){
 const points=series.filter(p=>p.row);if(!points.length)return '<p class="hint">このプロセスの計測値はありません。</p>';
 const t0=series[0].t,t1=series.at(-1).t, max=Math.max(1,...points.map(p=>p.row.rssKiB/1024))*1.15;
 const X=t=>64+(t1===t0?0.5:(t-t0)/(t1-t0))*560,Y=v=>200-v/max*160;
 let paths=[],path='';for(const p of series){if(!p.row){if(path)paths.push(path);path='';continue}path+=(path?' L':'M')+X(p.t).toFixed(1)+' '+Y(p.row.rssKiB/1024).toFixed(1)}if(path)paths.push(path);
 const grid=[0,.25,.5,.75,1].map(v=>'<line x1="64" x2="624" y1="'+Y(max*v)+'" y2="'+Y(max*v)+'" stroke="#35464c"/><text x="56" y="'+(Y(max*v)+4)+'" text-anchor="end" fill="#a0afb3" font-size="11">'+Math.round(max*v)+'</text>').join('');
 return '<div class="proc-chart"><svg viewBox="0 0 660 244" role="img" aria-label="RSSの時系列グラフ、縦軸 MiB">'+grid+'<text x="64" y="23" fill="#a0afb3" font-size="12">RSS · MiB</text>'+paths.map(d=>'<path d="'+d+'" stroke="#73e8bb" stroke-width="3" fill="none"/>').join('')+points.map(p=>'<circle cx="'+X(p.t)+'" cy="'+Y(p.row.rssKiB/1024)+'" r="4" fill="#73e8bb"><title>'+esc(date(p.t)+' '+mib(p.row.rssKiB))+'</title></circle>').join('')+'<text x="64" y="225" font-size="11" fill="#a0afb3">'+esc(new Date(t0).toLocaleTimeString('ja-JP'))+'</text><text x="624" y="225" text-anchor="end" font-size="11" fill="#a0afb3">'+esc(new Date(t1).toLocaleTimeString('ja-JP'))+'</text></svg></div>';
}
function result(){
 const latest=history.at(-1);if(!latest)return '<div class="mac-empty"><h2>プロセス計測を取り込む</h2><p>サンプルでも、実測データでも解析できます。</p></div>';
 const rows=[...latest.rows].filter(r=>!query||r.name.toLowerCase().includes(query.toLowerCase())||String(r.pid).includes(query)).sort((a,b)=>b[sort]-a[sort]||a.pid-b.pid);
 const picked=latest.rows.find(r=>identity(r)===selected)||[...latest.rows].sort((a,b)=>b.rssKiB-a.rssKiB)[0];selected=identity(picked);
 const series=processSeries(history,picked,latest.boot),signal=growthSignal(series);
 const labels={insufficient:'追加の計測が必要',none:'設定した増加条件に該当しない',jump:'直近の急増',sustained:'連続的な増加'};
 return '<div class="mac-source"><div><span class="mac-origin '+(latest.source==='sample'?'sample':'real')+'">'+(latest.source==='sample'?'架空のサンプル':'取り込みデータ')+'</span><h2>'+esc(date(latest.t))+'</h2><p>計測 '+history.length+' 件 · '+latest.rows.length+' プロセス</p></div><div class="toolbar">'+btn('export','履歴を保存','',latest.source==='sample'?'disabled':'')+btn('clear','履歴を消去','subtle')+'</div></div>'+
 '<div class="proc-kpis">'+stat('プロセス数',latest.rows.length)+stat('最大RSS',mib(Math.max(...latest.rows.map(r=>r.rssKiB))))+stat('選択中のRSS',mib(picked.rssKiB),esc(picked.name))+'</div>'+
 '<div class="grid2 grid-even">'+panel('プロセス一覧','<div class="controls"><div class="control"><label for="proc-search">名前・PIDで検索</label><input id="proc-search" value="'+esc(query)+'"></div><div class="control"><label for="proc-sort">並び順</label><select id="proc-sort"><option value="rssKiB" '+(sort==='rssKiB'?'selected':'')+'>RSS（大きい順）</option><option value="vszKiB" '+(sort==='vszKiB'?'selected':'')+'>VSZ（大きい順）</option><option value="pid" '+(sort==='pid'?'selected':'')+'>PID（大きい順）</option></select></div></div><div class="proc-table"><table class="data-table"><thead><tr><th>プロセス / PID</th><th>RSS</th><th>VSZ</th></tr></thead><tbody id="proc-rows">'+rows.slice(0,500).map(r=>'<tr class="'+(selected===identity(r)?'highlight':'')+'"><td>'+btn('select',esc(r.name)+'<small>PID '+r.pid+'</small>','proc-select','data-pid="'+r.pid+'"')+'</td><td>'+mib(r.rssKiB)+'</td><td>'+mib(r.vszKiB)+'</td></tr>').join('')+'</tbody></table></div><p class="hint space-top">'+rows.length+' 件（最大500行表示）。RSSの合計には共有ページが重複する場合があります。VSZは物理RAM使用量ではありません。</p>')+
 panel('プロセスの時系列','<div class="proc-detail"><h3>'+esc(picked.name)+'</h3><span class="pill">PID '+picked.pid+' · PPID '+picked.ppid+'</span></div><p class="hint space-top">開始（UTC）: '+esc(picked.start)+'</p>'+chart(series)+'<div class="info-box '+(signal.kind==='jump'||signal.kind==='sustained'?'warn':'')+'"><b>'+labels[signal.kind]+'</b><span>RSS変化（連続区間）: '+(signal.deltaMiB===null?'—':(signal.deltaMiB>0?'+':'')+signal.deltaMiB.toFixed(1)+' MiB')+'</span><span>急増: 前回比64 MiB以上かつ25%以上。連続増加: 直近4計測すべて増加し合計64 MiB以上。リーク・侵害の断定ではありません。</span></div><p class="hint space-top">PID・開始時刻・名前・起動情報の一致で照合。欠測は線をつながず、異なる起動の結果は分離。同じMacのデータだけを混ぜてください。</p>')+'</div>';
}
function mapPanel(){
 let pid=history.at(-1)?.rows.find(r=>identity(r)===selected)?.pid;
 const code=pid?'vmmap -w '+pid:'vmmap -w PID';
 return panel('vmmap · メモリ領域と権限','<p>自分が所有・管理する対象プロセスに限り、Macのターミナルで次の読み取り専用コマンドを実行してください。PIDが再利用されていないか直前に確認してください。</p><div class="proc-command"><code>'+code+'</code>'+btn('copymap','コピー','subtle',pid?'':'disabled')+'</div><p class="hint">OSによってアクセス拒否・形式差が生じます。sudoや保護機能の無効化は不要です。実行アドレスやファイルパスは解析結果から除外します。</p><label class="caption space-top" for="proc-map-input">vmmapの出力</label><textarea id="proc-map-input" placeholder="REGION TYPE ... PRT/MAX" spellcheck="false">'+esc(mapDraft)+'</textarea><div class="toolbar space-top">'+btn('parsemap','領域を解析','primary')+btn('samplemap','領域サンプル','subtle')+btn('clearmap','消去','subtle')+'</div>'+(maps?'<div class="space-top"><span class="mac-origin '+(mapSource==='sample'?'sample':'real')+'">'+(mapSource==='sample'?'架空のサンプル':'取り込みデータ')+'</span><p class="hint space-top">'+maps.matched+' 領域行を集計 · '+maps.skipped+' 未対応行（検出できた範囲）</p><div class="proc-table"><table class="data-table"><thead><tr><th>領域種別</th><th>現在 / 最大権限</th><th>領域数</th><th>仮想容量</th></tr></thead><tbody>'+maps.groups.map(g=>'<tr><td>'+esc(g.type)+'</td><td class="mono">'+g.current+' / '+g.max+'</td><td>'+g.count+'</td><td>'+Number(g.bytes/1024n).toLocaleString('ja-JP')+' KiB</td></tr>').join('')+'</tbody></table></div><p class="hint">r=読取、w=書込、x=実行、-=不可。現在と最大の権限は別です。仮想範囲長から集計し、物理容量や脆弱性判定には使いません。</p></div>':''));
}
function render(){
 if(!active)return;host.innerHTML='<div class="intro"><div><div class="eyebrow">MACOS · PROCESS MEMORY</div><h1>プロセス別メモリ解析</h1><p>RSS・VSZの計測を蓄積して、使用量の変化やメモリ領域の権限を観察する。</p></div><div class="toolbar"><button type="button" data-nav="glossary" class="subtle">用語集</button><span class="tag">LOCAL ONLY</span></div></div><div class="mac-import">'+panel('Macで計測','<p>5秒ごとに12回、プロセス統計を収集。終了後に出力をすべてコピーして取り込みます。管理者権限不要・コマンド引数やメモリ内容は収集しません。</p><div class="toolbar space-top">'+btn('copy','計測コマンドをコピー','primary')+btn('show',showCommand?'閉じる':'コマンドを確認','subtle')+'</div>'+(showCommand?'<textarea class="mac-code" readonly id="proc-command">'+esc(command)+'</textarea>':'')+'<p class="hint space-top"><a class="mac-download" href="./collect-processes.sh" download>collect-processes.sh をダウンロード</a> · 独立したローカル実行も可能</p>')+panel('計測結果の取り込み','<label class="caption" for="proc-input">計測ブロック（履歴に追加）</label><textarea id="proc-input" placeholder="JUN_PROCESS_LAB_V1 ...">'+esc(draft)+'</textarea><div class="toolbar space-top">'+btn('import','取り込む','primary')+btn('sample','サンプル','subtle')+'</div><label class="caption space-top" for="proc-file">保存した履歴 / 計測ファイル</label><input id="proc-file" type="file" accept=".txt,.log,text/plain"><p class="hint space-top">名前を含むデータはブラウザ内のみ。一時履歴は120件まで、明示的なファイル保存で再利用できます。別のMacの計測は履歴を消去してから。</p>')+'</div>'+(msg?'<div class="info-box '+(err?'fail':'')+'" role="status">'+esc(msg)+'</div>':'')+'<div class="mac-results">'+result()+mapPanel()+'</div>';
}
export function mountProcessUI(el){host=el;active=true;render()}
export function unmountProcessUI(){active=false}
function imported(text){history=mergeHistories(history,parseProcessHistory(text));selected=null;query='';report('計測結果を取り込みました。');draft=''}
async function copy(value){try{await navigator.clipboard.writeText(value);report('コピーしました。');}catch{showCommand=true;report('クリップボードにアクセスできないため、表示されたコマンドを手動でコピーしてください。',true)}}
document.addEventListener('input',e=>{if(!active)return;const t=e.target;if(t.id==='proc-input')draft=t.value;if(t.id==='proc-map-input')mapDraft=t.value;if(t.id==='proc-search'){query=t.value;const latest=history.at(-1);if(latest){const filtered=latest.rows.filter(r=>r.name.toLowerCase().includes(query.toLowerCase())||String(r.pid).includes(query)).sort((a,b)=>b[sort]-a[sort]||a.pid-b.pid);host.querySelector('#proc-rows').innerHTML=filtered.slice(0,500).map(r=>'<tr class="'+(selected===identity(r)?'highlight':'')+'"><td>'+btn('select',esc(r.name)+'<small>PID '+r.pid+'</small>','proc-select','data-pid="'+r.pid+'"')+'</td><td>'+mib(r.rssKiB)+'</td><td>'+mib(r.vszKiB)+'</td></tr>').join('')}}});
document.addEventListener('change',async e=>{if(!active)return;if(e.target.id==='proc-sort'){sort=e.target.value;render()}if(e.target.id==='proc-file'){const file=e.target.files?.[0];if(!file)return;try{if(file.size>8000000)throw Error('8 MB以内のファイルを選択してください。');const text=await file.text();if(!active)return;imported(text)}catch(e){report(e.message,true)}render()}});
document.addEventListener('click',async e=>{if(!active)return;const el=e.target.closest('[data-proc-act]');if(!el)return;const a=el.dataset.procAct;try{
 if(a==='copy')await copy(command);
 if(a==='show')showCommand=!showCommand;
 if(a==='import')imported(draft);
 if(a==='sample'){history=parseProcessHistory(sampleHistory,'sample');selected=null;query='';report('架空の計測データです。')}
 if(a==='clear'){history=[];selected=null;query='';draft='';report('履歴を消去しました。')}
 if(a==='select')selected=identity(history.at(-1).rows.find(r=>r.pid===Number(el.dataset.pid)));
 if(a==='export'){const url=URL.createObjectURL(new Blob([serializeHistory(history)],{type:'text/plain'}));const link=document.createElement('a');link.href=url;link.download='process-history.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);report('履歴ファイルを保存しました。公開しないよう注意してください。')}
 if(a==='copymap'){const p=history.at(-1)?.rows.find(r=>identity(r)===selected);if(p)await copy('vmmap -w '+p.pid)}
 if(a==='parsemap'){const m=parseVMMap(mapDraft);maps=m;mapSource='imported';mapDraft='';report('領域を集計しました。')}
 if(a==='samplemap'){maps=parseVMMap(sampleVMMap);mapSource='sample';report('架空の領域データです。')}
 if(a==='clearmap'){maps=null;mapDraft='';report('領域データを消去しました。')}
 }catch(error){report(error.message,true)}render()});
