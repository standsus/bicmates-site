'use strict';
/* =========================================================
   2. Data & DOM
   ========================================================= */
const scenes=[...document.querySelectorAll('.scene')].map((el,i)=>{
  const bg=el.querySelector('.bg');
  return{el,bg,copy:el.querySelector('.copy'),name:el.dataset.name,tone:el.dataset.tone,o:0,
    layers:[...bg.querySelectorAll('.ly')].map(g=>({g,d:+g.dataset.d}))};
});
const N=scenes.length;

// business accordion + 3D card
const BIZ=[
 {t:'キビタン号 運営',en:'MOBILE SALES',d:'移動販売車で首都圏のビジネス街・住宅街や福島県内を巡回し、福島県産品を販売。「福島県＝キビタン」のイメージを広げ、観光PRにもつなげます。',l:['出店情報を見る','https://twitter.com/kibitan_go'],
  i:'<path d="M6 40V20a4 4 0 0 1 4-4h34v24M44 24h10l8 10v6H44"/><circle cx="18" cy="44" r="5"/><circle cx="52" cy="44" r="5"/><path d="M12 26h24"/>'},
 {t:'物品販売',en:'PRODUCT SALES',d:'WEB通販（Yahoo!ショッピング）、チラシ・カタログ販売、移動販売を組み合わせ、中小企業・一次生産者の皆さまの販路を広げます。',l:['オンラインショップへ','shop.html'],
  i:'<path d="M6 10h8l6 28h30l6-20H18"/><circle cx="24" cy="48" r="4"/><circle cx="46" cy="48" r="4"/>'},
 {t:'封入・梱包',en:'PACKING & SHIPPING',d:'DM一枚ずつ、丁寧に手作業で封入。メール便の封入・発送、商品の梱包から発送までを一括で行い、配送コストの削減もご提案します。',l:['見積りを相談する','mailto:info@bicmates.com'],
  i:'<path d="M32 6 56 18v28L32 58 8 46V18z"/><path d="M8 18l24 12 24-12M32 30v28M20 12l24 12"/>'},
 {t:'企画・運営',en:'PLANNING',d:'関東地区を中心とした、福島県産品の販路拡大イベントの企画・運営。マルシェや企業内販売会、通信販売の企画もお任せください。',l:['開催を相談する','mailto:info@bicmates.com'],
  i:'<path d="M8 24 32 8l24 16M12 24v28h40V24"/><path d="M22 52V36h20v16"/><path d="M8 24q6 6 12 0 6 6 12 0 6 6 12 0 6 6 12 0"/>'}
];
const acc=document.getElementById('acc'),card=document.getElementById('card3d');
acc.innerHTML=BIZ.map((b,i)=>`<div class="acc-item${i?'':' open'}"><button class="acc-btn" aria-expanded="${!i}"><span class="n">0${i+1}</span><b>${b.t}</b><span class="pm"></span></button><div class="acc-panel"><div><p>${b.d}</p><a href="${b.l[1]}" ${b.l[1].startsWith('http')?'target="_blank" rel="noopener"':''}>${b.l[0]} →</a></div></div></div>`).join('');
let bizSel=0,spinKick=0;
function renderCard(){const b=BIZ[bizSel];card.innerHTML=[...Array(6)].map((_,k)=>`<div class="slab" style="transform:translateZ(${-(k+1)*7}px);opacity:${(.5-k*.07).toFixed(2)}"></div>`).join('')+`<div class="face"><span class="big">0${bizSel+1}</span><span class="tag">${b.en}</span><svg viewBox="0 0 64 64">${b.i}</svg><h3>${b.t}</h3></div>`}
renderCard();
acc.querySelectorAll('.acc-item').forEach((it,i)=>it.querySelector('.acc-btn').addEventListener('click',()=>{
  acc.querySelectorAll('.acc-item').forEach((o,k)=>{o.classList.toggle('open',k===i);o.querySelector('.acc-btn').setAttribute('aria-expanded',k===i)});
  if(bizSel!==i){bizSel=i;spinKick=1;renderCard()}
}));

// 3D stacked logo
const logo=document.getElementById('logo3d');
logo.innerHTML=[...Array(22)].map((_,k)=>{const t=k/21;const c=k===21?'#ffd84a':`hsl(${44+t*4} ${80+t*15}% ${30+t*22}%)`;return`<span style="transform:translateZ(${(k-11)*3.2}px);color:${c}">BM</span>`}).join('');

// footer bars, library
const bars=document.getElementById('bars');
bars.innerHTML=scenes.map((s,i)=>`<button aria-label="${i+1} ${s.name}へ"></button>`).join('');
const barEls=[...bars.children];barEls.forEach((b,i)=>b.onclick=()=>{stopPlay();goTo(i)});
const libgrid=document.getElementById('libgrid'),lib=document.getElementById('lib');
libgrid.innerHTML=scenes.map((s,i)=>`<button class="thumb"><div class="im"></div><p><b>${String(i+1).padStart(2,'0')}</b>${s.name}</p></button>`).join('');
[...libgrid.children].forEach((t,i)=>{t.querySelector('.im').innerHTML=`<img src="images/thumb/bg-0${i+1}.webp" alt="" loading="lazy">`;
  t.onclick=()=>{lib.close();stopPlay();goTo(i,true)}});
document.getElementById('openLib').onclick=()=>{[...libgrid.children].forEach((t,i)=>t.classList.toggle('cur',i===idx));lib.showModal()};
document.getElementById('closeLib').onclick=()=>lib.close();
lib.addEventListener('click',e=>{if(e.target===lib)lib.close()});

/* =========================================================
   3. Scroll engine (snap to scenes)
   ========================================================= */
const bird=document.getElementById('bird'),fx=document.getElementById('fx'),g2=fx.getContext('2d');
function resizeFx(){const d=Math.min(2,devicePixelRatio||1);fx.width=innerWidth*d;fx.height=innerHeight*d;g2.setTransform(d,0,0,d,0,0)}
resizeFx();
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const track=document.getElementById('track');
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const ioc=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
let vh=innerHeight,cur=0,idx=-1,anim=null,snapT=0,px=0,py=0,mx=0,my=0;
function size(){vh=innerHeight;track.style.height=(N*vh)+'px';resizeFx();const bw=innerWidth*1.12,bh=innerHeight*1.12,pw=Math.max(bw,bh*16/9);document.documentElement.style.setProperty('--pw',pw+'px');document.documentElement.style.setProperty('--ph',pw*9/16+'px')}
size();addEventListener('resize',()=>{const i=anchor;size();scrollTo(0,i*vh);cur=i});

function goTo(i,instant){
  i=clamp(Math.round(i),0,N-1);anchor=i;const from=scrollY,to=i*vh;if(Math.abs(to-from)<1)return;
  const dur=(reduce||instant)?1:Math.min(1500,650+Math.abs(to-from)/vh*260);
  anim={t0:performance.now(),from,to,dur};
}
function stepAnim(now){if(!anim)return;const k=clamp((now-anim.t0)/anim.dur);scrollTo(0,anim.from+(anim.to-anim.from)*ioc(k));if(k>=1)anim=null}
let anchor=0;
const settle=()=>{if(anim||lib.open)return;const dl=scrollY/vh-anchor,a=Math.abs(dl);
  const tgt=a>.06?anchor+Math.sign(dl)*Math.max(1,Math.round(a)):anchor;goTo(tgt)};
const userMove=()=>{anim=null;stopPlay();clearTimeout(snapT);snapT=setTimeout(settle,240)};
addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>.1&&!e.ctrlKey)userMove()},{passive:true});
addEventListener('touchmove',()=>{anim=null;stopPlay();clearTimeout(snapT)},{passive:true});
addEventListener('touchend',()=>{clearTimeout(snapT);snapT=setTimeout(settle,240)},{passive:true});
addEventListener('scroll',()=>{if(!anim){clearTimeout(snapT);snapT=setTimeout(settle,240)}},{passive:true});
addEventListener('pointermove',e=>{if(e.pointerType==='mouse'){mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5}});
addEventListener('keydown',e=>{
  if(lib.open||e.altKey||e.ctrlKey||e.metaKey)return;const k=e.key;
  if(k===' '&&e.target.closest('button,a'))return;
  if(k===' '){e.preventDefault();playing?stopPlay():startPlay()}
  else if(['ArrowDown','PageDown'].includes(k)){e.preventDefault();stopPlay();goTo(idx+1)}
  else if(['ArrowUp','PageUp'].includes(k)){e.preventDefault();stopPlay();goTo(idx-1)}
  else if(k==='Home'){e.preventDefault();goTo(0)}else if(k==='End'){e.preventDefault();goTo(N-1)}
});
document.querySelectorAll('[data-go]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();stopPlay();goTo(+a.dataset.go)}));
document.getElementById('cue').onclick=()=>{stopPlay();goTo(idx>=N-1?0:idx+1)};

/* =========================================================
   4. Story playback & sound
   ========================================================= */
const PER=7.5;let playing=false,playT0=0,playFrom=0;
const playbtn=document.getElementById('playbtn'),playicon=document.getElementById('playicon');
const fmt=s=>{s=Math.ceil(Math.max(0,s));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
function startPlay(){if(idx>=N-1)goTo(0,true);playing=true;playT0=performance.now();playFrom=idx>=N-1?0:idx;
  playicon.innerHTML='<path d="M0 0h3.5v12H0zM6.5 0H10v12H6.5z"/>';playbtn.setAttribute('aria-label','一時停止');if(!soundOn)toggleSound(true)}
function stopPlay(){if(!playing)return;playing=false;playicon.innerHTML='<path d="M0 0l10 6-10 6z"/>';playbtn.setAttribute('aria-label','ストーリーを再生')}
playbtn.onclick=()=>playing?stopPlay():startPlay();
document.querySelectorAll('[data-play]').forEach(b=>b.onclick=startPlay);

function createScore(){
  let ctx,master,timers=[];
  const chords=[[174.61,220,261.63,329.63],[220,261.63,329.63,392],[146.83,220,261.63,349.23],[196,246.94,293.66,392]];
  const bells=[523.25,587.33,659.25,783.99,880,1046.5,1174.66];
  function pad(i){const t=ctx.currentTime;chords[i%4].forEach((f,k)=>{['sine','triangle'].forEach((ty,j)=>{
    const o=ctx.createOscillator(),g=ctx.createGain();o.type=ty;o.frequency.value=f*(j?2:1);o.detune.value=(k-1.5)*4;
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(j?.012:.03,t+1.6);g.gain.linearRampToValueAtTime(0,t+5.2);
    o.connect(g).connect(master);o.start(t);o.stop(t+5.4)})})}
  function bell(){const t=ctx.currentTime,o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=bells[Math.floor(Math.random()*bells.length)];
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.045,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+2.4);o.connect(g).connect(master);o.start(t);o.stop(t+2.5)}
  return{start(){ctx=ctx||new (window.AudioContext||window.webkitAudioContext)();ctx.resume();
      master=ctx.createGain();const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1800;master.connect(lp).connect(ctx.destination);
      master.gain.setValueAtTime(0,ctx.currentTime);master.gain.linearRampToValueAtTime(.9,ctx.currentTime+1.5);
      let c=0;pad(c++);timers.push(setInterval(()=>pad(c++),4000));
      const b=()=>{bell();timers.push(setTimeout(b,900+Math.random()*1800))};timers.push(setTimeout(b,1200))},
    stop(){if(!ctx)return;const m=master;m.gain.cancelScheduledValues(ctx.currentTime);m.gain.setValueAtTime(m.gain.value,ctx.currentTime);m.gain.linearRampToValueAtTime(0,ctx.currentTime+.6);
      timers.forEach(t=>{clearInterval(t);clearTimeout(t)});timers=[];setTimeout(()=>m.disconnect(),800)}};
}
const score=createScore();let soundOn=false;const soundBtn=document.getElementById('sound');
function toggleSound(on){soundOn=on;soundBtn.classList.toggle('on',on);soundBtn.setAttribute('aria-pressed',on);document.getElementById('soundtx').textContent=on?'Sound On':'Sound Off';try{on?score.start():score.stop()}catch(e){}}
soundBtn.onclick=()=>toggleSound(!soundOn);

/* =========================================================
   5. Bird guide + trail
   ========================================================= */
// x,y in % of viewport, s = scale
const PATH=[[64,30,1],[34,26,.8],[60,24,.75],[22,22,.8],[56,18,.6],[62,26,.7],[48,70,.9],[62,30,.6],[84,26,.8]];
const mob=()=>innerWidth<900;
const PATH_M=[[70,22,.7],[30,20,.6],[72,20,.55],[26,20,.6],[78,18,.5],[70,22,.55],[70,20,.6],[75,20,.5],[80,19,.55]];
let bx=0,by=0,face=1,trail=[],flapT=0,lastFr=-1;const spr=bird.querySelector('.spr');

const truck=document.getElementById('truck');
const AMB=['pollen','motes',null,null,'dust','fire',null,'stars','stars'];
const PT={};{const r=(()=>{let s=7;return()=>(s=(s*16807)%2147483647)/2147483647})();
  for(const k of ['pollen','motes','dust','fire','stars'])PT[k]=[...Array(k==='stars'?90:k==='dust'?70:45)].map(()=>({x:r(),y:r(),z:r(),p:r()*6.28}))}
function drawAmb(k,a,t){const W=innerWidth,H=innerHeight;if(reduce)return;
  for(const q of PT[k]){let x,y,rr,al,col;
    if(k==='pollen'){x=((q.x+t*.008*(.5+q.z))%1)*W;y=(q.y*.8+Math.sin(t*.6+q.p)*.02)*H;rr=1+q.z*1.6;al=.5*(.4+.6*Math.sin(t+q.p)**2);col='255,255,240'}
    else if(k==='motes'){x=(q.x+Math.sin(t*.3+q.p)*.02)*W;y=((q.y-t*.012*(.4+q.z))%1+1)%1*H;rr=1.2+q.z*2.2;al=.55*(.3+.7*Math.sin(t*.8+q.p)**2);col='255,214,140'}
    else if(k==='dust'){x=(.55+q.x*.4+Math.sin(t*.2+q.p)*.015)*W;y=((q.y*.75+.05+t*.006*(q.z-.5))%1+1)%1*H;rr=.8+q.z*1.6;al=.5*Math.sin(t*.7+q.p)**2;col='200,220,255'}
    else if(k==='fire'){x=(q.x+Math.sin(t*.4*(.5+q.z)+q.p)*.03)*W;y=(.55+q.y*.4+Math.cos(t*.5+q.p)*.025)*H;rr=1.6+q.z*1.4;al=Math.max(0,Math.sin(t*1.3+q.p*2))**3*.9;col='220,255,140'}
    else{x=q.x*W;y=q.y*.42*H;rr=.6+q.z*1.2;al=Math.max(0,Math.sin(t*(1+q.z*2)+q.p))**6*.9;col='255,255,255'}
    if(al<.02)continue;g2.fillStyle=`rgba(${col},${(al*a).toFixed(3)})`;g2.beginPath();g2.arc(x,y,rr,0,7);g2.fill();
    if(k==='fire'||k==='motes'){g2.fillStyle=`rgba(${col},${(al*a*.18).toFixed(3)})`;g2.beginPath();g2.arc(x,y,rr*4,0,7);g2.fill()}}}

/* =========================================================
   6. Main loop
   ========================================================= */
const cnum=document.getElementById('cnum'),sname=document.getElementById('sname'),cue=document.getElementById('cue'),live=document.getElementById('live');
const navBtns=document.querySelectorAll('.nav>button[data-go]');
const counters=[...document.querySelectorAll('[data-count]')];let counted=false;
function frame(now){
  stepAnim(now);
  const p=scrollY/vh;cur+=(p-cur)*(reduce?1:.16);if(Math.abs(p-cur)<.0005)cur=p;
  px+=(mx-px)*.06;py+=(my-py)*.06;
  scenes.forEach((s,i)=>{
    const d=i-cur,a=Math.abs(d),o=clamp(1-a*1.25);
    s.el.style.opacity=o.toFixed(3);s.o=o;const vis=o>.001;
    if(vis!==s.vis){s.vis=vis;s.el.style.visibility=vis?'visible':'hidden';s.el.classList.toggle('vis',vis)}
    s.el.classList.toggle('on',a<.5);s.el.style.zIndex=a<.5?2:1;
    if(!vis)return;
    s.bg.style.transform=`translate3d(${(-px*14).toFixed(1)}px,${(-py*10).toFixed(1)}px,0) scale(${(1+a*.07).toFixed(4)})`;
    s.layers.forEach(l=>l.g.style.transform=`translate3d(${(-px*60*l.d).toFixed(1)}px,${(d*-.28*vh*l.d-py*26*l.d).toFixed(1)}px,0) scale(${(1+l.d*.04).toFixed(3)})`);
    const co=clamp(1-a*2.6);s.copy.style.opacity=co.toFixed(3);s.copy.style.transform=`translate3d(0,${(d*90).toFixed(1)}px,0)`;
  });
  // 3D elements
  const t=now/1000;
  if(spinKick>0)spinKick=Math.max(0,spinKick-.018);
  card.style.transform=`rotateY(${(Math.sin(t*.6)*16+px*30+ioc(spinKick)*360).toFixed(2)}deg) rotateX(${(Math.cos(t*.5)*6-py*14).toFixed(2)}deg)`;
  logo.style.transform=`rotateY(${(Math.sin(t*.45)*32+px*40).toFixed(2)}deg) rotateX(${(10+Math.sin(t*.6)*6-py*16).toFixed(2)}deg)`;
  // bird
  const P=mob()?PATH_M:PATH,i0=Math.floor(clamp(cur,0,N-1)),i1=Math.min(N-1,i0+1),f=smooth(cur-i0);
  const a0=P[i0],a1=P[i1];
  let x=(a0[0]+(a1[0]-a0[0])*f)/100*innerWidth, y=(a0[1]+(a1[1]-a0[1])*f-Math.sin(f*Math.PI)*10)/100*innerHeight, sc=a0[2]+(a1[2]-a0[2])*f;
  if(!reduce){x+=Math.sin(t*.9)*14+px*-30;y+=Math.sin(t*1.7)*8}
  const vx=x-bx,vy=y-by,sp=Math.hypot(vx,vy);
  if(Math.abs(vx)>.6)face=vx>0?1:-1;
  bx=x;by=y;
  const tilt=clamp(vy*.8,-18,18)*face;
  bird.style.transform=`translate3d(${(x-55).toFixed(1)}px,${(y-40).toFixed(1)}px,0) scale(${(sc*face).toFixed(3)},${sc.toFixed(3)}) rotate(${tilt.toFixed(1)}deg)`;
  flapT+=(sp>2?15:7)*(reduce?0:1)/60;const fr=[0,1,2,1][Math.floor(flapT)%4];if(fr!==lastFr){lastFr=fr;spr.style.backgroundPositionX=(fr*50)+'%'}
  // trail
  g2.clearRect(0,0,innerWidth,innerHeight);
  if(!reduce){trail.push({x:x-face*30*sc,y:y+6*sc,l:1,r:(sp>2?3.2:1.8)*sc});
    if(Math.random()<.35)trail.push({x:x-face*30*sc+(Math.random()-.5)*14,y:y+(Math.random()-.5)*14,l:1,r:1.2,sp:1});
    trail=trail.filter(p=>(p.l-=p.sp?.012:.022)>0);
    for(const q of trail){g2.beginPath();g2.fillStyle=`rgba(255,${q.sp?240:214},${q.sp?170:70},${(q.l*(q.sp?.9:.55)).toFixed(3)})`;g2.arc(q.x,q.y,q.r*(q.sp?1:q.l+.3),0,7);g2.fill()}}
  // truck on the highway (scene 3)
  if(scenes[2].vis){const ph=((t%17)/17),cx=-18+136*ph,sx=clamp(cx/100),ty=91.5-14.5*sx,ts=1-.4*sx;
    truck.style.transform=`translate(${cx}cqw,0) translate(-50%,-100%) translateY(${ty*.5625}cqw) scale(${ts.toFixed(3)}) translateY(${(Math.sin(t*22)*.6).toFixed(2)}px)`}
  // ambient particles
  scenes.forEach((s,i)=>{if(s.vis&&AMB[i])drawAmb(AMB[i],s.o,t)});
  // UI
  const ni=Math.round(clamp(cur,0,N-1));
  if(ni!==idx){idx=ni;const s=scenes[idx];
    cnum.textContent=String(idx+1).padStart(2,'0');sname.textContent=s.name;document.body.dataset.tone=s.tone;live.textContent=`${idx+1} / ${N} ${s.name}`;
    cue.querySelector('span').textContent=idx===0?'Scroll':idx===N-1?'Top':'Next';cue.classList.toggle('up',idx===N-1);
    navBtns.forEach(b=>b.classList.toggle('cur',+b.dataset.go===idx));
    if(idx===5&&!counted){counted=true;counters.forEach(el=>{const to=+el.dataset.count,fr=to>1000?1990:0,st=performance.now();const up=n=>{const k=clamp((n-st)/1300);el.textContent=Math.round(fr+(to-fr)*(1-Math.pow(1-k,3)));if(k<1)requestAnimationFrame(up)};requestAnimationFrame(up)})}
  }
  // playback
  let remain=(N-1-idx)*PER;
  if(playing){const el=(now-playT0)/1000,target=playFrom+Math.floor(el/PER);
    if(target>idx&&target<N&&!anim)goTo(target);
    remain=(N-1-playFrom)*PER-el;if(remain<=0&&idx===N-1)stopPlay()}
  document.querySelectorAll('.storytime').forEach(e=>e.textContent=fmt(playing?remain:(N-1)*PER+PER));
  barEls.forEach((b,i)=>{let w=i<idx?100:i===idx?100:0;if(playing&&i===idx+1){w=clamp(((now-playT0)/1000-(i-1-playFrom)*PER)/PER)*100}b.style.setProperty('--w',w.toFixed(1)+'%')});
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
{const first=document.querySelector('.ken');const go=()=>document.body.classList.add('ready');
 if(first.complete)go();else{first.addEventListener('load',go);first.addEventListener('error',go)}setTimeout(go,4000)}
