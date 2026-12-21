// Regression suite. Usage: node tests/regression.js [path/to/landscape.html]
// Screenshots go to tests/out/. Exit code 1 if any check fails.
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const SRC=path.resolve(process.argv[2]||path.join(__dirname,'../prototype/landscape.html'));
const OUT=path.join(__dirname,'out');fs.mkdirSync(OUT,{recursive:true});
const TMP=path.join(OUT,'_test_copy.html');
fs.writeFileSync(TMP,fs.readFileSync(SRC,'utf8').replace('function readySpark(','window.__T={get ITEMS(){return ITEMS},get S(){return S},finish:finish,get CAP(){return CAP},get REGEN(){return REGEN}};function readySpark(',));
const URL='file://'+TMP;let fails=0;
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await chromium.launch();
const open=async(w=1456,h=672)=>{const p=await b.newPage({viewport:{width:w,height:h}});p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));await p.goto(URL);await p.waitForTimeout(1200);return p};
// 1 fresh state + constants
{const p=await open();const r=await p.evaluate(()=>{const S=__T.S;return{done:Object.values(S.items).filter(x=>x.done).length,energy:S.energy,kitchen:S.kitchen||0,bedroom:S.bedroom||0,CAP:__T.CAP,REGEN:__T.REGEN}});
ok(r.done===0,'fresh start: 0 items built');ok(!r.kitchen&&!r.bedroom,'fresh start: other rooms locked');ok(r.CAP===30,'energy cap = 30 (got '+r.CAP+')');ok(r.REGEN===120000,'regen = 2 min');ok(p.errs.length===0,'no page errors on load '+p.errs.join('|'));await p.close()}
// 1b one-time reset: old saved progress is wiped once, later progress is kept
{const p=await open();await p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('mergeProtoV2b'));delete s.rstAll2;s.energy=5;s.kitchen=1;Object.values(s.items)[0].done=true;localStorage.setItem('mergeProtoV2b',JSON.stringify(s))});await p.reload();await p.waitForTimeout(1000);
const r=await p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('mergeProtoV2b'));return{e:s.energy,k:s.kitchen||0,d:Object.values(s.items).filter(x=>x.done).length}});
ok(r.e===130&&r.k===0&&r.d===0,'one-time reset wipes old progress '+JSON.stringify(r));
await p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('mergeProtoV2b'));s.energy=7;localStorage.setItem('mergeProtoV2b',JSON.stringify(s))});await p.reload();await p.waitForTimeout(800);
ok(await p.evaluate(()=>JSON.parse(localStorage.getItem('mergeProtoV2b')).energy)===7,'reset runs only once');await p.close()}
// 2 full rooms render, items inside scene, background resolution
for(const rm of [0,1,2]){const p=await open();
const r=await p.evaluate(async rm=>{const T=__T;T.S.kitchen=1;T.S.bedroom=1;T.ITEMS.filter(i=>(i.rm||0)===rm).forEach(i=>T.S.items[i.id].done=true);goRoom(rm);await new Promise(r=>setTimeout(r,1200));
const bad=[];T.ITEMS.filter(i=>(i.rm||0)===rm).forEach(i=>{const el=document.querySelector('.spot[data-id="'+i.id+'"]');if(!el){bad.push(i.id+':missing');return}const bb=el.getBoundingClientRect();if(bb.width<5||bb.height<5)bad.push(i.id+':empty')});
const bg=[...document.querySelectorAll('svg image')].map(im=>im.getAttribute('href')||'').filter(h=>h.length>5e4).length;return{bad,n:T.ITEMS.filter(i=>(i.rm||0)===rm).length}},rm);
await p.screenshot({path:path.join(OUT,'room'+rm+'_full.png')});
ok(r.bad.length===0,'room '+rm+': all '+r.n+' items rendered '+r.bad.join(','));ok(p.errs.length===0,'room '+rm+': no page errors '+p.errs.join('|'));await p.close()}
// 3 background resolution (living + kitchen must be >=2868 wide)
{const p=await open();const w=await p.evaluate(async()=>{const get=n=>new Promise(res=>{const m=document.documentElement.innerHTML.length;res(0)});const imgs=[];const scripts=[...document.scripts].map(s=>s.textContent).join('\n');const out={};for(const k of['ROOMIMG','ROOM2IMG','ROOM3IMG']){const m=scripts.match(new RegExp('const '+k+"='(data:[^']*)'"));if(!m){out[k]=0;continue}out[k]=await new Promise(res=>{const i=new Image();i.onload=()=>res(i.naturalWidth);i.onerror=()=>res(-1);i.src=m[1]})}return out});
ok(w.ROOMIMG>=2868,'living room background >= 2868px (got '+w.ROOMIMG+')');ok(w.ROOM2IMG>=2868,'kitchen background >= 2868px (got '+w.ROOM2IMG+')');console.log('INFO bedroom bg width',w.ROOM3IMG);await p.close()}
// 4 hide-before-landing: finished item must not flash in scene before fly lands
for(const id of ['sofa','tvcab','clock','lamp']){const p=await open(844,390);
const s=await p.evaluate(async id=>{const T=__T;const it=T.ITEMS.find(i=>i.id===id),st=T.S.items[id];build(id);await new Promise(r=>setTimeout(r,500));if(!document.querySelector('.art2'))return'nobuild';T.finish(it,st);const o=[];for(let k=0;k<10;k++){await new Promise(r=>setTimeout(r,50));const sp=document.querySelector('.spot[data-id="'+id+'"]');o.push(sp&&sp.classList.contains('built')?(sp.style.opacity===''?'V':'h'):'-')}return o.join('')},id);
ok(s!=='nobuild'&&!/V/.test(s.slice(0,8)),'no flash before landing: '+id+' ['+s+']');await p.close()}
// 5 out-of-energy popup in any room still offers a working Watch button
{const p=await open(956,440);const r=await p.evaluate(async()=>{const T=__T;T.S.kitchen=1;T.S.bedroom=1;goRoom(2);await new Promise(r=>setTimeout(r,700));const it=T.ITEMS.find(i=>i.rm===2&&!T.S.items[i.id].done);T.S.energy=0;T.S.rv=20;build(it.id);await new Promise(r=>setTimeout(r,500));rvEnergy();await new Promise(r=>setTimeout(r,400));const btn=document.querySelector('.rv-watch');const vis=!!btn&&getComputedStyle(btn).display!=='none';if(btn)btn.click();await new Promise(r=>setTimeout(r,1400));return{vis,energy:T.S.energy}});
ok(r.vis,'out-of-energy popup shows Watch button (rv=20)');ok(r.energy>=30,'Watch grants +30 energy (energy='+r.energy+')');await p.screenshot({path:path.join(OUT,'popup.png')});ok(p.errs.length===0,'popup: no page errors');await p.close()}
await b.close();console.log(fails?'\n'+fails+' FAILED':'\nALL PASSED');process.exit(fails?1:0)})();
