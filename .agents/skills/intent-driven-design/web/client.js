
(function(){
  const views=[...document.querySelectorAll('.view[data-view]')], navs=[...document.querySelectorAll('nav a')], main=document.querySelector('main');
  const ptitle=document.getElementById('ptitle');
  // 舊網址：模組頁併進意圖、關係和流程併進資料、推論管理舊的頁籤
  const ALIAS={releases:'ver',mods:'mod',rel:'data',flow:'data',todo:'infer',try:'infer','todo-rest':'infer','todo-done':'infer',eng:'infer',feature:'infer'};
  document.querySelectorAll('nav .navh').forEach(b=>b.addEventListener('click',()=>b.parentNode.classList.toggle('open')));
  let route=function(){
    let p=(location.hash.replace(/^#\/?/,'')||'ver').split('/');
    const relHash=p[0]==='rel'||(p[0]==='data'&&p[1]==='rel'), termHash=p[0]==='data'&&p[1]==='term', paramHash=p[0]==='data'&&p[1]==='param';
    if(ALIAS[p[0]]) p[0]=ALIAS[p[0]];
    // 功能和原則沒有自己的對話框：帶程式名就到帳本那一列（功能＝篩那個功能）
    if(p[0]==='rule'){ const c=(p[1]||'').replace(/^rule-/,''); history.replaceState(null,'','#/infer'+(c?'/'+c:'')); p=['infer',c]; }
    if(p[0]==='infer'&&p[1]) p[1]=p[1].replace(/^feature-/,'');
    // 關係頁只剩資料：沒帶模組就開第一塊（整體圖搬到模組頁；舊網址 #/data/rel/all 也開第一塊）
    const firstMc=(document.querySelector('[data-mc]')||{dataset:{mc:'sys'}}).dataset.mc;
    const relMod=p[0]==='data'&&relHash?(p[2]&&p[2]!=='all'?p[2]:firstMc):'';
    if(p[0]==='data'&&(relHash||termHash||paramHash)) p[1]='';   // #/data 表、#/data/rel 圖；帶程式名的網址（#/data/quote）開那種資料的對話框
    let v=views.find(x=>x.dataset.view===p[0]); if(!v)v=views[0];
    ptitle.textContent=v.dataset.title||'';
    views.forEach(x=>x.hidden=x!==v);
    if(v.dataset.view==='data'){ const k=relHash?'rel':termHash?'term':paramHash?'param':'list'; v.querySelectorAll('[data-pane]').forEach(x=>x.hidden=x.dataset.pane!==k); v.querySelectorAll('[data-dtab]').forEach(b=>b.classList.toggle('on',b.dataset.dtab===k)); if(relMod){ v.querySelectorAll('.relbox>.relwrap').forEach(w=>w.hidden=w.dataset.mp!==relMod); v.querySelectorAll('[data-mc]').forEach(a=>a.classList.toggle('on',a.dataset.mc===relMod)); } }
    // 模組頁：模組（表，#/module）／關係（圖，#/module/rel）；#/module/<模組 id> 開那一塊的模組卡
    if(v.dataset.view==='module'){ const k=p[1]==='rel'?'rel':p[1]==='list'?'list':'tree'; v.querySelectorAll('[data-pane]').forEach(x=>x.hidden=x.dataset.pane!==k); v.querySelectorAll('[data-mtab]').forEach(b=>b.classList.toggle('on',b.dataset.mtab===k)); p[1]=''; }
    if(v.dataset.view==='infer'){ if(window.inferRoute) window.inferRoute(p[1],p[2]); } else if(window.openByCode) window.openByCode(p[1],p[2]);
    navs.forEach(a=>a.classList.toggle('on',a.dataset.nav===v.dataset.view));
    document.querySelectorAll('nav .navg').forEach(g=>{const on=!!g.querySelector('a.on'); g.classList.toggle('has-on',on); if(on) g.classList.add('open');});
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
    main.scrollTop=0;
    if(p[1]){const t=document.getElementById(p[1])||document.querySelector('[data-anchor="'+p[1]+'"]'); if(t){t.classList.add('hit'); t.scrollIntoView({block:'center'});}}
  }
  const relInits=[];
  document.querySelectorAll('.relwrap').forEach(wrap=>{
    const svg=wrap.querySelector('svg.relsvg'); const W=+svg.dataset.w, H=+svg.dataset.h; let vb=null;
    const set=()=>svg.setAttribute('viewBox',vb.join(' '));
    const fit=()=>{const r=svg.getBoundingClientRect(); if(!r.width) return false; const pad=30, side=wrap.dataset.mp==='all'?0:330, aw=Math.max(200,r.width-side), s=Math.max((W+pad*2)/aw,(H+pad*2)/r.height,0.6), ox=Math.max(pad,(aw*s-W)/2); vb=[-ox,-pad,r.width*s,r.height*s]; set(); return true;};   // 圖比畫面小就在左邊那一塊（右邊留給說明欄）置中
    const zoomAt=(k,cx,cy)=>{const r=svg.getBoundingClientRect(); const px=vb[0]+(cx-r.left)/r.width*vb[2], py=vb[1]+(cy-r.top)/r.height*vb[3]; vb=[px-(px-vb[0])*k,py-(py-vb[1])*k,vb[2]*k,vb[3]*k]; set();};
    svg.addEventListener('wheel',e=>{e.preventDefault(); if(!vb&&!fit())return; zoomAt(e.deltaY>0?1.12:1/1.12,e.clientX,e.clientY);},{passive:false});
    let drag=null, moved=false;
    svg.addEventListener('mousedown',e=>{if(!vb&&!fit())return; drag={x:e.clientX,y:e.clientY,vb:vb.slice()};moved=false;svg.classList.add('drag');});
    window.addEventListener('mousemove',e=>{if(!drag)return; const r=svg.getBoundingClientRect(); const dx=(e.clientX-drag.x)/r.width*vb[2], dy=(e.clientY-drag.y)/r.height*vb[3]; if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>3)moved=true; vb=[drag.vb[0]-dx,drag.vb[1]-dy,vb[2],vb[3]]; set();});
    window.addEventListener('mouseup',()=>{if(drag){drag=null;svg.classList.remove('drag');}});
    wrap.querySelectorAll('.zoom button').forEach(b=>b.addEventListener('click',()=>{if(!vb&&!fit())return; const r=svg.getBoundingClientRect(); if(b.dataset.z==='fit')fit(); else zoomAt(b.dataset.z==='in'?1/1.3:1.3,r.left+r.width/2,r.top+r.height/2);}));
    const panel=wrap.querySelector('.relpanel');
    function focus(id){
      svg.classList.toggle('focus',!!id);
      svg.querySelectorAll('.on,.sel').forEach(x=>x.classList.remove('on','sel'));
      panel.querySelectorAll('.info').forEach(x=>x.hidden=x.dataset.info!==id); panel.hidden=!id;
      if(!id) return;
      const nb=new Set([id]);
      svg.querySelectorAll('.ed,.el').forEach(x=>{if(x.dataset.f===id||x.dataset.t===id){x.classList.add('on');nb.add(x.dataset.f);nb.add(x.dataset.t);}});
      svg.querySelectorAll('.bx').forEach(x=>{if(nb.has(x.dataset.id))x.classList.add('on'); if(x.dataset.id===id)x.classList.add('sel');});
    }
    svg.addEventListener('click',e=>{if(moved)return; const b=e.target.closest('.bx'); focus(b?b.dataset.id:null);});
    // 點的東西不換頁（2026-10-25 使用者）：說明欄點圖上沒有的資料開它的欄位
    panel.addEventListener('click',e=>{const a=e.target.closest('[data-go]'); if(!a)return; const id=a.dataset.go; if(svg.querySelector('.bx[data-id="'+id+'"]')) focus(id); else if(window.ovOpen) window.ovOpen(id);});
    relInits.push(()=>{ if(!wrap.classList.contains('dim') && !vb) requestAnimationFrame(fit); });
  });
  window.relFit=()=>relInits.forEach(f=>f());
  { const r1=route; route=function(){r1(); const v=views.find(x=>!x.hidden); if((v.dataset.view==='data'&&!v.querySelector('[data-pane="rel"]').hidden)||(v.dataset.view==='module'&&!v.querySelector('[data-pane="rel"]').hidden)) window.relFit();}; }
  document.querySelectorAll('[data-mtab]').forEach(b=>b.addEventListener('click',()=>{ location.hash=b.dataset.mtab==='rel'?'#/module/rel':b.dataset.mtab==='list'?'#/module/list':'#/module'; }));
  // 心智圖（2026-10-25 使用者：像 Obsidian 的心智圖）：最左是系統，往右分出模組、資料、功能，曲線連起來，一塊一個顏色。
  //   點節點收合展開（點的那個留在原地），點功能開功能對話框；滾輪縮放、拖曳移動；搜尋只展開打中的分支
  (function(){ const wrap=document.querySelector('.mmw'), src=document.getElementById('mmdata'); if(!wrap||!src) return;
    const NS='http://www.w3.org/2000/svg', svg=wrap.querySelector('svg'), card=wrap.closest('.tcard'), inp=card&&card.querySelector('.tsearch'), empty=card&&card.querySelector('.lempty');
    const root=JSON.parse(src.textContent), all=[]; const walk=(n,d,col,p)=>{ n.d=d; n.col=n.col||col; n.p=p; n.i=all.length; all.push(n); (n.c||[]).forEach(c=>walk(c,d+1,n.col,n)); }; walk(root,0,'#495057',null);
    const FS=[20,16,14,13], GAP=72, ROWS=[30,22,16,12], SUB=12, BTN=86, SIB=14, cx=document.createElement('canvas').getContext('2d');
    const font=(n,sub)=>`${sub?400:n.d<2?700:n.d===2?600:400} ${sub?SUB:FS[Math.min(n.d,3)]}px Inter, "Noto Sans TC", system-ui, sans-serif`;
    const tw=(t,f)=>{ cx.font=f; return cx.measureText(t).width; };
    const setOpen=k=>all.forEach(n=>{ n.open=n.d<k; });
    let vb=null, hits=new Set();
    function layout(){ const size=n=>{ n.lw=tw(n.t,font(n)); n.kw=n.k?tw(n.k,font(n,1))+8:0; n.w=n.lw+n.kw; n.bw=n.id?BTN:0; n.h=FS[Math.min(n.d,3)]+ROWS[Math.min(n.d,3)]; n.kids=n.open?(n.c||[]):[]; n.kids.forEach(size); const ch=n.kids.reduce((s,k)=>s+k.H,0)+(n.kids.length>1?SIB*(n.kids.filter(k=>k.kids.length).length):0); n.H=Math.max(n.h,ch); };
      size(root); const place=(n,x,y)=>{ n.x=x; n.y=y+n.H/2; const gap=k=>n.kids.length>1&&k.kids.length?SIB:0, tot=n.kids.reduce((s,k)=>s+k.H+gap(k),0); let cy=y+(n.H-tot)/2; const kx=x+n.w+GAP+(n.c&&n.c.length?8:0), mw=Math.max(0,...n.kids.filter(k=>k.id).map(k=>k.w)); n.kids.forEach(k=>{ cy+=gap(k)/2; place(k,kx,cy); k.bx=kx+mw+14; cy+=k.H+gap(k)/2; }); }; place(root,0,0); }   // 同一層的「複製問 AI」對齊成一欄
    const ly=n=>n.y+FS[Math.min(n.d,3)]*0.45;   // 底線的高度：字的下面
    function draw(){ while(svg.firstChild) svg.removeChild(svg.firstChild); const links=document.createElementNS(NS,'g'), nodes=document.createElementNS(NS,'g'); svg.append(links,nodes);
      const vis=[]; const v=n=>{ vis.push(n); n.kids.forEach(v); }; v(root);
      vis.forEach(n=>{ if(n.p){ const p=n.p, x1=p.x+p.w+(p.c&&p.c.length?8:0), y1=ly(p), x2=n.x, y2=ly(n), m=(x1+x2)/2; const path=document.createElementNS(NS,'path'); path.setAttribute('d',`M${x1},${y1} C${m},${y1} ${m},${y2} ${x2},${y2}`); path.setAttribute('class','mml'); path.setAttribute('stroke',n.col); links.appendChild(path); }
        const g=document.createElementNS(NS,'g'); g.setAttribute('class','mmn d'+Math.min(n.d,3)+(n.o?' oth':'')+(n.id?' fn':'')+(hits.has(n)?' hit':'')+(n.ok?' ok':'')); g.dataset.i=n.i;
        if(n.tip){ const tt=document.createElementNS(NS,'title'); tt.textContent=n.tip; g.appendChild(tt); }
        if(hits.has(n)){ const r=document.createElementNS(NS,'rect'); r.setAttribute('x',n.x-3); r.setAttribute('y',n.y-FS[Math.min(n.d,3)]*0.75); r.setAttribute('width',n.lw+6); r.setAttribute('height',FS[Math.min(n.d,3)]*1.15); r.setAttribute('rx',3); r.setAttribute('class','mmhit'); g.appendChild(r); }
        const t=document.createElementNS(NS,'text'); t.setAttribute('x',n.x); t.setAttribute('y',n.y+FS[Math.min(n.d,3)]*0.3); t.setAttribute('style',`font:${font(n)}`); t.textContent=n.t; g.appendChild(t);
        if(n.k){ const k=document.createElementNS(NS,'text'); k.setAttribute('x',n.x+n.lw+8); k.setAttribute('y',n.y+FS[Math.min(n.d,3)]*0.3); k.setAttribute('class','mmk'); k.setAttribute('style',`font:${font(n,1)}`); k.textContent=n.k; g.appendChild(k); }
        const u=document.createElementNS(NS,'line'); u.setAttribute('x1',n.x); u.setAttribute('x2',n.x+n.w); u.setAttribute('y1',ly(n)); u.setAttribute('y2',ly(n)); u.setAttribute('stroke',n.col); u.setAttribute('class','mmu'); g.appendChild(u);
        if(n.id){ const bx=n.bx, by=n.y-FS[Math.min(n.d,3)]*0.62, b=document.createElementNS(NS,'g'); b.setAttribute('class','mmcopy'); b.dataset.fn=n.id; const r=document.createElementNS(NS,'rect'); r.setAttribute('x',bx); r.setAttribute('y',by); r.setAttribute('width',BTN-12); r.setAttribute('height',FS[Math.min(n.d,3)]+6); r.setAttribute('rx',4); const bt=document.createElementNS(NS,'text'); bt.setAttribute('x',bx+(BTN-12)/2); bt.setAttribute('y',n.y+FS[Math.min(n.d,3)]*0.3); bt.setAttribute('text-anchor','middle'); bt.setAttribute('class','mmb'); bt.textContent='複製問 AI'; b.append(r,bt); g.appendChild(b); }
        if(n.c&&n.c.length){ const c=document.createElementNS(NS,'circle'); c.setAttribute('cx',n.x+n.w+4); c.setAttribute('cy',ly(n)); c.setAttribute('r',4); c.setAttribute('stroke',n.col); c.setAttribute('fill',n.open?'var(--card)':n.col); g.appendChild(c); }
        nodes.appendChild(g); }); }
    const setVb=()=>svg.setAttribute('viewBox',vb.join(' '));
    function fit(){ const r=svg.getBoundingClientRect(); if(!r.width) return false; const vis=[]; const v=n=>{ vis.push(n); n.kids.forEach(v); }; v(root);
      const x0=Math.min(...vis.map(n=>n.x))-24, x1=Math.max(...vis.map(n=>n.id?n.bx+BTN:n.x+n.w+16))+24, y0=Math.min(...vis.map(n=>n.y-n.h))-16, y1=Math.max(...vis.map(n=>n.y+n.h))+16;
      const s=Math.max((x1-x0)/r.width,(y1-y0)/r.height,0.5); vb=[x0-(r.width*s-(x1-x0))/2,y0-(r.height*s-(y1-y0))/2,r.width*s,r.height*s]; setVb(); return true; }
    function render(keep){ const before=keep?{x:keep.x,y:keep.y}:null; layout(); draw(); if(before&&vb){ vb[0]+=keep.x-before.x; vb[1]+=keep.y-before.y; setVb(); } else fit(); }
    setOpen(2); layout(); draw();
    new ResizeObserver(()=>{ if(svg.getBoundingClientRect().width&&!vb) fit(); }).observe(wrap);
    svg.addEventListener('click',e=>{ if(moved) return; const cp=e.target.closest('g.mmcopy'); if(cp){ if(window.ovCopyFeature) window.ovCopyFeature(cp.dataset.fn); return; } const g=e.target.closest('g.mmn'); if(!g) return; const n=all[+g.dataset.i];
      if(n.id&&!(n.c&&n.c.length)){ if(window.ovOpen) window.ovOpen(n.id); return; } if(n.c&&n.c.length){ n.open=!n.open; render(n); } });
    const zoomAt=(k,px,py)=>{ const r=svg.getBoundingClientRect(), x=vb[0]+(px-r.left)/r.width*vb[2], y=vb[1]+(py-r.top)/r.height*vb[3]; vb=[x-(x-vb[0])*k,y-(y-vb[1])*k,vb[2]*k,vb[3]*k]; setVb(); };
    svg.addEventListener('wheel',e=>{ e.preventDefault(); if(!vb&&!fit()) return; zoomAt(e.deltaY>0?1.12:1/1.12,e.clientX,e.clientY); },{passive:false});
    let drag=null, moved=false; svg.addEventListener('mousedown',e=>{ if(!vb&&!fit()) return; drag={x:e.clientX,y:e.clientY,vb:vb.slice()}; moved=false; svg.classList.add('drag'); });
    window.addEventListener('mousemove',e=>{ if(!drag) return; const r=svg.getBoundingClientRect(), dx=(e.clientX-drag.x)/r.width*vb[2], dy=(e.clientY-drag.y)/r.height*vb[3]; if(Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y)>3) moved=true; vb=[drag.vb[0]-dx,drag.vb[1]-dy,vb[2],vb[3]]; setVb(); });
    window.addEventListener('mouseup',()=>{ drag=null; svg.classList.remove('drag'); setTimeout(()=>{ moved=false; },0); });
    wrap.querySelectorAll('[data-mz]').forEach(b=>b.addEventListener('click',()=>{ if(!vb&&!fit()) return; if(b.dataset.mz==='fit') fit(); else { const r=svg.getBoundingClientRect(); zoomAt(b.dataset.mz==='in'?1/1.3:1.3,r.left+r.width/2,r.top+r.height/2); } }));
    wrap.querySelectorAll('[data-mm]').forEach(b=>b.addEventListener('click',()=>{ hits=new Set(); if(inp) inp.value=''; if(empty) empty.hidden=true; setOpen(b.dataset.mm==='all'?9:2); render(); }));
    if(inp) inp.addEventListener('input',()=>{ const q=inp.value.trim().toLowerCase(); hits=new Set(); if(!q){ setOpen(2); if(empty) empty.hidden=true; render(); return; }
      all.forEach(n=>{ n.open=false; }); all.forEach(n=>{ if(n.d>0&&(n.t+' '+(n.k||'')).toLowerCase().includes(q)){ hits.add(n); for(let p=n.p;p;p=p.p) p.open=true; } }); root.open=true;
      if(empty) empty.hidden=!!hits.size; render(); });
  })();
  document.querySelectorAll('[data-dtab]').forEach(b=>b.addEventListener('click',()=>{ location.hash=b.dataset.dtab==='rel'?'#/data/rel':b.dataset.dtab==='term'?'#/data/term':b.dataset.dtab==='param'?'#/data/param':'#/data'; }));
  const setThh=()=>document.querySelectorAll('.view:not([hidden]) .tbl').forEach(t=>{const th=t.querySelector('th'); if(th&&th.offsetHeight)t.style.setProperty('--thh',th.offsetHeight+'px');});
  { const r2=route; route=function(){r2(); requestAnimationFrame(setThh);}; }
  // 框裡自己捲的表：表頭、表身拆成兩張表，共用欄寬；捲軸只在表身，表頭留一樣寬的空位，橫向跟著表身捲（照 top-admin 的表格）
  const splitHead=w=>{ if(w.dataset.split||!w.offsetWidth||w.querySelector('table.pmx')) return; const t=w.querySelector('table'); if(!t||!(t.classList.contains('dtbl')||t.classList.contains('olist')||t.classList.contains('perm'))) return;
    const hr=t.tHead&&t.tHead.rows.length?t.tHead.rows[0]:[...t.rows].find(r=>r.querySelector('th')); if(!hr) return;
    let cg=t.querySelector('colgroup');
    if(!cg){ const ws=[...hr.cells].map(c=>c.getBoundingClientRect().width), tot=ws.reduce((a,b)=>a+b,0)||1; cg=document.createElement('colgroup'); ws.forEach(x=>{const c=document.createElement('col'); c.style.width=(x/tot*100)+'%'; cg.appendChild(c);}); t.insertBefore(cg,t.firstChild); Object.assign(t.style,{tableLayout:'fixed',width:'100%',minWidth:Math.round(tot)+'px'}); }
    const ht=document.createElement('table'); ht.className=t.className; ht.style.cssText=t.style.cssText; ht.appendChild(cg.cloneNode(true)); const hd=document.createElement('thead'); hd.appendChild(hr); ht.appendChild(hd); if(t.tHead&&!t.tHead.rows.length) t.tHead.remove();
    const hw=document.createElement('div'), bw=document.createElement('div'); hw.className='thw'; bw.className='tbw'; hw.appendChild(ht); while(w.firstChild) bw.appendChild(w.firstChild); w.append(hw,bw); w.classList.add('split'); w.dataset.split='1'; bw.style.setProperty('--thh','0px');
    bw.addEventListener('scroll',()=>{hw.scrollLeft=bw.scrollLeft;}); tbh(w); };
  const tbh=w=>{ const h=w.querySelector('.thw'), b=w.querySelector('.tbw'); if(h&&b) w.style.setProperty('--tbh',(h.offsetHeight+b.firstElementChild.offsetHeight+2)+'px'); };
  window.ovSplit=splitHead;
  // 列表卡（資料、詞彙、頁面、權限、模組）：搜尋加模組、資料下拉，跟功能頁一樣。模組、資料從列上的分組格讀（td.gc 的 data-gk：模組 id，或「模組|資料」）
  document.querySelectorAll('.lcard').forEach(card=>{ const inp=card.querySelector('.lsearch'), empty=card.querySelector('.lempty'), sels={};
    const filter=()=>{ const q=inp.value.trim().toLowerCase(); let n=0; card.querySelectorAll('.qtw tr').forEach(tr=>{ if(!tr.querySelector('td')||tr.classList.contains('emptyrow')) return;
        const ks=[...tr.querySelectorAll('td.gc')].map(td=>td.dataset.gk||''), m=(ks[0]||'').split('|')[0], d=((ks.find(x=>x.includes('|'))||'').split('|')[1])||'';
        const ok=(!q||(tr.textContent+' '+(tr.dataset.code||'')+' '+tr.id).toLowerCase().includes(q))&&(!sels.m||m===sels.m)&&(!sels.d||d===sels.d); tr.hidden=!ok; if(ok) n++; });
      empty.hidden=!!n; };
    inp.addEventListener('input',filter);
    card.querySelectorAll('.sel').forEach(s=>{ const k=s.dataset.key, btn=s.querySelector('.selbtn'), menu=s.querySelector('.menu'), txt=s.querySelector('.seltxt'); sels[k]='';
      btn.addEventListener('click',e=>{ e.stopPropagation(); const open=!menu.hidden; card.querySelectorAll('.sel .menu').forEach(x=>x.hidden=true); menu.hidden=open; });
      menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>{ e.stopPropagation(); sels[k]=a.dataset.v; menu.querySelectorAll('a').forEach(x=>x.classList.toggle('on',x===a)); txt.textContent=a.textContent; menu.hidden=true; filter(); })); });
    document.addEventListener('click',()=>card.querySelectorAll('.sel .menu').forEach(x=>x.hidden=true)); });
  // 下拉篩選（決策頁、版本頁）：每個下拉的 data-key 對到列上的 data-*（m 模組、d 資料、f 功能、k 種類）；不合的列標 fo 藏起來
  document.querySelectorAll('.ftool').forEach(function(tool){ const pane=tool.closest('.dpane')||tool.closest('.ocard')||tool.parentElement, sels={}, inp=tool.querySelector('.fsearch'); const rows=function(){ return [...pane.querySelectorAll('tbody tr')].filter(function(tr){ return tr.querySelector('td'); }); };
    function filter(){ let n=0; rows().forEach(function(tr){ const q=inp?inp.value.trim().toLowerCase():''; const ok=Object.keys(sels).every(function(k){ return !sels[k]||tr.dataset[k]===sels[k]; })&&(!q||(tr.textContent+' '+(tr.dataset.code||'')).toLowerCase().includes(q)); tr.classList.toggle('fo',!ok); if(ok&&!tr.hidden) n++; }); const e=pane.querySelector('.dempty'); if(e) e.hidden=!!n; const w=pane.querySelector('.ovscroll.split'); if(w) tbh(w); }
    tool.querySelectorAll('.sel').forEach(function(s){ const key=s.dataset.key; sels[key]=''; const btn=s.querySelector('.selbtn'), menu=s.querySelector('.menu'), txt=s.querySelector('.seltxt'); btn.addEventListener('click',function(e){ e.stopPropagation(); const open=!menu.hidden; document.querySelectorAll('.sel .menu').forEach(function(m){ m.hidden=true; }); menu.hidden=open; }); menu.querySelectorAll('a').forEach(function(a){ a.addEventListener('click',function(e){ e.stopPropagation(); sels[key]=a.dataset.v; menu.querySelectorAll('a').forEach(function(x){ x.classList.toggle('on',x===a); }); txt.textContent=a.textContent; menu.hidden=true; filter(); }); }); });
    if(inp) inp.addEventListener('input',filter);
    document.addEventListener('click',function(){ tool.querySelectorAll('.sel .menu').forEach(function(m){ m.hidden=true; }); }); });
  // 換頁時直接拆看得到的表；之後才出現的（頁籤切過去）等它有寬度再拆
  { const r3=route; route=function(){r3(); document.querySelectorAll('.view:not([hidden]) .qtw, .view.fill:not([hidden])>.tbl, .view:not([hidden]) .ovscroll').forEach(splitHead);}; }
  { const ro=new ResizeObserver(es=>es.forEach(e=>{ if(e.contentRect.width) splitHead(e.target); })); document.querySelectorAll('.qtw, .view.fill>.tbl, .ovscroll').forEach(w=>ro.observe(w)); }
  // 照模組分頁籤的卡（待決定、下一版）：只看一塊
  // 決策頁：右上切「待決定／AI 推論的」
  document.querySelectorAll('.dcard').forEach(card=>card.addEventListener('click',e=>{ const b=e.target.closest('[data-dsec]'); if(!b) return; card.querySelectorAll('[data-dsec]').forEach(x=>x.classList.toggle('on',x.dataset.dsec===b.dataset.dsec)); card.querySelectorAll('[data-dspane]').forEach(p=>{ p.hidden=p.dataset.dspane!==b.dataset.dsec; const w=p.querySelector('.ovscroll'); if(!p.hidden&&w&&window.ovSplit) window.ovSplit(w); }); }));
  // 跳過來的那一列會反白；點其他地方就清掉（點同一個連結再亮一次）
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#/"]');
    if(a){ if(a.getAttribute('href')===location.hash) route(); return; }
    document.querySelectorAll('.hit').forEach(t=>t.classList.remove('hit'));
  });
  // 複製：把要跟 AI 講的那句話放進剪貼簿，右下角浮一句「已複製」（按鈕上的字不換，才不會跳）
  const toast=document.getElementById('toast'); let tt=null;
  function copyText(t,msg){ t=t+String.fromCharCode(10);
    const done=()=>{toast.textContent=msg||'已複製，貼給 AI'; toast.hidden=false; clearTimeout(tt); tt=setTimeout(()=>{toast.hidden=true;},2200);};
    const old=()=>{const a=document.createElement('textarea'); a.value=t; document.body.appendChild(a); a.select(); try{document.execCommand('copy');done();}catch(x){} a.remove();};
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done,old); else old(); }
  document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]'); if(!b) return; e.stopPropagation(); copyText(b.dataset.copy);});
  // ── 推論管理：照功能分段的表。點列開那一項（或那個功能）的對話框；鈕在列上也在對話框底下。回答收進「你的回答」，一次複製給 AI ──
  (function(){
    const root=document.querySelector('.view[data-view="infer"]'); if(!root){window.inferRoute=function(){};return;}
    const qcard=root.querySelector('.qcard'), NL=String.fromCharCode(10), VER=qcard.dataset.ver, KEY='ovAnswers:'+qcard.dataset.sys;
    const rows=[...qcard.querySelectorAll('tr.qi')], search=document.getElementById('qsearch'), qempty=qcard.querySelector('tr.qempty');
    const dlg=document.getElementById('dlg'), dlgc=document.getElementById('dlgc'), dlgb=document.getElementById('dlgb'), dlgt=document.getElementById('dlgt');
    let cur=null;
    try{ localStorage.removeItem(KEY); }catch(e){}   // 以前的「你的回答」不用了
    function mark(){}
    // 表上永遠是全部功能，照裡面沒確定的項數排；只有搜尋（功能和它底下的東西都搜）
    // 下拉（模組、資料、誰、驗收）跟搜尋一起過濾
    const sels={}; qcard.querySelectorAll('.sel').forEach(s=>{ sels[s.id]=''; const btn=s.querySelector('.selbtn'), menu=s.querySelector('.menu'), txt=s.querySelector('.seltxt'); btn.addEventListener('click',e=>{ e.stopPropagation(); const open=!menu.hidden; qcard.querySelectorAll('.sel .menu').forEach(m=>m.hidden=true); menu.hidden=open; }); menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>{ e.stopPropagation(); sels[s.id]=a.dataset.v; menu.querySelectorAll('a').forEach(x=>x.classList.toggle('on',x===a)); txt.textContent=a.textContent; menu.hidden=true; filter(); })); });
    document.addEventListener('click',()=>qcard.querySelectorAll('.sel .menu').forEach(m=>m.hidden=true));
    function filter(){ const q=(search.value||'').trim().toLowerCase(), fm=sels['q-mod']||'', fd=sels['q-data']||'', fr=sels['q-role']||'', fs=sels['q-stage']||''; let n=0; rows.forEach(tr=>{ const ok=(!q||tr.dataset.q.indexOf(q)>=0)&&(!fm||tr.dataset.m===fm)&&(!fd||tr.dataset.d===fd)&&(!fr||tr.dataset.role===fr)&&(!fs||tr.dataset.stage===fs); tr.hidden=!ok; if(ok)n++; }); qempty.hidden=!!n; }
    search.addEventListener('input',filter);
    // 對話框（照 top-admin：標題固定、中間捲、底下鈕）：一項的、功能的、資料的、頁的，都用程式名開
    const onInfer=()=>!root.hidden;
    const curView=()=>{ const v=document.querySelector('.view[data-view]:not([hidden])'); return v?v.dataset.view:null; };
    function openDlg(code,tab){ const t=document.getElementById('dlg-'+code); if(!t) return; document.getElementById('dlg2').hidden=true; cur=code; dlgc.innerHTML=''; dlgc.appendChild(t.content.cloneNode(true)); const h=dlgc.querySelector('h2.ds'); dlgt.textContent=h?h.textContent:''; if(h) h.remove();
      dlgb.innerHTML=''; const x=document.createElement('button'); x.type='button'; x.className='bout'; x.textContent='關閉'; x.onclick=closeDlg; dlgb.appendChild(x); const bt=document.getElementById('btn-'+code); if(bt) dlgb.appendChild(bt.content.cloneNode(true));
      mark(); applyShow(); dlgc.classList.toggle('fflex',!!dlgc.querySelector('.fcard,.dfill')); dlg.hidden=false; dlgc.querySelectorAll('.fpane:not([hidden]),.dscroll').forEach(p=>window.ovSplit&&window.ovSplit(p)); document.body.classList.add('noscroll'); dlgc.scrollTop=0; if(!tab&&dlgc.querySelector('.fcard')){ try{ tab=localStorage.getItem('ovFnTab'); }catch(e){} } if(tab){ const b=dlgc.querySelector('[data-tabkey="'+tab+'"]'); if(b) b.click(); } if(onInfer()) history.replaceState(null,'','#/infer/'+code); else { const v=curView(); if(v) history.replaceState(null,'','#/'+v+'/'+code); } }
    function closeDlg(){ dlg.hidden=true; document.getElementById('dlg2').hidden=true; cur=null; document.body.classList.remove('noscroll'); if(onInfer()) history.replaceState(null,'','#/infer'); else { const v=curView(); if(v) history.replaceState(null,'','#/'+v); } }
    document.querySelectorAll('tr.orow').forEach(tr=>tr.addEventListener('click',e=>{ if(e.target.closest('a,button')) return; openDlg(tr.dataset.code,tr.dataset.tab); }));
    window.openByCode=function(c,tab){ if(!c){ if(!dlg.hidden) closeDlg(); return; } c=c.replace(/^(feature|rule|page|d-row)-/,''); if(document.getElementById('dlg-'+c)) openDlg(c,tab); else if(!dlg.hidden) closeDlg(); };
    qcard.addEventListener('click',e=>{ if(e.target.closest('button,a,input,textarea,label')) return; const tr=e.target.closest('tr.qi'); if(tr) openDlg(tr.dataset.code); });
    document.getElementById('dlgx').onclick=closeDlg; dlg.addEventListener('click',e=>{if(e.target===dlg) closeDlg();});
    // 第二層對話框：功能對話框裡點一列、一項裡點連到另一項，都在上面彈；關掉回到底下那一層
    const dlg2=document.getElementById('dlg2'), dlgc2=document.getElementById('dlgc2'), dlgb2=document.getElementById('dlgb2'), dlgt2=document.getElementById('dlgt2');
    function openDlg2(code){ const t=document.getElementById('dlg-'+code); if(!t) return; dlgc2.innerHTML=''; dlgc2.appendChild(t.content.cloneNode(true)); const h=dlgc2.querySelector('h2.ds'); dlgt2.textContent=h?h.textContent:''; if(h) h.remove();
      dlgb2.innerHTML=''; const x=document.createElement('button'); x.type='button'; x.className='bout'; x.textContent='關閉'; x.onclick=closeDlg2; dlgb2.appendChild(x); const bt=document.getElementById('btn-'+code); if(bt) dlgb2.appendChild(bt.content.cloneNode(true)); dlgc2.classList.toggle('fflex',!!dlgc2.querySelector('.fcard,.dfill')); dlg2.hidden=false; dlgc2.querySelectorAll('.dscroll').forEach(p=>window.ovSplit&&window.ovSplit(p)); dlgc2.scrollTop=0; }
    function closeDlg2(){ dlg2.hidden=true; }
    document.getElementById('dlgx2').onclick=closeDlg2; dlg2.addEventListener('click',e=>{ if(e.target===dlg2) closeDlg2(); });
    dlgc2.addEventListener('click',e=>{ if(e.target.closest('button[data-copy]')) return; const o=e.target.closest('[data-open]'); if(o){ e.preventDefault(); openDlg2(o.dataset.open); } });
    document.addEventListener('keydown',e=>{ if(e.key!=='Escape') return; if(!dlg2.hidden) closeDlg2(); else if(!dlg.hidden) closeDlg(); });
    // 點的東西都在原地開對話框，不換頁（2026-10-25 使用者）：連到功能、一項、資料（只看欄位）的開那一個；
    // 已經開著一層就在上面彈第二層；功能的對話框有頁籤，一律開在第一層。換頁只有側欄和頁上的頁籤
    window.ovOpen=function(code,tab){ code=String(code||'').replace(/^(feature|rule|page|d-row)-/,''); const t=document.getElementById('dlg-'+code); if(!t) return false; if(dlg.hidden||t.content.querySelector('.fcard')) openDlg(code,tab); else openDlg2(code); return true; };
    document.addEventListener('click',e=>{ const a=e.target.closest('a[href^="#/"]'); if(!a||a.closest('nav')||e.target.closest('[data-open]')) return;
      const p=a.getAttribute('href').replace(/^#\/?/,'').split('/'), ks=['all','wait','ask','ai','ok'], k=ks.includes(p[1])?2:1;
      if(window.ovOpen(p[k],p[k+1])){ e.preventDefault(); e.stopPropagation(); } },true);
    // 對話框裡：點一列→在上面彈第二層
    // 功能對話框：全部／只看 AI 推論的（藏起人決定的列；一頁都是人決定的就寫一句）。選了記在這個瀏覽器
    let onlyOpen=false; try{ onlyOpen=localStorage.getItem('ovOnlyOpen')==='1'; }catch(e){}
    function applyShow(){ dlgc.querySelectorAll('[data-fshow]').forEach(b=>b.classList.toggle('on',(b.dataset.fshow==='open')===onlyOpen)); dlgc.querySelectorAll('.fpane').forEach(p=>{ const trs=[...p.querySelectorAll('tbody tr')]; trs.forEach(tr=>{ tr.hidden=onlyOpen&&(!!tr.querySelector('.qst.st-ok')||!!tr.dataset.derived); }); const n=trs.filter(tr=>!tr.hidden).length; p.querySelectorAll('table').forEach(t=>{ t.hidden=!n; }); const d=p.querySelector('.fdone'); if(d) d.hidden=!!n; }); }
    dlgc.addEventListener('click',e=>{ const b=e.target.closest('[data-fshow]'); if(!b) return; onlyOpen=b.dataset.fshow==='open'; try{ localStorage.setItem('ovOnlyOpen',onlyOpen?'1':'0'); }catch(err){} applyShow(); });
    // 功能對話框的頁籤（問誰那一行跟著換）
    dlgc.addEventListener('click',e=>{ const t=e.target.closest('[data-ftab]'); if(!t) return; try{ localStorage.setItem('ovFnTab',t.dataset.tabkey); }catch(err){} dlgc.querySelectorAll('[data-ftab]').forEach(x=>x.classList.toggle('on',x===t)); const sg=dlgc.querySelector('.fseg'); if(sg) sg.hidden=t.dataset.tabkey==='check'; dlgc.querySelectorAll('[data-fask]').forEach(x=>{ x.hidden=x.dataset.fask!==t.dataset.ftab; }); dlgc.querySelectorAll('[data-fcopy]').forEach(x=>{ x.hidden=x.dataset.fcopy!==t.dataset.ftab; }); dlgc.querySelectorAll('[data-fpane]').forEach(p=>{ p.hidden=p.dataset.fpane!==t.dataset.ftab; if(!p.hidden&&window.ovSplit) window.ovSplit(p); }); });
    dlgc.addEventListener('click',e=>{ if(e.target.closest('button[data-copy],textarea,[data-ftab],[data-fshow]')) return; const o=e.target.closest('[data-open]'); if(o){ e.preventDefault(); openDlg2(o.dataset.open); } });
    // 複製這一頁：看得到的列編號排好，一次貼給 AI，或傳給這一頁要問的人
    dlgc.addEventListener('click',e=>{ const b=e.target.closest('[data-copytab]'); if(!b) return; e.stopPropagation(); const p=dlgc.querySelector('[data-fpane="'+b.dataset.copytab+'"]'), fc=dlgc.querySelector('.fcard'); if(!p) return;
      const lines=[...p.querySelectorAll('tbody tr')].filter(tr=>!tr.hidden&&tr.dataset.say).map((tr,i)=>(i+1)+'. '+tr.dataset.say+(tr.dataset.code?'（'+tr.dataset.code+'）':''));
      copyText('關於'+(fc?fc.dataset.fn:'')+'的'+b.dataset.tab+(onlyOpen?'（AI 推論的）':'')+'：'+NL+lines.join(NL),'已複製這一頁'); });
    // 複製整個功能：每個頁籤的列加驗收案例，一次貼給 AI
    const fnCopyText=fc=>{ const parts=[...fc.querySelectorAll('[data-fpane]')].map(p=>{ const i=p.dataset.fpane, tb=fc.querySelector('[data-copytab="'+i+'"]');
        if(tb){ const lines=[...p.querySelectorAll('tbody tr')].filter(tr=>tr.dataset.say).map((tr,k)=>(k+1)+'. '+tr.dataset.say+(tr.dataset.code?'（'+tr.dataset.code+'）':'')); return lines.length?'【'+tb.dataset.tab+'】'+NL+lines.join(NL):''; }
        const cb=fc.querySelector('[data-fcopy="'+i+'"][data-copy]'); return cb?'【驗收案例】'+NL+cb.dataset.copy:''; }).filter(Boolean);
      return '關於'+fc.dataset.fn+'的全部：'+NL+parts.join(NL+NL); };
    document.addEventListener('click',e=>{ const b=e.target.closest('[data-copyfn]'); if(!b) return; e.stopPropagation(); const box=b.closest('.dlgbox'), fc=box&&box.querySelector('.fcard'); if(!fc) return;
      copyText(fnCopyText(fc),'已複製整個功能'); });
    // 對話框外面也能複製整個功能（心智圖上功能右邊那顆）：從功能對話框的樣板拿同一份
    window.ovCopyFeature=code=>{ const t=document.getElementById('dlg-'+code); if(!t) return; const tmp=document.createElement('div'); tmp.appendChild(t.content.cloneNode(true)); const fc=tmp.querySelector('.fcard'); if(fc) copyText(fnCopyText(fc),'已複製整個功能'); };
    // 路由：#/infer、#/infer/<程式名>（舊的 #/infer/<頁籤>/<程式名> 也認）
    window.inferRoute=function(a,b){ const ks=['all','wait','ask','ai','ok']; const code=ks.includes(a)?b:a;
      if(code&&document.getElementById('dlg-'+code)) openDlg(code); else if(!dlg.hidden) closeDlg(); };
    filter();
  })();
  // 側欄收合（照 lean-admin：記在 localStorage）
  const shell=document.querySelector('.shell'), coll=document.getElementById('coll');
  const setColl=c=>{shell.classList.toggle('collapsed',c); coll.setAttribute('aria-label',c?'展開側邊欄':'收合側邊欄'); coll.title=coll.getAttribute('aria-label');};
  try{ setColl(localStorage.getItem('ovSidebar')==='0'); }catch(e){}
  coll.addEventListener('click',()=>{const c=!shell.classList.contains('collapsed'); setColl(c); try{localStorage.setItem('ovSidebar',c?'0':'1');}catch(e){}});
  window.addEventListener('hashchange',route); route();
})();
