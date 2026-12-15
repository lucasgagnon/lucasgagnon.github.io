(() => {
  'use strict';
  const [deck,slideInfo,previews] = JSON.parse(document.getElementById('presentationData').textContent);
  const root = document.documentElement, id = name => document.getElementById(name);
  const art = id('art'), master = id('master'), scene = id('scene');
  const space = id('space'), stage = id('stage'), bar = id('bar'), present = id('present');
  const overview = id('overview'), thumbs = id('thumbs'), shortcuts = id('shortcuts'), blackout = id('blackout');
  const count = slideInfo.length;
  const clamp = v => Math.min(1,Math.max(0,v));
  const ease = t => t*t*(3-2*t);
  const slideSource = n => previews[n-1];
  const atHash = () => Math.min(count,Math.max(1,Number(location.hash.match(/^#(\d{1,3})$/)?.[1])||1));
  const last = n => deck[n].steps.length-1;
  const focusSlide = () => space.focus({preventScroll:true});
  let target=1, build=0, presenting=false, controlsTimer, cursorTimer, noticeTimer;
  let running=null, frame=0;
  function fit() {
    const w = space.clientWidth, h = space.clientHeight;
    const unit = Math.min(w/1024,h/768);
    const sw = unit*1024, sh = unit*768;
    Object.assign(stage.style,{ width:sw+'px',height:sh+'px',left:((w-sw)/2)+'px',top:((h-sh)/2)+'px' });
  }
  function tell(message) {
    clearTimeout(noticeTimer);
    const box = id('notice');
    box.textContent=message;
    box.hidden=false;
    noticeTimer=setTimeout(()=>{box.hidden=true;},3400);
  }
  function before(n) {
    let p=n-1;
    while (p>1 && (deck[p].skipped || deck[p].auto!==null)) --p;
    return Math.max(1,p);
  }
  function after(n) {
    let p=n+1;
    while (p<count && (deck[p].skipped || deck[p].auto!==null)) ++p;
    return Math.min(count,p);
  }
  function canReplay(n) {
    for (let p=before(n);p<n;) {
      const next=Math.min(n,deck[p].next);
      if (deck[p].duration || deck[next].steps[0].some(([start,ms])=>start+ms>0)) return true;
      p=next;
    }
    return false;
  }
  function status(n,b) {
    target=n; build=b;
    const stepCount=last(n);
    const progress = stepCount ? 'Build '+b+' of '+stepCount : '';
    const description='Slide '+n+' of '+count+'. '+slideInfo[n-1][0]+(progress ? '. '+progress : '');
    stage.setAttribute('aria-label',description);
    stage.dataset.slide=String(n);
    stage.dataset.build=String(b);
    id('announce').textContent=description;
    id('num').textContent=String(n);
    id('counter').title=progress || slideInfo[n-1][0];
    const meter=id('progress');
    meter.hidden=!stepCount;
    meter.style.setProperty('--done',100*b/(stepCount||1)+'%');
    meter.style.setProperty('--step',100/(stepCount||1)+'%');
    const restart=id('restart');
    restart.hidden=!stepCount && !canReplay(n);
    const replay=b===0 && canReplay(n);
    const label=replay ? 'Replay transition' : 'Reset slide builds';
    restart.title=label+' (R)';
    restart.setAttribute('aria-label',label);
    restart.querySelector('span').textContent=replay?'Replay':'Reset';
    id('previous').disabled=n===1 && b===0;
    id('nextStep').disabled=n===count && b===stepCount;
    if (n!==atHash() || (location.hash && location.hash!=='#'+n)) {
      try { history.replaceState(null,'','#'+n); } catch {}
    }
  }
  // Materialize a stable pose. A build number of -1 is the instant before
  // the first automatically triggered objects appear on an incoming slide.
  function pose(group,n,b) {
    group.innerHTML=deck[n].scene;
    const pieces=group.children;
    for (const i of deck[n].hidden) pieces[i].style.display='none';
    for (let step=0;step<=b;step++) {
      for (const [, ,kind,idx,x,dx] of deck[n].steps[step]) {
        for (const i of idx) {
          if (kind==='hide'||kind==='fade') pieces[i].style.display='none';
          else pieces[i].style.display='';
          if (kind==='travel') pieces[i].setAttribute('transform','translate('+(x+dx)+' 0)');
        }
      }
    }
  }
  function land(n,b) {
    master.innerHTML=deck[n].master;
    pose(scene,n,b);
    status(n,b);
  }
  function cancel() {
    if (frame) cancelAnimationFrame(frame);
    frame=0;
    if (running?.layer) running.layer.remove();
    running=null;
    scene.removeAttribute('opacity');
  }
  function settle() {
    if (!running) return;
    const {end,level}=running;
    cancel();
    land(end,level);
  }
  function go(n,b=0) {
    cancel();
    n=Math.min(count,Math.max(1,n));
    land(n,Math.max(0,Math.min(last(n),b)));
  }
  // Only one playback task can own the stage. Subsequent input settles its
  // final pose before moving on, including when several slides run together.
  function animate(duration,paint,done) {
    const owner=running;
    if (!duration) { paint(1); done(); return; }
    const start=performance.now();
    function tick(now) {
      if (!owner || owner!==running) return;
      const t=clamp((now-start)/duration);
      paint(t);
      if (t<1) frame=requestAnimationFrame(tick);
      else { frame=0; done(); }
    }
    tick(start);
  }
  function lineDraw(path,direction,points) {
    const original=path.getAttribute('d'), segments=points.length/2-1;
    const parts=[];
    for (let i=0;i<=segments;i++) parts.push(points[2*i]+' '+points[2*i+1]);
    function at(t) {
      const v=clamp(t)*segments, i=Math.min(segments-1,Math.floor(v)), n=2*i, f=v-i;
      return (points[n]+f*(points[n+2]-points[n]))+' '+(points[n+1]+f*(points[n+3]-points[n+1]));
    }
    return t=>{
      if (t>=1) { path.setAttribute('d',original); return; }
      const lo=direction===53 ? (1-t)/2 : (direction===52 ? 1-t : 0);
      const hi=direction===53 ? (1+t)/2 : (direction===52 ? 1 : t);
      const visible=parts.slice(Math.floor(lo*segments)+1,Math.ceil(hi*segments));
      visible.unshift(at(lo)); visible.push(at(hi));
      path.setAttribute('d','M'+visible.join('L'));
    };
  }
  function compileCue([start,duration,kind,indices,a,b]) {
    const nodes=indices.map(i=>scene.children[i]);
    const draw=kind==='draw'?lineDraw(nodes[0].firstElementChild,a,b):null;
    let finished=false;
    return ms=>{
      if (finished || ms<start) return;
      const t=duration ? clamp((ms-start)/duration) : 1;
      for (const el of nodes) {
        el.style.display=(kind==='hide' || (kind==='fade' && t===1) || (kind==='draw' && t===0))?'none':'';
        if (kind==='travel' || kind==='fade') {
          el.setAttribute('transform','translate('+(a+b*ease(t))+' 0)');
          if (kind==='fade') el.setAttribute('opacity',1-ease(t));
        }
      }
      if (draw) draw(t);
      finished=t===1;
    };
  }
  function runCues(n,b,done) {
    const list=deck[n].steps[b];
    const cues=list.map(compileCue);
    const duration=Math.max(0,...list.map(([start,ms])=>start+ms));
    status(n,b);
    animate(duration,t=>{
      for (const paint of cues) paint(t*duration);
    },done);
  }
  function runBuild(n,b) {
    running={end:n,level:b};
    runCues(n,b,()=>{running=null;});
  }
  // Carry shapes, labels and individual equation fragments through Magic Move.
  const coordinates=/-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/ig;
  function morph(from,to) {
    const da=from.getAttribute('d'), db=to.getAttribute('d');
    const av=da.match(coordinates).map(Number), bv=db.match(coordinates).map(Number);
    const terms=db.split(coordinates);
    return t=>{
      if (t===1) { to.setAttribute('d',db); return; }
      let d=terms[0];
      for (let i=0;i<av.length;i++) d+=(av[i]+(bv[i]-av[i])*t)+terms[i+1];
      to.setAttribute('d',d);
    };
  }
  function translate(el,dx,dy,sx=1,sy=1,x=0,y=0) {
    return t=>{
      if (t>=1) { el.removeAttribute('transform'); return; }
      const u=1-t, kx=1+(sx-1)*u,ky=1+(sy-1)*u;
      el.setAttribute('transform','matrix('+kx+' 0 0 '+ky+' '+(dx*u+x*(1-kx))+' '+(dy*u+y*(1-ky))+')');
    };
  }
  function transition(n,to,done) {
    const slide=deck[n];
    function arrive() {
      master.innerHTML=deck[to].master;
      pose(scene,to,-1);
      runCues(to,0,done);
    }
    if (!slide.duration) { arrive(); return; }
    const other=document.createElementNS('http://www.w3.org/2000/svg','g');
    pose(other,to,-1);
    running.layer=other;
    art.appendChild(other);
    const old=scene.children, pieces=other.children, matched=new Set(), moving=[];
    for (const [a,b,change,...params] of (to===slide.next ? slide.pairs : slide.alternate)) {
      const prev=old[a], next=pieces[b];
      matched.add(b);
      prev.style.display='none';
      if (change==='d') {
        moving.push(morph(prev.firstElementChild,next.firstElementChild));
        if (params[0]==='tint') moving.push(t=>next.firstElementChild.setAttribute('fill-opacity',t));
      }
      else if (change!==undefined) moving.push(translate(next,change,...params));
    }
    const entering=Array.from(pieces).filter((el,i)=>!matched.has(i) && el.style.display!=='none');
    const dissolve=slide.dissolve;
    animate(slide.duration,t=>{
      const f=ease(t);
      const outAlpha=dissolve?1-f:1-ease(clamp(t/.45));
      const inAlpha=dissolve?f:ease(clamp((t-.55)/.45));
      scene.setAttribute('opacity',outAlpha);
      for (const el of entering) el.setAttribute('opacity',inAlpha);
      for (const fn of moving) fn(f);
    },()=>{
      other.remove();
      running.layer=null;
      scene.removeAttribute('opacity');
      arrive();
    });
  }
  function traverse(from,end) {
    running={end,level:0};
    function advance(n) {
      if (n===end) { running=null; return; }
      const to=Math.min(deck[n].next,end);
      const begin=()=>transition(n,to,()=>advance(to));
      if (deck[n].auto>0) animate(deck[n].auto,()=>{},begin);
      else begin();
    }
    advance(from);
  }
  function reset() {
    settle();
    if (build===0 && canReplay(target)) {
      const end=target, start=before(end);
      land(start,last(start));
      traverse(start,end);
    } else go(target);
  }
  function step(delta,skip=false) {
    settle();
    if (skip) {
      const n=target+delta;
      if (n>=1 && n<=count) go(n);
      return;
    }
    // A deep link, the grid or Shift + Arrow can land inside an automatic
    // sequence. Continue from the equivalent pose when stepping normally.
    const equivalent=deck[target].sameAs;
    if (equivalent) land(equivalent,equivalent<target ? last(equivalent) : 0);
    if (delta>0) {
      if (build<last(target)) runBuild(target,build+1);
      else if (target<count) traverse(target,after(target));
    } else if (build>0) go(target,build-1);
    else if (target>1) { const n=before(target); go(n,last(n)); }
  }

  function controls(visible) {
    clearTimeout(controlsTimer);
    root.classList.toggle('controls',visible && presenting);
    if (visible && presenting) {
      controlsTimer = setTimeout(() => {
        if (!bar.matches(':focus-within')) controls(false);
      },2700);
    }
  }
  function mouseActive() {
    clearTimeout(cursorTimer);
    root.classList.remove('idle');
    if (presenting) cursorTimer = setTimeout(() => root.classList.add('idle'),2200);
  }
  document.addEventListener('pointermove', e => {
    if (!presenting) return;
    mouseActive();
    if (overview.open || shortcuts.open || !blackout.hidden || e.pointerType==='touch') return;
    if (e.clientY > innerHeight - 7 || bar.contains(e.target)) controls(true);
    else if (e.clientY < innerHeight - 80) controls(false);
  },{passive:true});
  let lock;
  async function keepAwake() {
    if (lock) { lock.release().catch(()=>{}); lock = null; }
    if (presenting && !document.hidden && navigator.wakeLock) {
      try {
        const token = await navigator.wakeLock.request('screen');
        if (presenting && !document.hidden) lock = token;
        else token.release().catch(()=>{});
      } catch { /* Optional on browsers which support screen wake locks. */ }
    }
  }
  function mode(active) {
    if (presenting === active) return;
    presenting = active;
    focusSlide();
    root.classList.toggle('presenting',active);
    controls(false);
    mouseActive();
    const title = active ? 'Exit fullscreen' : 'Present fullscreen';
    present.setAttribute('aria-label',title);
    present.title = title+' (F)';
    present.querySelector('span').textContent = active ? 'Exit' : 'Present';
    present.querySelector('use').setAttribute('href',active?'#contract':'#expand');
    fit();
    keepAwake();
  }
  const fullElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  async function full() {
    if (fullElement()) {
      const leave = document.exitFullscreen || document.webkitExitFullscreen;
      try { await leave.call(document); } catch { mode(false); }
      return;
    }
    if (presenting) { mode(false); return; }
    const enter = root.requestFullscreen || root.webkitRequestFullscreen;
    if (enter) {
      try {
        await enter.call(root);
        mode(true);
        return;
      } catch { /* Keep presentation mode available in restricted browser views. */ }
    }
    mode(true);
    tell('The slide fills this window. Open the page directly in a browser for fullscreen.');
  }
  for (const event of ['fullscreenchange','webkitfullscreenchange']) {
    document.addEventListener(event,()=>{ mode(Boolean(fullElement())); fit(); });
  }
  document.addEventListener('visibilitychange',keepAwake);
  function blank(on) {
    blackout.hidden = !on;
    space.inert = bar.inert = on;
    controls(false);
    if (!on) focusSlide();
  }
  function openGrid() {
    settle();
    if (!thumbs.children.length) {
      slideInfo.forEach(([title],i) => {
        const tile = document.createElement('button'), thumb = new Image(267,200);
        const caption = document.createElement('span'), number = document.createElement('b');
        thumb.src = slideSource(i+1);
        thumb.alt = '';
        thumb.draggable = false;
        thumb.style.height = 'auto';
        number.textContent = String(i+1).padStart(2,'0');
        if (deck[i+1].skipped) title+=' (skipped)';
        caption.append(number,title);
        tile.append(thumb,caption);
        tile.title = title;
        tile.className = 'thumb';
        tile.setAttribute('aria-label','Slide '+(i+1)+'. '+title);
        tile.addEventListener('click',()=>{ overview.close(); go(i+1); });
        thumbs.append(tile);
      });
    }
    for (const thumb of thumbs.children) thumb.removeAttribute('aria-current');
    const selected = thumbs.children[target-1];
    selected.setAttribute('aria-current','true');
    overview.showModal();
    selected.focus({preventScroll:true});
    selected.scrollIntoView({block:'center'});
  }
  for (const modal of [overview,shortcuts]) {
    modal.querySelector('[data-close]').addEventListener('click',()=>modal.close());
    modal.addEventListener('click',e=>{
      if (e.target !== modal) return;
      const r=modal.getBoundingClientRect();
      if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) modal.close();
    });
    modal.addEventListener('close',()=>{focusSlide();controls(false);});
  }
  const showKeys = () => shortcuts.showModal();
  const isControl = event => event.composedPath().some(el => el.matches?.('button,a'));
  function toolbarClick(name,fn) {
    id(name).addEventListener('click',e=>{
      if(e.detail) focusSlide();
      fn();
    });
  }
  toolbarClick('previous', () => step(-1));
  toolbarClick('nextStep', () => step(1));
  toolbarClick('restart',reset);
  toolbarClick('present',full);
  toolbarClick('overviewButton',openGrid);
  toolbarClick('showKeys',showKeys);
  blackout.addEventListener('click',()=>blank(false));

  window.addEventListener('keydown',e=>{
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!blackout.hidden) { e.preventDefault(); if (!e.repeat) blank(false); return; }
    if (overview.open || shortcuts.open) {
      if (overview.open && (k==='g' || k==='o')) { e.preventDefault(); overview.close(); }
      if (shortcuts.open && k==='?') { e.preventDefault(); shortcuts.close(); }
      if (overview.open && k.startsWith('Arrow')) {
        const cols = getComputedStyle(thumbs).gridTemplateColumns.split(' ').length;
        const dx = {ArrowUp:-cols,ArrowDown:cols,ArrowLeft:-1,ArrowRight:1}[k];
        const at = Array.from(thumbs.children).indexOf(document.activeElement);
        const next = thumbs.children[Math.max(0,Math.min(count-1,at+dx))];
        e.preventDefault();
        next.focus({preventScroll:true});
        next.scrollIntoView({block:'nearest'});
      }
      return;
    }
    if (isControl(e) && (k===' ' || k==='Enter')) return;
    const actions = {
      ArrowRight:()=>step(1,e.shiftKey), ArrowDown:()=>step(1,e.shiftKey),
      PageDown:()=>step(1,e.shiftKey), Enter:()=>step(1), ' ':()=>step(e.shiftKey?-1:1),
      ArrowLeft:()=>step(-1,e.shiftKey), ArrowUp:()=>step(-1,e.shiftKey),
      PageUp:()=>step(-1,e.shiftKey), Backspace:()=>step(-1),
      Home:()=>go(1), End:()=>go(count), f:full, r:reset, b:()=>blank(true),
      '.':()=>blank(true), g:openGrid, o:openGrid, '?':showKeys,
      c:()=>controls(!root.classList.contains('controls')),
      Escape:()=>{if(presenting && !fullElement()) mode(false);}
    };
    if (Object.prototype.hasOwnProperty.call(actions,k)) {
      e.preventDefault();
      if (!e.repeat) actions[k]();
    }
  },true);

  // A click advances one build. A swipe navigates without also firing the following click.
  let touch = null, lastSwipe = -Infinity;
  space.addEventListener('pointerdown',e=>{
    touch = e.isPrimary && e.pointerType==='touch' && !isControl(e) ? [e.clientX,e.clientY] : null;
  });
  space.addEventListener('pointercancel',()=>{touch=null;});
  space.addEventListener('pointerup',e=>{
    if (!touch) return;
    const dx=e.clientX-touch[0],dy=e.clientY-touch[1];
    touch=null;
    if (Math.abs(dx)>Math.max(36,Math.abs(dy)*1.6)) {
      lastSwipe=performance.now();
      step(dx<0 ? 1 : -1);
    }
  });
  space.addEventListener('click',e=>{
    if (isControl(e)) return;
    if (performance.now()-lastSwipe<350 || e.button!==0) return;
    if (presenting && e.clientY>innerHeight-19) {
      controls(!root.classList.contains('controls'));
      return;
    }
    if (presenting) controls(false);
    focusSlide();
    step(e.shiftKey?-1:1);
  });
  window.addEventListener('hashchange',()=>go(atHash()));
  window.addEventListener('resize',fit);
  window.addEventListener('pageshow',fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(space);
  go(atHash());
  fit();
})();
