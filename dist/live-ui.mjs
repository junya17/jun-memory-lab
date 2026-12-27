import {parseProcessHistory,identity,processSeries} from './process-engine.mjs';
import {liveAnalysis} from './live-engine.mjs';
import {chart} from './process-ui.mjs';
let root=null,timer=null,epoch=0,busy=false,pending=false,controller=null,history=[],state=null,selected=null,query='',sort='rssKiB';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mib=n=>(n/1024).toLocaleString('ja-JP',{maximumFractionDigits:1})+' MiB';
const time=t=>new Date(t).toLocaleString('ja-JP');
const panel=(title,body)=>'<section class="panel"><div class="panel-head"><h2>'+title+'</h2></div><div class="panel-body">'+body+'</div></section>';
const label={jump:'急増',sustained:'継続増加',none:'条件外',insufficient:'計測不足'};
function base(){
 return '<div class="intro"><div><div class="eyebrow">MACOS · LIVE MONITOR</div><h1>リアルタイムメモリ監視</h1><p>5秒間隔のRSS計測と増加傾向。履歴はMac内のSQLiteに自動保存。</p></div><div class="toolbar"><button type="button" data-nav="glossary" class="subtle">用語集</button><span class="tag">LOCAL ONLY</span></div></div>'+
 panel('監視コントロール','<div class="live-control"><div><span id="live-badge" class="mac-origin" role="status">接続確認中</span><p id="live-status" class="hint space-top">ローカル監視サーバーに接続しています。</p></div><div class="toolbar"><button id="live-start" class="primary" disabled>監視開始</button><button id="live-stop" disabled>監視停止</button><button id="live-clear" class="subtle" disabled>保存履歴を消去</button></div></div><p class="hint space-top">監視開始後はタブを移動・閉じてもサーバー上で計測が続きます。監視停止またはターミナルの Ctrl+C で終了。実測データの公開は禁止。最大120件・7.5MBの履歴を保存します。</p>')+
 '<div class="proc-kpis space-top" id="live-kpis"></div><div id="live-alerts" class="space-top" aria-live="polite"></div>'+
 '<div class="grid2 grid-even space-top">'+panel('最新のプロセス','<div class="controls"><div class="control"><label for="live-search">名前・PIDで検索</label><input id="live-search"></div><div class="control"><label for="live-sort">並び順</label><select id="live-sort"><option value="rssKiB">RSS（大きい順）</option><option value="vszKiB">VSZ（大きい順）</option></select></div></div><div class="proc-table" id="live-table"></div>')+
 panel('RSS時系列','<div id="live-chart"></div><p class="hint">RSSは共有ページを含みます。起動・PID・開始時刻の違い、長い計測間隔（12秒超）や欠測をまたいだ増加は判定しません。</p>')+'</div>';
}
function stat(title,value,foot=''){return '<div class="mac-stat"><span>'+title+'</span><strong>'+value+'</strong><small>'+foot+'</small></div>'}
function render(){
 if(!root)return;
 const $=id=>root.querySelector('#'+id),status=$('live-status'),badge=$('live-badge');
 const ready=!!state,supported=ready&&state.supported,running=ready&&state.running;
 badge.textContent=!ready?'未接続':running?'監視中':'停止中';
 badge.classList.toggle('sample',!running);
 status.textContent=!ready?'ターミナルで python3 monitor.py を起動し、このページを開いてください。静的サイトでは自動計測できません。':state.error||(!supported?'macOSでのみ実測可能です。':running?'5秒ごとに自動計測中':'停止中。監視開始で新しい計測を記録します。');
 $('live-start').disabled=pending||busy||!supported||running;$('live-stop').disabled=pending||busy||!running;$('live-clear').disabled=pending||busy||!ready||running||!history.length;
 const last=history.at(-1),{run,alerts,signals}=liveAnalysis(history);
 $('live-kpis').innerHTML=stat('最新計測',last?last.rows.length+'件':'—',last?esc(time(last.t)):'未計測')+stat('保存履歴',history.length+' / 120','SQLite自動保存')+stat('増加検知',alerts.length+'件',running?'最新計測の参考判定':'保存済み直近計測');
 const alertText=alerts.length?alerts.slice(0,25).map(a=>'<button class="live-alert-row" data-live-select="'+a.row.pid+'"><span><b>'+esc(a.row.name)+'</b><small>PID '+a.row.pid+' · '+label[a.kind]+'</small></span><strong>+'+a.deltaMiB.toFixed(1)+' MiB</strong></button>').join(''):'<p class="hint">最新計測で増加条件に該当するプロセスはありません。</p>';
 const alertKey=JSON.stringify(alerts.map(a=>[a.row.pid,a.kind,a.deltaMiB]));const alertBox=$('live-alerts');
 if(alertBox.dataset.key!==alertKey){alertBox.dataset.key=alertKey;alertBox.innerHTML=panel('増加通知'+(alerts.length?' · '+alerts.length+'件':''),alertText+'<p class="hint space-top">急増: 前回比64 MiB以上かつ25%以上。継続増加: 4回連続で増加し64 MiB以上。リーク・攻撃の断定ではありません。'+(alerts.length>25?' 最大25件表示。':'')+'</p>')}
 if(!last){$('live-table').innerHTML='<p class="hint">監視開始後に表示されます。</p>';$('live-chart').innerHTML='<p class="hint">計測待ち</p>';return}
 const rows=[...last.rows].filter(r=>r.name.toLowerCase().includes(query.toLowerCase())||String(r.pid).includes(query)).sort((a,b)=>b[sort]-a[sort]||a.pid-b.pid);
 const pick=last.rows.find(r=>identity(r)===selected)||[...last.rows].sort((a,b)=>b.rssKiB-a.rssKiB)[0];selected=identity(pick);
 $('live-table').innerHTML='<table class="data-table"><thead><tr><th>名前 / PID</th><th>RSS</th><th>VSZ</th><th>増加</th></tr></thead><tbody>'+rows.slice(0,500).map(r=>'<tr class="'+(identity(r)===selected?'highlight':'')+'"><td><button class="proc-select" data-live-select="'+r.pid+'">'+esc(r.name)+'<small>PID '+r.pid+'</small></button></td><td>'+mib(r.rssKiB)+'</td><td>'+mib(r.vszKiB)+'</td><td>'+label[signals.get(identity(r))?.kind||'insufficient']+'</td></tr>').join('')+'</tbody></table><p class="hint">'+rows.length+' 件（最大500行表示）</p>';
 $('live-chart').innerHTML='<div class="proc-detail"><h3>'+esc(pick.name)+'</h3><span class="pill">PID '+pick.pid+'</span></div><p class="hint">'+esc(pick.start)+' UTC · '+mib(pick.rssKiB)+'</p>'+chart(processSeries(run,pick,last.boot))+'<p class="hint">表示は最新の連続計測区間。</p>';
}
async function request(action){
 if(!root||pending)return;const e=epoch;pending=true;busy=!!action;render();
 controller=new AbortController();const ac=controller;
 const timeout=setTimeout(()=>ac.abort(),10000);
 try{
  const res=await fetch('/api/live'+(action?'/'+action:''),{method:action?'POST':'GET',headers:{'X-Jun-Memory-Lab':'1'},cache:'no-store',signal:ac.signal,credentials:'same-origin'});
  if(e!==epoch)return;
  if(!res.ok){if(action){const j=await res.json();throw new Error(j.error||'操作に失敗しました。')}throw new Error('未接続')}
  const data=await res.json();if(e!==epoch)return;
  if(typeof data.running!=='boolean'||typeof data.supported!=='boolean'||typeof data.history!=='string')throw new Error('未接続');
  history=data.history?parseProcessHistory(data.history,'live'):[];state=data;
 }catch(error){if(e!==epoch)return;if(action&&state){state={...state,error:error.message}}else{state=null;history=[]}}
 finally{clearTimeout(timeout);if(e===epoch){pending=false;busy=false;controller=null;render();timer=setTimeout(()=>request(),5000)}}
}
export function mountLiveUI(el){
 unmountLiveUI();root=el;history=[];state=null;selected=null;query='';sort='rssKiB';root.innerHTML=base();
 root.querySelector('#live-search').addEventListener('input',e=>{query=e.target.value;render()});
 root.querySelector('#live-sort').addEventListener('change',e=>{sort=e.target.value;render()});
 root.onclick=e=>{
  const target=e.target.closest('button');if(!target)return;
  if(target.dataset.liveSelect){const r=history.at(-1)?.rows.find(r=>r.pid===Number(target.dataset.liveSelect));if(r){selected=identity(r);render()}return}
  const action={'live-start':'start','live-stop':'stop','live-clear':'clear'}[target.id];if(!action||pending)return;
  if(action==='clear'&&!window.confirm('Mac内の保存履歴を消去しますか？'))return;
  clearTimeout(timer);request(action);
 };
 request();
}
export function unmountLiveUI(){epoch++;clearTimeout(timer);controller?.abort();controller=null;if(root)root.onclick=null;root=null;pending=false;busy=false}
