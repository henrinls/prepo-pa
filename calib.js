'use strict';
/* calib.js — étalonnage de la manœuvre sur la carte (26 nov. 2026, demande d'Henri), identique dans Setup PSV et prepo-PA.
   Déroulé : on pose un ou plusieurs points sur la carte (bandeau jaune, croix pour annuler), puis une fenêtre demande le vent
   (force en m/s, axe d'où il vient en degrés magnétiques avec −5 −1 +1 +5) et, si l'appli le veut, une hauteur.
   L'axe du vent est dessiné en pointillés orange passant par le point de référence (cible ou porte) ; une poignée à son bout
   (côté d'où vient le vent) se fait glisser pour le tourner. Valider rend la main à l'appli (onOk), qui met à jour la manœuvre.
   opts de start : { map, steps: [{ label, color }], anchor: pts => ll (reçoit les points posés), wind: { dir (vrai), spd (m/s) }, decl: () => degrés,
                     (step.skip : libellé d'un bouton « passer » — le point vaut alors null dans pts ; step.gps : bouton « 📡 Ma position »)
                     height: v => hauteur par défaut (ou null : pas de hauteur demandée), hLabel, extra: [{ id, label, unit, value }] (champs en plus), title, onOk({ pts, dir, spd, h }), onEnd() } */
(function (root) {
  const $ = id => document.getElementById(id);
  const n360 = a => ((a % 360) + 360) % 360;
  let o = null, mode = null, addIdx = null, windMsg = '', idx = 0, pts = [], mks = [], w = { dir: 0, spd: 0 }, hTouched = false, axis = [], handle = null;
  function css() {
    if ($('calCss')) return;
    const s = document.createElement('style'); s.id = 'calCss';
    s.textContent = `#calPanel{position:fixed;left:50%;bottom:calc(10px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(420px,calc(100vw - 16px));z-index:1600;background:rgba(20,20,20,.94);border:1px solid #555;border-radius:12px;padding:10px 12px;color:#fff;box-sizing:border-box}
#calPanel h4{margin:0 0 6px;font-size:15px}#calPanel .grip{display:flex;justify-content:center;padding:2px 0 8px;margin:-4px 0 0;cursor:grab;touch-action:none}#calPanel .grip i{display:block;width:44px;height:5px;border-radius:3px;background:#777}
#calPanel.mini h4,#calPanel.mini .row:not(.ax),#calPanel.mini .hint,#calPanel.mini .btns{display:none}#calPanel.mini{padding-top:6px;padding-bottom:6px}#calPanel .row{display:flex;align-items:center;gap:6px;margin:6px 0}#calPanel label{flex:0 0 auto;min-width:96px;font-size:13px;color:#ccc}
#calPanel input{width:72px;font-size:16px;padding:6px;border-radius:7px;border:1px solid #666;background:#111;color:#fff;text-align:center}#calPanel .st button{min-width:38px;height:36px;padding:0 6px}
#calPanel .btns{display:flex;gap:8px;margin-top:8px}#calPanel .btns button{flex:1;height:42px}#calPanel .hint{font-size:12px;color:#aaa;margin:2px 0 0}
#banner .calGps{display:inline-block;margin:6px 0 0 6px;background:#111;color:#ffd400;border:1px solid #111;padding:5px 12px;height:auto;font-weight:700;border-radius:9px;font-size:14px}
.calP span{display:block;width:16px;height:16px;margin:7px;border-radius:50%;border:2px solid #111;box-shadow:0 0 0 1.5px rgba(255,255,255,.8)}
.calH span{display:block;width:22px;height:22px;border-radius:50%;background:#ff8c00;border:2px solid #fff;box-shadow:0 0 0 1.5px #000}
#calChoose{position:fixed;inset:0;z-index:1700;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center}#calChoose .box{background:#1c1c1c;border:1px solid #555;border-radius:12px;padding:14px;width:min(360px,calc(100vw - 32px));color:#fff}
#calPanel .hl{display:none}
/* téléphone couché (27/12/2026) : fenêtre à droite, sous les boutons ronds ; centrée, elle sortait par le haut et couvrait ↶ ↷ et le point de référence. Le bandeau passe dedans. */
@media (orientation:landscape) and (max-height:500px){#calPanel{left:auto;right:calc(8px + env(safe-area-inset-right));transform:none;width:min(330px,44vw);max-height:calc(100vh - 92px - env(safe-area-inset-bottom));overflow-y:auto;padding-bottom:0}#calPanel .hl{display:block}
#calPanel label{min-width:0;flex:1}#calPanel .st label{display:none}#calPanel .st button{flex:1}#calPanel .btns{position:sticky;bottom:0;background:#141414;padding:6px 0 10px}body.calPan #banner{display:none!important}}
#calChoose .box p{margin:0 0 10px}#calChoose .box button{display:block;width:100%;height:44px;margin:6px 0}`;
    document.head.append(s);
  }
  /* fenêtre à choix : renvoie la valeur choisie, ou null si Annuler */
  function choose(text, options) {
    css();
    return new Promise(res => {
      const d = document.createElement('div'); d.id = 'calChoose';
      d.innerHTML = `<div class="box"><p></p></div>`; d.querySelector('p').textContent = text;
      const box = d.querySelector('.box');
      options.concat([{ label: 'Annuler', value: null }]).forEach(op => { const b = document.createElement('button'); b.textContent = op.label; if (op.value !== null) b.className = 'primary'; b.onclick = () => { d.remove(); res(op.value); }; box.append(b); });
      document.body.append(d);
    });
  }
  /* 27/12/2026 (règle d'Henri) : ↶ ↷ propres à l'étalonnage (Undo.scope) : chaque point posé ou déplacé, chaque réglage du vent, chaque champ rempli ; rien n'est
     enregistré avant « Valider ». kept : champs de la fenêtre, gardés quand elle n'est pas là. */
  let back = [], fwd = [], last = null, kept = {};
  const fieldIds = () => (o.height ? ['c_h'] : []).concat((o.extra || []).map(f => 'c_x_' + f.id));
  function snap() { fieldIds().forEach(id => { const e = $(id); if (e) kept[id] = e.value; }); return JSON.stringify({ m: mode, i: idx, a: addIdx, p: pts, w, h: hTouched, f: kept }); }
  const tell = () => { if (typeof Undo !== 'undefined') { if (mode) Undo.scope(sco); else Undo.release(sco); Undo.sync(); } };
  function rec() { if (!mode) return; const s = snap(); if (last === null) last = s; else if (s !== last) { back.push(last); fwd = []; last = s; } tell(); }
  function back1(from, to) { if (!mode || !from.length) return; to.push(last); const t = JSON.parse(last = from.pop());
    clearLayers(); idx = t.i; pts = t.p; w = t.w; hTouched = t.h; kept = t.f; addIdx = null; pts.forEach((p, i) => { if (p) addPoint(i, (o.steps && o.steps[i] && o.steps[i].color) || '#ff2020'); });
    if (t.m === 'wind' || t.a != null) { wind(true); if (t.a != null) askAdd(t.a); }
    else { const p = $('calPanel'); if (p) p.remove(); document.body.classList.remove('calPan'); o.map.off('zoomend rotate viewreset', drawAxis); mode = 'place'; const s = o.steps[idx]; banner(s.label, s.gps, s.skip); }
    tell(); }
  const sco = { undo: () => back1(back, fwd), redo: () => back1(fwd, back), size: () => back.length, redoSize: () => fwd.length };
  function askAdd(i) { const s = o.steps[i]; addIdx = i; mode = 'place'; hide(true); banner(s.addLabel || s.label, s.gps); }
  let cur = null; /* consigne en cours (v3.31.5 / 1.16.4, Henri : le bandeau jaune reste affiché, même en déplaçant un point) */
  function refresh() { if (mode && cur) banner(cur.t, cur.gps, cur.skip); }
  /* v3.31.6 / 1.16.5 (Henri) : zoomer ou déplacer la carte redessine l'appli, qui masquait le bandeau → s'il est masqué pendant
     l'étalonnage, on le remet aussitôt (observateur sur sa classe), et après chaque déplacement / zoom de la carte */
  let obs = null;
  function watch() {
    const b = $('banner'); if (!b || obs) return;
    obs = new MutationObserver(() => { if (mode && cur && b.classList.contains('hidden')) setTimeout(refresh, 0); });
    obs.observe(b, { attributes: true, attributeFilter: ['class'] });
  }
  function banner(t, gps, skip) {
    cur = { t, gps, skip };
    const b = $('banner'); if (!b) return;
    b.textContent = t; b.classList.remove('hidden');
    if (gps && navigator.geolocation) { /* v3.31.4 (Henri) : proposer la position GPS actuelle (ex. porte de l'étalonnage inverse) */
      const g = document.createElement('button'); g.className = 'calGps'; g.textContent = '📡 Ma position';
      g.onclick = e => { e.stopPropagation(); g.disabled = true; g.textContent = '📡 …';
        navigator.geolocation.getCurrentPosition(pos => { if (mode === 'place') placeAt({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
          () => { g.disabled = false; g.textContent = '📡 Ma position'; if (root.toast) try { root.toast('Position GPS indisponible'); } catch (er) {} }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }); };
      b.append(' ', g);
    }
    if (skip && mode === 'place') { /* v. 29/11 (Henri, PSV) : étape facultative (snap) → bouton pour la passer */
      const s = document.createElement('button'); s.className = 'calGps'; s.textContent = skip;
      s.onclick = e => { e.stopPropagation(); if (mode === 'place') placeAt(null); };
      b.append(' ', s);
    }
    const c = document.createElement('button'); c.className = 'bcancel'; c.textContent = '✕'; c.title = 'Annuler l\'étalonnage';
    c.onclick = e => { e.stopPropagation(); cancel(); };
    b.classList.add('hasx'); b.append(c);
  }
  function hideBanner() { cur = null; const b = $('banner'); if (b) b.classList.add('hidden'); }
  function clearLayers() { mks.concat(axis, handle ? [handle] : []).forEach(l => { if (l && o && o.map.hasLayer(l)) o.map.removeLayer(l); }); mks = []; axis = []; handle = null; }
  function start(opts) {
    css(); if (mode) end(); o = opts; idx = 0; pts = []; back = []; fwd = []; last = null; kept = {}; watch(); o.map.on('moveend zoomend', refresh);
    if (o.init && o.init.length) { /* v. 29/11 (Henri, PSV ✏️) : points déjà posés → directement la fenêtre du vent, points déplaçables */
      pts = o.init.slice(); idx = pts.length; pts.forEach((p, i) => { if (p) addPoint(i, (o.steps && o.steps[i] && o.steps[i].color) || '#ff2020'); }); mode = 'place'; wind(); rec(); return; }
    if (o.steps && o.steps.length) { mode = 'place'; banner(o.steps[0].label, o.steps[0].gps, o.steps[0].skip); } else wind(); rec();
  }
  /* À appeler au début du clic sur la carte de l'appli : true = le clic est pris par l'étalonnage */
  function onMapClick(e) {
    if (!mode) return false;
    if (mode !== 'place') return true; /* fenêtre du vent ouverte : la carte ne pose rien */
    placeAt({ lat: e.latlng.lat, lng: e.latlng.lng });
    return true;
  }
  function placeAt(p) {
    if (addIdx != null) { /* v. 29/11 (Henri, PSV) : point manquant ajouté depuis la fenêtre du vent (ex. snap passé) */
      const i = addIdx; addIdx = null; pts[i] = p; if (p) addPoint(i, (o.steps[i] && o.steps[i].color) || '#ff2020');
      mode = 'wind'; hide(false); const b = document.querySelector(`#calPanel [data-add="${i}"]`); if (b && p) b.remove(); banner(windMsg); drawAxis(); rec(); return;
    }
    const st = o.steps[idx];
    pts.push(p); if (p) addPoint(pts.length - 1, st.color);
    idx++;
    if (idx < o.steps.length) banner(o.steps[idx].label, o.steps[idx].gps, o.steps[idx].skip); else wind(); rec();
  }
  /* v3.31.3 / 1.16.2 (Henri) : un point posé reste déplaçable (appui long puis glisser), même pendant l'étape suivante */
  function addPoint(i, color) {
    const p = pts[i], m = L.marker([p.lat, p.lng], { zIndexOffset: 1400, icon: L.divIcon({ className: 'calP', iconSize: [30, 30], iconAnchor: [15, 15], html: `<span style="background:${color || '#ff2020'}"></span>` }) }).addTo(o.map);
    mks.push(m);
    const lp = root.longPressDrag; if (typeof lp === 'function') lp(m, ll => { pts[i] = { lat: ll.lat, lng: ll.lng }; m.setLatLng([ll.lat, ll.lng]); if (mode === 'wind') drawAxis(); }, () => { if (mode === 'wind') drawAxis(); rec(); setTimeout(refresh, 30); }, () => refresh());
  }
  function magOfTrue(t) { return Math.round(n360(t - (o.decl ? o.decl() : 0))) % 360; } /* 359,7° → 0, pas 360 */
  function trueOfMag(m) { return n360(m + (o.decl ? o.decl() : 0)); }
  function drawAxis() {
    const map = o.map, A = o.anchor(pts); if (!A) return;
    axis.forEach(l => map.hasLayer(l) && map.removeLayer(l)); axis = [];
    const c = map.latLngToContainerPoint([A.lat, A.lng]), q = map.containerPointToLatLng([c.x + 100, c.y]), mpp = map.distance([A.lat, A.lng], q) / 100 || 1;
    const Lm = 85 * mpp /* v3.31.5 / 1.16.4 (Henri) : poignée plus près du centre (85 px au lieu de 150), pour ne pas passer sous les boutons */, r = w.dir * Math.PI / 180, u = { x: Math.sin(r), y: Math.cos(r) };
    const P1 = Geo.fromLocal(A, { x: u.x * Lm, y: u.y * Lm }), P0 = Geo.fromLocal(A, { x: -u.x * Lm, y: -u.y * Lm });
    axis.push(L.polyline([[P0.lat, P0.lng], [P1.lat, P1.lng]], { color: '#000', weight: 4.5, opacity: .45, dashArray: '9 7', interactive: false }).addTo(map));
    axis.push(L.polyline([[P0.lat, P0.lng], [P1.lat, P1.lng]], { color: '#ff8c00', weight: 2.5, dashArray: '9 7', interactive: false }).addTo(map));
    /* flèche dans le sens du vent, au bout sous le vent (v3.31.3 / 1.16.2, Henri) */
    const T = map.latLngToContainerPoint([P0.lat, P0.lng]), C = map.latLngToContainerPoint([A.lat, A.lng]), dl = Math.hypot(T.x - C.x, T.y - C.y) || 1, dx = (T.x - C.x) / dl, dy = (T.y - C.y) / dl;
    const wing = sg => map.containerPointToLatLng([T.x - dx * 16 + sg * dy * 9, T.y - dy * 16 - sg * dx * 9]), w1 = wing(1), w2 = wing(-1), head = [[w1.lat, w1.lng], [P0.lat, P0.lng], [w2.lat, w2.lng]];
    axis.push(L.polyline(head, { color: '#000', weight: 5.5, opacity: .5, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map));
    axis.push(L.polyline(head, { color: '#ff8c00', weight: 3, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map));
    if (!handle) {
      handle = L.marker([P1.lat, P1.lng], { draggable: true, zIndexOffset: 1500, icon: L.divIcon({ className: 'calH', iconSize: [26, 26], iconAnchor: [13, 13], html: '<span></span>' }) }).addTo(map);
      handle.on('drag', () => { const A2 = o.anchor(pts), v = Geo.toLocal(A2, handle.getLatLng()); if (Math.hypot(v.x, v.y) < 1) return; w.dir = n360(Math.atan2(v.x, v.y) * 180 / Math.PI); syncPanel(); drawAxis(); });
      handle.on('dragend', () => { drawAxis(); rec(); });
    } else if (!handle.dragging || !handle.dragging._draggable || !handle.dragging._draggable._moving) handle.setLatLng([P1.lat, P1.lng]);
  }
  function syncPanel() {
    const d = $('c_dir'); if (d && document.activeElement !== d) d.value = magOfTrue(w.dir);
    if (o.height && !hTouched) { const h = $('c_h'); if (h && document.activeElement !== h) h.value = Math.round(o.height(w.spd)); }
  }
  const num = el => parseFloat(String(el.value).trim().replace(',', '.'));
  function wind(keep) {
    mode = 'wind'; if (!keep) w = { dir: n360(+o.wind.dir || 0), spd: Math.max(0, +o.wind.spd || 0) }; if (!keep) hTouched = false;
    windMsg = `Règle le vent${o.height ? ' et la hauteur' : ''}, puis Valider. Appui long sur un point posé pour le déplacer.`; banner(windMsg);
    let p = $('calPanel'); const mini = !!p && p.classList.contains('mini'); if (p) p.remove();
    p = document.createElement('div'); p.id = 'calPanel';
    p.innerHTML = `<div class="grip" title="Réduire / agrandir"><i></i></div><h4></h4>
      <div class="row"><label>Force du vent</label><input id="c_spd" inputmode="decimal"> <span>m/s</span></div>
      <div class="row ax"><label>Axe (d'où il vient)</label><input id="c_dir" inputmode="numeric"> <span>° M</span></div>
      <div class="row st ax"><label></label><button data-d="-5">−5</button><button data-d="-1">−1</button><button data-d="1">+1</button><button data-d="5">+5</button></div>
      ${o.height ? `<div class="row"><label>${o.hLabel || 'Hauteur'}</label><input id="c_h" inputmode="decimal"> <span>m</span></div>` : ''}
      ${(o.extra || []).map(f => f.text ? `<div class="row"><label>${f.label}</label><input id="c_x_${f.id}" type="text" style="flex:1;width:auto;text-align:left;font-size:15px" placeholder="${f.placeholder || ''}" value="${String(f.value || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"></div>` : `<div class="row"><label>${f.label}</label><input id="c_x_${f.id}" inputmode="decimal" value="${String(f.value).replace('.', ',')}"> <span>${f.unit || ''}</span></div>`).join('')}
      ${(o.steps || []).map((s, i) => (s.add && !pts[i]) ? `<div class="row"><button data-add="${i}" style="flex:1;height:40px">${s.add}</button></div>` : '').join('')}
      <p class="hint">L'axe orange passe par ${o.anchorName || 'le point de référence'} : fais glisser le rond orange pour le tourner.<span class="hl"> Appui long sur un point posé pour le déplacer.</span></p>
      <div class="btns"><button id="c_no">Annuler</button><button id="c_ok" class="primary">Valider</button></div>`;
    p.querySelector('h4').textContent = o.title || 'Vent au moment du saut';
    document.body.append(p); document.body.classList.add('calPan'); if (mini) p.classList.add('mini'); if (keep) fieldIds().forEach(id => { if (id in kept) $(id).value = kept[id]; });
    p.addEventListener('change', () => rec()); /* un champ rempli = une action */
    $('c_spd').value = String(Math.round(w.spd * 10) / 10).replace('.', ',');
    $('c_spd').addEventListener('input', e => { const v = num(e.target); if (!isNaN(v) && v >= 0) { w.spd = v; syncPanel(); } });
    $('c_dir').addEventListener('input', e => { const v = num(e.target); if (!isNaN(v)) { w.dir = trueOfMag(v); drawAxis(); } });
    $('c_dir').addEventListener('blur', syncPanel);
    p.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { w.dir = trueOfMag(magOfTrue(w.dir) + +b.dataset.d); syncPanel(); drawAxis(); rec(); }));
    if (o.height) $('c_h').addEventListener('input', () => { hTouched = true; });
    /* v3.31.4 / 1.16.3 (Henri) : la fenêtre se descend (glisser vers le bas ou toucher la barre) pour bien voir la carte, comme dans Plans :
       réduite, elle ne garde que l'axe du vent (champ et −5 −1 +1 +5) ; glisser vers le haut ou toucher la barre la rouvre */
    const grip = p.querySelector('.grip'); let y0 = null;
    const setMini = on => p.classList.toggle('mini', on);
    grip.addEventListener('pointerdown', e => { y0 = e.clientY; try { grip.setPointerCapture(e.pointerId); } catch (er) {} });
    grip.addEventListener('pointerup', e => { if (y0 === null) return; const dy = e.clientY - y0; y0 = null; if (dy > 25) setMini(true); else if (dy < -25) setMini(false); else setMini(!p.classList.contains('mini')); });
    p.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => { askAdd(+b.dataset.add); rec(); }));
    $('c_no').onclick = cancel;
    $('c_ok').onclick = () => {
      const s0 = num($('c_spd')); if (isNaN(s0) || s0 < 0) { $('c_spd').focus(); if (root.toast) root.toast('Indique la force du vent (0 si vent nul)'); return; } /* 28/12/2026 : champ vidé = l'ancienne valeur servait sans rien dire */
      const h = o.height ? num($('c_h')) : null;
      if (o.height && (isNaN(h) || h < 0)) { $('c_h').focus(); return; }
      const extra = {}; /* champs en plus (v3.32.0 PSV : temps du saut) */
      for (const f of (o.extra || [])) { if (f.text) { extra[f.id] = $('c_x_' + f.id).value.trim(); continue; } const v = num($('c_x_' + f.id)); if (isNaN(v) || v < 0) { $('c_x_' + f.id).focus(); return; } extra[f.id] = v; }
      const r = { pts: pts.slice(), dir: w.dir, spd: w.spd, h, extra };
      end(); if (o.onOk) o.onOk(r);
    };
    syncPanel(); drawAxis();
    o.map.off('zoomend rotate viewreset', drawAxis); o.map.on('zoomend rotate viewreset', drawAxis);
  }
  function end() {
    if (o) { o.map.off('zoomend rotate viewreset', drawAxis); o.map.off('moveend zoomend', refresh); }
    const p = $('calPanel'); if (p) p.remove(); document.body.classList.remove('calPan');
    hideBanner();
    clearLayers(); const was = mode; mode = null; addIdx = null; tell();
    if (was && o && o.onEnd) o.onEnd();
  }
  function cancel() { end(); if (root.toast) try { root.toast('Étalonnage annulé'); } catch (e) {} }
  /* 26 nov. 2026 (Henri, vidéo) : le tableau des vents ouvert pendant l'étalonnage passait sous la fenêtre du vent (« Fermer » caché).
     hide(true) cache la fenêtre le temps du tableau (valeurs gardées), hide(false) la remet ; setWind = vent repris d'une ligne du tableau (dir vrai, m/s). */
  function hide(on) { const p = $('calPanel'); if (p) { p.classList.toggle('off', !!on); document.body.classList.toggle('calPan', !on); } }
  function setWind(x) {
    if (mode !== 'wind' || !x) return false;
    if (isFinite(x.dir)) w.dir = n360(+x.dir); if (isFinite(x.spd)) { w.spd = Math.max(0, Math.round(x.spd * 10) / 10); const s = $('c_spd'); if (s) s.value = String(w.spd).replace('.', ','); }
    syncPanel(); drawAxis(); rec(); return true;
  }
  root.Calib = { start, onMapClick, choose, cancel, hide, setWind, isActive: () => !!mode, get mode() { return mode; } };
})(typeof window !== 'undefined' ? window : globalThis);
