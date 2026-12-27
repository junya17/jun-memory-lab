import {categories,terms,searchTerms} from './glossary-engine.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lookup=new Map(terms.map(t=>[t.id,t]));
function diagram(id){
 if(id==='rss'||id==='vsz')return '<div class="term-visual"><p class="hint">容量の例（別々の尺度）</p><div class="term-meter"><span>VSZ · 10 GiB</span><i class="term-meter-vsz"></i></div><div class="term-meter"><span>RSS · 400 MiB</span><i class="term-meter-rss"></i></div><small>仮想空間の大きさと常駐ページ量は異なる。</small></div>';
 if(id==='mmu'||id==='table'||id==='tlb'||id==='virtual')return '<div class="term-visual term-flow"><span>仮想アドレス</span><b>→</b><span>MMU<br><small>TLB / ページテーブル</small></span><b>→</b><span>物理アドレス</span></div>';
 if(id==='permissions'||id==='nx'||id==='vmmap')return '<div class="term-visual term-perms"><span><b>r–x</b> コードの例</span><span><b>rw–</b> データの例</span><span><b>–––</b> アクセス不可</span></div>';
 if(id==='growth'||id==='leak')return '<div class="term-visual"><p class="hint">連続増加の例（MiB）</p><div class="term-growth"><div><i style="height:40%"></i><b>100</b></div><div><i style="height:50%"></i><b>125</b></div><div><i style="height:61%"></i><b>150</b></div><div><i style="height:72%"></i><b>180</b></div></div><small>4計測で連続増加・合計 +80 MiB。リークとは断定しない。</small></div>';
 return '';
}
export function mountGlossaryUI(el){
 let category='すべて',query='';
 el.innerHTML='<div class="intro"><div><div class="eyebrow">MEMORY · GLOSSARY</div><h1>メモリ・OS用語集</h1><p>監視結果や実験で出てくる用語を、意味・具体例・観察ポイントで確認する。</p></div><span class="tag">REFERENCE</span></div><section class="panel"><div class="panel-body"><div class="controls"><div class="control"><label for="term-search">用語・キーワード</label><input id="term-search" type="search" placeholder="RSS、ページテーブル、PAC…"></div><div class="control"><label for="term-category">カテゴリ</label><select id="term-category">'+['すべて',...categories].map(c=>'<option>'+esc(c)+'</option>').join('')+'</select></div></div><div class="flex-between space-top"><p class="hint" id="term-count" role="status"></p><button id="term-reset" class="subtle">絞り込み解除</button></div></div></section><div id="term-list" class="term-grid space-top"></div>';
 const $=id=>el.querySelector('#'+id);
 function render(){
  const found=searchTerms(query,category);
  $('term-count').textContent=found.length+' / '+terms.length+' 用語';
  $('term-list').innerHTML=found.length?found.map(t=>'<article class="panel term-card" id="term-'+t.id+'"><div class="panel-head"><div><h2>'+esc(t.term)+'</h2><p class="term-en">'+esc(t.en)+'</p></div><span class="pill">'+esc(t.category)+'</span></div><div class="panel-body"><p class="term-meaning">'+esc(t.meaning)+'</p>'+diagram(t.id)+'<h3 class="space-top">具体例</h3><p>'+esc(t.example)+'</p><h3 class="space-top">観察ポイント</h3><p>'+esc(t.observe)+'</p><div class="term-related space-top"><span class="hint">関連用語</span>'+t.related.map(id=>'<button type="button" class="subtle" data-term="'+esc(id)+'">'+esc(lookup.get(id).term)+'</button>').join('')+'</div></div></article>').join(''):'<div class="mac-empty">該当する用語がありません。別の語句で検索してください。</div>';
 }
 $('term-search').addEventListener('input',e=>{query=e.target.value;render()});
 $('term-category').addEventListener('change',e=>{category=e.target.value;render()});
 $('term-reset').addEventListener('click',()=>{query='';category='すべて';$('term-search').value=query;$('term-category').value=category;render()});
 $('term-list').addEventListener('click',e=>{
  const btn=e.target.closest('[data-term]');if(!btn)return;
  const t=lookup.get(btn.dataset.term);if(!t)return;
  category='すべて';query='';$('term-search').value='';$('term-category').value=category;render();
  const target=$('term-'+t.id);target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'start'});
 });
 render();
}
