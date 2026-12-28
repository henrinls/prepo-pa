/* undo.js — boutons « Annuler la dernière action » ↶ et « Rétablir » ↷ (flèches comme dans Office), communs à Setup PSV, prepo-PA, vecteur-largage et trace-isv.
   26 nov. 2026, demande d'Henri. Principe : à chaque enregistrement (persist), l'appli donne une photo de son état (zone ouverte + réglages) ;
   si elle a changé, la photo d'avant est empilée. Le bouton remet la dernière photo empilée.
   - La vue de la carte (centre, zoom, rotation) n'est pas une action : jamais annulée.
   - Les valeurs que l'appli recalcule toute seule (altitudes, mémoires de calcul…) ne comptent pas pour décider s'il y a eu une action
     (liste IGNORE + cfg.ignore), mais elles sont gardées dans la photo.
   - Une action = un geste (27/12/2026, règle d'Henri : ↶ annule toujours la toute dernière petite action). Un appui = un geste ; tout ce qu'on
     tape dans un champ = un seul geste ; ce que l'appli enregistre d'elle-même ensuite (altitude, prévision…) se fond dans le geste d'avant.
     Sans aucun geste depuis l'ouverture (essais) : changements à moins de 400 ms = une seule action.
   - cfg.mode() : travail en cours qui n'est pas dans la zone (pose ouverte, tracé point par point, mesure). Ouvrir une pose, toucher un point, le
     déplacer sont des actions comme les autres, dans le même ordre ; restore(état, mode) les remet. Une pose ouverte puis fermée sans rien
     poser ne laisse pas de trace. L'appli appelle later() quand ce travail change ; cfg.hold() : une question est affichée, on attend la réponse.
   - step(défaire, refaire) : effet hors de l'état de la zone (fichier retiré, lieu fermé renommé, historique…), rejoué dans l'ordre par ↶ et ↷.
     rekey() : la zone vient de recevoir son identifiant et son nom (premier enregistrement) : pas une action, celles d'avant restent.
     auto(fn) : enregistrement fait par l'appli toute seule, plus tard (prévision reçue) : fondu dans la dernière action.
   - cfg.norm(clé, valeur) : valeur à comparer (ex. un affichage allumé d'office compte comme éteint). mark() : le prochain enregistrement
     est une action même si rien ne diffère à la comparaison.
   - Rétablir (↷, grisé tant que rien n'a été annulé) refait l'action annulée ; une nouvelle action vide les actions à rétablir.
   - Changer de zone vide la pile (on n'annule pas d'une zone à l'autre). 50 actions au plus.
   - Travail en plusieurs gestes (calage d'une photo, fonds.js) : scope({ undo, redo, size, redoSize }) lui confie ↶ et ↷ le temps qu'il dure ; scope(null)
     les rend à l'appli ; release(o) ne les rend que si o les a encore (lpmove.js, windpick.js).
   - Raccourcis clavier Cmd+Z / Ctrl+Z (annuler), Cmd+Maj+Z / Ctrl+Y (rétablir), sur ordinateur, hors champ de saisie. */
const Undo = (() => {
  const IGNORE = ['center', 'zoom', 'bearing', 'updated', 'elevAuto'], MAX = 50, GROUP = 400, AFTER = 300;
  let cfg = null, stack = [], redoStack = [], lastFull = null, lastCmp = null, lastMode = 'null', lastKey = null, tRec = 0, tUndo = 0, busy = false, sc = null, scs = [], quiet = false;
  let gest = 0, gRec = 0, nGest = 0, nField = 0, field = null, force = false, timer = 0, jr = [], nStep = 0, popped = null, gPop = 0; const fx = new Map();
  /* Gestes : lus en phase de capture, donc avant l'appli. Un champ de saisie garde le même geste tant qu'il a la main. */
  const typed = t => !!t && (t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file)$/.test(t.type)));
  const newGest = () => { gest = ++nGest; }, inField = t => { if (field !== t) { field = t; nField++; } gest = 'f' + nField; };
  if (typeof window !== 'undefined') {
    let pd = false; window.addEventListener('pointerdown', () => { pd = true; newGest(); }, true); window.addEventListener('drop', newGest, true); window.addEventListener('paste', e => { if (!typed(e.target)) newGest(); }, true);
    window.addEventListener('keydown', e => { if (typed(e.target)) inField(e.target); else if (!e.repeat) newGest(); }, true);
    window.addEventListener('input', e => { if (typed(e.target)) inField(e.target); }, true);
    window.addEventListener('change', e => { if (typed(e.target)) inField(e.target); else if (gest === gRec) newGest(); }, true);
    window.addEventListener('focusin', e => { if (typed(e.target) && field === e.target) field = null; }, true);
    window.addEventListener('click', () => { if (!pd || typeof gest === 'string') newGest(); pd = true; setTimeout(() => { pd = false; }, 0); }, true); /* clic sans appui avant lui (VoiceOver, clavier), ou champ quitté en touchant un bouton : la saisie, puis le bouton */
  }
  const modeStr = () => { if (!cfg.mode) return 'null'; if (cfg.hold && cfg.hold()) return lastMode; return JSON.stringify(cfg.mode() || null); };
  const pack = (o, m) => '{"o":' + JSON.stringify(o) + ',"m":' + m + ',"j":' + JSON.stringify(jr) + '}';
  const jrOf = s => { const i = s.lastIndexOf(',"j":'); return s.slice(i + 5, -1); };
  /* valeurs par défaut posées par fonds.js après l'ouverture (photos vides, fond satellite) : pareil qu'absentes, sinon ↶ s'allumait sans action (28/12/2026) */
  const isDef = (k, v) => v === null || (Array.isArray(v) && !v.length) || (k === 'bg' && !!v && v.a === 'esri' && !v.b);
  function cmpStr(obj) { const ig = new Set(IGNORE.concat(cfg.ignore || [])); return JSON.stringify(obj, (k, v) => (ig.has(k) || isDef(k, v) ? undefined : cfg.norm ? cfg.norm(k, v) : v)); }
  function sync() {
    const b = document.getElementById('btnUndo'), r = document.getElementById('btnRedo');
    const n = sc ? sc.size() : stack.length, m = sc ? sc.redoSize() : redoStack.length;
    if (b) { b.disabled = !n; b.title = n ? `Annuler la dernière action (${n})` : 'Rien à annuler'; }
    if (r) { r.disabled = !m; r.title = m ? `Rétablir l'action annulée (${m})` : 'Rien à rétablir'; }
  }
  function record() {
    if (!cfg || busy) return;
    let st, m; try { st = cfg.state(); m = modeStr(); } catch (e) { return; } if (!st) return;
    const full = pack(st.obj, m), cmp = cmpStr(st.obj), now = Date.now();
    if (st.key !== lastKey) { popped = null; stack = []; redoStack = []; jr = []; fx.clear(); lastKey = st.key; lastFull = pack(st.obj, m); lastCmp = cmp; lastMode = m; tRec = now; gRec = gest; force = false; sync(); return; }
    const sameJr = jrOf(full) === jrOf(lastFull);
    if (cmp === lastCmp && m === lastMode && sameJr && !force) { lastFull = full; return; } /* seulement des valeurs recalculées : on garde la photo à jour, sans action */
    const merge = quiet || !force && (gest ? gest === gRec : (now - tRec < GROUP && stack.length) || now - tUndo < AFTER);
    if (!merge) {
      const top = stack[stack.length - 1]; let back = false;
      if (top && cmp === lastCmp && m !== lastMode && sameJr && !force && jrOf(top) === jrOf(full)) { const t = JSON.parse(top); back = JSON.stringify(t.m) === m && cmpStr(t.o) === cmp; } /* ouvert puis refermé sans rien faire */
      popped = null; if (back) { popped = stack.pop(); gPop = gest; } else { stack.push(lastFull); if (stack.length > MAX) stack.shift(); }
      redoStack = []; /* nouvelle action : plus rien à rétablir */
    } else if (popped && !quiet && gPop === gest) { stack.push(popped); popped = null; } /* le même geste ferme la pose, puis pose le point : l'action compte (28/12/2026) */
    lastFull = full; lastCmp = cmp; lastMode = m; tRec = now; gRec = gest; force = false; sync();
  }
  /* le travail en cours a changé (pose, tracé, mesure) : photo juste après, quand l'appli a fini ce geste */
  function later() { if (!cfg || busy || timer) return; timer = setTimeout(() => { timer = 0; if (!(cfg.hold && cfg.hold())) record(); }, 0); }
  function mark() { force = true; }
  function step(un, re) { if (!cfg || busy) return; jr = jr.concat(++nStep); fx.set(nStep, { un, re }); record(); }
  function rekey() { if (!cfg || busy) return; try { const st = cfg.state(); lastKey = st.key; lastFull = pack(st.obj, lastMode); lastCmp = cmpStr(st.obj); } catch (e) {} }
  function auto(fn) { quiet = true; try { return fn(); } finally { quiet = false; } }
  const leaveField = () => { const a = document.activeElement; if (typed(a)) a.blur(); };
  /* avant ↶ ou ↷ : la saisie en cours est validée, le travail en cours est photographié */
  function flush() {
    if (!cfg) return; let m; try { m = modeStr(); } catch (e) { return; } if (m !== lastMode) { newGest(); record(); }
  }
  function apply(s, msg) {
    busy = true; popped = null; clearTimeout(timer); timer = 0; force = false;
    try { const t = JSON.parse(s), J = t.j || [], run = (id, k) => { try { fx.get(id)[k](); } catch (e) { console.error(e); } }; let c = 0; while (c < jr.length && c < J.length && jr[c] === J[c]) c++;
      for (let i = jr.length - 1; i >= c; i--) run(jr[i], 'un'); for (let i = c; i < J.length; i++) run(J[i], 're'); jr = J;
      cfg.restore(t.o, t.m); } catch (e) { console.error(e); }
    busy = false; tUndo = Date.now(); gRec = gest;
    try { const st = cfg.state(); lastKey = st.key; lastMode = modeStr(); lastFull = pack(st.obj, lastMode); lastCmp = cmpStr(st.obj); } catch (e) {}
    sync(); if (cfg.toast) cfg.toast(msg);
  }
  function scope(o) { if (!o) scs = []; else if (!scs.includes(o)) scs.push(o); sc = scs[scs.length - 1] || null; sync(); }
  function release(o) { if (!scs.includes(o)) return; scs = scs.filter(x => x !== o); sc = scs[scs.length - 1] || null; sync(); } /* « Déplacer » pendant un calage : le calage reprend la main */
  function undo() {
    leaveField(); if (sc) return sc.undo();
    if (!cfg) return; flush();
    if (!stack.length) { if (cfg.toast) cfg.toast('Rien à annuler'); return; }
    redoStack.push(lastFull); apply(stack.pop(), 'Dernière action annulée');
  }
  function redo() {
    leaveField(); if (sc) return sc.redo();
    if (!cfg) return; flush();
    if (!redoStack.length) { if (cfg.toast) cfg.toast('Rien à rétablir'); return; }
    stack.push(lastFull); apply(redoStack.pop(), 'Action rétablie');
  }
  function init(c) {
    cfg = c; const b = document.getElementById('btnUndo'), r = document.getElementById('btnRedo');
    if (b) b.addEventListener('click', e => { e.stopPropagation(); undo(); }); if (r) r.addEventListener('click', e => { e.stopPropagation(); redo(); });
    document.addEventListener('keydown', e => {
      const k = (e.key || '').toLowerCase(); if (!(e.metaKey || e.ctrlKey) || e.altKey || (k !== 'z' && k !== 'y')) return;
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo();
    });
    record();
  }
  const ICON = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_REDO = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style="transform:scaleX(-1)"><path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return { init, record, later, mark, step, auto, rekey, undo, redo, scope, release, sync, ICON, ICON_REDO, size: () => stack.length, redoSize: () => redoStack.length };
})();
