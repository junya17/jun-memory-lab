import {parseSnapshot,snapshotStats,compareSnapshots,sampleText,sampleBeforeText,counterMetrics,extraMetrics,GiB} from './mac-engine.mjs';
import {command} from './mac-command.mjs';
let current=null,baseline=null,draft='',error='',notice='',showCommand=false;
let root=null,active=false;
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n===null||n===undefined?'—':n.toLocaleString('ja-JP');
const bytes=n=>n==null?'—':n===0?'0 B':n>=GiB?(n/GiB).toFixed(n>=10*GiB?1:2)+' GiB':n>=1024**2?(n/1024**2).toFixed(1)+' MiB':n>=1024?(n/1024).toFixed(1)+' KiB':n+' B';
const deltaBytes=n=>n==null?'—':n===0?'0 B':(n>0?'+':'−')+bytes(Math.abs(n));
const signed=n=>n==null?'—':(n>0?'+':'')+fmt(n);
const time=s=>s?.timestamp!=null?new Date(s.timestamp).toLocaleString('ja-JP',{timeZoneName:'short'}):'計測時刻なし';
const panel=(title,detail,body)=>'<section class="panel"><header class="panel-head"><h2>'+title+'</h2>'+(detail?'<span>'+detail+'</span>':'')+'</header><div class="panel-body">'+body+'</div></section>';
const button=(k,label,cls='',disabled=false)=>'<button type="button" data-mac-act="'+k+'" class="'+cls+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
const stat=(label,v,note='')=>'<div class="mac-stat"><span>'+label+'</span><strong>'+v+'</strong>'+(note?'<small>'+note+'</small>':'')+'</div>';
const msg=(text,kind='')=>'<div class="info-box '+kind+'" role="status">'+text+'</div>';
function currentDisplay(){
 if(!current)return '<div class="mac-empty"><div class="mac-empty-icon">▤</div><h2>計測データを読み込む</h2><p>Macで取得した結果を貼り付けるか、サンプルで解析機能を試してください。</p>'+button('sample','サンプルを試す','primary')+'</div>';
 const s=current,st=snapshotStats(s);
 const divisor=st.reportedExceedsRAM||!s.ramBytes?st.total:s.ramBytes;
 const totalLabel=st.reportedExceedsRAM?'表示値の合計（RAMを超えるため容量比ではありません）':s.ramBytes?'物理RAM容量に対する参考割合':'取得済み区分の合計に対する割合';
 const segments=st.physical.filter(m=>m.bytes!==null&&m.bytes>0).map(m=>'<div style="flex:'+m.bytes+';background:'+m.color+'" title="'+m.label+' '+bytes(m.bytes)+'"></div>').join('');
 const other=s.ramBytes&&!st.reportedExceedsRAM&&st.other>0?'<div style="flex:'+st.other+';background:#344148" title="その他・未計上 '+bytes(st.other)+'"></div>':'';
 const rows=st.physical.map(m=>'<tr><td><span class="mac-color" style="background:'+m.color+'"></span><b>'+m.label+'</b><small>'+m.jp+'</small></td><td class="num">'+fmt(m.pages)+'</td><td class="num">'+bytes(m.bytes)+'</td><td class="num">'+(m.bytes!=null&&divisor>0?(m.bytes/divisor*100).toFixed(1)+'%':'—')+'</td></tr>').join('');
 const comp=Object.hasOwn(s.values,'Pages stored in compressor')&&s.values['Pages occupied by compressor']>0?s.values['Pages stored in compressor']/s.values['Pages occupied by compressor']:null;
 const extraRows=extraMetrics.map(([k,l])=>'<tr><td>'+l+'<small class="mono">'+k+'</small></td><td class="num">'+fmt(s.values[k])+'</td><td class="num">'+(s.values[k]===undefined?'—':bytes(s.values[k]*s.pageSize))+'</td></tr>').join('');
 const counters=counterMetrics.map(([k,l])=>'<tr><td>'+l+'<small class="mono">'+k+'</small></td><td class="num">'+fmt(s.values[k])+'</td></tr>').join('');
 const label=s.origin==='sample'?'サンプル（架空データ）':'取り込みデータ（入力値）';
 return '<div class="mac-source"><div><span class="mac-origin '+(s.origin==='sample'?'sample':'real')+'">'+label+'</span><h2>'+esc(s.architecture||'Architecture 不明')+(s.macos?' · macOS '+esc(s.macos):'')+'</h2><p>'+esc(time(s))+'</p></div><div class="toolbar">'+button('baseline','比較元に設定','')+button('clear','データを消去','subtle')+'</div></div>'+
 '<div class="mac-kpis">'+stat('搭載RAM',bytes(s.ramBytes),s.ramBytes===null?'sysctl 未取得':'hw.memsize')+stat('ページサイズ',bytes(s.pageSize),'vm_stat ヘッダー')+stat('圧縮領域の占有',bytes(st.physical.find(m=>m.key==='Pages occupied by compressor')?.bytes),'物理ページ')+stat('スワップ使用',bytes(s.swap?.used),'vm.swapusage')+'</div>'+
 '<div class="grid2 grid-even">'+panel('物理ページの内訳',totalLabel,'<div class="mac-membar" aria-label="物理ページの内訳">'+segments+other+'</div><div class="mac-table-wrap"><table class="data-table mac-table"><thead><tr><th>区分</th><th>ページ数</th><th>換算容量</th><th>割合</th></tr></thead><tbody>'+rows+(other?'<tr><td><span class="mac-color" style="background:#344148"></span>その他・未計上</td><td>—</td><td class="num">'+bytes(st.other)+'</td><td class="num">'+(st.other/divisor*100).toFixed(1)+'%</td></tr>':'')+'</tbody></table></div><p class="hint space-top">ページ数 × '+fmt(s.pageSize)+' B で換算。これは vm_stat の各区分の参考集計で、アクティビティモニタの「使用済みメモリ」とは一致しない場合があります。'+(!st.complete?' 一部区分は未取得です。':'')+'</p>')+
 panel('圧縮・スワップ・メモリ圧力','', '<div class="mac-detail-grid">'+stat('圧縮前の論理容量',s.values['Pages stored in compressor']===undefined?'—':bytes(s.values['Pages stored in compressor']*s.pageSize),'圧縮格納中のページ数 × ページサイズ')+stat('圧縮の容量比',comp==null?'—':comp.toFixed(2)+'×','論理 / 物理（参考値）')+stat('スワップ容量',bytes(s.swap?.total),'使用 '+bytes(s.swap?.used)+' / 空き '+bytes(s.swap?.free))+stat('System-wide memory free',s.freePercentage==null?'—':s.freePercentage+'%','memory_pressure -Q の報告値')+'</div>'+(s.swap?.total>0&&s.swap?.used!=null?'<div class="space-top"><label class="caption">スワップ使用率 '+(s.swap.used/s.swap.total*100).toFixed(1)+'%</label><div class="mac-swapbar"><span style="width:'+Math.min(100,s.swap.used/s.swap.total*100)+'%"></span></div></div>':'')+'<p class="hint space-top">圧縮格納中ページは物理使用量に足しません。スワップはストレージ上の領域。free percentage はアクティビティモニタのメモリプレッシャーグラフや単純な空きRAM率と同じものではありません。</p>')+
 panel('その他のページ統計','重複する区分・非加算','<div class="mac-table-wrap"><table class="data-table mac-table"><thead><tr><th>区分</th><th>ページ数</th><th>換算容量</th></tr></thead><tbody>'+extraRows+'</tbody></table></div><p class="hint space-top">ファイルバック、匿名ページ、破棄可能ページなどは他の区分と重なる可能性があります。</p>')+
 panel('累積イベントカウンタ','起動後の累積値','<div class="mac-table-wrap"><table class="data-table mac-table"><thead><tr><th>イベント</th><th>累積値</th></tr></thead><tbody>'+counters+'</tbody></table></div><p class="hint space-top">Translation faults はアドレス変換に関わるフォルトの累積です。すべてのフォルトがディスクI/Oや異常を意味するわけではありません。</p>')+'</div>'+
 panel('ページの意味','', '<div class="mac-guide">'+st.physical.map(m=>'<div><strong><span class="mac-color" style="background:'+m.color+'"></span>'+m.jp+'</strong><p>'+m.desc+'</p></div>').join('')+'</div>');
}
function compareDisplay(){
 if(!baseline||!current)return panel('2回の計測を比較','', '<p class="hint">現在のデータを「比較元に設定」して、もう一度Macで計測・取り込みを行うと、ページの増減と累積イベントの差を確認できます。</p>');
 const c=compareSnapshots(baseline,current);
 if(!c.compatible)return panel('2回の計測を比較','',msg(c.reason,'warn')+'<div class="toolbar space-top">'+button('clear-baseline','比較元を解除','subtle')+'</div>');
 return panel('2回の計測を比較','', '<div class="mac-compare-head"><div><span class="caption">比較元</span><b>'+esc(time(baseline))+'</b></div><div><span class="caption">今回</span><b>'+esc(time(current))+'</b></div><div><span class="caption">経過時間</span><b>'+(c.duration>0?fmt(c.duration)+' 秒':'—')+'</b></div>'+button('clear-baseline','比較元を解除','subtle')+'</div>'+msg(esc(c.reason),c.canRate?'':'warn')+'<div class="grid2 grid-even space-top"><div><h3>物理ページ容量の増減</h3><div class="mac-table-wrap"><table class="data-table mac-table"><thead><tr><th>区分</th><th>今回 − 比較元</th></tr></thead><tbody>'+c.gauge.map(m=>'<tr><td>'+m.jp+'</td><td class="num '+(m.delta>0?'mac-up':m.delta<0?'mac-down':'')+'">'+deltaBytes(m.delta)+'</td></tr>').join('')+'</tbody></table></div></div><div><h3>イベント差分と毎秒レート</h3><div class="mac-table-wrap"><table class="data-table mac-table"><thead><tr><th>イベント</th><th>増減</th><th>毎秒</th></tr></thead><tbody>'+c.counters.map(m=>'<tr><td>'+m.label+'</td><td class="num">'+signed(m.delta)+'</td><td class="num">'+(m.rate==null?'—':m.rate.toFixed(2))+'</td></tr>').join('')+'</tbody></table></div></div></div><p class="hint space-top">増減はメモリ負荷の変化を理解するための指標で、セキュリティ異常の判定ではありません。ページ数とイベント件数の違いに注意してください。</p>');
}
function render(){
 if(!active||!root)return;
 root.innerHTML='<div class="intro"><div><div class="eyebrow">MACOS · REAL SYSTEM ANALYSIS</div><h1>macOS メモリ解析</h1><p>Macで実際に計測したページ統計とメモリ情報を読み込み、OSの状態を可視化する。</p></div><span class="tag">LOCAL DATA ONLY</span></div>'+
 '<div class="mac-import">'+panel('Macからデータを取得','管理者権限不要','<div class="mac-steps"><div><span>1</span><div><b>ターミナルを開く</b><p>Macで標準の「ターミナル」を起動。</p></div></div><div><span>2</span><div><b>計測コマンドを実行</b><p>以下をコピーして貼り付け、Enter。vm_stat、sysctl、memory_pressure -Q を読み取り専用で実行します。</p></div></div><div><span>3</span><div><b>結果を取り込む</b><p>JUN_MEMORY_LAB_V1 から [END] までをコピーして入力欄へ。</p></div></div></div><div class="toolbar space-top">'+button('copy','計測コマンドをコピー','primary')+button('show',showCommand?'コマンドを閉じる':'コマンドを確認','subtle')+'</div>'+(showCommand?'<textarea class="mac-code" id="mac-command" readonly aria-label="Macの計測コマンド">'+esc(command)+'</textarea>':'')+'<p class="hint space-top"><a class="mac-download" href="./collect-memory.sh" download="collect-memory.sh">collect-memory.sh をダウンロード</a> · 標準コマンドだけを利用</p>')+
 panel('計測結果の取り込み','ブラウザ内で処理','<label for="mac-input" class="caption">計測結果（vm_stat 単体の出力も対応）</label><textarea id="mac-input" placeholder="JUN_MEMORY_LAB_V1 …" spellcheck="false">'+esc(draft)+'</textarea><div class="toolbar space-top">'+button('parse','解析する','primary')+button('sample','サンプル','subtle')+button('example-compare','比較サンプル','subtle')+'</div><div class="mac-file space-top"><label for="mac-file">テキストファイルから読み込み</label><input type="file" id="mac-file" accept=".txt,text/plain,.log"></div><p class="hint space-top">収集は手動。入力データをサーバーへアップロードせず、ページを閉じると解析データは消えます。メモリ内容、プロセス名、ユーザー名、ファイルパスは収集しません。</p>')+'</div>'+
 (error?msg(esc(error),'fail'):notice?msg(esc(notice)):'')+'<div class="mac-results">'+currentDisplay()+compareDisplay()+'</div>';
}
export function mountMacUI(el){root=el;active=true;render()}
export function unmountMacUI(){active=false}
function isMac(){return active&&root&&root.querySelector('.mac-import')}
document.addEventListener('input',e=>{if(isMac()&&e.target.id==='mac-input'){draft=e.target.value;error='';notice=''}});
document.addEventListener('change',async e=>{if(!isMac()||e.target.id!=='mac-file')return;const file=e.target.files?.[0];if(!file)return;if(file.size>200000){error='ファイルは200 KB以内にしてください。';render();return}try{draft=await file.text();if(!isMac())return;current=parseSnapshot(draft);error='';notice='ファイルを解析しました。';render()}catch(err){error=err.message;notice='';render()}});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-mac-act]');if(!b||!isMac())return;
 const k=b.dataset.macAct;error='';notice='';
 if(k==='copy'){try{await navigator.clipboard.writeText(command);notice='計測コマンドをコピーしました。Macのターミナルに貼り付けてください。';}catch{showCommand=true;notice='コマンドを表示しました。手動で選択してコピーしてください。';}render();if(showCommand&&notice.includes('手動'))root.querySelector('#mac-command')?.select();return}
 if(k==='show')showCommand=!showCommand;
 if(k==='parse'){try{current=parseSnapshot(draft);notice='計測結果を解析しました。'}catch(err){error=err.message;}}
 if(k==='sample'){current=parseSnapshot(sampleText,'sample');baseline=null;notice='架空のサンプルデータです。実際のMacの測定結果ではありません。'}
 if(k==='example-compare'){baseline=parseSnapshot(sampleBeforeText,'sample');current=parseSnapshot(sampleText,'sample');notice='架空の2回分の計測結果を読み込みました。'}
 if(k==='baseline'&&current){baseline=current;notice='現在のデータを比較元として保持しました。次の計測結果を入力してください。'}
 if(k==='clear-baseline'){baseline=null;notice='比較元を解除しました。'}
 if(k==='clear'){current=null;baseline=null;draft='';notice='取り込みデータを消去しました。'}
 render();
});
