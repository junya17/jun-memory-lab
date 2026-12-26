export const hex=(v,w=4)=>'0x'+Number(v).toString(16).toUpperCase().padStart(w,'0');
export const programs={
 basic:{label:'LDR / ADD / STR',note:'X1にはアドレスが入っています。LDRで読み出し、ADDで50を足し、STRで同じアドレスへ書き戻します。',lines:[
 ['MOV X1, #0x1000','mov',1,0x1000],['LDR X0, [X1]','ldr',0,1],['ADD X0, X0, #50','add',0,0,50],['STR X0, [X1]','str',0,1],['HALT','halt']]},
 call:{label:'BL / RET',note:'BLは次の命令のアドレスをX30（リンクレジスタ）へ保存して分岐します。RETはX30へ戻ります。HALTは学習用の疑似命令です。',lines:[
 ['MOV X0, #10','mov',0,10],['BL 0x4010','bl',4],['ADD X0, X0, #1','add',0,0,1],['HALT','halt'],['ADD X0, X0, #5','add',0,0,5],['RET','ret']]}
};
export function newCPU(key='basic'){return{key,pc:0,regs:Array(31).fill(0),mem:{4096:10,4104:20,4112:0,4120:99},halted:false,touched:[],memTouched:null,flow:'idle',log:[],message:'「1命令ずつ実行」を押すと、現在の命令を実行します。'}}
export function cpuStep(s){
 if(s.halted)return s;const lines=programs[s.key].lines;const i=s.pc;if(i<0||i>=lines.length){s.halted=true;s.message='プログラム終了';return s}
 const [asm,op,a,b,c]=lines[i];s.touched=[];s.memTouched=null;s.flow=op;s.pc=i+1;
 if(op==='mov'){s.regs[a]=b;s.touched=[a];s.message='X'+a+' に '+hex(b)+'（'+b+'）をセットしました。'}
 if(op==='ldr'){const addr=s.regs[b];s.regs[a]=s.mem[addr]??0;s.memTouched=addr;s.touched=[a];s.message=hex(addr)+' のメモリから '+s.regs[a]+' を読み出し、X'+a+' に格納しました。'}
 if(op==='add'){s.regs[a]=s.regs[b]+c;s.touched=[a];s.message='X'+a+' ← '+s.regs[a]+'（加算結果）'}
 if(op==='str'){const addr=s.regs[b];s.mem[addr]=s.regs[a];s.memTouched=addr;s.message='X'+a+' の値 '+s.regs[a]+' を '+hex(addr)+' へ書き込みました。'}
 if(op==='bl'){s.regs[30]=0x4000+(i+1)*4;s.touched=[30];s.pc=a;s.message='戻り先 '+hex(s.regs[30])+' をX30に保存して '+hex(0x4000+a*4)+' へ分岐しました。'}
 if(op==='ret'){s.pc=(s.regs[30]-0x4000)/4;s.message='X30のアドレス '+hex(s.regs[30])+' に戻りました。'}
 if(op==='halt'){s.halted=true;s.pc=i;s.message='実行終了。レジスタとメモリの最終状態を確認してください。'}
 s.log.unshift({text:hex(0x4000+i*4)+' · '+asm+' — '+s.message,type:'good'});return s
}
export const PAGE=4096;
export function newVM(){return{process:'A',tables:{A:{1:{frame:5,perm:'RW'},2:{frame:8,perm:'R'},3:{frame:2,perm:'RX'}},B:{1:{frame:11,perm:'RW'},2:{frame:12,perm:'R'},3:{frame:14,perm:'RX'}}},tlb:[],hits:0,misses:0,faults:0,result:null,log:[],address:'0x1234',op:'R'}}
export function vmAccess(s,addr,op){
 if(!Number.isInteger(addr)||addr<0||addr>65535||!['R','W','X'].includes(op))return null;
 const vpn=Math.floor(addr/PAGE),offset=addr%PAGE,asid=s.process;
 let entry=s.tlb.find(e=>e.asid===asid&&e.vpn===vpn);
 const hit=!!entry;if(hit)s.hits++;else{s.misses++;const p=s.tables[asid][vpn];if(p){entry={asid,vpn,...p};s.tlb.unshift(entry);if(s.tlb.length>4)s.tlb.pop()}}
 const permitted=!!entry&&entry.perm.includes(op);if(!permitted)s.faults++;
 const pa=permitted?entry.frame*PAGE+offset:null;
 s.result={addr,vpn,offset,hit,permitted,pa,entry,op,asid,message:!entry?'ページがマップされていません。ページフォルト（未マップ）。':!permitted?'アクセス権限が不足しています。保護違反。':(hit?'TLBヒット':'TLBミス → ページテーブル参照')+'。変換成功。'};
 s.log.unshift({text:asid+' · '+hex(addr)+' · '+op+' · '+(permitted?hex(pa):'FAULT')+' · '+s.result.message,type:permitted?'good':'bad'});return s.result;
}
export function vmSet(s,vpn,frame,perm){if(!Number.isInteger(frame)||frame<0||frame>15||!['R','RW','RX','RWX','---'].includes(perm)||!s.tables[s.process][vpn])return false;s.tables[s.process][vpn]={frame,perm};s.tlb=s.tlb.filter(e=>!(e.asid===s.process&&e.vpn===vpn));s.log.unshift({text:'ページ '+vpn+' の設定を更新、対応するTLBを無効化。'});s.result=null;return true}
export const stackBase=0x8000,heapBase=0x4000,heapSize=256;
export function newStack(){return {frames:[],blocks:[],next:1,log:[],message:'関数呼び出しでスタックが伸び、ヒープ確保で空き領域が割り当てられます。'}}
export const stackPointer=s=>stackBase-s.frames.reduce((sum,f)=>sum+f.size,0);
export function callFrame(s,name,size=32){if(s.frames.length>=10)return false;s.frames.push({name,size,sp:stackPointer(s)-size});s.message=name+' のフレームを '+size+' B 確保しました。SPが下がります。';s.log.unshift({text:s.message,type:'good'});return true}
export function returnFrame(s){if(!s.frames.length)return false;const f=s.frames.pop();s.message=f.name+' のフレームを解放しました。SPが戻ります。';s.log.unshift({text:s.message,type:'good'});return true}
export function allocate(s,size){if(!Number.isInteger(size)||size<8||size>heapSize||size%8)return null;let start=0;const sorted=[...s.blocks].sort((a,b)=>a.start-b.start);for(const b of sorted){if(b.start-start>=size)break;start=b.start+b.size}if(start+size>heapSize){s.message='連続した空き領域が不足しています。';s.log.unshift({text:s.message,type:'bad'});return null}const block={id:s.next++,start,size};s.blocks.push(block);s.message='ヒープに '+size+' B を確保しました: '+hex(heapBase+start);s.log.unshift({text:s.message,type:'good'});return block}
export function freeBlock(s,id){const index=s.blocks.findIndex(b=>b.id===id);if(index<0)return false;const b=s.blocks.splice(index,1)[0];s.message='ブロック #'+id+'（'+b.size+' B）を解放しました。';s.log.unshift({text:s.message,type:'good'});return true}
export function heapSegments(s){let pos=0,out=[];for(const b of [...s.blocks].sort((a,b)=>a.start-b.start)){if(b.start>pos)out.push({start:pos,size:b.start-pos});out.push(b);pos=b.start+b.size}if(pos<heapSize)out.push({start:pos,size:heapSize-pos});return out}
export function securityResult(s){const overflow=s.length>8;return {overflow,blocked:overflow&&s.bounds,written:overflow&&s.bounds?0:Math.min(s.length,12),nxBlocked:s.nx,pacBlocked:s.pac&&s.modified}}
