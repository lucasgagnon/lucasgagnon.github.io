'use strict';
(() => {
  const id = s => document.getElementById(s);
  const root = document.documentElement;
  const space = id('space'), stage = id('stage'), layer = id('layer'), art = id('art');
  const figure = id('figure'), shadow = figure.attachShadow({mode:'open'});
  const present = id('present'), bar = id('bar'), blackout = id('blackout');
  const overview = id('overview'), shortcuts = id('shortcuts'), thumbs = id('thumbs');
  const count = slideInfo.length;
  const atHash = () => {
    const m = /^#(?:slide-)?([1-9]\d*)$/.exec(location.hash);
    return m && Number(m[1]) <= count ? Number(m[1]) : 1;
  };
  const focusSlide = () => space.focus({preventScroll:true});
  let current = 0, target = atHash(), arriveComplete = false;
  let animation = null, resolution = 0, requested = 0, presenting = false;
  let noticeTimer, controlsTimer, cursorTimer;
  const cache = new Map();

  function tell(message) {
    clearTimeout(noticeTimer);
    id('notice').textContent = message;
    id('notice').hidden = false;
    noticeTimer = setTimeout(() => { id('notice').hidden = true; }, 3500);
  }

  // Start after the first frame. The worker saves compressed files on disk,
  // independently of the small set of decoded slides kept in memory here.
  function setupOffline() {
    if (location.protocol === 'file:') return;
    const status = id('offline'), label = id('offlineLabel'), retry = id('retryOffline');
    const remove = id('removeDownload'), preference = 'koornwinder:disable-download';
    const workerURL = new URL('sw.js', location.href).href;
    const workers = navigator.serviceWorker;
    let timer, disabled = false, removing = false;
    try { disabled = localStorage.getItem(preference) === 'yes'; } catch {}
    function optOut(value) {
      disabled = value;
      try {
        if (value) localStorage.setItem(preference, 'yes');
        else localStorage.removeItem(preference);
      } catch { /* Private browsing may allow only a per-tab choice. */ }
    }
    function show(state, text, hint) {
      clearTimeout(timer);
      status.hidden = false;
      status.dataset.state = state;
      status.title = hint;
      status.setAttribute('aria-busy', String(state === 'saving' || state === 'removing'));
      label.textContent = text;
      retry.hidden = state !== 'error' && state !== 'removed';
      retry.textContent = state === 'removed' ? 'Save offline' : 'Retry offline save';
      remove.hidden = !['ready', 'saving', 'error', 'remove-error'].includes(state);
      if (state === 'saving') timer = setTimeout(failed, 45000);
    }
    function failed() {
      if (!disabled) show('error', '', 'Could not save the full talk. Check your connection and available storage.');
    }
    function onlineOnly() {
      show('removed', 'Online only', 'Automatic downloads are off in this browser.');
    }
    if (!workers || !window.isSecureContext) {
      show('unsupported', 'Online only', 'This browser cannot save the talk for offline use.');
      return;
    }
    function save() {
      if (removing) return;
      if (disabled) { onlineOnly(); return; }
      show('saving', 'Saving offline…', 'Saving all slides, previews and animations in this browser.');
      try {
        if (workers.controller?.scriptURL === workerURL) {
          workers.controller.postMessage({type:'save-talk', width:resolution, enabled:true});
        } else {
          // The first activation claims this already-open page and fires controllerchange.
          workers.register(workerURL, {updateViaCache:'none'}).catch(failed);
        }
      } catch { failed(); }
    }
    workers.addEventListener('message', event => {
      if (disabled || event.source !== workers.controller || event.data?.type !== 'talk-offline') return;
      const {state, percent} = event.data;
      if (state === 'ready') {
        show('ready', 'Ready offline', 'All slides and animations are saved in this browser.');
      } else if (state === 'saving') {
        show('saving', 'Saving ' + percent + '%', 'Saving all slide sizes for offline use.');
      } else if (state === 'error') failed();
    });
    // Let the worker stop in-flight downloads before deleting the files. An
    // older or unresponsive worker must not prevent removal of its saved copy.
    function stopSaving() {
      if (workers.controller?.scriptURL !== workerURL) return;
      return new Promise(resolve => {
        const channel = new MessageChannel();
        function done() { clearTimeout(timeout); channel.port1.close(); resolve(); }
        const timeout = setTimeout(done, 1500);
        channel.port1.onmessage = done;
        try { workers.controller.postMessage({type:'cancel-save'}, [channel.port2]); }
        catch { done(); }
      });
    }
    remove.addEventListener('click', async () => {
      focusSlide();
      removing = true;
      optOut(true);
      show('removing', 'Removing…', 'Removing the saved talk from this browser.');
      try {
        await stopSaving();
        for (const name of await caches.keys()) {
          if (name.startsWith('koornwinder-talk-')) await caches.delete(name);
        }
        onlineOnly();
        tell('Download removed. You can save the talk again when online.');
      } catch {
        show('remove-error', 'Could not remove', 'Try removing the download again.');
      } finally { removing = false; }
    });
    window.addEventListener('storage', event => {
      if (event.key !== preference) return;
      disabled = event.newValue === 'yes';
      save();
    });
    workers.addEventListener('controllerchange', save);
    retry.addEventListener('click', () => { focusSlide(); optOut(false); save(); });
    window.addEventListener('online', () => { if (!disabled && status.dataset.state !== 'ready') save(); });
    window.addEventListener('pageshow', e => { if (e.persisted) save(); });
    // Explicitly check even if this tab is already controlled. New workers
    // claim the page without closing or reloading a presentation in progress.
    if (workers.controller?.scriptURL === workerURL && navigator.onLine) {
      workers.getRegistration().then(reg => reg?.update()).catch(() => {});
    }
    save();
  }

  // The source images contain the original headings. Render the revised titles
  // at the same scale on the slide and its thumbnail, using the accessible label.
  function addFormulaTitle(container, title) {
    if (!/^Formula \d+:/.test(title)) return;
    const heading = id('formulaTitle').content.cloneNode(true);
    heading.querySelector('text').textContent = title;
    container.append(heading);
  }

  // Loading happens in the background. The old frame stays in place until the next
  // one is decoded. Only the current slide and its neighbors are kept in memory.
  function prepare(n, width) {
    const key = n + '-' + width;
    if (cache.has(key)) return cache.get(key);
    const img = new Image(width, width * 9 / 16);
    img.decoding = 'async';
    img.draggable = false;
    img.alt = slideInfo[n-1].join(' ').trim();
    img.dataset.slide = n;
    img.src = slideSource(n,width);
    const promise = img.decode().then(() => img);
    promise.catch(() => cache.delete(key));
    cache.set(key, promise);
    return promise;
  }
  function warm(n) {
    for (const key of cache.keys()) {
      const [i, w] = key.split('-').map(Number);
      if (Math.abs(n-i) > 1 || w !== resolution) cache.delete(key);
    }
    if (n < count) prepare(n+1,resolution);
    if (n > 1) prepare(n-1,resolution);
  }

  function mountFigure(n, completed) {
    animation?.dispose();
    animation = null;
    shadow.replaceChildren();
    const scene = animations[n];
    figure.hidden = !scene;
    if (!scene) return;
    const [x,y,w,h] = scene.box;
    Object.assign(figure.style, { left:x+'px', top:y+'px', width:w+'px', height:h+'px' });
    shadow.innerHTML = scene.markup;
    animation = scene.mount(shadow);
    if (completed) animation.finish();
  }
  function mark(n) {
    current = n;
    const description = 'Slide ' + n + ' of ' + count + '. ' + slideInfo[n-1][0];
    stage.setAttribute('aria-label',description);
    stage.dataset.slide = n;
    id('announce').textContent = description;
    id('paper').hidden = n !== 1;
    id('num').textContent = n;
    id('restart').hidden = !animation;
    id('previous').disabled = n === 1;
    id('nextStep').disabled = n === count;
    if (n !== atHash() || location.hash) {
      try { history.replaceState(null, '', '#'+n); } catch { /* A sandboxed preview may have no History API. */ }
    }
  }
  async function display() {
    const ticket = ++requested, n = target;
    let bitmap;
    try {
      bitmap = await prepare(n,resolution);
    } catch {
      if (ticket !== requested) return;
      try { bitmap = await prepare(n,1280); }
      catch {
        if (ticket === requested) tell('Slide ' + n + ' could not load. Check the slide files and try again.');
        return;
      }
    }
    if (ticket !== requested) return;
    const firstFrame = current === 0;
    art.replaceChildren(bitmap);
    addFormulaTitle(art, slideInfo[n-1][0]);
    if (current !== n) {
      mountFigure(n,arriveComplete);
      mark(n);
    }
    warm(n);
    if (firstFrame) requestAnimationFrame(setupOffline);
  }

  // Freeze the 16:9 slide. The original coordinate plane and the rendered art
  // receive exactly the same uniform scale, including on a letterboxed display.
  function fit() {
    const w = space.clientWidth, h = space.clientHeight;
    if (w === 0 || h === 0) return;
    const scale = Math.min(w/1280,h/720);
    const px = window.devicePixelRatio || 1;
    const snap = v => Math.round(v * px) / px;
    Object.assign(stage.style, {
      width:1280*scale+'px', height:720*scale+'px',
      left:snap((w-1280*scale)/2)+'px', top:snap((h-720*scale)/2)+'px'
    });
    layer.style.transform = 'scale(' + scale + ')';
    const width = [1280,1920,2560,3840].find(v => v >= 1280*scale*px - .01) || 3840;
    if (resolution !== width) { resolution = width; display(); }
  }
  function go(n, finished = false) {
    if (n < 1 || n > count) return;
    if (n === current && n === target) return;
    target = n;
    arriveComplete = finished;
    display();
  }
  function step(d, skip = false) {
    if (presenting) controls(false);
    if (current === target && animation && !skip) {
      if (d > 0 ? animation.next() : animation.back()) return;
    }
    go(target+d, d < 0 && !skip);
  }
  function reset() { animation?.reset(); }

  // The toolbar has no layout footprint in presentation mode.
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
    if (!thumbs.children.length) {
      slideInfo.forEach(([title],i) => {
        const tile = document.createElement('button'), thumb = new Image(384,216);
        const caption = document.createElement('span'), number = document.createElement('b');
        thumb.src = slideSource(i+1,'preview');
        thumb.alt = '';
        thumb.draggable = false;
        thumb.style.height = 'auto';
        number.textContent = String(i+1).padStart(2,'0');
        caption.append(number,title);
        tile.append(thumb,caption);
        addFormulaTitle(tile, title);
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

  // A click advances one build. The real buttons and paper link keep their own actions.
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
    if (isControl(e)) {
      if (e.detail && e.target===figure) focusSlide();
      return;
    }
    if (performance.now()-lastSwipe<350 || e.button!==0) return;
    if (presenting && (e.clientY>innerHeight-19 || root.classList.contains('controls'))) {
      controls(!root.classList.contains('controls'));
      return;
    }
    focusSlide();
    step(e.shiftKey?-1:1);
  });
  window.addEventListener('hashchange',()=>go(atHash()));
  window.addEventListener('resize',fit);
  window.addEventListener('pageshow',fit);
  if (window.ResizeObserver) new ResizeObserver(fit).observe(space);
  figure.hidden = true;
  fit();
})();
