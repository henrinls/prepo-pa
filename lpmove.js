/* lpmove.js — commun aux applis carte (Setup PSV, prepo-PA, vecteur-largage, trace-isv), fichier identique dans les 4.
   21 nov. 2026 (Henri) : pour déplacer quelque chose, appui long puis glisser (comme avant), OU appui long puis relâcher sans
   bouger → petit menu « Déplacer » (et d'autres choix selon l'objet) ; « Déplacer » → on peut naviguer sur la carte, puis on
   touche l'endroit voulu. Le geste est rejoué comme un glissement du point appuyé jusqu'au point touché (onStart, onMove(appui),
   onMove(touché), onEnd), donc chaque objet se comporte exactement comme s'il avait été glissé à la main.
   Utilisé par longPressDrag (app.js) : marker._lpMenu(press) peut fournir ses propres choix. */
const LPMove = (() => {
  let pending = null, menu = null, bar = null;
  const css = document.createElement('style');
  css.textContent = `#lpMenu{position:fixed;z-index:3000;background:rgba(22,22,22,.97);border:1px solid #666;border-radius:12px;padding:6px;display:flex;flex-direction:column;gap:6px;min-width:150px;box-shadow:0 4px 16px rgba(0,0,0,.6)}
#lpMenu button{background:#2c2c2c;color:#fff;border:1px solid #555;border-radius:9px;padding:10px 14px;font-size:15px;font-weight:600;text-align:left}
#lpMenu button.lpc{color:#aaa;font-weight:500}
#lpBar{position:fixed;z-index:3000;left:50%;transform:translateX(-50%);top:calc(86px + env(safe-area-inset-top));background:#ffd400;color:#111;font-weight:600;padding:8px 12px;border-radius:10px;max-width:92vw;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.5)}
#lpBar{padding-right:34px}body.lpPick #banner,body.lpPick #bannerInfo{display:none!important}#lpBar button{position:absolute;top:4px;right:5px;margin:0;width:24px;height:24px;padding:0;border:none;background:transparent;color:#111;font-size:17px;font-weight:700;line-height:24px;border-radius:50%}`; /* 22 nov. 2026 (Henri) : croix en haut à droite au lieu du gros « ✕ Annuler » */
  document.head.appendChild(css);
  /* 28/12/2026 (Henri) : haut des boutons du haut (--haut de style.css) ; aucun menu au-dessus, l'iPhone y floute l'écran */
  function hautMin() { let d = hautMin.el; if (!d) { d = hautMin.el = document.createElement('div'); d.style.cssText = 'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:var(--haut,30px)'; document.body.append(d); } return parseFloat(getComputedStyle(d).paddingTop) || 0; }
  window.hautMin = hautMin;
  function close() { if (menu) { menu.remove(); menu = null; document.removeEventListener('pointerdown', outside, true); } }
  function outside(e) { if (menu && !menu.contains(e.target)) close(); }
  function open(x, y, items) {
    close(); if (!items || !items.length) return;
    menu = document.createElement('div'); menu.id = 'lpMenu'; const t0 = Date.now();
    items.concat([{ label: 'Annuler', cls: 'lpc', fn: () => {} }]).forEach(it => {
      const b = document.createElement('button'); b.textContent = it.label; if (it.cls) b.className = it.cls;
      b.addEventListener('click', e => { e.stopPropagation(); if (Date.now() - t0 < 120) return; /* clic du doigt qui se lève, pas un choix */ close(); it.fn(); }); menu.appendChild(b);
    });
    document.body.appendChild(menu); const T = hautMin(); Object.assign(menu.style, { maxHeight: `${innerHeight - T - 8}px`, overflowY: 'auto', boxSizing: 'border-box' }); /* téléphone couché : un long menu défile */
    const w = menu.offsetWidth, h = menu.offsetHeight, W = innerWidth, H = innerHeight;
    /* 28/12/2026 : jamais sous le doigt (près du haut de l'écran, le lever du doigt touchait aussitôt un bouton du menu) : au-dessus, sinon dessous, sinon à côté */
    let l = Math.max(8, Math.min(W - w - 8, x - w / 2)), t = y - h - 24;
    if (t < T) { const u = Math.max(T, y + 24); if (u + h <= H - 8) t = u; else { t = Math.max(T, Math.min(H - h - 8, y - h / 2)); l = x + 30 + w <= W - 8 ? x + 30 : Math.max(8, x - 30 - w); } }
    menu.style.left = l + 'px'; menu.style.top = Math.min(t, Math.max(T, H - h - 8)) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  }
  /* 27/12/2026 : ↶ pendant l'attente arrête l'attente, et rien d'autre (undo.js) */
  const wait = { undo: () => cancel(), redo: () => {}, size: () => 1, redoSize: () => 0 };
  function cancel() { pending = null; if (typeof Undo !== 'undefined') Undo.release(wait); document.body.classList.remove('lpPick'); if (bar) { bar.remove(); bar = null; } }
  function pick(text, fn) {
    cancel(); pending = fn; if (typeof Undo !== 'undefined') Undo.scope(wait);
    bar = document.createElement('div'); bar.id = 'lpBar'; bar.innerHTML = `<span></span><button title="Annuler">✕</button>`;
    bar.querySelector('span').textContent = text || 'Touche la carte à l\'endroit voulu';
    bar.querySelector('button').addEventListener('click', e => { e.stopPropagation(); cancel(); });
    document.body.appendChild(bar); document.body.classList.add('lpPick'); /* un seul bandeau jaune en haut : la consigne habituelle est masquée le temps du choix */
  }
  /* Le toucher qui choisit l'endroit est pris avant la carte (phase de capture) : il ne pose rien d'autre. Un glissement de
     carte (navigation) n'est pas un choix. */
  document.addEventListener('click', e => {
    if (!pending || typeof map === 'undefined') return;
    const c = map.getContainer(); if (!c.contains(e.target) || (e.target.closest && e.target.closest('.leaflet-control'))) return;
    if (map.dragging && map.dragging.moved && map.dragging.moved()) return;
    e.stopPropagation(); e.preventDefault();
    const r = c.getBoundingClientRect(), ll = map.containerPointToLatLng([e.clientX - r.left, e.clientY - r.top]), f = pending;
    cancel(); f({ lat: ll.lat, lng: ll.lng });
  }, true);
  /* Menu par défaut d'un objet déplaçable : « Déplacer » */
  function defaultItems(marker, press, onMove, onEnd, onStart) {
    return [{ label: '✥ Déplacer', fn: () => pick(null, ll => replay(marker, press, ll, onMove, onEnd, onStart)) }];
  }
  function replay(marker, press, ll, onMove, onEnd, onStart) {
    if (onStart) onStart();
    if (marker.setLatLng) marker.setLatLng(press); onMove({ lat: press.lat, lng: press.lng });
    if (marker.setLatLng) marker.setLatLng(ll); onMove({ lat: ll.lat, lng: ll.lng });
    onEnd();
  }
  return { open, close, pick, cancel, defaultItems, replay, get active() { return !!pending; } };
})();

/* Bandeaux jaunes du haut (#banner : consigne de placement ou d'information ; #lpBar : « Touche la carte… ») — 21 nov. 2026 (photo
   d'Henri, trace-isv) : centrés à 86 px du haut, ils couvraient le bouton de zone et le cadre des caps. Maintenant : sous les boutons
   du haut et à droite de la colonne de gauche. Positions lues sur les BOUTONS (jamais la largeur de #quick : bug Safari). */
(function () {
  const place = el => {
    if (!el || el.classList.contains('hidden') || getComputedStyle(el).display === 'none') return; /* pas offsetParent : toujours null pour un élément fixe */
    const q = [...document.querySelectorAll('#quick button')].map(b => b.getBoundingClientRect()).filter(r => r.height);
    const tops = [...document.querySelectorAll('#top button, #top #capInfo')].filter(e => !e.closest('#quick')).map(e => e.getBoundingClientRect()).filter(r => r.height);
    const top = tops.length ? Math.max(...tops.map(r => r.bottom)) + 6 : 86, left = q.length ? Math.max(...q.map(r => r.right)) + 8 : 12;
    Object.assign(el.style, { top: `${Math.round(top)}px`, left: `${Math.round(left)}px`, right: '8px', transform: 'none', maxWidth: 'none', width: 'auto' });
  };
  const all = () => ['banner', 'lpBar'].forEach(id => place(document.getElementById(id)));
  const obs = new MutationObserver(() => requestAnimationFrame(all));
  const hook = () => { const b = document.getElementById('banner'); if (b) obs.observe(b, { attributes: true, childList: true, subtree: true, characterData: true }); obs.observe(document.body, { childList: true }); all(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook();
  window.addEventListener('resize', () => setTimeout(all, 300));
  /* 08/12/2026 (capture d'Henri, trace-isv) : bandeau posé pendant que le clavier décalait l'écran (nom de la zone) → il restait collé tout en haut, sous l'heure.
     Il est maintenant recalé dès que l'écran visible bouge (clavier qui se ferme, rotation) et après la fin d'une saisie. */
  const later = () => { setTimeout(all, 60); setTimeout(all, 400); setTimeout(all, 1000); };
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', later); window.visualViewport.addEventListener('scroll', later); }
  document.addEventListener('focusout', later); window.addEventListener('orientationchange', later); document.addEventListener('visibilitychange', () => { if (!document.hidden) later(); });
})();

/* Échelle de la carte (en bas à gauche) — 28/12/2026 (vu sur l'iPhone simulé, dans Safari) : quand le texte des sources passe sur
   deux lignes (lignes électriques, OpenTopoMap), il recouvrait l'échelle. Elle remonte juste au-dessus, seulement s'ils se touchent. */
(function () {
  const start = () => {
    const c = document.getElementById('map'), at = c && c.querySelector('.leaflet-control-attribution'), sc = c && c.querySelector('.leaflet-control-scale');
    if (!at || !sc || !window.ResizeObserver) return;
    let up = 0;
    const fit = () => {
      const a = at.getBoundingClientRect(), s = sc.getBoundingClientRect(), bottom = s.bottom + up; /* bas de l'échelle à sa place normale */
      const v = a.height && s.width && a.left < s.right + 4 && bottom > a.top - 2 ? Math.ceil(bottom - a.top + 4) : 0;
      if (v !== up) { up = v; sc.style.transform = v ? `translateY(-${v}px)` : ''; }
    };
    const ro = new ResizeObserver(fit); [at, sc, c].forEach(e => ro.observe(e)); fit();
    window.addEventListener('resize', () => setTimeout(fit, 300));
  };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
