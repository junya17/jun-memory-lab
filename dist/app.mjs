import * as E from './engine.mjs';
import {mountGlossaryUI} from './glossary-ui.mjs';
import {mountLiveUI,unmountLiveUI} from './live-ui.mjs';
import {mountProcessUI,unmountProcessUI} from './process-ui.mjs';
import {mountMacUI,unmountMacUI} from './mac-ui.mjs';
const $=s=>document.querySelector(s), content=$('#content');
const titles={cpu:'CPU / ARM64',vm:'仮想メモリ',stack:'スタックとヒープ',security:'メモリ保護',mac:'macOS 実機解析',process:'プロセス別解析',live:'リアルタイム監視',glossary:'用語集',quiz:'理解度チェック'};
let current='cpu',cpu=E.newCPU(),vm=E.newVM(),stack=E.newStack(),running=null,allRegs=false,allocSize=32;
let sec={bounds:true,length:10,nx:true,aslr:true,pac:true,modified:true,run:false,base:0x4000};
let done=new Set();try{done=new Set(JSON.parse(localStorage.getItem('jun-memory-progress')||'[]'))}catch{}
function mark(key){done.add(key);try{localStorage.setItem('jun-memory-progress',JSON.stringify([...done]))}catch{}updateProgress()}
function updateProgress(){const n=[...done].filter(x=>['cpu','vm','stack','security'].includes(x)).length;$('#progressText').textContent=n+' / 4';$('#progressFill').style.width=n/4*100+'%'}
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const panel=(title,body,meta='',cls='')=>'<section class="panel '+cls+'"><div class="panel-head"><h2>'+title+'</h2>'+meta+'</div>'+body+'</section>';
const body=x=>'<div class="panel-body">'+x+'</div>';
const intro=(sub,title,description,tag)=>'<div class="intro"><div><div class="eyebrow">'+sub+'</div><h1>'+title+'</h1><p>'+description+'</p></div><span class="tag">'+tag+'</span></div>';
const info=(title,msg,kind='')=>'<div class="info-box '+kind+'" role="status"><b>'+title+'</b><span>'+msg+'</span></div>';
const logs=(items)=>'<div class="log" role="log">'+(items.length?items.slice(0,30).map((e,i)=>'<div class="log-line '+(e.type||'')+'"><span class="seq">'+String(items.length-i).padStart(2,'0')+'</span><span>'+esc(e.text)+'</span></div>').join(''):'<div class="empty">操作すると実行履歴が表示されます。</div>')+'</div>';
const btn=(act,label,cls='',other='')=>'<button type="button" data-act="'+act+'" class="'+cls+'" '+other+'>'+label+'</button>';
const diagram=(nodes,active=[],bad=-1,reverseAt=-1)=>'<div class="diagram">'+nodes.map(([a,b],i)=>(i?'<span class="flow-arrow '+(active.includes(i)&&active.includes(i-1)?'active':'')+'">'+(i===reverseAt?'←':'→')+'</span>':'')+'<div class="node '+(active.includes(i)?'active':'')+' '+(i===bad?'bad':'')+'"><b>'+a+'</b><small>'+b+'</small></div>').join('')+'</div>';
const stat=(label,value)=>'<div class="stat"><span>'+label+'</span><strong>'+value+'</strong></div>';
function renderCPU(){
 const p=E.programs[cpu.key],pc=E.hex(0x4000+cpu.pc*4),regs=allRegs?Array.from({length:31},(_,i)=>i):[0,1,2,3,4,5,6,7,29,30];
 const active=cpu.flow==='ldr'||cpu.flow==='str'?[0,1,2]:cpu.flow==='idle'?[]:[0,1];
 content.innerHTML=intro('ARM64 · INSTRUCTION EXECUTION','CPUとレジスタ','命令を1行ずつ実行して、CPUがどのように値とアドレスを扱うかを観察しよう。','64-bit concept')+
 '<div class="grid2">'+
 panel('命令シーケンス',body('<div class="seg">'+Object.entries(E.programs).map(([k,v])=>btn('cpu-program',v.label,k===cpu.key?'active':'','data-key="'+k+'"')).join('')+'</div>')+
 '<div class="instruction-list">'+p.lines.map((l,i)=>'<div class="instruction '+(i===cpu.pc&&!cpu.halted?'current':i<cpu.pc?'done':'')+'"><span class="arrow">▶</span><span class="addr">'+E.hex(0x4000+i*4)+'</span><span>'+esc(l[0])+'</span></div>').join('')+'</div>'+
 '<div class="program-note">'+p.note+'</div>'+body('<div class="toolbar">'+btn('cpu-step','1命令ずつ実行','primary',cpu.halted||running?'disabled':'')+btn('cpu-run',running?'停止':'自動実行','',cpu.halted?'disabled':'')+btn('cpu-reset','リセット','subtle')+'</div>'),'<span class="mono">'+(cpu.halted?'HALTED':running?'RUNNING':'READY')+'</span>')+
 panel('レジスタ',body('<div class="reg-summary"><div class="reg-lane '+(cpu.flow!=='idle'?'changed':'')+'"><small>PC · NEXT INSTRUCTION</small><strong>'+pc+'</strong></div><div class="reg-lane"><small>SP · STACK POINTER</small><strong>0x8000</strong></div></div><div class="registers">'+regs.map(r=>'<div class="register '+(cpu.touched.includes(r)?'changed':'')+'"><small>X'+r+(r===30?' · LR':r===29?' · FP':'')+'</small><strong>'+E.hex(cpu.regs[r])+'</strong></div>').join('')+'</div><div class="flex-between space-top"><span class="hint">表示値は16進数。X0〜X30は64ビット汎用レジスタ（このモデルは小さな整数のみ）。</span>'+btn('cpu-regs',allRegs?'主要レジスタ':'全31個を表示','subtle')+'</div>'),'<span class="mono">ARM64</span>')+
 panel('データの流れ',body('<div class="spaced">'+diagram([['CPU','命令実行'],['REG','レジスタ'],['RAM','メモリ']],active,-1,cpu.flow==='ldr'?2:-1)+info(cpu.halted?'実行完了':cpu.flow==='idle'?'次の操作':'実行結果',esc(cpu.message))+'<div class="table-wrap"><table class="data-table"><thead><tr><th>メモリアドレス</th><th>値 (10進)</th><th>値 (16進)</th></tr></thead><tbody>'+Object.entries(cpu.mem).map(([a,v])=>'<tr class="'+(Number(a)===cpu.memTouched?'highlight':'')+'"><td class="num">'+E.hex(a)+'</td><td class="num">'+v+'</td><td class="num">'+E.hex(v)+'</td></tr>').join('')+'</tbody></table></div></div>'),'<span>概念上のデータ経路</span>')+
 panel('実行ログ',logs(cpu.log),'<span>'+cpu.log.length+' instructions</span>')+
 '</div>';
}
function renderVM(){
 const r=vm.result,permOptions=['R','RW','RX','RWX','---'];
 content.innerHTML=intro('VIRTUAL MEMORY · ADDRESS TRANSLATION','仮想メモリとMMU','同じ仮想アドレスでも、プロセスごとに別の物理メモリを指すことができる。TLBとページテーブルの役割を実験しよう。','4 KiB pages · toy model')+
 '<div class="grid2 grid-even">'+panel('メモリアクセス',body('<div class="controls"><div class="control"><label for="vaddr">仮想アドレス（16進 / 10進）</label><input id="vaddr" value="'+esc(vm.address)+'" placeholder="0x1234" autocomplete="off"></div><div class="control"><label for="vm-op">操作</label><select id="vm-op"><option value="R" '+(vm.op==='R'?'selected':'')+'>読み取り (R)</option><option value="W" '+(vm.op==='W'?'selected':'')+'>書き込み (W)</option><option value="X" '+(vm.op==='X'?'selected':'')+'>実行 (X)</option></select></div></div><div class="toolbar">'+btn('vm-exec','アクセス実行','primary')+btn('vm-flush','TLBをクリア','subtle')+btn('vm-reset','リセット','subtle')+'</div><div id="vm-error" class="hint" role="alert"></div><div class="space-top">'+diagram([['VA','仮想アドレス'],['TLB','変換キャッシュ'],['MMU','変換・権限'],['PA','物理アドレス']],r?(r.permitted?[0,1,2,3]:[0,1,2]):[],r&&!r.permitted?2:-1)+'</div><div class="address-display"><div><small class="caption">仮想ページ番号 (VPN)</small><b>'+(r?E.hex(r.vpn,1):'—')+'</b></div><div><small class="caption">ページ内オフセット</small><b>'+(r?E.hex(r.offset,3):'—')+'</b></div><div><small class="caption">物理フレーム番号 (PFN)</small><b>'+(r?.entry?E.hex(r.entry.frame,1):'—')+'</b></div><div><small class="caption">物理アドレス</small><b>'+(r?.pa!=null?E.hex(r.pa):'—')+'</b></div></div><div class="space-top">'+info(r?(r.permitted?'変換成功':'アクセス拒否'):'実験してみよう',r?esc(r.message):'0x1234 を2回読み取ると、1回目はTLBミス、次はヒットになります。',r&&!r.permitted?'fail':'')+'</div>'),'<span>VA = VPN × 4096 + offset</span>')+
 panel('ページテーブル',body('<div class="flex-between"><span class="caption">プロセス（ASID）</span><div class="seg">'+['A','B'].map(x=>btn('vm-process','Process '+x,vm.process===x?'active':'','data-key="'+x+'"')).join('')+'</div></div><div class="table-wrap space-top"><table class="data-table"><thead><tr><th>VPN</th><th>PFN (0–15)</th><th>権限</th></tr></thead><tbody>'+Object.entries(vm.tables[vm.process]).map(([vpn,e])=>'<tr class="'+(r?.vpn===Number(vpn)&&r.asid===vm.process?'highlight':'')+'"><td class="num">'+E.hex(vpn,1)+'</td><td><select aria-label="ページ '+vpn+' のフレーム" data-vpn="'+vpn+'" data-field="frame">'+Array.from({length:16},(_,i)=>'<option value="'+i+'" '+(i===e.frame?'selected':'')+'>'+E.hex(i,1)+'</option>').join('')+'</select></td><td><select aria-label="ページ '+vpn+' の権限" data-vpn="'+vpn+'" data-field="perm">'+permOptions.map(v=>'<option '+(v===e.perm?'selected':'')+'>'+v+'</option>').join('')+'</select></td></tr>').join('')+'</tbody></table></div><p class="hint space-top">VPN 1〜3のみマップ済み。設定変更時は該当TLBを無効化します。ASIDでプロセスを識別します。<br>R = 読み取り、W = 書き込み、X = 実行</p><h3 class="space-top">TLBキャッシュ（最大4件）</h3><div class="table-wrap space-top"><table class="data-table"><thead><tr><th>ASID</th><th>VPN</th><th>PFN</th><th>権限</th></tr></thead><tbody>'+(vm.tlb.length?vm.tlb.map(e=>'<tr class="'+(r?.hit&&e.asid===r.asid&&e.vpn===r.vpn?'highlight':'')+'"><td>'+e.asid+'</td><td class="num">'+E.hex(e.vpn,1)+'</td><td class="num">'+E.hex(e.frame,1)+'</td><td>'+e.perm+'</td></tr>').join(''):'<tr><td colspan="4">エントリなし</td></tr>')+'</tbody></table></div>'),'<span>プロセス '+vm.process+'</span>')+
 panel('変換統計',body('<div class="stat-grid">'+stat('TLB HIT',vm.hits)+stat('TLB MISS',vm.misses)+stat('FAULT',vm.faults)+'</div><p class="hint">ヒット率：'+(vm.hits+vm.misses?Math.round(vm.hits/(vm.hits+vm.misses)*100):0)+'% · TLBは変換結果を保持し、ページテーブルへのアクセスを省略します。TLBはMMUの変換機構の一部です。実際の変換では多段ページテーブルなどが用いられます。</p>'))+panel('アクセスログ',logs(vm.log))+'</div>';
}
function renderStack(){
 const sp=E.stackPointer(stack),used=stack.blocks.reduce((a,b)=>a+b.size,0);
 content.innerHTML=intro('PROCESS MEMORY · LIFETIME','スタックとヒープ','関数呼び出しと動的メモリ確保を比較し、メモリの寿命を理解しよう。','Simplified address space')+
 '<div class="grid2 grid-even">'+panel('プロセスのメモリ配置',body('<div class="memory-layout"><span class="caption mono">高アドレス　0x8000</span><div class="memory-region stack"><b>STACK</b><span class="mono">'+E.hex(sp)+' / '+(E.stackBase-sp)+' B</span></div><div class="memory-region free"><span>空き領域</span><span class="mono">↓ Stack · ↑ Heap</span></div><div class="memory-region heap"><b>HEAP</b><span class="mono">'+used+' / 256 B</span></div><div class="memory-region data"><b>DATA / BSS</b><span class="mono">グローバル変数</span></div><div class="memory-region code"><b>TEXT</b><span class="mono">プログラム命令</span></div><span class="caption mono">低アドレス　0x1000</span></div><div class="space-top">'+info('メモリの違い','スタックは関数の呼び出しに合わせて伸縮します。ヒープは関数が終わっても free するまで残ります（このモデルでは手動管理）。')+'</div>'))+
 panel('関数呼び出し / スタック',body('<div class="stat-grid">'+stat('SP',E.hex(sp))+stat('フレーム数',stack.frames.length)+stat('使用量',E.stackBase-sp+' B')+'</div><div class="toolbar">'+btn('stack-call','関数を呼び出す','primary',stack.frames.length>=10?'disabled':'')+btn('stack-return','RET / 戻る','',stack.frames.length?'':'disabled')+'</div><div class="frames space-top">'+(stack.frames.length?[...stack.frames].reverse().map((f,i)=>'<div class="frame"><div><b>'+f.name+'</b><small>'+f.size+' B'+(i===0?' · 現在実行中':'')+'</small></div><span class="mono">'+E.hex(f.sp)+'</span></div>').join(''):'<div class="memory-region free">スタックフレームなし</div>')+'</div><p class="hint space-top">フレームは説明用に32 B固定。実際のサイズは関数やコンパイラによって異なります。</p>'))+
 panel('ヒープ / 動的確保',body('<div class="controls"><div class="control"><label for="alloc-size">確保サイズ (B)</label><select id="alloc-size">'+[8,16,32,48,64,128,256].map(n=>'<option '+(n===allocSize?'selected':'')+'>'+n+'</option>').join('')+'</select></div>'+btn('heap-alloc','malloc','primary')+'</div><div class="heapbar">'+E.heapSegments(stack).map(b=>'<div class="heapblock '+(!b.id?'free':'')+'" style="flex:'+b.size+'" title="'+(b.id?'ブロック '+b.id:'空き')+' '+b.size+' B">'+(b.size>=32?(b.id?'#'+b.id:'空き'):'')+'</div>').join('')+'</div><div class="flex-between space-top"><span class="hint mono">0x4000</span><span class="hint mono">0x4100</span></div><div class="table-wrap space-top"><table class="data-table"><thead><tr><th>ブロック</th><th>アドレス</th><th>サイズ</th><th>操作</th></tr></thead><tbody>'+(stack.blocks.length?stack.blocks.map(b=>'<tr><td>#'+b.id+'</td><td class="num">'+E.hex(E.heapBase+b.start)+'</td><td>'+b.size+' B</td><td>'+btn('heap-free','free','subtle','data-id="'+b.id+'"')+'</td></tr>').join(''):'<tr><td colspan="4">確保されているブロックはありません</td></tr>')+'</tbody></table></div>'),'<span>'+used+' / 256 B</span>')+
 panel('メモリ操作ログ',body(info('現在の状態',esc(stack.message)))+logs(stack.log)+body(btn('stack-reset','リセット','subtle')))+'</div>';
}
const toggle=(key,label,desc)=>'<div class="toggle-row"><div><h3>'+label+'</h3><p>'+desc+'</p></div><label class="toggle" aria-label="'+label+'"><input type="checkbox" data-sec="'+key+'" '+(sec[key]?'checked':'')+'><span></span></label></div>';
function renderSecurity(){
 const r=E.securityResult(sec);
 content.innerHTML=intro('MEMORY PROTECTION · SAFETY MECHANISMS','メモリ保護のしくみ','仮想的なバッファと抽象的な保護モデルを使い、境界チェック・NX・ASLR・PACの違いを確認しよう。','Safe conceptual model')+
 '<div class="grid2 grid-even">'+panel('境界チェック / バッファ',body('<div class="flex-between"><div><h3>8バイトのバッファ</h3><p class="hint">隣接した4バイトは別の領域として表示します。</p></div><span class="pill">'+sec.length+' B input</span></div><div class="space-top"><label class="caption" for="len">書き込みデータの長さ：'+sec.length+' B</label><input type="range" id="len" min="0" max="12" value="'+sec.length+'"></div>'+toggle('bounds','境界チェック','8バイトを超える書き込みを拒否する。')+'<div class="buffer">'+Array.from({length:12},(_,i)=>'<div class="cell '+(sec.run&&i<r.written?(i<8?'ok':'overflow'):i>=8?'guard':'')+'">'+(sec.run&&i<r.written?'●':i>=8?'–':i)+'</div>').join('')+'</div><div class="flex-between"><span class="hint">バッファ：0〜7</span><span class="hint">隣接領域：8〜11</span></div><div class="toolbar space-top">'+btn('security-run','書き込み実験','primary')+btn('security-clear','クリア','subtle')+'</div><div class="space-top">'+info(sec.run?(r.blocked?'境界チェックで拒否':r.overflow?'境界を超過':'正常な書き込み'):'保護の効果を比較',sec.run?(r.blocked?'範囲を超える入力を拒否し、隣接領域を変更しませんでした。':r.overflow?'範囲外の書き込みを図示しています。実際のメモリではなく、抽象的なセルです。':'指定されたバッファの範囲内だけを更新しました。'):'境界チェックを切り替え、書き込み結果を観察します。',sec.run?(r.blocked?'good':r.overflow?'fail':''):'')+'</div>'))+
 panel('OS / CPUの保護機構',body(toggle('nx','NX / Execute Never','データ領域を実行不可にするページ属性。')+toggle('aslr','ASLR','アドレス配置をランダム化し、予測を難しくする。')+toggle('pac','PAC','ポインタ認証コードにより、ポインタの整合性を確認する。')+toggle('modified','変更されたポインタ','認証に失敗する仮想的なポインタを選択。')+'<div class="spaced space-top">'+info('NX：'+(sec.nx?'実行拒否':'実行不可属性なし'),sec.nx?'データページは読み書き用でも、命令として実行できません。':'この概念モデルでは実行禁止属性による拒否はありません。',''+(sec.nx?'':'warn'))+info('PAC：'+(r.pacBlocked?'認証失敗':sec.pac?'認証成功':'認証なし'),r.pacBlocked?'変更されたポインタをこの認証モデルが検出しました。':sec.pac?'元のポインタとして扱われます。':'このモデルではポインタ認証による検査はありません。',r.pacBlocked?'fail':'')+'</div>'))+
 panel('ASLR / アドレス配置',body('<p class="hint">新しい実行のたびに仮想的なコード領域の先頭を変更するモデルです。</p><div class="address-display"><div><small class="caption">コード領域の先頭</small><b>'+E.hex(sec.base)+'</b></div><div><small class="caption">ASLR 状態</small><b>'+(sec.aslr?'ON':'OFF')+'</b></div></div><div class="toolbar space-top">'+btn('security-restart','プロセスを再起動','primary')+'</div><p class="hint space-top">実際のASLRはOSやアーキテクチャで実装が異なります。ランダム化そのものはメモリの読み書き権限を変更しません。</p>'))+
 panel('防御の役割',body('<div class="spaced"><div><h3>境界チェック</h3><p class="hint">範囲外アクセスそのものを防ぐ。</p></div><div><h3>NX</h3><p class="hint">実行権限を分離する。</p></div><div><h3>ASLR</h3><p class="hint">配置の予測を難しくする。</p></div><div><h3>PAC</h3><p class="hint">認証対象のポインタの改変を検出する。</p></div><p class="hint">これらは異なる目的の防御です。実機の挙動や暗号認証を再現するものではありません。</p></div>'))+'</div>';
}
const quiz=[
 ['LDR X0, [X1] の意味は？',['X1の値そのものをX0にコピーする','X1が指すメモリアドレスの値をX0へ読み込む','X0の値をX1が指すメモリへ書く'],1,'角括弧 [X1] は、X1に格納されているアドレスを参照するという意味です。'],
 ['BL が分岐するとき、戻り先はどこへ保存される？',['X30（リンクレジスタ）','X0','ページテーブル'],0,'BLは次の命令のアドレスをX30に保存します。RETは通常、そのX30を使って戻ります。'],
 ['TLBは何をキャッシュする？',['ファイルの内容','CPUの命令そのもの','仮想アドレスから物理アドレスへの変換情報'],2,'TLBに変換結果があれば、毎回ページテーブルを参照する必要がなくなります。'],
 ['4 KiBページで VA = 0x1234、PFN = 5。物理アドレスは？',['0x5000','0x5234','0x1234'],1,'オフセットは0x234。物理アドレスは0x5000 + 0x234 = 0x5234になります。'],
 ['通常の関数のローカル変数を置くスタックフレームは？',['関数の呼び出しと復帰に合わせて管理される','OS終了まで必ず残る','必ずヒープに確保される'],0,'復帰に合わせてフレームが解放されます。ただし最適化などにより変数がレジスタに置かれることもあります。'],
 ['NXが主に制限するのは？',['仮想ページ番号の桁数','ページ上の命令実行','ヒープの確保サイズ'],1,'NXは実行不可属性です。読み書き権限とは別の制御です。'],
 ['PACの目的は？',['すべてのメモリを暗号化する','TLBの速度を上げる','認証対象ポインタの整合性を検査する'],2,'PACはポインタ認証の仕組みで、認証対象ポインタの不正変更検出に役立ちます。']
];
let qi=0,answers=[];
function renderQuiz(){
 const finished=qi>=quiz.length,score=answers.filter((a,i)=>a===quiz[i][2]).length;
 content.innerHTML=intro('KNOWLEDGE CHECK','理解度チェック','実験で見たことを1問ずつ復習しよう。','7 questions')+
 '<div class="quiz-card">'+panel(finished?'結果':'問題 '+(qi+1)+' / '+quiz.length,body('<div class="quiz-progress"><div style="width:'+qi/quiz.length*100+'%"></div></div>'+(finished?'<div class="space-top"><h1>'+score+' / '+quiz.length+' 正解</h1><p class="hint space-top">実験に戻って、間違えた概念をもう一度確認しよう。</p><div class="toolbar space-top">'+btn('quiz-reset','もう一度','primary')+'</div></div>':'<h2 class="quiz-heading">'+quiz[qi][0]+'</h2><div class="quiz-options">'+quiz[qi][1].map((a,i)=>btn('quiz-answer',String.fromCharCode(65+i)+'. '+a,answers[qi]===undefined?'':i===quiz[qi][2]?'correct':i===answers[qi]?'wrong':'','data-id="'+i+'" '+(answers[qi]!==undefined?'disabled':''))).join('')+'</div>'+(answers[qi]!==undefined?info(answers[qi]===quiz[qi][2]?'正解！':'解説',quiz[qi][3],answers[qi]===quiz[qi][2]?'':'warn')+'<div class="toolbar space-top">'+btn('quiz-next',qi===quiz.length-1?'結果を見る':'次の問題','primary')+'</div>':''))))+'</div>';
}
function stop(){if(running){clearInterval(running);running=null}}
function render(){if(current!=='live')unmountLiveUI();if(current!=='mac')unmountMacUI();if(current!=='process')unmountProcessUI();$('#mode-text').textContent=(current==='mac'||current==='process'||current==='live')?'LOCAL ANALYSIS':'SIMULATION MODE';updateProgress();$('#crumb').textContent=titles[current];document.querySelectorAll('.nav').forEach(b=>{b.classList.toggle('active',b.dataset.nav===current);if(b.dataset.nav===current)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});if(current==='cpu')renderCPU();if(current==='vm')renderVM();if(current==='stack')renderStack();if(current==='security')renderSecurity();if(current==='quiz')renderQuiz();if(current==='mac')mountMacUI(content);if(current==='process')mountProcessUI(content);if(current==='live')mountLiveUI(content);if(current==='glossary')mountGlossaryUI(content)}
function switchTo(key){if(!titles[key])return;stop();current=key;render();window.scrollTo({top:0,behavior:'instant'})}
function readVM(){vm.address=$('#vaddr')?.value??vm.address;vm.op=$('#vm-op')?.value??vm.op}
document.addEventListener('click',e=>{
 const nav=e.target.closest('[data-nav]');if(nav){e.preventDefault();switchTo(nav.dataset.nav);return}
 const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const a=b.dataset.act;
 if(a==='cpu-program'){stop();cpu=E.newCPU(b.dataset.key)}
 if(a==='cpu-step'){E.cpuStep(cpu);mark('cpu')}
 if(a==='cpu-run'){if(running){stop()}else{E.cpuStep(cpu);mark('cpu');if(!cpu.halted)running=setInterval(()=>{E.cpuStep(cpu);if(cpu.halted)stop();render()},700)}}
 if(a==='cpu-reset'){stop();cpu=E.newCPU(cpu.key)}
 if(a==='cpu-regs'){allRegs=!allRegs}
 if(a.startsWith('vm-'))readVM();
 if(a==='vm-exec'){const val=vm.address.trim();const addr=/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(val)?Number(val):NaN;
  if(!E.vmAccess(vm,addr,vm.op)){$('#vm-error').textContent='0x0000〜0xFFFFの範囲で整数を入力してください。';return}mark('vm')}
 if(a==='vm-process'){vm.process=b.dataset.key;vm.result=null;vm.log.unshift({text:'Process '+vm.process+' へ切り替え。ASIDによりTLBを区別します。'})}
 if(a==='vm-flush'){vm.tlb=[];vm.result=null;vm.log.unshift({text:'すべてのTLBエントリを無効化しました。'})}
 if(a==='vm-reset'){vm=E.newVM()}
 if(a==='stack-call'){E.callFrame(stack,stack.frames.length===0?'main()':'func_'+stack.frames.length+'()');mark('stack')}
 if(a==='stack-return'){E.returnFrame(stack);mark('stack')}
 if(a==='heap-alloc'){E.allocate(stack,allocSize);mark('stack')}
 if(a==='heap-free'){E.freeBlock(stack,Number(b.dataset.id));mark('stack')}
 if(a==='stack-reset'){stack=E.newStack()}
 if(a==='security-run'){sec.run=true;mark('security')}
 if(a==='security-clear')sec.run=false;
 if(a==='security-restart'){if(sec.aslr){const old=sec.base;do{sec.base=0x4000+Math.floor(Math.random()*12)*0x1000}while(sec.base===old)}else{sec.base=0x4000}mark('security')}
 if(a==='quiz-answer')answers[qi]=Number(b.dataset.id);
 if(a==='quiz-next')qi++;
 if(a==='quiz-reset'){qi=0;answers=[]}
 render();
});
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.id==='vm-op'){readVM();return}
 if(t.dataset.vpn){readVM();const vpn=Number(t.dataset.vpn),p=vm.tables[vm.process][vpn];E.vmSet(vm,vpn,t.dataset.field==='frame'?Number(t.value):p.frame,t.dataset.field==='perm'?t.value:p.perm);render()}
 if(t.id==='alloc-size'){allocSize=Number(t.value)}
 if(t.dataset.sec){sec[t.dataset.sec]=t.checked;if(t.dataset.sec==='bounds')sec.run=false;render()}
 if(t.id==='len'){sec.length=Number(t.value);sec.run=false;render()}
});
document.addEventListener('input',e=>{if(e.target.id==='vaddr')vm.address=e.target.value;if(e.target.id==='len'){sec.length=Number(e.target.value);sec.run=false;const caption=document.querySelector('label[for="len"]');if(caption)caption.textContent='書き込みデータの長さ：'+sec.length+' B';const pill=content.querySelector('.pill');if(pill)pill.textContent=sec.length+' B input';}});
render();
