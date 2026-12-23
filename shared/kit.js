/* =====================================================================
   Ўйинлар маркази — умумий ёрдамчи модул
   Telegram WebApp, рекордлар (CloudStorage), титраш, овоз, свайп, панел.
   Ҳар бир ўйин саҳифасида telegram-web-app.js дан кейин уланади.
   ===================================================================== */
(function () {
  'use strict';

  // Эски телефонлардаги браузерлар учун: canvas roundRect
  if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.min(typeof r === 'number' ? r : (r && r[0]) || 0, Math.abs(w) / 2, Math.abs(h) / 2);
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this;
    };
  }

  const TG = (window.Telegram && window.Telegram.WebApp) || null;
  const inTG = !!(TG && TG.initData);                 // Telegram ичида очилганми
  const v = x => { try { return inTG && TG.isVersionAtLeast(x); } catch (e) { return false; } };
  const unsafe = (inTG && TG.initDataUnsafe) || {};
  const user = unsafe.user || null;
  const startParam = unsafe.start_param || '';
  const HOME = '../../index.html';

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, val) { try { localStorage.setItem(k, String(val)); } catch (e) {} }

  // ---------- Сақлаш: Telegram CloudStorage (барча қурилмаларда), бўлмаса localStorage ----------
  const cloud = () => v('6.9') && TG.CloudStorage;
  const store = {
    get(key) {
      return new Promise(res => {
        let done = false;
        const finish = val => { if (!done) { done = true; res(val); } };
        if (cloud()) {
          try {
            TG.CloudStorage.getItem(key, (err, val) => finish(err || val == null || val === '' ? lsGet(key) : val));
            setTimeout(() => finish(lsGet(key)), 1500);
            return;
          } catch (e) {}
        }
        finish(lsGet(key));
      });
    },
    set(key, val) {
      lsSet(key, val);
      if (cloud()) { try { TG.CloudStorage.setItem(key, String(val)); } catch (e) {} }
    }
  };

  // ---------- Рекордлар ----------
  const bestCache = {};
  async function getBest(id) {
    if (id in bestCache) return bestCache[id];
    const k = 'best_' + id;
    const n = Math.max(parseInt(await store.get(k), 10) || 0, parseInt(lsGet(k), 10) || 0);
    bestCache[id] = Math.max(bestCache[id] || 0, n);
    return bestCache[id];
  }
  async function submitBest(id, score) {
    const cur = await getBest(id);
    if (score > cur) { bestCache[id] = score; store.set('best_' + id, score); return { best: score, isNew: true }; }
    return { best: cur, isNew: false };
  }

  // ---------- Титраш ----------
  function haptic(type) {
    if (!v('6.1')) return;
    try {
      const h = TG.HapticFeedback;
      if (type === 'success' || type === 'error' || type === 'warning') h.notificationOccurred(type);
      else if (type === 'select') h.selectionChanged();
      else h.impactOccurred(type || 'light');
    } catch (e) {}
  }

  // ---------- Овоз (WebAudio синтез) ----------
  let actx = null, muted = lsGet('kit_muted') === '1';
  const audio = {
    unlock() {
      try {
        if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) actx = new AC(); }
        if (actx && actx.state === 'suspended') actx.resume();
      } catch (e) {}
    },
    tone(f, d, type, vol, f2, delay) {
      if (!actx || muted) return;
      try {
        const t = actx.currentTime + (delay || 0);
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type || 'square';
        o.frequency.setValueAtTime(f, t);
        if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
        g.gain.setValueAtTime(vol || 0.05, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(actx.destination);
        o.start(t); o.stop(t + d + 0.03);
      } catch (e) {}
    },
    seq(notes, gap, type, vol, d) { notes.forEach((f, i) => audio.tone(f, d || 0.1, type, vol, 0, i * gap)); },
    get muted() { return muted; },
    toggle() { muted = !muted; lsSet('kit_muted', muted ? '1' : '0'); return muted; }
  };
  function soundButton(btn) {
    const sync = () => { btn.textContent = muted ? '🔇' : '🔊'; };
    sync();
    btn.addEventListener('click', () => { audio.toggle(); audio.unlock(); sync(); });
  }

  // ---------- Статистика: ўйин очилганини ботга (Cloudflare Worker) хабар қилиш ----------
  // Worker манзили ўзгарса, шу ерни янгиланг. Бўш қолдирсангиз, статистика юборилмайди.
  const TRACK_URL = 'https://games-bot.nurbek779.workers.dev/track';
  function track(kind, game) {
    if (!inTG || !TRACK_URL || !TG.initData) return;
    try {
      const body = JSON.stringify({ initData: TG.initData, kind: kind, game: game || null });
      if (navigator.sendBeacon && navigator.sendBeacon(TRACK_URL, body)) return;
      fetch(TRACK_URL, { method: 'POST', body: body, mode: 'no-cors', keepalive: true }).catch(() => {});
    } catch (e) {}
  }

  // ---------- Telegram'ни созлаш ----------
  // opts: header, bg, bottomBar — ранглар; back — орқага қайтиш манзили;
  //       onPause — ўйин фонга кетганда; onResize — ўлчам ўзгарганда
  //       game — ўйин id'си (статистика учун), hub — рўйхат саҳифаси бўлса true
  function init(o) {
    o = o || {};
    const root = document.documentElement;
    if (inTG) {
      try { TG.ready(); } catch (e) {}
      try { TG.expand(); } catch (e) {}
      if (v('7.7')) { try { TG.disableVerticalSwipes(); } catch (e) {} }   // пастга суриш ойнани ёпмасин
      if (o.header && v(o.header[0] === '#' ? '6.9' : '6.1')) { try { TG.setHeaderColor(o.header); } catch (e) {} }
      if (o.bg && v('6.1')) { try { TG.setBackgroundColor(o.bg); } catch (e) {} }
      if (o.bottomBar && v('7.10')) { try { TG.setBottomBarColor(o.bottomBar); } catch (e) {} }
      if (v('6.1')) {
        try {
          if (o.back) {
            root.setAttribute('data-tg', '');           // саҳифадаги "‹" тугмасини яширади
            TG.BackButton.onClick(() => { haptic('light'); location.href = o.back; });
            TG.BackButton.show();
          } else TG.BackButton.hide();
        } catch (e) {}
      }
      if (o.onResize) { try { TG.onEvent('viewportChanged', o.onResize); } catch (e) {} }
      if (v('8.0')) {
        try {
          if (o.onPause) TG.onEvent('deactivated', o.onPause);
          if (o.onResize) { TG.onEvent('safeAreaChanged', o.onResize); TG.onEvent('contentSafeAreaChanged', o.onResize); }
        } catch (e) {}
      }
    }
    if (o.game) track('play', o.game); else if (o.hub) track('open');
    if (o.onPause) document.addEventListener('visibilitychange', () => { if (document.hidden) o.onPause(); });
    if (o.onResize) addEventListener('resize', o.onResize);
    addEventListener('contextmenu', e => e.preventDefault());
  }

  // ---------- Свайп (бармоқ билан суриш) ----------
  function swipe(el, cb, opts) {
    opts = opts || {};
    const th = opts.threshold || 22;
    let sx = 0, sy = 0, active = false, fired = false, pid = null;
    el.addEventListener('pointerdown', e => {
      if (e.target.closest && e.target.closest('button,a,.overlay')) return;
      active = true; fired = false; pid = e.pointerId; sx = e.clientX; sy = e.clientY;
    });
    el.addEventListener('pointermove', e => {
      if (!active || e.pointerId !== pid) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < th) return;
      if (fired && !opts.continuous) return;
      cb(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      fired = true; sx = e.clientX; sy = e.clientY;
    });
    const end = e => { if (e.pointerId === pid) active = false; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // ---------- Панел (меню, пауза, натижа) ----------
  let ov = null;
  function panel(o) {
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'overlay';
      ov.innerHTML = '<div class="card"><div class="art"></div><h1></h1><div class="body"></div><div class="stats"></div>' +
        '<button class="btn-main pa"></button><button class="btn-main btn-sec pb"></button>' +
        '<a class="btn-link" href="' + HOME + '">← Все игры</a></div>';
      document.body.appendChild(ov);
    }
    if (!o) { ov.classList.remove('show'); return; }
    const q = s => ov.querySelector(s);
    const art = q('.art'); art.innerHTML = ''; if (o.art) art.appendChild(o.art);
    q('h1').textContent = o.title || '';
    const body = q('.body'); body.innerHTML = '';
    if (o.text) { const p = document.createElement('p'); p.textContent = o.text; body.appendChild(p); }
    if (o.html) { const p = document.createElement('p'); p.className = 'help'; p.innerHTML = o.html; body.appendChild(p); }
    const st = q('.stats'); st.innerHTML = '';
    (o.stats || []).forEach(line => { const d = document.createElement('div'); d.textContent = line; st.appendChild(d); });
    const setBtn = (b, cfg) => {
      if (!cfg) { b.classList.add('hidden'); return; }
      b.classList.remove('hidden'); b.textContent = cfg.label;
      b.onclick = () => { audio.unlock(); haptic('light'); cfg.onClick(); };
    };
    setBtn(q('.pa'), o.primary);
    setBtn(q('.pb'), o.secondary);
    q('.btn-link').classList.toggle('hidden', o.home === false);
    ov.classList.add('show');
  }
  const panelOpen = () => !!(ov && ov.classList.contains('show'));
  function pressPrimary() { if (panelOpen()) { const b = ov.querySelector('.pa'); if (!b.classList.contains('hidden')) b.click(); } }

  const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
  const isDesktop = matchMedia('(hover:hover) and (pointer:fine)').matches;

  window.Kit = {
    TG, inTG, v, user, startParam, HOME, isDesktop,
    lsGet, lsSet, store, getBest, submitBest, haptic, audio, soundButton,
    init, track, swipe, panel, panelOpen, pressPrimary, fmt
  };
})();
