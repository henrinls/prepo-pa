'use strict';
// Filet de sécurité : toute erreur s'affiche au lieu de laisser une carte vide
window.addEventListener('error', e => {
  if (/^Script error\.?$/.test(e.message || '') && !e.filename) return; /* 28/12/2026 : erreur d'un script qui n'est pas à nous (feuille « Partager » de Safari) */
  const t = document.getElementById('toast');
  if (t) { t.textContent = 'Erreur : ' + (e.message || 'inconnue') + ' — ferme et rouvre l\'appli'; t.classList.remove('hidden'); }
});
// iPhone : après la fermeture du clavier, iOS laisse parfois la page décalée et les appuis tombent à côté de ce qu'on voit
// (ex. « −1 » de la longueur qui corrige le cap). On remet la page en place dès qu'une case perd le focus.
document.addEventListener('focusout', e => {
  if (!e.target || !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  setTimeout(() => { const a = document.activeElement; if (!a || !/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) window.scrollTo(0, 0); }, 60);
});
const VERSION = '1.28.5';
const APP_ID = 'pa';
// Fonds de carte : fonds.js (commun aux 4 applis carte, 09/12/2026) — BASEMAPS, liste des fonds, superposition, photos géoréférencées, fonds importés (bgfiles.js)
const TILE_CACHE = 'pa-tiles-v1';
// Réglages de la manœuvre (communs à toutes les zones) : secteur de finale, vent max, prépo par vent nul et au vent max
const DEFAULT_PARAMS = {
  sector: 30, vmax: 7,
  // Valeurs par défaut = une vraie manœuvre (export du 28 nov. 2026, validée sur le papier, pas encore essayée en saut) — v1.18.0
  // (avant, v1.0.0, export du 20 nov. : d0 120, s0 100, h0 160, dM -30, sM 30, hM 30)
  d0: 128, s0: 133, h0: 160,    // prépo par vent nul : profondeur, déport latéral, hauteur (m)
  dM: -30, sM: 30, hM: 70,      // prépo au vent max (profondeur négative = de l'autre côté de la cible)
  zoneFrac: 0.5,                // prépo = segment perpendiculaire au vent, long comme la largeur du secteur à cette fraction de la distance de la prépo (0 = point)
  calNul: 1,                    // étalonnage : sous ce vent (m/s), le saut compte comme « vent nul » (28/12/2026, accord d'Henri)
  ticks: true,
  c20: true                     // cercle des 20 m autour de la cible (25 nov. 2026, demande d'Henri), indépendant du cercle des 100 m
};
const PROFILE_KEYS = ['sector', 'vmax', 'd0', 's0', 'h0', 'dM', 'sM', 'hM', 'zoneFrac', 'calNul'];
const C20_R = 20; // cercle des 20 m : pointillé blanc très fin (25 nov. 2026)
const ROSE_R = 100; // rayon de la rosace autour de la cible (m), fixe ; le secteur de finale va toujours jusqu'à elle
const C_TARGET = '#ff2020', C_SECTOR = '#ff8c00', C_PREPO = '#ff2020', C_PATH = '#ffd400', C_REP = '#ffffff';
const isDark = c => c === '#000000';

// ---------- Stockage (clés pa.* : séparées de Setup PSV, même site) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Enregistrement impossible sur cet appareil'); } }
};
const clone = o => JSON.parse(JSON.stringify(o));
const SHOW_DEFAULT = { sector: true, prepo: true, path: true, reperes: true };
function upgrade(z) {
  if (!z) return z;
  if (typeof z.elevAuto !== 'number') z.elevAuto = null;     // altitude du terrain donnée par la prévision (m)
  if (typeof z.elevManual !== 'number') z.elevManual = null; // altitude corrigée à la main (m), sinon auto
  z.params = Object.assign({}, DEFAULT_PARAMS, z.params || {});
  z.show = Object.assign({}, SHOW_DEFAULT, typeof z.show === 'object' ? z.show : {});
  z.reperes = Array.isArray(z.reperes) ? z.reperes : [];
  z.side = z.side === 'G' ? 'G' : 'D';
  if (typeof z.forceDir !== 'number') z.forceDir = null;   // direction forcée (vrai), sinon vent d'Internet
  if (typeof z.forceSpd !== 'number') z.forceSpd = null;   // force forcée (m/s), sinon vent d'Internet
  delete z['windDir']; delete z['windSpeed'];             // ancien vent saisi à la main (avant v0.7.0)
  return z;
}
let zones = store.get('pa.zones', []).map(upgrade);
let current = upgrade(store.get('pa.current', null)) || newZone(null);
// La copie de base (v0.1) pouvait contenir des zones PSV vides : on ne garde que les zones PA
zones = zones.filter(z => !z.gateA || z.target);
store.set('pa.zones', zones);
if (current.gateA && !current.target) current = newZone(null);

// ---------- Manœuvre : réglages communs à toutes les zones ----------
let profile = store.get('pa.profile', null) || {};
PROFILE_KEYS.forEach(k => { if (profile[k] === undefined) profile[k] = DEFAULT_PARAMS[k]; });
if (!store.get('pa.mig.frac', false)) { if (!(+profile.zoneFrac > 0)) profile.zoneFrac = DEFAULT_PARAMS.zoneFrac; store.set('pa.mig.frac', true); } // ancien défaut 0 (point) → 0,5 (v0.7.0), une seule fois
Object.keys(profile).forEach(k => { if (!PROFILE_KEYS.includes(k)) delete profile[k]; }); // restes de la copie PSV
store.set('pa.profile', profile);
function applyProfile(z) { if (z && z.params) PROFILE_KEYS.forEach(k => { z.params[k] = profile[k]; }); }
applyProfile(current); zones.forEach(applyProfile); store.set('pa.zones', zones);

function newZone(center) {
  return upgrade({
    id: null, name: 'Nouvelle zone',
    center: center || { lat: 46.6, lng: 2.4 }, zoom: center ? 17 : 6,
    target: null, forceDir: null, forceSpd: null, side: 'D', reperes: [],
    params: Object.assign({}, DEFAULT_PARAMS)
  });
}
function persist() {
  current.center = map.getCenter(); current.zoom = map.getZoom(); current.updated = Date.now();
  store.set('pa.current', current);
  if (current.id) {
    const i = zones.findIndex(z => z.id === current.id);
    if (i >= 0) { zones[i] = clone(current); store.set('pa.zones', zones); }
  }
  if (typeof Undo !== 'undefined') Undo.record(); /* undo.js : photo de l'état après chaque enregistrement */
}

// Déclinaison magnétique (WMM2025) au point de la zone : tous les caps affichés ou saisis sont magnétiques, la géométrie reste en vrai
let _decl = { k: null, v: 0 };
function declAt(c) { if (!c) return 0; const k = c.lat.toFixed(2) + ',' + c.lng.toFixed(2); if (_decl.k !== k) { let v = 0; try { v = magDeclination(c.lat, c.lng, new Date()); } catch (e) {} _decl = { k, v }; } return _decl.v; }
function declHere() { return declAt(current && current.target ? current.target : current && current.center); }
const magOf = h => ((Math.round(h - declHere()) % 360) + 360) % 360;
const hdg = h => String(magOf(h)).padStart(3, '0') + '° M';
function cardOf(h) { h = ((h % 360) + 360) % 360; if (h >= 315 || h <= 45) return 'N'; if (h >= 135 && h <= 225) return 'S'; return h < 180 ? 'E' : 'O'; }
const fmt1 = v => (Math.round(v * 10) / 10).toString().replace('.', ',');

// ---------- Figure (calcul pur, réutilisé par la carte et le PDF) ----------
// Repère local centré sur la cible (x = Est, y = Nord, en m).
// Le vent vient de la direction finalHeading() : on pose face au vent, en arrivant du côté sous le vent.
function hasTarget() { return !!current.target; }
// Vent utilisé : celui forcé par l'utilisateur, sinon le vent de surface (10 m) de la prévision à l'heure du panneau 🌬
let Wind = null; // panneau des vents (wind.js), créé plus bas
const n360 = h => ((h % 360) + 360) % 360;
function netWind() { return Wind ? Wind.surface() : null; }
function windNow() {
  const n = netWind(), fd = typeof current.forceDir === 'number', fs = typeof current.forceSpd === 'number';
  const dir = fd ? current.forceDir : (n ? n.dir : null), spd = fs ? current.forceSpd : (n ? n.spd : null);
  return dir == null || spd == null ? null : { dir: n360(dir), spd: Math.max(0, spd || 0) };
}
function isForced() { return typeof current.forceDir === 'number' || typeof current.forceSpd === 'number'; }
function hasWind() { return !!windNow(); }
function finalHeading() { const w = windNow(); return w ? w.dir : 0; }
function windSpd() { const w = windNow(); return w ? w.spd : 0; }
function prepoAt(v) { // prépo pour un vent de v m/s, interpolée en ligne droite entre vent nul et vent max
  const p = current.params, vm = Math.max(0.1, +p.vmax || 7), k = Math.min(1, Math.max(0, (+v || 0) / vm));
  const lerp = (a, b) => (+a || 0) + ((+b || 0) - (+a || 0)) * k;
  const d = lerp(p.d0, p.dM), s = lerp(p.s0, p.sM), h = lerp(p.h0, p.hM);
  const W = finalHeading() * Math.PI / 180;
  const down = { x: -Math.sin(W), y: -Math.cos(W) };      // vers l'aval du vent (d'où l'on arrive en finale)
  const right = { x: Math.cos(W), y: -Math.sin(W) };      // droite du parachutiste face à la cible, face au vent
  const sg = current.side === 'G' ? -1 : 1;
  const v2 = { x: d * down.x + sg * s * right.x, y: d * down.y + sg * s * right.y };
  return { v: v2, ll: Geo.fromLocal(current.target, v2), d, s, h, dist: Math.hypot(v2.x, v2.y) };
}
function figure() {
  if (!hasTarget() || !hasWind()) return null;
  const p = current.params, half = Math.min(170, Math.max(1, +p.sector || 30)) / 2; /* 170° au plus : à 180° la largeur devient infinie */
  const cur = prepoAt(windSpd());
  const R = ROSE_R; // le secteur est toujours une part de la rosace (100 m)
  const W = finalHeading(), back = W + 180;
  const arc = [];
  for (let a = -half; a <= half + 0.01; a += half / 8) {
    const r = (back + a) * Math.PI / 180;
    arc.push(Geo.fromLocal(current.target, { x: R * Math.sin(r), y: R * Math.cos(r) }));
  }
  const vm = Math.max(0.1, +p.vmax || 7); /* 28/12/2026 : le chemin finit au vent max exact, même avec une décimale */
  const path = []; for (let v = 0; v < vm - 1e-6; v++) path.push(Object.assign({ wind: v }, prepoAt(v)));
  path.push(Object.assign({ wind: vm }, prepoAt(vm)));
  // Prépo = segment perpendiculaire à l'axe du vent, centré sur la prépo, long comme la largeur du secteur à zoneFrac × distance de la prépo
  const hl = Math.max(0, +p.zoneFrac || 0) * cur.dist * Math.tan(half * Math.PI / 180), wr = W * Math.PI / 180, rt = { x: Math.cos(wr), y: -Math.sin(wr) };
  const seg = hl > 0.5 ? [Geo.fromLocal(current.target, { x: cur.v.x + rt.x * hl, y: cur.v.y + rt.y * hl }), Geo.fromLocal(current.target, { x: cur.v.x - rt.x * hl, y: cur.v.y - rt.y * hl })] : null;
  // Bissectrice du secteur : de la cible, dans l'axe du secteur, jusqu'à la distance de la prépo par vent nul
  const L0 = path[0].dist, br = back * Math.PI / 180;
  const axis = [current.target, Geo.fromLocal(current.target, { x: L0 * Math.sin(br), y: L0 * Math.cos(br) })];
  return { cur, R, arc, half, path, seg, segLen: 2 * hl, W, axis };
}
function repDist(r) { return current.target ? map.distance(LL(current.target), LL(r)) : 0; }
// Toutes les positions à faire tenir dans un cadrage
function figurePoints() {
  const pts = [];
  if (current.target) pts.push(current.target);
  const f = figure();
  if (f) {
    pts.push(...f.arc, f.cur.ll); if (f.seg) pts.push(...f.seg);
    if (current.show.sector) pts.push(f.axis[1]);
    if (current.params.ticks !== false) { // cercle gradué autour de la cible, chiffres compris
      const rr = ROSE_R; // le cercle ; les chiffres des degrés sont comptés à part (labelOverhang)
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; pts.push(Geo.fromLocal(current.target, { x: rr * Math.sin(a), y: rr * Math.cos(a) })); }
    }
    if (current.show.path) f.path.forEach(q => pts.push(q.ll));
  }
  if (current.show.reperes) current.reperes.forEach(r => pts.push(r));
  return pts;
}

// ---------- Carte ----------
const map = L.map('map', { zoomControl: false, maxZoom: 22, zoomSnap: 0.05, attributionControl: true,
  rotate: true, touchRotate: true, bearing: current.bearing || 0, rotateControl: false, touchPitch: false, pitchDrag: false, shiftKeyRotate: true })
  .setView([current.center.lat, current.center.lng], current.zoom);
/* 09/12/2026 : le fond de carte est choisi dans fonds.js (applyBg, appelé à chaque dessin par Photo.sync) */
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
map.on('moveend', () => { current.center = map.getCenter(); current.zoom = map.getZoom(); store.set('pa.current', current); });
// Boussole : indique le nord quand la carte est tournée ; un appui remet le nord en haut
function syncCompass() {
  const b = map.getBearing ? map.getBearing() : 0;
  $('compassNeedle').style.transform = `rotate(${b}deg)`; // la carte tourne de +b : le nord aussi
  $('btnNorth').classList.toggle('rotated', Math.abs(((b % 360) + 360) % 360) > 0.5);
}
let rotT = 0;
map.on('rotate', () => { syncCompass(); if (typeof syncBarb === 'function') syncBarb(); current.bearing = map.getBearing(); clearTimeout(rotT); rotT = setTimeout(persist, 400); });


const fig = L.layerGroup().addTo(map);
const grads = L.layerGroup().addTo(map);
let placing = null, posMarker = null, repAddOpen = false; // placing : null | 'T' (cible) | 'R' (repère)
let markerT = null; const repMarkers = {};

function dotIcon(color, size, label, cls) {
  return L.divIcon({
    className: 'dot ' + (cls || ''),
    html: `<span style="background:${color};width:${size}px;height:${size}px"></span>${label ? `<b class="${isDark(color) ? 'onlight' : ''}" style="color:${color}">${label}</b>` : ''}`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2]
  });
}
const LL = p => [p.lat, p.lng];

let raf = 0;
function redraw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
let lightT = 0;
function drawLight() { const n = performance.now(); if (n - lightT > 60) { lightT = n; draw(); } }
const mPerPx = ll => 40075016.686 * Math.cos(ll.lat * Math.PI / 180) / Math.pow(2, map.getZoom() + 8);

/* v1.24.2 (repris de setup-psv 3.41.3) : le bandeau jaune sert aussi à d'autres modes (point des vents, photo géoréférencée, étalonnage), qui n'utilisent
   pas placing. Le redessin (zoom compris) n'efface ou ne remplace que les consignes de l'appli elle-même (bannerOwn), jamais celles de ces modes. */
var bannerOwn = false;
function bannerHeld() { return (typeof WindPick !== 'undefined' && WindPick.isActive()) || (typeof Calib !== 'undefined' && !!Calib.mode) || (!bannerOwn && !$('banner').classList.contains('hidden')); }
function draw() {
  fig.clearLayers(); grads.clearLayers();
  if ((typeof Photo !== 'undefined')) Photo.sync();
  updateInfo(); syncQuick(); syncPlaceBtn();
  if (!hasTarget()) {
    if (bannerHeld()) { /* consigne d'un autre mode : on n'y touche pas */ }
    else if (placing) placeBanner(); else if (current.id) { setBanner('Il manque la cible.', true); bannerBtns([{ t: '▶ Poser la cible', fn: () => { measSusp = null; closeSheet(); repAddOpen = false; placing = 'T'; syncPlaceBtn(); placeBanner(); } }]); } /* v1.17.0 : action directe, plus de chemin dans les menus */
    else setBanner('Pour commencer : ☰ → ＋ Nouvelle zone.', true);
    syncSector(null); syncPrepoMk(null); placeMarkers(); return;
  }
  if (!placing && !bannerHeld()) setBanner(hasWind() ? null : 'Pas de vent : prévision pas encore téléchargée (réseau ?). Bouton 🌬 pour la voir ou forcer le vent.', true);
  const f = figure(), sh = current.show;
  if (f) {
    // Graduations en degrés autour de la cible (pour lire la direction du vent)
    if (current.params.ticks !== false) degRing(current.target, ROSE_R, '#ffffff');
    if (current.params.c20 !== false) L.circle(LL(current.target), { radius: C20_R, color: '#ffffff', weight: 1, opacity: .9, fill: false, dashArray: '2 4', interactive: false }).addTo(grads);
    // Secteur de finale : sommet sur la cible, ouvert côté sous le vent, jusqu'au cercle des 100 m
    syncSector(f, sh); // secteur persistant (appui long + tourner = forcer la direction du vent)
    if (sh.sector) L.polyline(f.axis.map(LL), { color: C_SECTOR, weight: 1, dashArray: '5 5', interactive: false }).addTo(fig); // bissectrice en pointillé, plus fine que le contour
    // Chemin des prépos de 0 au vent max, gradué tous les 1 m/s
    if (sh.path) { // chemin 0 → vent max : bouton 0→7, indépendant du bouton Prépo
      const pl = f.path.map(q => LL(q.ll));
      L.polyline(pl, { color: '#000', weight: 3.5, opacity: .45, interactive: false }).addTo(fig);
      L.polyline(pl, { color: C_PATH, weight: 1.6, interactive: false }).addTo(fig);
      const step = pathLabelStep(f);
      f.path.forEach((q, i) => {
        L.circleMarker(LL(q.ll), { radius: 2.5, color: '#111', weight: 1, fillColor: C_PATH, fillOpacity: 1, interactive: false }).addTo(fig);
        if (q.wind % step === 0 || i === f.path.length - 1)
          L.marker(LL(q.ll), { interactive: false, icon: L.divIcon({ className: 'plabel', iconSize: [0, 0], html: `<span>${fmt1(q.wind)}</span>` }) }).addTo(grads);
      });
    }
    // Prépo du vent saisi (segment, ou point si fraction 0) + sa hauteur
    if (sh.prepo) {
      if (f.seg) { // segment « d'école » : trait + petite barre perpendiculaire à chaque bout, hauteur posée au-delà d'un bout
        const g = segGeom(f.seg, ll => map.latLngToContainerPoint(LL(ll)), TICK_FRAC, 9);
        const back = pt => map.containerPointToLatLng(L.point(pt.x, pt.y));
        const lines = [f.seg.map(LL), g.ticks[0].map(back), g.ticks[1].map(back)];
        L.polyline(lines, { color: '#000', weight: 4, opacity: .45, interactive: false }).addTo(fig);
        L.polyline(lines, { color: C_PREPO, weight: 2, interactive: false }).addTo(fig);
        const txt = `${Math.round(f.cur.h)} m`, toP = ll => map.latLngToContainerPoint(LL(ll)), cr = map.getContainer().getBoundingClientRect();
        const rects = [...document.querySelectorAll('.glabel span, .plabel span')].map(e => { const r = e.getBoundingClientRect(); return { l: r.left - cr.left, r: r.right - cr.left, t: r.top - cr.top, b: r.bottom - cr.top }; });
        const T = toP(current.target); rects.push({ l: T.x - 12, r: T.x + 12, t: T.y - 12, b: T.y + 12 });
        const roseR = current.params.ticks !== false ? T.distanceTo(toP(Geo.fromLocal(current.target, { x: ROSE_R, y: 0 }))) : 0;
        const pos = pickSegLabel(g, textW(txt, 12) + 4, 16, 5, rects, figLines(f, sh, toP, roseR).concat(g.ticks));
        L.marker(back(pos), { interactive: false, icon: L.divIcon({ className: 'seglbl c', iconSize: [0, 0], html: `<span style="color:${C_PREPO}">${txt}</span>` }) }).addTo(fig);
      }

    }
  }
  if (!f) { syncSector(null); syncPrepoMk(null); }
  else syncPrepoMk(f, sh); // prépo persistante (appui long + glisser le long du chemin jaune = forcer la force du vent)
  placeMarkers();
}
// Secteur et prépo ne sont jamais recréés : un élément retiré de la page pendant un geste ne reçoit plus le doigt
let sectorPoly = null, axisHit = null, prepoMk = null, axisMk = null, axisMkDrag = false;
function syncSector(f, sh) {
  if (f && sh && sh.sector) {
    const lls = [LL(current.target), ...f.arc.map(LL)];
    if (!sectorPoly) { sectorPoly = L.polygon(lls, { color: C_SECTOR, weight: 1.5, fillColor: C_SECTOR, fillOpacity: 0, interactive: true }).addTo(map); /* fond non teinté, mais remplissage invisible gardé : l appui long marche dans tout le secteur */ sectorPoly.bringToBack(); sectorDrag(sectorPoly); }
    else sectorPoly.setLatLngs(lls);
  } else if (sectorPoly) { map.removeLayer(sectorPoly); sectorPoly = null; }
  // Bissectrice : poignée elle aussi (appui long + tourner), zone d'appui large et invisible, persistante comme le secteur
  if (f && sh && sh.sector) {
    const lls = f.axis.map(LL);
    if (!axisHit) { axisHit = L.polyline(lls, { color: '#000', opacity: 0.001, weight: 30, interactive: true, className: 'axishit' }).addTo(map); sectorDrag(axisHit); }
    else axisHit.setLatLngs(lls);
    /* v1.24.0 (Henri, 25/12) : poignée visible au bout de la bissectrice — on la prend et on tourne tout de suite, sans appui long.
       Persistante (setLatLng, jamais setIcon) ; pas recalée pendant qu'on la tire, sinon elle se bat avec le doigt. */
    const end = f.axis[f.axis.length - 1];
    if (!axisMk) { axisMk = L.marker(LL(end), { draggable: true, keyboard: false, zIndexOffset: 1300, icon: L.divIcon({ className: 'axh', iconSize: [44, 44], iconAnchor: [22, 22], html: '<span></span>' }) }).addTo(map);
      axisMk.on('dragstart', () => { axisMkDrag = true; axisMk.getElement() && axisMk.getElement().classList.add('lifting'); })
        .on('drag', e => sectorRotate(e.target.getLatLng()))
        .on('dragend', () => { axisMkDrag = false; axisMk.getElement() && axisMk.getElement().classList.remove('lifting'); sectorRotated(); }); }
    else if (!axisMkDrag) axisMk.setLatLng(LL(end));
  } else { if (axisHit) { map.removeLayer(axisHit); axisHit = null; } if (axisMk) { map.removeLayer(axisMk); axisMk = null; axisMkDrag = false; } }
}
function syncPrepoMk(f, sh) {
  // Avec un segment, le point rouge disparaît : il reste une poignée invisible au milieu du segment (appui long + glisser)
  // Sans segment (fraction 0), le point rouge et sa hauteur restent la seule marque de la prépo
  if (f && sh && sh.prepo) {
    const mode = f.seg ? 'seg' : 'dot', lab = `${Math.round(f.cur.h)} m`;
    if (prepoMk && prepoMk._mode !== mode && !isDragging(prepoMk)) { map.removeLayer(prepoMk); prepoMk = null; }
    if (!prepoMk) {
      const icon = mode === 'seg' ? L.divIcon({ className: 'dot prepo seghandle', html: '<span></span>', iconSize: [12, 12], iconAnchor: [6, 6] }) : dotIcon(C_PREPO, 12, lab, 'prepo');
      prepoMk = L.marker(LL(f.cur.ll), { zIndexOffset: 500, icon }).addTo(map); prepoMk._mode = mode; prepoDrag(prepoMk);
    } else { prepoMk.setLatLng(LL(f.cur.ll)); const b = prepoMk.getElement() && prepoMk.getElement().querySelector('b'); if (b && b.textContent !== lab) b.textContent = lab; }
  } else if (prepoMk) { map.removeLayer(prepoMk); prepoMk = null; }
}
// Géométrie écran du segment de prépo : barres de bout (perpendiculaires, hauteur = frac × segment) et place de la hauteur
// (au-delà du bout extérieur = le plus loin de l'axe du secteur, dans le prolongement du segment ; à égalité, le bout de droite)
const TICK_FRAC = 1 / 8; // hauteur totale d'une barre de bout = 1/8 de la longueur du segment (proportionnelle : même aspect à tous les zooms)
function segGeom(seg, toP, frac, gap) {
  const a = toP(seg[0]), b = toP(seg[1]), t = toP(current.target);
  const dx = b.x - a.x, dy = b.y - a.y, n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n, px = -uy, py = ux;
  const tick = n * frac / 2; // demi-hauteur de barre, en proportion du segment affiché
  const bar = c => [{ x: c.x + px * tick, y: c.y + py * tick }, { x: c.x - px * tick, y: c.y - py * tick }];
  const da = Math.hypot(a.x - t.x, a.y - t.y), db = Math.hypot(b.x - t.x, b.y - t.y);
  const end = Math.abs(da - db) > 0.5 ? (db > da ? b : a) : (b.x >= a.x ? b : a), sx = end === b ? 1 : -1, ox = ux * sx, oy = uy * sx; // direction vers l'extérieur
  const lab = { x: end.x + ox * gap, y: end.y + oy * gap };
  const steep = Math.abs(oy) > Math.abs(ox); // segment plutôt vertical à l'écran : on décale aussi la hauteur au-dessus / au-dessous du bout
  if (steep) lab.y += (oy < 0 ? -1 : 1) * 4;
  const inner = end === b ? a : b;
  return { end, inner, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, tick, ticks: [bar(a), bar(b)], lab, steep, out: { x: ox, y: oy }, align: steep ? 'vert ' + (oy < 0 ? 'up' : 'down') : (ox < 0 ? 'side left' : 'side') };
}
// Place de la hauteur de prépo (20 nov. 2026) : au-delà du bout extérieur, le premier emplacement libre tout près — sans chevaucher un chiffre (degrés, chemin 0→7, cible) ni un trait
// (chemin, secteur, bissectrice, rosace, segment). Si tout est pris, l'emplacement le moins encombré.
const _mcv = document.createElement('canvas').getContext('2d');
function textW(txt, px) { _mcv.font = `700 ${px}px -apple-system, Helvetica, Arial, sans-serif`; return _mcv.measureText(txt).width; }
function boxHits(B, rects, lines) {
  let n = 0;
  rects.forEach(r => { if (B.l < r.r + 2 && B.r > r.l - 2 && B.t < r.b + 2 && B.b > r.t - 2) n++; });
  lines.forEach(pl => {
    for (let i = 1; i < pl.length; i++) {
      const p = pl[i - 1], q = pl[i], L0 = Math.hypot(q.x - p.x, q.y - p.y), k = Math.max(1, Math.ceil(L0 / 3));
      for (let j = 0; j <= k; j++) { const x = p.x + (q.x - p.x) * j / k, y = p.y + (q.y - p.y) * j / k; if (x > B.l - 1 && x < B.r + 1 && y > B.t - 1 && y < B.b + 1) { n++; return; } }
    }
  });
  return n;
}
function pickSegLabel(sg, w, h, gap, rects, lines) {
  // Toujours au bout EXTÉRIEUR du segment (côté opposé à la cible) : seulement décalée un peu de côté
  // (perpendiculaire au segment) et/ou un peu plus loin vers l'extérieur — jamais au milieu ni à l'autre bout (Henri, 20 nov. 2026)
  const o = sg.out, nn = { x: -o.y, y: o.x };
  const sup = d => (Math.abs(d.x) * w + Math.abs(d.y) * h) / 2;
  const base = { x: sg.end.x + o.x * (gap + sup(o)), y: sg.end.y + o.y * (gap + sup(o)) };
  const st = h * 0.9, cands = [];
  [0, 0.5, 1, 1.5, 2, 3].forEach(ex => [0, 1, -1, 2, -2, 3, -3].forEach(sd => cands.push({ ex, sd, c: Math.abs(sd) + ex })));
  cands.sort((p, q) => p.c - q.c);
  let best = null, bestN = 1e9;
  for (const k of cands) {
    const c = { x: base.x + o.x * k.ex * st + nn.x * k.sd * st, y: base.y + o.y * k.ex * st + nn.y * k.sd * st };
    const n = boxHits({ l: c.x - w / 2, r: c.x + w / 2, t: c.y - h / 2, b: c.y + h / 2 }, rects, lines);
    if (n < bestN) { best = c; bestN = n; if (!n) break; }
  }
  return best;
}
// Traits déjà dessinés autour de la prépo, en coordonnées écran (carte) ou page (PDF)
function figLines(f, sh, toP, roseR) {
  const L0 = [], T = toP(current.target);
  if (sh.path) L0.push(f.path.map(q => toP(q.ll)));
  if (sh.sector) { L0.push([T, ...f.arc.map(toP), T]); L0.push(f.axis.map(toP)); }
  if (roseR) { const c = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI; c.push({ x: T.x + roseR * Math.cos(a), y: T.y + roseR * Math.sin(a) }); } L0.push(c); }
  if (f.seg) L0.push(f.seg.map(toP));
  return L0;
}

// Forcer le vent sur la carte (les gestes passent par longPressDrag, comme pour la cible)
function roundMag(dirTrue) { return n360(Math.round(n360(dirTrue - declHere())) + declHere()); } // direction ronde en magnétique
function sectorDrag(poly) {
  const el = poly.getElement ? poly.getElement() : poly._path; if (!el) return;
  longPressDrag({ getElement: () => el, setLatLng: () => {} }, sectorRotate, sectorRotated);
}
function sectorRotate(ll) {
  const v = Geo.toLocal(current.target, ll); if (Math.hypot(v.x, v.y) < 2) return;
  current.forceDir = roundMag(Math.atan2(v.x, v.y) * 180 / Math.PI + 180); // le secteur s'ouvre sous le vent : le vent vient de l'autre côté
  drawLight(); syncQuick();
}
function sectorRotated() { persist(); syncForced(); redraw(); toast(`Direction du vent forcée : ${hdg(current.forceDir)} · ✕ pour revenir au vent d'Internet`); }
function speedFromPoint(ll) { // projette le doigt sur le chemin des prépos (droite de 0 au vent max) → force du vent
  const vm = Math.max(0.1, +current.params.vmax || 7), A = prepoAt(0).v, B = prepoAt(vm).v, P = Geo.toLocal(current.target, ll);
  const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy; if (L2 < 1) return null;
  const k = Math.min(1, Math.max(0, ((P.x - A.x) * dx + (P.y - A.y) * dy) / L2));
  return Math.round(k * vm * 10) / 10;
}
function prepoDrag(m) {
  longPressDrag(m, ll => { const s = speedFromPoint(ll); if (s != null) { current.forceSpd = s; drawLight(); syncQuick(); } },
    () => { persist(); syncForced(); redraw(); toast(`Force du vent forcée : ${fmt1(current.forceSpd)} m/s · ✕ pour revenir au vent d'Internet`); });
}
function pathLabelStep(f) { // chiffres du chemin : pas plus serrés que ~26 px
  const a = map.latLngToContainerPoint(LL(f.path[0].ll)), b = map.latLngToContainerPoint(LL(f.path[f.path.length - 1].ll));
  const per = Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, f.path.length - 1);
  return per >= 26 ? 1 : per >= 13 ? 2 : per >= 7 ? 5 : 100;
}
function degRing(center, radius, color) {
  const mpp = mPerPx(center);
  L.circle(LL(center), { radius, color, weight: 1.5, opacity: .8, fill: false, dashArray: '4 6', interactive: false }).addTo(grads);
  const degs = Geo.degTicks(radius / mpp);
  const dc = declHere(), pt = (deg, d) => { const a = (deg + dc) * Math.PI / 180; return LL(Geo.fromLocal(center, { x: d * Math.sin(a), y: d * Math.cos(a) })); }; // degrés magnétiques
  const segs = [];
  degs.forEach(deg => {
    segs.push([pt(deg, radius), pt(deg, radius - 10 * mpp)]);
    L.marker(pt(deg, radius + 15 * mpp), { interactive: false,
      icon: L.divIcon({ className: 'glabel', html: `<span style="color:${color}">${deg}°</span>`, iconSize: [0, 0] }) }).addTo(grads);
  });
  L.polyline(segs, { color, weight: 1.5, interactive: false }).addTo(grads);
}

const isDragging = m => !!(m && (m._lpDragging || (m.dragging && m.dragging._draggable && m.dragging._draggable._moving)));

// ---------- Appui long pour déplacer un point (portes, mesure) ----------
// Un glissement immédiat déplace la carte ; il faut rester appuyé HOLD_MS sans bouger pour « soulever » le point.
const HOLD_MS = 450, MOVE_TOL = 10;
let suppressClickUntil = 0;
function longPressDrag(marker, onMove, onEnd, onStart) {
  const el = marker.getElement(); if (!el) return;
  let timer = null, start = null;
  const pt = e => (e.touches ? (e.touches[0] || e.changedTouches[0]) : e);
  const off = () => {
    document.removeEventListener('touchmove', move); document.removeEventListener('mousemove', move);
    document.removeEventListener('touchend', up); document.removeEventListener('touchcancel', up); document.removeEventListener('mouseup', up);
  };
  const down = e => {
    if (e.touches && e.touches.length > 1) return; // deux doigts : c'est pour la carte
    const p = pt(e); start = { x: p.clientX, y: p.clientY }; marker._lpMoved = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null; marker._lpDragging = true; if (onStart) onStart();
      const d = map.dragging && map.dragging._draggable; if (d) d.finishDrag(true); // stoppe le déplacement de carte commencé
      map.dragging.disable(); el.classList.add('lifting');
      if (navigator.vibrate) try { navigator.vibrate(25); } catch (er) {}
    }, HOLD_MS);
    document.addEventListener('touchmove', move, { passive: false }); document.addEventListener('mousemove', move);
    document.addEventListener('touchend', up); document.addEventListener('touchcancel', up); document.addEventListener('mouseup', up);
  };
  const move = e => {
    if (e.touches && e.touches.length > 1) { clearTimeout(timer); timer = null; return; }
    const p = pt(e); if (!p) return;
    if (!marker._lpDragging) {
      if (timer && Math.hypot(p.clientX - start.x, p.clientY - start.y) > MOVE_TOL) { clearTimeout(timer); timer = null; }
      return;
    }
    e.preventDefault();
    /* 21 nov. 2026 : rien ne bouge tant que le doigt n'a pas glissé (sinon, relâché sur place = menu « Déplacer », lpmove.js) */
    if (!marker._lpMoved) { if (Math.hypot(p.clientX - start.x, p.clientY - start.y) <= MOVE_TOL) return; marker._lpMoved = true; }
    const r = map.getContainer().getBoundingClientRect();
    const ll = map.containerPointToLatLng([p.clientX - r.left, p.clientY - r.top]);
    marker.setLatLng(ll); onMove({ lat: ll.lat, lng: ll.lng });
  };
  const up = () => {
    clearTimeout(timer); timer = null; off();
    if (marker._lpDragging) {
      marker._lpDragging = false; el.classList.remove('lifting'); map.dragging.enable();
      suppressClickUntil = Date.now() + 400;
      if (marker._lpMoved || typeof LPMove === 'undefined') onEnd();
      else { /* relâché sans glisser : menu « Déplacer » (puis toucher la carte), ou les choix propres à l'objet (marker._lpMenu) */
        const r = map.getContainer().getBoundingClientRect(), q = map.containerPointToLatLng([start.x - r.left, start.y - r.top]), P = { lat: q.lat, lng: q.lng };
        LPMove.open(start.x, start.y, marker._lpMenu ? marker._lpMenu(P) : LPMove.defaultItems(marker, P, onMove, onEnd, onStart)); }
    }
  };
  el.addEventListener('touchstart', down, { passive: true }); el.addEventListener('mousedown', down);
}

// ---------- Cible et repères : appui long pour déplacer, appui court sur un repère = nom / suppression ----------
const targetIcon = L.divIcon({ className: 'target', iconSize: [34, 34], iconAnchor: [17, 17], html: '<span></span>' });
// Libellé d'un repère : son nom, sinon sa distance à la cible ; deux repères (ou plus) à la même distance sont
// distingués par leur position l'un par rapport à l'autre (N/S, E/O, puis 8 directions) — Henri, 20 nov. 2026
const CARD8 = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
/* v1.19.0 (Henri, 28 nov. 2026) — repère « point cardinal » (r.card) : il s'appelle N, S, E ou O, le point cardinal le plus proche de la
   direction cible → repère (magnétique, comme le cercle gradué), et rien d'autre (pas de distance). Recalculé s'il est déplacé. */
const CARD4 = ['N', 'E', 'S', 'O'];
function repCardOf(r) { const q = Geo.toLocal(current.target, r); return CARD4[Math.round(((Math.atan2(q.x, q.y) * 180 / Math.PI + 720 - declHere()) % 360) / 90) % 4]; }
function repLabels() {
  const out = {}, groups = {};
  current.reperes.forEach(r => { if (r.card && current.target) { out[r.id] = repCardOf(r); return; } const d = Math.round(repDist(r)); (groups[d] = groups[d] || []).push(r); });
  Object.keys(groups).forEach(d => {
    const g = groups[d];
    if (g.length === 1) { out[g[0].id] = `${d} m`; return; }
    const c = g.reduce((a, r) => ({ lat: a.lat + r.lat / g.length, lng: a.lng + r.lng / g.length }), { lat: 0, lng: 0 });
    const dm = declHere() * Math.PI / 180, cd = Math.cos(dm), sd = Math.sin(dm); /* v1.24.5 : axes du nord magnétique, deux repères compris (avant : nord vrai pour deux) */
    const v = g.map(r => { const q = Geo.toLocal(c, r); return { x: q.x * cd - q.y * sd, y: q.x * sd + q.y * cd }; }), sx = Math.max(...v.map(q => q.x)) - Math.min(...v.map(q => q.x)), sy = Math.max(...v.map(q => q.y)) - Math.min(...v.map(q => q.y));
    let tags;
    if (g.length === 2) tags = sx > sy ? v.map(q => (q.x > 0 ? 'E' : 'O')) : v.map(q => (q.y > 0 ? 'N' : 'S'));
    else tags = v.map(q => CARD8[Math.round(((Math.atan2(q.x, q.y) * 180 / Math.PI + 360) % 360) / 45) % 8]);
    const seen = {}; tags = tags.map(t => { seen[t] = (seen[t] || 0) + 1; return t; });
    const cnt = {}; g.forEach((r, i) => { const t = tags[i]; cnt[t] = (cnt[t] || 0) + 1; out[r.id] = `${d} m ${t}${seen[t] > 1 ? ' ' + cnt[t] : ''}`; });
  });
  return out;
}
function repText(r, labs) { const d = Math.round(repDist(r)); return r.name ? `${esc(r.name)} · ${d} m` : (labs || repLabels())[r.id] || `${d} m`; }
function repIcon(r, labs) {
  return L.divIcon({ className: 'rep', iconSize: [26, 26], iconAnchor: [13, 13], html: `<span></span><b>${repText(r, labs)}</b>` });
}
// Jamais setIcon sur un repère : cela recrée son élément et perd l'appui long (repères impossibles à déplacer jusqu'en v1.2.0)
function setRepLabel(m, r, labs) { const el = m.getElement && m.getElement(), b = el && el.querySelector('b'); if (b) b.innerHTML = repText(r, labs); }
/* v1.14.0 (Henri) : barbule cyan du vent au sol à côté de la cible (barb.js, même dessin que trace-isv), côté AU VENT : le secteur et la prépo sont sous le vent, la place est libre ;
   v1.14.1 (Henri) : TOUJOURS le vent réel (prévision Internet, netWind), jamais le vent forcé */
function upSide(toPx) { /* sens à l'écran d'où vient le vent de finale (forcé ou réel) : la barbule se met de ce côté, hors du secteur */
  const T = toPx(current.target), r = finalHeading() * Math.PI / 180, F = toPx(Geo.fromLocal(current.target, { x: Math.sin(r) * 1000, y: Math.cos(r) * 1000 })), l = Math.hypot(F.x - T.x, F.y - T.y) || 1;
  return { x: (F.x - T.x) / l, y: (F.y - T.y) / l };
}
function syncBarb() { if (!markerT) return; const up = upSide(ll => map.latLngToContainerPoint(LL(ll))); Barb.mount(markerT.getElement(), netWind(), current.target, map, () => ({ x: 17 + up.x * 26, y: 17 + up.y * 26 })); }
function placeMarkers() {
  if (current.target) {
    if (!markerT) {
      markerT = L.marker(LL(current.target), { icon: targetIcon, zIndexOffset: 1000 }).addTo(map);
      longPressDrag(markerT, ll => { current.target = ll; drawLight(); }, () => { persist(); redraw(); });
    } else if (!isDragging(markerT)) markerT.setLatLng(LL(current.target));
  } else if (markerT) { map.removeLayer(markerT); markerT = null; }
  syncBarb();
  const shown = current.show.reperes ? current.reperes : [], labs = repLabels();
  Object.keys(repMarkers).forEach(id => { if (!shown.find(r => r.id === id)) { map.removeLayer(repMarkers[id]); delete repMarkers[id]; } });
  shown.forEach(r => {
    let m = repMarkers[r.id];
    if (!m) {
      m = repMarkers[r.id] = L.marker(LL(r), { icon: repIcon(r, labs), zIndexOffset: 900 }).addTo(map);
      longPressDrag(m, ll => { const q = current.reperes.find(x => x.id === r.id); if (q) { q.lat = ll.lat; q.lng = ll.lng; setRepLabel(m, q); renderReperes(); } },
        () => { persist(); redraw(); });
      m.on('click', () => { if (Date.now() < suppressClickUntil) return;
        if (placing || (typeof WindPick !== 'undefined' && WindPick.isActive()) || (typeof Calib !== 'undefined' && Calib.isActive())) { map.fire('click', { latlng: m.getLatLng() }); return; } /* 28/12/2026 : pose, choix du point des vents, étalonnage : l'appui vaut pour la carte */
        if (!meas.active) editRepere(r.id); });
    } else if (!isDragging(m)) { m.setLatLng(LL(r)); setRepLabel(m, r, labs); }
  });
  renderReperes(labs);
  layoutRepLabels();
}
// Nom des repères : à droite du losange par défaut, sinon à gauche, dessus, dessous… — le premier côté qui ne chevauche
// ni un chiffre (degrés, chemin, hauteur de prépo), ni la cible, ni le point GPS, ni un autre repère (20 nov. 2026)
function layoutRepLabels() {
  const ids = Object.keys(repMarkers); if (!ids.length) return;
  const R = el => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const obst = [...document.querySelectorAll('.glabel span, .plabel span, .seglbl span, .rep span')].map(R);
  [markerT, posMarker].forEach(m => { const el = m && m.getElement && m.getElement(); if (el) obst.push(R(el)); });
  const hit = B => obst.some(o => B.l < o.r + 2 && B.r > o.l - 2 && B.t < o.b + 2 && B.b > o.t - 2);
  ids.forEach(id => {
    const el = repMarkers[id].getElement(), b = el && el.querySelector('b'); if (!b) return;
    const e = el.getBoundingClientRect(), cx = e.left + e.width / 2, cy = e.top + e.height / 2;
    const w = b.offsetWidth - 12, h = b.offsetHeight - 20; // texte seul (sans la marge d'appui)
    const at = (l, t) => ({ l, t, r: l + w, b: t + h });
    const C = [at(cx + 18, cy - h / 2), at(cx - 18 - w, cy - h / 2), at(cx - w / 2, cy - 15 - h), at(cx - w / 2, cy + 15),
      at(cx + 18, cy - h * 1.5), at(cx + 18, cy + h * 0.5), at(cx - 18 - w, cy - h * 1.5), at(cx - 18 - w, cy + h * 0.5)];
    const best = C.find(B => !hit(B)) || C[0];
    b.style.left = `${Math.round(best.l - e.left - 4)}px`; b.style.top = `${Math.round(best.t - e.top - 10)}px`; b.style.transform = 'none';
    obst.push(best);
  });
}
// Liste des repères dans l'onglet Zones : libellé, ✏️ renommer, 🗑 supprimer ; appui sur le libellé = centrer la carte dessus
function renderReperes(labs) {
  const ul = $('repList'); if (!ul) return;
  labs = labs || repLabels(); ul.innerHTML = '';
  if (!current.reperes.length) { ul.innerHTML = '<li class="mut">Aucun repère.</li>'; return; }
  /* v1.20.0 (Henri) : points cardinaux en haut (N, E, S, O), puis les repères à distance du plus près au plus loin, puis les repères nommés par ordre alphabétique */
  const grp = r => (r.name ? 2 : r.card ? 0 : 1), ord = r => (r.card && !r.name ? CARD4.indexOf(repCardOf(r)) : 0);
  current.reperes.slice().sort((a, b) => grp(a) - grp(b) || ord(a) - ord(b) || (grp(a) === 2 ? a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }) : 0) || repDist(a) - repDist(b)).forEach(r => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="rmk">◆</span><span class="zn">${repText(r, labs)}</span><button class="rbtn" title="Renommer">✏️</button><button class="rbtn" title="Supprimer">🗑</button>`;
    const [bEdit, bDel] = li.querySelectorAll('button');
    li.querySelector('.zn').onclick = () => { closeSheet(); map.setView(LL(r), Math.max(map.getZoom(), 18)); };
    bEdit.onclick = () => renameRepere(r.id);
    bDel.onclick = () => deleteRepere(r.id);
    ul.append(li);
  });
}
async function renameRepere(id) {
  const r = current.reperes.find(x => x.id === id); if (!r) return;
  const res = await ask(r.card ? `Nom du repère (vide = son point cardinal, ${repCardOf(r)}) :` : `Nom du repère (vide = sa distance à la cible, ${Math.round(repDist(r))} m) :`, r.name || '');
  if (res === null) return;
  r.name = String(res).trim(); persist(); redraw();
}
async function deleteRepere(id) {
  const r = current.reperes.find(x => x.id === id); if (!r) return;
  if (!(await ask(`Supprimer le repère « ${repText(r).replace(/&[a-z]+;/g, '')} » ?`))) return;
  current.reperes = current.reperes.filter(x => x.id !== id); persist(); redraw(); toast('Repère supprimé');
}
function resetMarkers() {
  if (markerT) { map.removeLayer(markerT); markerT = null; }
  Object.keys(repMarkers).forEach(id => { map.removeLayer(repMarkers[id]); delete repMarkers[id]; });
}
async function editRepere(id) { // appui court sur un repère de la carte : nom ou suppression
  const r = current.reperes.find(x => x.id === id); if (!r) return;
  const res = await ask(`Repère à ${Math.round(repDist(r))} m de la cible. Nom (vide = ${r.card ? 'son point cardinal, ' + repCardOf(r) : 'sa distance'}) :`, r.name || '', 'Supprimer');
  if (res === 'DELETE') { current.reperes = current.reperes.filter(x => x.id !== id); persist(); redraw(); toast('Repère supprimé'); return; }
  if (res === null) return;
  r.name = String(res).trim(); persist(); redraw();
}
function addRepere(p, card) {
  const r = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), lat: p.lat, lng: p.lng, name: '' }; if (card) r.card = true;
  current.reperes.push(r);
  current.show.reperes = true; persist(); redraw();
  toast(card ? `Repère « ${repCardOf(r)} » placé. Touche-le pour le renommer ou le supprimer.` : `Repère placé à ${Math.round(repDist(p))} m de la cible. Touche-le pour le nommer ou le supprimer.`);
}
function setTarget(p) {
  current.target = p; persist(); redraw();
  toast('Cible placée. Appui long dessus pour la déplacer.');
  const z0 = current.id;
  Wind.ensure(false).then(() => { if (current.id !== z0 || !hasTarget()) return; if (hasWind()) fitFigure(); else { Wind.open(); toast('Pas de prévision (réseau ?) : force le vent dans ce panneau.'); } });
}

// Cadre la figure dans la partie libre de l'écran (hors barre du haut, boutons de gauche, zoom),
// en tenant compte de la rotation de la carte (fitBounds de Leaflet l'ignore).
function freeRect() {
  // marges serrées (20 nov. 2026) : la figure remplit l'écran, ses bords peuvent frôler les boutons.
  // Tout en coordonnées de la carte (les rectangles des boutons sont ramenés à l'origine de la carte : sur iPhone,
  // la page peut être décalée et la carte ne commence pas forcément au bord de l'écran)
  const W = map.getSize().x, H = map.getSize().y, m = 4, c = map.getContainer().getBoundingClientRect();
  const rel = el => { const q = el.getBoundingClientRect(); return { left: q.left - c.left, right: q.right - c.left, top: q.top - c.top, bottom: q.bottom - c.top, width: q.width }; };
  // bord droit de la colonne de boutons = le plus à droite de ses BOUTONS : sur iPhone (Safari), une colonne qui passe
  // sur 2 ou 3 colonnes en paysage garde la largeur d'une seule (bug flex-wrap) → la figure passait sous les boutons
  const qr = Math.max(rel($('quick')).right, ...[...$('quick').querySelectorAll('button')].map(rel).filter(q => q.width).map(q => q.right));
  const l = Math.max(m, qr + m), r = W - 6;
  // haut : seuls les boutons du haut situés au-dessus de la zone libre comptent (en paysage, Manœuvre/Zones sont
  // au-dessus de la colonne de gauche : la figure peut monter jusqu'au bas des boutons ronds N/AXE/⤢/⌖)
  let t = m;
  const tops = [...document.querySelectorAll('#top button')].map(e => Object.assign(rel(e), { g: !!e.closest('.leftcol') })).filter(q => q.width);
  tops.forEach(q => { if (q.right > l && q.left < r) t = Math.max(t, q.bottom + m); });
  return { l, t, r, b: H - 22, tops };
}
// Zones libres candidates : A = sous les boutons du haut, toute la largeur ; B = tout en haut, mais à gauche des
// boutons ronds (en paysage, la figure peut monter jusqu'en haut de l'écran à gauche de N/AXE/⤢/⌖ — photo d'Henri du 20 nov.).
// Le cadrage garde celle qui donne la plus grande figure.
function freeRects() {
  const A = freeRect(), m = 4;
  let rb = Infinity; A.tops.forEach(q => { if (!q.g && q.left > A.l && q.top < A.t) rb = Math.min(rb, q.left - m); });
  let tb = m, lg = A.l; A.tops.forEach(q => { if (q.g && q.right > A.l) { tb = Math.max(tb, q.bottom + m); lg = Math.max(lg, q.right + m); } }); // v1.24.6 : boutons du haut à gauche qui dépassent de la colonne (repris de vecteur-largage v0.32.1)
  const B = { l: A.l, t: tb, r: Math.min(A.r, rb), b: A.b };
  /* v1.24.7 : C = tout en haut, entre les boutons de gauche (leftcol) et ceux de droite. Avant, un bouton de gauche placé après la colonne (↷) passait pour un
     bouton de droite : B était trop étroite et la bande du haut restait vide, téléphone couché */
  const C = { l: lg, t: 14, r: B.r, b: A.b }; // 14 px : un drapeau ou un rond entier tient sous le bord de l'écran
  return [A, B, C].filter(q => q === A || (q.r - q.l >= 120 && q.t < A.t && (q !== C || tb > m)));
}
// Étiquettes (degrés, chiffres, hauteurs…) : leur débord en pixels au-delà de la figure est réservé en plus,
// sinon le cadrage serré les cache sous les boutons (« 180° » devenu « 80° », 20 nov. 2026)
const FIT_LABELS = '.glabel span, .plabel span, .seglbl span, .dot b, .barbIn'; /* 26/11 (Henri) : les barbules comptent aussi dans le zoom optimisé */
function labelOverhang(x0, x1, y0, y1) {
  const o = { l: 0, r: 0, t: 0, b: 0 }; if (!FIT_LABELS) return o;
  const c = map.getContainer().getBoundingClientRect();
  document.querySelectorAll(FIT_LABELS).forEach(el => {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    const lx0 = r.left - c.left, lx1 = r.right - c.left, ly0 = r.top - c.top, ly1 = r.bottom - c.top;
    if (el.classList.contains('barbIn') && (lx1 < x0 - 70 || lx0 > x1 + 70 || ly1 < y0 - 70 || ly0 > y1 + 70)) return; /* barbule d'un point laissé hors du cadrage : ignorée */
    o.l = Math.max(o.l, x0 - lx0); o.r = Math.max(o.r, lx1 - x1); o.t = Math.max(o.t, y0 - ly0); o.b = Math.max(o.b, ly1 - y1);
  });
  return o;
}
function fitFigure() {
  const pts = figurePoints(); if (pts.length < 2) return;
  map.invalidateSize({ animate: false }); // taille réelle de l'écran (portrait / paysage)
  const c0 = map.getCenter(), z0 = map.getZoom(); let best = null;
  freeRects().forEach(R => {
    map.setView(c0, z0, { animate: false }); fitInto(pts, R);
    if (!best || map.getZoom() > best.z + 0.01) best = { c: map.getCenter(), z: map.getZoom(), R };
  });
  map.setView(best.c, best.z, { animate: false });
  fitCheck(pts, best.R);
  redraw();
}
// Contrôle après cadrage : boîte réelle (points + étiquettes mesurées à l'écran) dans la zone choisie ; sinon on décale,
// et si elle est trop grande on dézoome d'un cran (photo d'Henri du 20 nov. : figure passée sous la colonne de boutons)
function fitCheck(pts, R) {
  for (let k = 0; k < 6; k++) {
    draw();
    const P = pts.map(p => map.latLngToContainerPoint(LL(p)));
    let x0 = Math.min(...P.map(p => p.x)), x1 = Math.max(...P.map(p => p.x)), y0 = Math.min(...P.map(p => p.y)), y1 = Math.max(...P.map(p => p.y));
    const o = labelOverhang(x0, x1, y0, y1); x0 -= o.l; x1 += o.r; y0 -= o.t; y1 += o.b;
    if (x1 - x0 > R.r - R.l + 1 || y1 - y0 > R.b - R.t + 1) { map.setZoom(map.getZoom() - 0.05, { animate: false }); continue; }
    const dx = x0 < R.l ? R.l - x0 : x1 > R.r ? R.r - x1 : 0, dy = y0 < R.t ? R.t - y0 : y1 > R.b ? R.b - y1 : 0;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    map.panBy([-dx, -dy], { animate: false });
  }
}
function fitInto(pts, R) {
  for (let pass = 0; pass < 3; pass++) { // 3 passes : les étiquettes sont remesurées après chaque zoom
    draw(); // étiquettes à jour pour ce zoom
    const P = pts.map(p => map.latLngToContainerPoint(LL(p)));
    const x0 = Math.min(...P.map(p => p.x)), x1 = Math.max(...P.map(p => p.x));
    const y0 = Math.min(...P.map(p => p.y)), y1 = Math.max(...P.map(p => p.y));
    const o = labelOverhang(x0, x1, y0, y1);
    const aw = Math.max(80, R.r - R.l - o.l - o.r), ah = Math.max(80, R.b - R.t - o.t - o.b);
    const k = Math.min(aw / Math.max(x1 - x0, 1), ah / Math.max(y1 - y0, 1));
    const z = Math.min(19, Math.floor((map.getZoom() + Math.log2(k)) * 20) / 20); // zoom au 1/20 près
    const centerLL = map.containerPointToLatLng([(x0 + x1) / 2, (y0 + y1) / 2]);
    map.setView(centerLL, z, { animate: false });
    // centre de la figure au centre de la zone libre, décalé du débord des étiquettes
    const S = map.getSize(), cx = S.x / 2, cy = S.y / 2, ax = (R.l + R.r + o.l - o.r) / 2, ay = (R.t + R.b + o.t - o.b) / 2;
    map.panBy([cx - ax, cy - ay], { animate: false });
  }
}


function updateInfo() {
  const f = figure();
  $('axisInfo').textContent = !hasTarget() ? 'Cible pas encore placée.'
    : !hasWind() ? 'Pas de vent : pas de prévision (réseau ?) et rien de forcé — bouton 🌬.'
    : `Vent ${isForced() ? 'forcé' : 'Internet'} du ${hdg(finalHeading())} (${cardOf(magOf(finalHeading()))}) · ${fmt1(windSpd())} m/s · finale au ${hdg(finalHeading())} · prépo ${current.side === 'D' ? 'à droite' : 'à gauche'} : ${Math.round(f.cur.d)} m en profondeur, ${Math.round(f.cur.s)} m de déport, ${Math.round(f.cur.h)} m de hauteur`;
}

// ---------- Interface ----------
// Élément absent (ex. page en cache d'une version plus ancienne) : on renvoie un élément fantôme
// plutôt que de planter toute l'appli.
function $(id) { return document.getElementById(id) || document.createElement('div'); }
function setBanner(t, own) { bannerOwn = !!own; /* own : consigne de l'appli elle-même, que draw() peut remplacer */ const b = $('banner'); if (!t) b.classList.add('hidden'); else { b.textContent = t; b.classList.remove('hidden', 'hasx'); addPlaceCancel(); } }
// Pendant un placement (toucher la carte), bouton « ✕ Annuler » dans le bandeau (21 nov. 2026, demande d'Henri)
function addPlaceCancel() {
  let p = null; try { p = placing; } catch (e) { return; } // placing pas encore déclaré au tout début
  const b = $('banner'); if (!p || b.querySelector('.bcancel')) return;
  const c = document.createElement('button'); c.className = 'bcancel'; c.textContent = '✕'; c.title = 'Annuler'; /* Henri : plus de gros bouton Annuler, une croix en haut à droite du bandeau */
  c.onclick = e => { e.stopPropagation(); cancelPlacing(); toast('Placement annulé'); };
  b.classList.add('hasx'); b.append(c);
}
function cancelPlacing() { placing = null; repAddOpen = false; placeBanner(); syncPlaceBtn(); redraw(); }
let toastT;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hidden'), 2800); }
const numFields = PROFILE_KEYS;
function fillInputs(only) {
  const p = current.params;
  (only || numFields).forEach(k => { const el = $('p_' + k); if (el && document.activeElement !== el) el.value = p[k] == null ? '' : String(p[k]).replace('.', ','); });
  if (only) return;
  syncQuick(); syncForced();
  $('zoneName').textContent = current.name + (current.id ? '' : ' (non enregistrée)');
  if (typeof syncElev === 'function' && Wind) { syncElev(); Wind.ensure(false); }
}
numFields.forEach(k => {
  $('p_' + k).addEventListener('input', e => {
    const v = parseFloat(String(e.target.value).trim().replace(',', '.'));
    if (isNaN(v)) return;
    current.params[k] = v; profile[k] = v; store.set('pa.profile', profile); // réglage de manœuvre : toutes les zones suivent
    zones.forEach(applyProfile); store.set('pa.zones', zones);
    persist(); redraw();
  });
  $('p_' + k).addEventListener('blur', () => fillInputs([k]));
});

// ± : le clavier décimal de l'iPhone n'a pas de signe moins → bouton qui inverse le signe de la profondeur (prépo de l'autre côté de la cible)
document.querySelectorAll('.pmBtn').forEach(b => b.addEventListener('click', () => {
  const k = b.dataset.k, v = -(+current.params[k] || 0);
  current.params[k] = v; profile[k] = v; store.set('pa.profile', profile);
  zones.forEach(applyProfile); store.set('pa.zones', zones);
  persist(); fillInputs([k]); redraw();
}));

// ---------- Bascules rapides sur la carte ----------
function syncQuick() {
  const sh = current.show;
  $('qSide').textContent = current.side === 'D' ? 'Prépo D ▶' : '◀ Prépo G';
  [['qSector', 'sector'], ['qPrepo', 'prepo'], ['qPath', 'path'], ['qReperes', 'reperes']].forEach(([id, k]) => $(id).classList.toggle('on', !!sh[k]));
  $('qTicks').classList.toggle('on', current.params.ticks !== false);
  $('qC20').classList.toggle('on', current.params.c20 !== false);
  $('qWind').innerHTML = hasWind() ? `🌬 ${hdg(finalHeading())}<br>${fmt1(windSpd())} m/s${isForced() ? ' ✎' : ''}` : '🌬 vent';
  $('qWind').classList.toggle('warn', !hasWind()); $('qWind').classList.toggle('forced', hasWind() && isForced());
  $('qWind').classList.toggle('on', !!Wind && Wind.isOpen());
  $('qUnforce').classList.toggle('hidden', !isForced());
}
function quick(fn, msg) { fn(); syncQuick(); persist(); redraw(); if (msg) toast(msg()); }
$('qSide').addEventListener('click', () => quick(() => { current.side = current.side === 'D' ? 'G' : 'D'; }, () => `Prépo à ${current.side === 'D' ? 'droite' : 'gauche'} (face à la cible, face au vent)`));
const SHOW_NAMES = { sector: 'Secteur de finale', prepo: 'Prépo', path: 'Chemin des prépos 0 → vent max', reperes: 'Repères' };
[['qSector', 'sector'], ['qPrepo', 'prepo'], ['qPath', 'path'], ['qReperes', 'reperes']].forEach(([id, k]) =>
  $(id).addEventListener('click', () => quick(() => { current.show[k] = !current.show[k]; }, () => `${SHOW_NAMES[k]} ${current.show[k] ? 'affiché' : 'masqué'}`)));
$('qTicks').addEventListener('click', () => quick(() => { current.params.ticks = current.params.ticks === false; }, () => current.params.ticks ? 'Cercle des 100 m affiché' : 'Cercle des 100 m masqué'));
$('qC20').addEventListener('click', () => quick(() => { current.params.c20 = current.params.c20 === false; }, () => current.params.c20 ? 'Cercle des 20 m affiché' : 'Cercle des 20 m masqué'));

// ---------- Vent : prévision Internet (panneau commun aux 3 applis, wind.js) ou vent forcé ----------
Wind = WindPanel.make({
  app: 'pa', decl: () => declHere(),
  where: () => { const c = current.target || current.center; return c ? { id: current.id, lat: c.lat, lng: c.lng } : null; },
  onChange: () => { syncForced(); syncQuick(); syncElev(); redraw(); }, onToggle: () => { syncForced(); syncQuick(); }
});
// ---------- Altitude du terrain (20 nov. 2026, même endroit dans les 3 applis : onglet Zones) ----------
// Automatique = altitude donnée par la prévision Open-Meteo au point de la zone ; corrigeable à la main (vide = auto)
const ftOf = m => Math.round(m / 0.3048);
function syncElev() {
  const e = Wind && Wind.elev ? Wind.elev() : null;
  if (e != null && current.elevAuto !== e) { current.elevAuto = e; persist(); }
  const a = typeof current.elevAuto === 'number' ? `automatique : ${current.elevAuto} m (${ftOf(current.elevAuto)} ft)` : 'automatique : inconnue (pas encore de prévision)';
  const m = typeof current.elevManual === 'number' ? ` · retenue : ${current.elevManual} m (${ftOf(current.elevManual)} ft)` : '';
  $('elevAuto').textContent = a + m;
  if (document.activeElement !== $('z_elev')) $('z_elev').value = typeof current.elevManual === 'number' ? current.elevManual : '';
}
$('z_elev').addEventListener('change', e => { const raw = e.target.value.trim(), v = parseFloat(raw.replace(',', '.')); current.elevManual = raw === '' || isNaN(v) ? null : Math.round(v); persist(); syncElev(); });

const numIn = el => parseFloat(String(el.value).replace(',', '.'));
function syncForced() {
  const w = windNow(), n = netWind(), fd = typeof current.forceDir === 'number', fs = typeof current.forceSpd === 'number';
  if (document.activeElement !== $('f_dir')) $('f_dir').value = w ? magOf(w.dir) : fd ? magOf(current.forceDir) : '';
  if (document.activeElement !== $('f_spd')) $('f_spd').value = w ? fmt1(w.spd) : fs ? fmt1(current.forceSpd) : '';
  $('f_state').innerHTML = !n && fd !== fs ? `<b class="warn">pas de prévision : indique aussi la ${fd ? 'force' : 'direction'}</b>` : fd && fs ? '<b class="warn">forcé (direction et force)</b>'
    : fd ? '<b class="warn">direction forcée</b>, force d\'Internet'
    : fs ? '<b class="warn">force forcée</b>, direction d\'Internet'
    : n ? `Internet : vent à 10 m, ${Wind.fmtWhen(Wind.when)}` : 'aucun : pas de prévision et rien de forcé';
  $('f_clear').classList.toggle('hidden', !isForced());
}
function setForce(dir, spd) {
  if (dir !== undefined) current.forceDir = dir == null ? null : n360(dir);
  if (spd !== undefined) current.forceSpd = spd == null ? null : Math.max(0, Math.round(spd * 10) / 10);
  persist(); syncForced(); syncQuick(); redraw();
}
function clearForce() { setForce(null, null); toast('Vent d\'Internet (prévision)'); }
$('qWind').addEventListener('click', () => { if (Wind.isOpen()) { Wind.close(); WindPick.sync(); } else { WindPick.reset(); Wind.open(); } });
/* Tableau des vents : point choisi sur la carte (windpick.js, 21 nov. 2026) ; par défaut, la zone */
WindPick.init({ map, isOpen: () => Wind.isOpen(), open: () => Wind.open(), close: () => Wind.close(), onPick: p => Wind.setPoint(p), restoreBanner: () => placeBanner() });
$('qUnforce').addEventListener('click', clearForce);
$('f_clear').addEventListener('click', clearForce);
$('f_dir').addEventListener('change', e => { const v = numIn(e.target); if (!isNaN(v)) setForce(v + declHere()); }); // saisie en magnétique, gardée en vrai
$('f_spd').addEventListener('change', e => { const v = numIn(e.target); if (!isNaN(v)) setForce(undefined, v); });
['f_dir', 'f_spd'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); }));
Wind.ensure(false);

// ---------- Placement : cible et repères, en touchant la carte ou à ma position GPS ----------
function syncPlaceBtn() {
  $('btnPlaceT').classList.toggle('on', placing === 'T');
  $('btnPlaceR').classList.toggle('on', placing === 'R');
  const open = placing === 'R' && repAddOpen;
  if (!open) repAddOpen = false;
  $('qRepAdd').classList.toggle('on', open || repMenu); $('repAddPop').classList.toggle('hidden', !repMenu);
  if (repMenu) { // ◆, 📡 et rose des vents à droite du ＋◆, l'un sous l'autre
    const r = $('qRepAdd').getBoundingClientRect(), pop = $('repAddPop');
    pop.style.left = `${Math.round(r.right + 6)}px`; pop.style.top = `${Math.round(Math.max(hautMin(), Math.min(r.top + r.height / 2 - 22, innerHeight - pop.offsetHeight - 8)))}px`; /* 28/12/2026 : téléphone couché, la rose des vents sortait de l'écran */
  }
}
// ＋◆ des repères (26 nov. 2026, demandes d'Henri, v1.13.2) : un appui ouvre un menu de deux boutons :
// ◆ = repère libre (puis toucher la carte = repère là, ou un des deux points de la mesure = repère exactement dessus) ;
// 📡 = repère à ma position GPS. La mesure n'est NI effacée NI quittée (ni à l'appui, ni après la pose).
// 2e appui sur ＋◆ (menu ouvert ou pose en attente) = annuler ; toucher ailleurs ferme le menu.
var repMenu = false, repCard = false; // repCard : le repère en cours de pose est un « point cardinal » (v1.19.0)
$('qRepAdd').addEventListener('click', () => {
  if (repMenu || (placing === 'R' && repAddOpen)) { repMenu = false; if (placing === 'R') placing = null; repAddOpen = false; placeBanner(); syncPlaceBtn(); return; }
  if (!hasTarget()) return toast('Place d\'abord la cible');
  repMenu = true; syncPlaceBtn();
});
$('qRepFree').addEventListener('click', () => { repMenu = false; repCard = false; placing = 'R'; repAddOpen = true; placeBanner(); syncPlaceBtn(); }); // la mesure reste affichée
$('qRepCard').addEventListener('click', () => { repMenu = false; repCard = true; placing = 'R'; repAddOpen = true; placeBanner(); syncPlaceBtn(); }); /* v1.19.0 : repère nommé N, S, E ou O */
$('qRepGps').addEventListener('click', () => gpsHere($('qRepGps'), p => { repMenu = false; syncPlaceBtn(); addRepere(p); }));
document.addEventListener('pointerdown', e => { if (repMenu && !$('repAddPop').contains(e.target) && !$('qRepAdd').contains(e.target)) { repMenu = false; syncPlaceBtn(); } }, true);
function endRepAdd() { repMenu = false; placing = null; repAddOpen = false; placeBanner(); syncPlaceBtn(); }
/* v1.20.0 (Henri, 28 nov. 2026) : depuis ＋◆ (◆ libre ou rose des vents), on RESTE en pose : chaque toucher pose un repère, autant qu'il en faut ;
   on sort en touchant ＋◆ (ou ✕ du bandeau). Points cardinaux : sortie automatique quand N, E, S et O existent tous. */
function cardMissing() { const have = new Set(current.reperes.filter(r => r.card && !r.name).map(repCardOf)); return CARD4.filter(c => !have.has(c)); }
function repKeepGoing(card) {
  if (card && !cardMissing().length) { endRepAdd(); toast('Les 4 points cardinaux sont posés'); return; }
  placing = 'R'; repAddOpen = true; placeBanner(); syncPlaceBtn();
}
function measPtNear(ll) { // point de mesure à moins de 22 px de l'endroit touché, sinon null
  const P = map.latLngToContainerPoint(LL(ll)); let best = null, bd = 22;
  ['a', 'b'].forEach(k => { if (!meas[k]) return; const d = P.distanceTo(map.latLngToContainerPoint(LL(meas[k]))); if (d < bd) { bd = d; best = { lat: meas[k].lat, lng: meas[k].lng }; } });
  return best;
}
function placeBanner() { measPause(); if (typeof Undo !== 'undefined') Undo.later(); /* ouvrir, avancer ou fermer une pose est une action (undoMode) */ setBanner(!placing ? null : placing === 'T' ? 'Touche la carte pour placer la cible.' : repAddOpen ? (repCard ? `Points cardinaux : touche tes repères sur la carte (N, S, E ou O selon leur direction depuis la cible). ${cardMissing().length ? 'Manquent : ' + cardMissing().join(', ') : 'Les 4 sont déjà posés'}. ＋◆ pour finir.` : (meas.a ? 'Repères : touche la carte ou un point de la mesure, autant que tu veux.' : 'Repères : touche la carte, autant que tu veux.') + ' ＋◆ pour finir.') : 'Touche la carte pour placer le repère.', true);
  if (placing === 'T') bannerBtns([{ t: '📡 Ma position', fn: () => gpsHere($('btnGpsT'), async p => { if (placing !== 'T' || !(await askZoneName()) || placing !== 'T') return false; placing = null; syncPlaceBtn(); placeBanner(); map.setView(LL(p), Math.max(map.getZoom(), 17)); setTarget(p); }) }]); }
/* v1.17.0 (26 nov. 2026, Henri) : boutons dans le bandeau jaune (comme le pas à pas d'ISV) ; « ✓ … » en vert */
function bannerBtns(btns) {
  const b = $('banner'); if (b.classList.contains('hidden')) return;
  const row = document.createElement('div'); row.className = 'bbtns';
  btns.forEach(x => { const k = document.createElement('button'); k.textContent = x.t; if (x.ok) k.className = 'ok'; k.onclick = e => { e.stopPropagation(); x.fn(); }; row.append(k); });
  b.insertBefore(row, b.querySelector('.bcancel'));
}
['T', 'R'].forEach(k => $('btnPlace' + k).addEventListener('click', () => {
  if (placing === k) { placing = null; placeBanner(); syncPlaceBtn(); return; } // 2e appui : annule
  if (k === 'R' && !hasTarget()) return toast('Place d\'abord la cible');
  measSusp = null; /* v1.24.2, v1.24.7 : poser un repère ou la cible n'efface jamais la mesure */
  repAddOpen = false; placing = k; syncPlaceBtn(); placeBanner(); closeSheet();
}));
function gpsHere(btn, then) {
  if (!navigator.geolocation) return toast('Géolocalisation indisponible');
  const old = btn.innerHTML, z0 = current.id; btn.textContent = btn.id === 'qRepGps' ? '…' : '📡 Position…'; btn.disabled = true;
  navigator.geolocation.getCurrentPosition(async pos => {
    btn.innerHTML = old; btn.disabled = false;
    const acc = Math.round(pos.coords.accuracy || 0);
    if (current.id !== z0) return toast('Zone changée entre-temps : ta position n\'a pas été utilisée'); /* 28/12/2026 : elle remplaçait la cible de l'autre zone */
    if ((await then({ lat: pos.coords.latitude, lng: pos.coords.longitude })) === false) return;
    if (acc) setTimeout(() => toast(`Position prise (précision GPS ± ${acc} m)`), 2900);
  }, () => { btn.innerHTML = old; btn.disabled = false; toast('Position refusée ou indisponible'); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}
$('btnGpsT').addEventListener('click', async () => { if (!(await askZoneName())) return; gpsHere($('btnGpsT'), p => { closeSheet(); map.setView(LL(p), Math.max(map.getZoom(), 17)); setTarget(p); }); });
$('btnGpsR').addEventListener('click', () => { if (!hasTarget()) return toast('Place d\'abord la cible'); gpsHere($('btnGpsR'), p => { closeSheet(); addRepere(p); }); });

// ---------- Mesure : cap et distance entre deux points touchés (dans l'ordre) ----------
const measLayer = L.layerGroup().addTo(map);
var meas = { active: false, a: null, b: null, ma: null, mb: null, line: null, halo: null, lbl: null };
function capDeg(a, b) { // cap initial (orthodromie) de a vers b, en degrés
  const r = Math.PI / 180, f1 = a.lat * r, f2 = b.lat * r, dl = (b.lng - a.lng) * r;
  const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return (Math.atan2(y, x) / r + 360) % 360;
}
function fmtDist(m) { return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2).replace('.', ',')} km`; }
function measBox(t) { const b = $('measureBox'); if (!t) b.classList.add('hidden'); else { b.innerHTML = t; b.classList.remove('hidden'); } }
var measSusp = null; /* placement mis de côté pendant la mesure 📏 */
/* v1.24.7 (Henri, 27/12/2026) : poser un point n'efface plus la mesure. Elle se met en pause pendant la pose (ou le calage d'une photo) : ses points restent
   affichés, la carte et les autres points répondent à la pose, sa consigne inachevée est cachée ; elle reprend ensuite. Seuls 📏 et un changement de zone l'effacent. */
var measHold = false;
function measPause(hold) {
  if (hold !== undefined) measHold = hold;
  if (!meas || !meas.active) return;
  const on = !placing && !measHold;
  map.getContainer().classList.toggle('measuring', on);
  if (measHold) measBox(null); else if (meas.b) updateMeasure(); else measBox(on ? `Mesure : touche le <b>${meas.a ? '2e' : '1er'} point</b>` : null);
}
function stopMeasure() {
  Object.assign(meas, { active: false, a: null, b: null, ma: null, mb: null, line: null, halo: null, lbl: null });
  map.getContainer().classList.remove('measuring');
  measLayer.clearLayers(); measBox(null); $('qMeasure').classList.remove('on'); if (typeof Undo !== 'undefined') Undo.later();
  if (measSusp) { placing = measSusp; measSusp = null; placeBanner(); syncPlaceBtn(); redraw(); toast('Retour au placement en cours'); }
}
/* ↶ ↷ remettent la mesure telle qu'elle était (undoMode) */
function measRestore(ms) {
  Object.assign(meas, { active: !!ms, a: null, b: null, ma: null, mb: null, line: null, halo: null, lbl: null }); measLayer.clearLayers(); measBox(null);
  $('qMeasure').classList.toggle('on', !!ms); map.getContainer().classList.toggle('measuring', !!ms); if (!ms) return;
  if (ms.a) { meas.a = ms.a; meas.ma = measMarker('a'); } if (ms.b) { meas.b = ms.b; meas.mb = measMarker('b'); updateMeasure(); }
}
$('qMeasure').addEventListener('click', () => {
  if (meas.active) { stopMeasure(); return; }
  if (placing) { measSusp = placing; placing = null; placeBanner(); syncPlaceBtn(); redraw(); } /* 22 nov. 2026 (Henri) : mesure possible pendant un placement, il reprend en quittant la mesure */
  meas.active = true; $('qMeasure').classList.add('on'); map.getContainer().classList.add('measuring');
  measBox('Mesure : touche le <b>1er point</b>'); Undo.later();
});
// Points de mesure déplaçables (comme les portes) : la mesure se met à jour pendant le glissement
const measIcon = L.divIcon({ className: 'measpt', iconSize: [34, 34], iconAnchor: [17, 17], html: '<span></span>' });
function measMarker(key) {
  const m = L.marker(LL(meas[key]), { draggable: false, icon: measIcon, zIndexOffset: 900 }).addTo(measLayer);
  m.on('click', ev => { if (placing !== 'R') { if (placing || bannerHeld()) { L.DomEvent.stopPropagation(ev); map.fire('click', { latlng: L.latLng(meas[key].lat, meas[key].lng) }); } return; } L.DomEvent.stopPropagation(ev); const p = { lat: meas[key].lat, lng: meas[key].lng }, cont = repAddOpen, card = cont && repCard; if (!cont) endRepAdd(); addRepere(p, card); if (cont) repKeepGoing(card); }); // ＋◆ puis appui sur un point de la mesure
  longPressDrag(m, ll => { meas[key] = ll; updateMeasure(); }, () => { const q = snapMeasure(meas[key]); if (q !== meas[key]) { meas[key] = q; m.setLatLng([q.lat, q.lng]); updateMeasure(); } Undo.later(); });
  return m;
}
function updateMeasure() {
  if (!meas.a || !meas.b) return;
  const a = meas.a, b = meas.b, d = map.distance(LL(a), LL(b)), c = capDeg(a, b), mid = [(a.lat + b.lat) / 2, (a.lng + b.lng) / 2];
  const txt = `${hdg(c)} · ${fmtDist(d)}`;
  if (!meas.line) {
    meas.halo = L.polyline([LL(a), LL(b)], { color: '#000', weight: 3.5, opacity: .5, interactive: false }).addTo(measLayer);
    meas.line = L.polyline([LL(a), LL(b)], { color: '#00e5ff', weight: 2, dashArray: '8 6', interactive: false }).addTo(measLayer);
    meas.lbl = L.marker(mid, { interactive: false, icon: L.divIcon({ className: 'measlbl', iconSize: [0, 0], html: `<span>${txt}</span>` }) }).addTo(measLayer);
  } else {
    meas.halo.setLatLngs([LL(a), LL(b)]); meas.line.setLatLngs([LL(a), LL(b)]); meas.lbl.setLatLng(mid);
    const el = meas.lbl.getElement && meas.lbl.getElement(); if (el) el.querySelector('span').textContent = txt;
  }
  measBox(`<b>Cap ${hdg(c)} · ${fmtDist(d)}</b><br><small>Appui long sur un point puis glisse pour ajuster · 📏 = effacer</small>`);
}
// Pendant la mesure (21 nov. 2026, demande d'Henri) : les autres points ne réagissent plus au doigt (classe « measuring »
// sur la carte, voir style.css), et un point de mesure posé à moins de 22 px d'un point existant se cale exactement dessus.
function snapMeasure(p) {
  const P = map.latLngToContainerPoint([p.lat, p.lng]); let best = p, bd = 22;
  map.eachLayer(l => {
    if (measLayer.hasLayer(l) || !l.getLatLng || (L.Circle && l instanceof L.Circle)) return;
    if (l instanceof L.Marker) { const sz = l.options.icon && l.options.icon.options && l.options.icon.options.iconSize; if (!sz || !(+sz[0] > 0)) return; } // étiquettes : pas de cible
    else if (!(l instanceof L.CircleMarker)) return;
    const ll = l.getLatLng(), d = P.distanceTo(map.latLngToContainerPoint(ll));
    if (d < bd) { bd = d; best = { lat: ll.lat, lng: ll.lng }; }
  });
  return best;
}
function measureClick(p) {
  p = snapMeasure(p); Undo.later();
  if (!meas.a) { meas.a = p; meas.ma = measMarker('a'); measBox('Mesure : touche le <b>2e point</b>'); return; }
  if (!meas.b) { meas.b = p; meas.mb = measMarker('b'); updateMeasure(); }
  // une fois les deux points posés, on les déplace au doigt ; un appui sur la carte ne fait rien
}

map.on('click', e => {
  if (Date.now() < suppressClickUntil) return; // fin d'un déplacement de point : pas un appui
  if ((typeof Photo !== 'undefined') && Photo.onMapClick(e)) return; // calage d'une photo aérienne en cours
  if ((typeof WindPick !== 'undefined') && WindPick.onMapClick(e)) return; // point choisi pour le tableau des vents
  if ((typeof Calib !== 'undefined') && Calib.onMapClick(e)) return; /* v1.16.0 : étalonnage de la manœuvre */
  if (!placing && meas.active) { measureClick({ lat: e.latlng.lat, lng: e.latlng.lng }); return; }
  if (!placing) return;
  if (!current.id) { if (!namingZone) { namingZone = true; askZoneName().then(ok => { namingZone = false; if (ok) map.fire('click', e); }); } return; } // nom d'abord, puis le point
  const k = placing, p = (k === 'R' && measPtNear(e.latlng)) || { lat: e.latlng.lat, lng: e.latlng.lng }, cont = k === 'R' && repAddOpen, card = cont && repCard;
  if (cont) { addRepere(p, card); repKeepGoing(card); return; } /* v1.20.0 : pose à la suite depuis ＋◆ */
  placing = null; repAddOpen = false; placeBanner(); syncPlaceBtn();
  if (k === 'T') setTarget(p); else addRepere(p, card);
});

map.on('zoomend', redraw);
(function delayTouchRotate() {
  const TG = map.touchGestures; if (!TG || !TG._onTouchStart) return;
  const ROT_HOLD_MS = 300, ROT_TOL = 12; // doigts quasi immobiles pendant 0,3 s → la rotation s'active
  const cp = t => map.mouseEventToContainerPoint(t);
  const origStart = TG._onTouchStart, origMove = TG._onTouchMove;
  TG._onTouchStart = function (e) {
    origStart.call(this, e);
    this._rotPending = null;
    if (this._rotating) { // le plug-in voulait tourner tout de suite : on met en attente
      this._rotating = false;
      this._rotPending = { t: Date.now(), p1: cp(e.touches[0]), p2: cp(e.touches[1]) };
    }
  };
  TG._onTouchMove = function (e) {
    const rp = this._rotPending;
    if (rp && e.touches && e.touches.length === 2) {
      const p1 = cp(e.touches[0]), p2 = cp(e.touches[1]);
      const d = Math.max(p1.distanceTo(rp.p1), p2.distanceTo(rp.p2));
      if (d > ROT_TOL) {
        if (Date.now() - rp.t >= ROT_HOLD_MS) { // doigts restés immobiles assez longtemps : on tourne
          const v = rp.p1.subtract(rp.p2);
          this._startTheta = Math.atan(v.x / v.y);
          this._startBearing = map.getBearing() + (v.y < 0 ? 180 : 0);
          this._rotating = true;
        }
        this._rotPending = null; // sinon : déplacement / zoom à deux doigts, sans rotation
      }
    }
    return origMove.call(this, e);
  };
  TG.disable(); TG.enable(); // ré-abonne les écouteurs aux versions modifiées
})();
// Rotation du téléphone : Leaflet doit relire la taille de l'écran
setTimeout(() => { if (!current.id && (current.target)) askZoneName('Ta zone en cours n\'est pas enregistrée. Donne-lui un nom pour la garder (elle s\'enregistre ensuite toute seule) :'); }, 1500);

// Rotation portrait ↔ paysage : recadrage automatique, une fois la rotation finie (iOS envoie plusieurs « resize »
// pendant l'animation : un recadrage trop tôt utilisait une taille d'écran intermédiaire → figure minuscule en paysage)
let lastLand = innerWidth > innerHeight, fitT = 0, fitPending = false;
function onResize() {
  clearTimeout(fitT);
  const land = innerWidth > innerHeight; if (land !== lastLand) { lastLand = land; fitPending = true; }
  fitT = setTimeout(() => {
    map.invalidateSize({ animate: false });
    if (fitPending) { fitPending = false; if (figurePoints().length >= 2) { fitFigure(); setTimeout(() => { map.invalidateSize({ animate: false }); fitFigure(); }, 700); } }
  }, 500);
}
['resize', 'orientationchange'].forEach(ev => window.addEventListener(ev, onResize));
if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);

let sheetSize = 'full';
function setSheetSize(sz) { sheetSize = sz; $('sheet').classList.toggle('mini', sz === 'mini'); $('sheet').classList.toggle('full', sz === 'full'); }
(function sheetGrab() {
  const g = $('grab'); let y0 = null, moved = false;
  const start = y => { y0 = y; moved = false; };
  const end = y => {
    if (y0 === null) return; const dy = y - y0; y0 = null;
    if (Math.abs(dy) < 12) { setSheetSize(sheetSize === 'full' ? 'mini' : 'full'); return; } // simple toucher : bascule
    if (dy < 0) setSheetSize('full');                                        // vers le haut : grand
    else if (sheetSize === 'full') setSheetSize('mini');                     // vers le bas : réduit…
    else closeSheet();                                                       // …puis fermé
  };
  g.addEventListener('touchstart', e => start(e.touches[0].clientY), { passive: true });
  g.addEventListener('touchend', e => end(e.changedTouches[0].clientY));
  g.addEventListener('mousedown', e => start(e.clientY));
  window.addEventListener('mouseup', e => end(e.clientY));
})();
let lastTab = 'reglages';
function openSheet(tab) {
  lastTab = tab;
  $('sheet').classList.remove('hidden'); setSheetSize(sheetSize);
  document.querySelectorAll('.tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  ['reglages', 'pilote'].forEach(t => $('tab-' + t).classList.toggle('hidden', t !== tab));
  if (tab === 'reglages') renderZones();
}
function closeSheet() { $('sheet').classList.add('hidden'); }
// Les deux boutons en haut à gauche ouvrent leur onglet ; second appui sur le même = fermer
function toggleTab(t) { if (!$('sheet').classList.contains('hidden') && lastTab === t) closeSheet(); else openSheet(t); }
$('btnManeuver').addEventListener('click', () => toggleTab('pilote'));
$('btnZones').addEventListener('click', () => toggleTab('reglages'));
$('btnClose').addEventListener('click', closeSheet);
document.querySelectorAll('.tabs [data-tab]').forEach(b => b.addEventListener('click', () => openSheet(b.dataset.tab)));


// Petite fenêtre : texte, champ facultatif, et un 3e bouton facultatif (renvoie 'DELETE')
function ask(text, def, delLabel) {
  return new Promise(res => {
    $('dlgText').textContent = text; $('dlgInput').value = def || ''; $('dialog').classList.remove('hidden');
    $('dlgInput').classList.toggle('hidden', def === undefined);
    $('dlgDel').classList.toggle('hidden', !delLabel); $('dlgDel').textContent = delLabel || '';
    const done = v => { $('dialog').classList.add('hidden'); $('dlgOk').onclick = $('dlgCancel').onclick = $('dlgDel').onclick = null; res(v); };
    $('dlgOk').onclick = () => done(def === undefined ? true : $('dlgInput').value.trim());
    $('dlgCancel').onclick = () => done(null);
    $('dlgDel').onclick = () => done('DELETE');
    if (def !== undefined && !delLabel) setTimeout(() => $('dlgInput').focus(), 50);
  });
}

// ---------- Zones ----------
function renderZones() {
  const ul = $('zoneList'); ul.innerHTML = '';
  if (!zones.length) ul.innerHTML = '<li class="mut">Aucune zone enregistrée.</li>';
  zones.forEach(z => {
    const li = document.createElement('li');
    li.className = z.id === current.id ? 'cur' : ''; li.dataset.id = z.id;
    li.innerHTML = `<span class="zhandle" title="Glisser pour réordonner">≡</span><span class="zn">${esc(z.name)}</span>`;
    // Appui sur le nom = ouvrir la zone (carte centrée et cadrée comme ⤢)
    li.querySelector('.zn').onclick = () => loadZone(z.id);
    const off = document.createElement('span'); off.className = 'zoff';
    if (dlProgress[z.id]) off.innerHTML = `<small>⬇︎ ${dlProgress[z.id]}</small>`;
    else if (z.offline) {
      off.innerHTML = `<small>hors-ligne</small>`;
      const rm = document.createElement('button'); rm.className = 'zoffdel'; rm.textContent = '🗑'; rm.title = 'Supprimer les photos hors-ligne';
      rm.onclick = e => { e.stopPropagation(); removeOffline(z.id); };
      off.append(rm);
    } else if (z.target) {
      const dl = document.createElement('button'); dl.className = 'zoffdel'; dl.textContent = '⬇︎ hors-ligne'; dl.title = 'Télécharger les photos pour le hors-ligne';
      dl.onclick = e => { e.stopPropagation(); downloadOffline(z.id); };
      off.append(dl);
    }
    li.querySelector('.zn').append(off);
    const ren = document.createElement('button'); ren.textContent = '✎'; ren.onclick = async () => {
      const n = await ask('Nouveau nom :', z.name); if (!n) return;
      if (current.id !== z.id) { const old = z.name, put = v => { const q = zones.find(x => x.id === z.id); if (!q) return; q.name = v; store.set('pa.zones', zones); renderZones(); }; put(n); Undo.step(() => put(old), () => put(n)); return; } /* zone non ouverte : ↶ la renomme aussi */
      z.name = n; if (current.id === z.id) current.name = n; store.set('pa.zones', zones); persist(); fillInputs(); renderZones();
    };
    const del = document.createElement('button'); del.textContent = '🗑'; del.onclick = async () => {
      if (!(await ask(`Supprimer « ${z.name} » ?`))) return;
      zones = zones.filter(x => x.id !== z.id); store.set('pa.zones', zones); Fonds.dropZone(z); /* photos géoréférencées et fonds importés de la zone */
      if (current.id === z.id) { // la zone affichée disparaît : carte vide, au même endroit
        leaveModes(); measSusp = null; stopMeasure(); current = newZone(map.getCenter()); applyProfile(current); current.zoom = map.getZoom();
        resetMarkers(); placing = null; persist(); fillInputs(); redraw();
      }
      renderZones();
    };
    li.append(ren, del); ul.append(li);
    zoneReorder(li, li.querySelector('.zhandle'));
  });
}
// Réordonner les zones : on tient la poignée ≡ et on glisse la ligne vers le haut ou le bas
function zoneReorder(li, handle) {
  let y0 = 0, dy = 0, active = false;
  handle.addEventListener('pointerdown', e => {
    e.preventDefault(); active = true; y0 = e.clientY; dy = 0;
    try { handle.setPointerCapture(e.pointerId); } catch (er) {}
    li.classList.add('zdrag');
  });
  handle.addEventListener('pointermove', e => {
    if (!active) return;
    dy = e.clientY - y0; li.style.transform = `translateY(${dy}px)`;
    const ul = li.parentNode, rows = [...ul.children].filter(x => x !== li && x.dataset.id);
    const yMid = li.getBoundingClientRect().top + li.offsetHeight / 2;
    const before = rows.find(r => { const b = r.getBoundingClientRect(); return yMid < b.top + b.height / 2; });
    const nextSib = before || null;
    if (li.nextSibling !== nextSib) { // la ligne change de place : on recale le point de départ pour qu'elle reste sous le doigt
      const top0 = li.getBoundingClientRect().top - dy;
      ul.insertBefore(li, nextSib);
      li.style.transform = ''; const top1 = li.getBoundingClientRect().top;
      y0 += top1 - top0; dy = e.clientY - y0; li.style.transform = `translateY(${dy}px)`;
    }
  });
  const end = () => {
    if (!active) return; active = false;
    li.classList.remove('zdrag'); li.style.transform = '';
    const order = [...li.parentNode.children].map(x => x.dataset.id).filter(Boolean);
    zones.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    store.set('pa.zones', zones);
  };
  handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
}
/* 28/12/2026 : changer de zone ferme l'étalonnage et le choix du point des vents, faits pour la zone d'avant (l'étalonnage validé ensuite faussait la manœuvre de toutes les zones) */
function leaveModes() { if (typeof Calib !== 'undefined' && Calib.isActive()) Calib.cancel(); if (typeof WindPick !== 'undefined') WindPick.reset(); }
function loadZone(id) {
  const z = zones.find(x => x.id === id); if (!z) return;
  leaveModes();
  current = upgrade(clone(z)); applyProfile(current);
  resetMarkers(); placing = null; setBanner(null); measSusp = null; stopMeasure();
  map.setBearing(current.bearing || 0);
  map.setView([current.center.lat, current.center.lng], Math.max(current.zoom || 17, 15));
  closeSheet(); fillInputs(); redraw(); if (hasTarget()) fitFigure(); persist();
}
// Zone jamais nommée (appli ouverte puis point posé directement) : on demande son nom AVANT le premier point,
// et elle s'enregistre ensuite toute seule (20 nov. 2026 — un saut avait été préparé dans une « Nouvelle zone (non enregistrée) »)
let namingZone = false;
async function askZoneName(msg) {
  if (current.id) return true;
  const n = await ask(msg || 'Nom de la zone (ex. Bouloc) ? Elle s\'enregistre ensuite toute seule.', current.name && current.name !== 'Nouvelle zone' ? current.name : '');
  if (!n || !String(n).trim()) return false;
  current.name = String(n).trim(); current.id = 'z' + Date.now(); current.updated = Date.now(); Undo.rekey();
  zones.push(clone(current)); store.set('pa.zones', zones); persist(); fillInputs(); renderZones();
  toast(`Zone « ${current.name} » enregistrée`); return true;
}
// Nouvelle zone : on choisit d'abord où aller (rester ici, ma position ou recherche), puis on place la cible
async function startNewZone(center, zoom) {
  $('nzDlg').classList.add('hidden');
  const n = await ask('Nom de la nouvelle zone (ex. Bouloc) :', ''); if (!n) return;
  leaveModes(); current = newZone(center); applyProfile(current); current.zoom = zoom || 17;
  current.name = n; current.id = 'z' + Date.now(); current.updated = Date.now();
  zones.push(clone(current)); store.set('pa.zones', zones);
  resetMarkers(); measSusp = null; stopMeasure();
  map.setView([center.lat, center.lng], current.zoom);
  placing = 'T'; fillInputs(); persist(); redraw(); closeSheet();
  toast(`« ${n} » créée : touche la carte pour placer la cible`);
}
$('btnNewZone').addEventListener('click', () => { $('searchResults').innerHTML = ''; $('nzDlg').classList.remove('hidden'); });
$('nzCancel').addEventListener('click', () => $('nzDlg').classList.add('hidden'));
$('nzMap').addEventListener('click', () => { const c = map.getCenter(); startNewZone({ lat: c.lat, lng: c.lng }, map.getZoom()); });
$('nzHere').addEventListener('click', () => {
  if (!navigator.geolocation) return toast('Géolocalisation indisponible');
  $('nzHere').textContent = '📍 Recherche de ta position…';
  navigator.geolocation.getCurrentPosition(pos => {
    $('nzHere').textContent = '📍 Ma position'; if ($('nzDlg').classList.contains('hidden')) return; /* 28/12/2026 : fenêtre fermée entre-temps */
    startNewZone({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 17);
  }, () => { $('nzHere').textContent = '📍 Ma position'; toast('Position refusée ou indisponible'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
});

// ---------- Recherche ----------
/* 28/12/2026, même fonction dans les quatre applis carte : degrés décimaux, minutes décimales, secondes (", '' ou sans signe), MGRS si la
   bibliothèque est là. Une partie du texte pas comprise → null, jamais une position devinée (avant : secondes ignorées, 950 m d'écart). */
function parseCoords(s0) {
  let s = String(s0 || '').trim(); if (!s) return null;
  const ok = (lat, lng) => (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) ? { lat, lng } : null;
  const d = s.replace(/[,;]/g, ' ').trim().split(/\s+/);
  if (d.length === 2 && d.every(x => /^-?\d+(\.\d+)?$/.test(x))) return ok(+d[0], +d[1]);
  const fr = /^(-?\d+),(\d+)(?:\s*;\s*|\s+)(-?\d+),(\d+)$/.exec(s); if (fr) return ok(+(fr[1] + '.' + fr[2]), +(fr[3] + '.' + fr[4])); /* virgules décimales : 44,3078 1,0811 */
  const mg = s.replace(/\s+/g, '').toUpperCase();
  if (typeof mgrs !== 'undefined' && /^\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z]{2}(\d\d){1,5}$/.test(mg)) { try { const q = mgrs.toPoint(mg); return ok(q[1], q[0]); } catch (e) { return null; } }
  s = s.replace(/(\d),(\d)/g, '$1.$2').toUpperCase().replace(/W/g, 'O').replace(/''|’’|′′/g, '"');
  const read = (num, val) => { const pre = /^[NSEO]/.test(s), re = new RegExp(pre ? '([NSEO])\\s*' + num : num + '\\s*([NSEO])', 'g'), parts = []; let bad = false;
    const rest = s.replace(re, (...a) => { const g = a.slice(1, -2), h = pre ? g.shift() : g.pop(), v = val(g); if (v == null) bad = true; parts.push({ h, v }); return ' '; });
    if (bad || parts.length !== 2 || /[^\s,;/-]/.test(rest)) return null;
    const la = parts.find(q => /[NS]/.test(q.h)), lo = parts.find(q => /[EO]/.test(q.h));
    return la && lo ? ok(la.v * (la.h === 'S' ? -1 : 1), lo.v * (lo.h === 'O' ? -1 : 1)) : null; };
  return read('(\\d{1,3}(?:\\.\\d+)?)\\s*°?', g => +g[0])
    || read("(\\d{1,3})\\s*[°\\s]\\s*(\\d{1,2}(?:\\.\\d+)?)\\s*['’′]?\\s*(?:(\\d{1,2}(?:\\.\\d+)?)\\s*[\"”″]?)?", g => (+g[1] < 60 && +(g[2] || 0) < 60 ? +g[0] + g[1] / 60 + (g[2] || 0) / 3600 : null));
}
async function doSearch() {
  const q = $('searchInput').value.trim(); if (!q) return;
  const ul = $('searchResults'); ul.innerHTML = '';
  const c = parseCoords(q);
  if (c) { startNewZone(c, 17); return; }
  // 1) Clubs FFP enregistrés dans l'appli (sans réseau), proposés en premier
  const clubs = typeof searchClubs === 'function' ? searchClubs(q) : [];
  clubs.forEach(k => {
    const li = document.createElement('li'); const b = document.createElement('button');
    b.className = 'res club'; b.innerHTML = `<b>🪂 ${esc(k.n)}</b><br><small>${esc(k.t || 'Club FFP')} · ${esc(k.v)}</small>`;
    b.onclick = () => startNewZone({ lat: k.lat, lng: k.lng }, 16);
    li.append(b); ul.append(li);
  });
  // 2) Puis la recherche de lieux habituelle
  const wait = document.createElement('li'); wait.className = 'mut'; wait.textContent = 'Recherche…'; ul.append(wait);
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=8&accept-language=fr&q=' + encodeURIComponent(q));
    const js = await r.json(); wait.remove();
    if (!js.length && !clubs.length) ul.innerHTML = '<li class="mut">Rien trouvé.</li>';
    js.forEach(x => {
      const li = document.createElement('li'); const b = document.createElement('button');
      b.className = 'res'; b.textContent = x.display_name;
      b.onclick = () => startNewZone({ lat: +x.lat, lng: +x.lon }, 16);
      li.append(b); ul.append(li);
    });
  } catch (e) { wait.textContent = clubs.length ? 'Autres lieux : pas de réseau.' : 'Recherche impossible (pas de réseau ?). Tu peux taper des coordonnées.'; }
}
$('btnSearch').addEventListener('click', doSearch);
$('searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });

// ---------- Position ----------
function locate(center) {
  if (!navigator.geolocation) { toast('Géolocalisation indisponible'); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    const ll = [pos.coords.latitude, pos.coords.longitude];
    if (posMarker) posMarker.setLatLng(ll);
    else posMarker = L.circleMarker(ll, { radius: 6, color: '#fff', weight: 1.5, fillColor: '#2f80ff', fillOpacity: 1 }).addTo(map);
    if (center) map.setView(ll, Math.max(map.getZoom(), 17));
  }, () => { if (center) toast('Position refusée ou indisponible'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
}
$('btnLocate').addEventListener('click', () => locate(true));

// Boussole : nord en haut. Bouton « Axe » : axe de finale vers le haut.
// leaflet-rotate : setBearing(b) tourne la carte de +b, donc le cap h est en haut avec b = -h.
const normB = x => ((x % 360) + 360) % 360, diffB = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
function setMapBearing(b, msg) { map.setBearing(b); current.bearing = b; syncCompass(); persist(); if (msg) toast(msg); }
$('btnNorth').addEventListener('click', () => setMapBearing(0, 'Nord en haut'));

// Bouton « Axe » : axe de finale vers le haut (cap de finale = direction d'où vient le vent)
$('btnAxisUp').addEventListener('click', () => {
  if (!hasWind()) return toast('Pas de vent : bouton 🌬');
  setMapBearing(normB(-finalHeading()), `Axe de finale (${hdg(finalHeading())}) vers le haut`);
});
$('btnFit').addEventListener('click', () => { if (hasTarget()) fitFigure(); else toast('Place d\'abord la cible'); });

// ---------- Images satellite (cache commun carte / hors-ligne / PDF) ----------
const tileUrl = (z, x, y, src) => tileUrlOf(z, x, y, src); /* fonds.js */
async function getTileBlob(url) {
  // Réponse lisible (CORS) obligatoire pour pouvoir dessiner l'image dans le PDF
  if ('caches' in window) {
    try {
      const c = await caches.open(TILE_CACHE); const hit = await c.match(url);
      if (hit && hit.type !== 'opaque') return await hit.blob();
      const r = await fetch(url, { mode: 'cors' });
      if (r.ok) { c.put(url, r.clone()).catch(() => {}); return await r.blob(); }
    } catch (e) { /* on tente sans cache */ }
  }
  const r = await fetch(url, { mode: 'cors' }); if (!r.ok) throw new Error('tuile'); return r.blob();
}
function tilesAround(center, radiusM, zmin, zmax, src) {
  const list = [];
  for (let z = zmin; z <= zmax; z++) {
    const n = Math.pow(2, z);
    const xt = lng => Math.floor((lng + 180) / 360 * n);
    const yt = lat => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
    const nw = Geo.fromLocal(center, { x: -radiusM, y: radiusM }), se = Geo.fromLocal(center, { x: radiusM, y: -radiusM });
    for (let x = xt(nw.lng); x <= xt(se.lng); x++) for (let y = yt(nw.lat); y <= yt(se.lat); y++) list.push(tileUrl(z, x, y, src));
  }
  return list;
}
// Photos gardées hors-ligne pour une zone : autour de la cible (700 m en détail, 2,5 km en large)
function offlineTiles(z, src) {
  const center = z.target || z.center;
  return [...new Set(tilesAround(center, 700, 12, 19, src).concat(tilesAround(center, 2500, 12, 16, src)))];
}
// Retirer le hors-ligne d'une zone : on efface ses photos, sauf celles qui servent à une autre zone gardée hors-ligne
async function removeOffline(id) {
  const z = id === current.id ? current : zones.find(x => x.id === id); if (!z) return;
  if (!(await ask(`Supprimer les photos hors-ligne de « ${z.name} » ? La zone reste enregistrée, la carte ne s'affichera plus qu'avec du réseau.`))) return;
  const keep = new Set();
  zones.filter(x => x.id !== id && x.offline).forEach(x => Object.keys(BASEMAPS).forEach(b => offlineTiles(x, b).forEach(u => keep.add(u))));
  let n = 0;
  if ('caches' in window) {
    const c = await caches.open(TILE_CACHE);
    for (const b of Object.keys(BASEMAPS)) for (const u of offlineTiles(z, b)) if (!keep.has(u) && await c.delete(u)) n++;
  }
  z.offline = null;
  const i = zones.findIndex(x => x.id === id); if (i >= 0) zones[i].offline = null;
  if (current.id === id) current.offline = null;
  store.set('pa.zones', zones); persist(); renderZones();
  toast(`Photos hors-ligne supprimées (${n})`);
}
const dlProgress = {}; // id de zone → « 120/1193 » pendant le téléchargement
async function downloadOffline(id) {
  if (!('caches' in window)) { toast('Hors-ligne non pris en charge ici'); return; }
  if (dlProgress[id]) return;
  const z = id === current.id ? current : zones.find(x => x.id === id); if (!z || !z.target) return;
  const uniq = [...new Set(Fonds.offlineSrc(z).flatMap(b => offlineTiles(z, b)))], total = uniq.length; /* 09/12/2026 : satellite, et en France photos IGN et Plan IGN */
  if (!(await ask(`Télécharger les photos de « ${z.name} » pour le hors-ligne : ${total} images, environ ${Math.round(total * 25 / 1024)} Mo ?`))) return;
  let done = 0, fail = 0; dlProgress[id] = `0/${total}`; renderZones();
  const worker = async () => {
    while (uniq.length) {
      const u = uniq.shift();
      try { await getTileBlob(u); } catch (e) { fail++; }
      done++; if (done % 20 === 0) { dlProgress[id] = `${done}/${total}`; renderZones(); }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  delete dlProgress[id];
  const date = new Date().toLocaleDateString('fr-FR');
  const i = zones.findIndex(x => x.id === id); if (i >= 0) { zones[i].offline = date; store.set('pa.zones', zones); }
  if (current.id === id) { current.offline = date; persist(); }
  renderZones();
  toast(fail ? `« ${z.name} » : ${fail} images manquées, relance plus tard pour compléter` : `« ${z.name} » disponible hors-ligne`);
  if (fail) { if (i >= 0) zones[i].offline = null; if (current.id === id) current.offline = null; store.set('pa.zones', zones); persist(); renderZones(); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}


// ---------- Export PDF ----------
let jsPdfLoading = null;
function loadJsPdf() {
  if (window.jspdf) return Promise.resolve();
  if (!jsPdfLoading) jsPdfLoading = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'vendor/jspdf.umd.min.js'; s.onload = res; s.onerror = rej; document.head.append(s);
  });
  return jsPdfLoading;
}
function dateStamp() { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; }
function safeName(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'zone'; }

// Le haut de la page = l'axe de finale (sens de vol face au vent, vers la cible)
function pdfUpBearing() { return finalHeading(); }

/* 28/12/2026 : le fond se charge en plusieurs secondes ; si la zone change pendant ce temps, le PDF mélangeait les deux */
function pdfSig() { return JSON.stringify(current, (q, v) => (['center', 'zoom', 'bearing', 'updated', 'vector', 'offline', 'elevAuto'].includes(q) ? undefined : v)); }
async function renderPdfCanvas() {
  const pts = figurePoints();
  const CRS = L.CRS.EPSG3857;
  const Z0 = 19; // pixels « monde » au zoom 19
  const th = pdfUpBearing() * Math.PI / 180, cosT = Math.cos(th), sinT = Math.sin(th);
  const P = pts.map(p => CRS.latLngToPoint(L.latLng(p.lat, p.lng), Z0));
  const c0 = { x: P.reduce((a, p) => a + p.x, 0) / P.length, y: P.reduce((a, p) => a + p.y, 0) / P.length };
  // Rotation monde → page : le cap « th » pointe vers le haut de la page
  const rot = q => { const dx = q.x - c0.x, dy = q.y - c0.y; return { x: dx * cosT + dy * sinT, y: -dx * sinT + dy * cosT }; };
  const unrot = r => ({ x: c0.x + r.x * cosT - r.y * sinT, y: c0.y + r.x * sinT + r.y * cosT });
  const R = P.map(rot);
  const minX = Math.min(...R.map(p => p.x)), maxX = Math.max(...R.map(p => p.x));
  const minY = Math.min(...R.map(p => p.y)), maxY = Math.max(...R.map(p => p.y));
  const fw = maxX - minX, fh = maxY - minY;
  // Portrait ou paysage : celui où la figure s'affiche le plus grand
  const fit = (W, H) => {
    const uu = W / 1000, lh = 12 * 1.5 * uu, band = Math.round(7.2 * lh);
    const availW = W * (1 - 2 * 0.1), availH = (H - band) * (1 - 2 * 0.08);
    return { W, H, band, s: Math.min(availW / Math.max(fw, 1), availH / Math.max(fh, 1)) };
  };
  const A = fit(3508, 2480), B = fit(2480, 3508);
  const landscape = A.s >= B.s;
  const { W, H, band, s } = landscape ? A : B;
  const fs = 12, lh = fs * 1.5 * (W / 1000);
  const cxr = (minX + maxX) / 2, cyr = (minY + maxY) / 2, mapCY = (H - band) / 2;
  const toPage = r => ({ x: W / 2 + (r.x - cxr) * s, y: mapCY + (r.y - cyr) * s });
  const toC = ll => toPage(rot(CRS.latLngToPoint(L.latLng(ll.lat, ll.lng), Z0)));
  const pageAngle = deg => deg * Math.PI / 180 - th; // un cap réel → angle sur la page (0 = haut)

  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, W, H);

  // Images satellite : zoom assez fin pour la résolution, au plus 19
  let z = Z0;
  while (z > 1 && s * Math.pow(2, Z0 - z) < 1) z--;
  const f = Math.pow(2, Z0 - z);
  const corners = [[0, 0], [W, 0], [0, H], [W, H]].map(([X, Y]) => unrot({ x: (X - W / 2) / s + cxr, y: (Y - mapCY) / s + cyr }));
  const wx0 = Math.min(...corners.map(p => p.x)) / f, wx1 = Math.max(...corners.map(p => p.x)) / f;
  const wy0 = Math.min(...corners.map(p => p.y)) / f, wy1 = Math.max(...corners.map(p => p.y)) / f;
  /* 09/12/2026 : le fond tel qu'il est affiché (fonds.js) : fond autour, 1er fond, 2e fond mélangé, fonds importés, photos géoréférencées */
  const tf = ctx => { ctx.translate(W / 2, mapCY); ctx.scale(s, s); ctx.translate(-cxr, -cyr); ctx.rotate(-th); ctx.translate(-c0.x, -c0.y); };
  const fails = await Fonds.paintPdf(g, { W, H, tf, toC, Z0, z, X0: wx0 * f, X1: wx1 * f, Y0: wy0 * f, Y1: wy1 * f, getTileBlob });

  // ---- Tracé ----
  const u = W / 1000;
  const pxPerM = ll => { const a = toC(ll), b = toC(Geo.fromLocal(ll, { x: 100, y: 0 })); return Math.hypot(b.x - a.x, b.y - a.y) / 100; };
  const shadowText = (txt, x, y, color, size, align) => {
    g.save(); g.font = `700 ${size * u}px -apple-system, Helvetica, Arial, sans-serif`; g.textBaseline = 'middle';
    const w = g.measureText(txt).width, m = 12 * u;
    if (!align) align = (x + w > W - m) ? 'right' : 'left';
    if (align === 'right' && x - w < m) x = m + w;
    if (align === 'left' && x + w > W - m) x = W - m - w;
    if (align === 'center') x = Math.min(Math.max(x, m + w / 2), W - m - w / 2);
    y = Math.min(Math.max(y, 20 * u), H - band - 14 * u);
    g.textAlign = align;
    g.lineWidth = size * u * 0.28; g.strokeStyle = isDark(color) ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.85)'; g.lineJoin = 'round'; g.strokeText(txt, x, y); g.fillStyle = color; g.fillText(txt, x, y); g.restore();
  };
  const dot = (ll, color, r) => {
    const c = toC(ll); g.save(); g.beginPath(); g.arc(c.x, c.y, r * u, 0, 2 * Math.PI); g.fillStyle = color; g.fill();
    g.lineWidth = 1.2 * u; g.strokeStyle = '#111'; g.stroke(); g.restore(); return c;
  };
  const fg = figure(), sh = current.show;
  if (fg) {
    if (current.params.c20 !== false) { // cercle des 20 m, pointillé blanc très fin
      const c = toC(current.target); g.save(); g.strokeStyle = '#fff'; g.globalAlpha = .9; g.lineWidth = .9 * u; g.setLineDash([2 * u, 4 * u]);
      g.beginPath(); g.arc(c.x, c.y, C20_R * pxPerM(current.target), 0, 2 * Math.PI); g.stroke(); g.restore();
    }
    if (current.params.ticks !== false) { // graduations autour de la cible
      const c = toC(current.target), Rr = ROSE_R * pxPerM(current.target);
      g.save(); g.strokeStyle = '#fff'; g.globalAlpha = .8; g.lineWidth = 1.4 * u; g.setLineDash([4 * u, 6 * u]);
      g.beginPath(); g.arc(c.x, c.y, Rr, 0, 2 * Math.PI); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      Geo.degTicks(Rr / u, 40).forEach(deg => { // degrés magnétiques
        const a = pageAngle(deg + declHere()), l = 11 * u;
        g.beginPath(); g.moveTo(c.x + Rr * Math.sin(a), c.y - Rr * Math.cos(a)); g.lineTo(c.x + (Rr - l) * Math.sin(a), c.y - (Rr - l) * Math.cos(a)); g.stroke();
        shadowText(`${deg}°`, c.x + (Rr + 16 * u) * Math.sin(a), c.y - (Rr + 16 * u) * Math.cos(a), '#fff', 11, 'center');
      });
      g.restore();
    }
    if (sh.sector) {
      g.save(); g.beginPath(); const T = toC(current.target); g.moveTo(T.x, T.y);
      fg.arc.forEach(ll => { const q = toC(ll); g.lineTo(q.x, q.y); }); g.closePath();
      g.strokeStyle = C_SECTOR; g.lineWidth = 2.4 * u; g.stroke(); g.restore();
      const a0 = toC(fg.axis[0]), a1 = toC(fg.axis[1]); g.save(); g.setLineDash([8 * u, 8 * u]); g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(a1.x, a1.y);
      g.strokeStyle = C_SECTOR; g.lineWidth = 1.6 * u; g.stroke(); g.restore(); // bissectrice, même dessin qu'à l'écran
    }
    if (sh.path) { // chemin 0 → vent max : bouton 0→7, indépendant du bouton Prépo
      g.save(); g.beginPath(); fg.path.forEach((q, i) => { const c = toC(q.ll); i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y); });
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 5 * u; g.stroke(); g.strokeStyle = C_PATH; g.lineWidth = 2.6 * u; g.stroke(); g.restore();
      fg.path.forEach(q => { const c = dot(q.ll, C_PATH, 3.2); shadowText(fmt1(q.wind), c.x + 8 * u, c.y - 8 * u, C_PATH, 11); });
    }
    if (sh.prepo) {
      if (fg.seg) { // même dessin qu'à l'écran (segment + barres de bout, hauteur au-delà d'un bout), trait plus épais
        const sg = segGeom(fg.seg, toC, TICK_FRAC, 0), a2 = toC(fg.seg[0]), b2 = toC(fg.seg[1]); g.save(); g.lineCap = 'round';
        g.beginPath(); g.moveTo(a2.x, a2.y); g.lineTo(b2.x, b2.y); sg.ticks.forEach(([p1, p2]) => { g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); });
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 6 * u; g.stroke();
        g.strokeStyle = C_PREPO; g.lineWidth = 3 * u; g.stroke(); g.restore();
        const txt = `${Math.round(fg.cur.h)} m`, rects = [], T = toC(current.target);
        rects.push({ l: T.x - 11 * u, r: T.x + 11 * u, t: T.y - 11 * u, b: T.y + 11 * u });
        if (sh.path) fg.path.forEach(q => { const c = toC(q.ll), w = textW(fmt1(q.wind), 11 * u); rects.push({ l: c.x + 8 * u, r: c.x + 8 * u + w, t: c.y - 15 * u, b: c.y - u }); });
        let roseR = 0;
        if (current.params.ticks !== false) {
          roseR = ROSE_R * pxPerM(current.target);
          Geo.degTicks(roseR / u, 40).forEach(deg => { const a = pageAngle(deg + declHere()), x = T.x + (roseR + 16 * u) * Math.sin(a), y = T.y - (roseR + 16 * u) * Math.cos(a), w = textW(`${deg}°`, 11 * u);
            rects.push({ l: x - w / 2, r: x + w / 2, t: y - 7 * u, b: y + 7 * u }); });
        }
        const pos = pickSegLabel(sg, textW(txt, 15 * u) + 4 * u, 18 * u, 7 * u, rects, figLines(fg, sh, toC, roseR).concat(sg.ticks));
        shadowText(txt, pos.x, pos.y, C_PREPO, 15, 'center');
      } else {
        const c = dot(fg.cur.ll, C_PREPO, 8.5);
        shadowText(`${Math.round(fg.cur.h)} m`, c.x + 14 * u, c.y, C_PREPO, 15);
      }
    }
  }
  // Cible
  { const c = toC(current.target); g.save();
    [[11, '#fff'], [8, C_TARGET], [4.5, '#fff'], [2, C_TARGET]].forEach(([r, col]) => { g.beginPath(); g.arc(c.x, c.y, r * u, 0, 2 * Math.PI); g.fillStyle = col; g.fill(); });
    g.lineWidth = 1.2 * u; g.strokeStyle = '#111'; g.beginPath(); g.arc(c.x, c.y, 11 * u, 0, 2 * Math.PI); g.stroke(); g.restore();
    { const up = upSide(toC); Barb.pdf(g, netWind(), current.target, toC, u, () => ({ x: c.x + up.x * 26 * u, y: c.y + up.y * 26 * u })); } /* v1.14.0 : barbule du vent au sol */ }
  // Repères : point + distance à la cible
  const pdfRepLabs = repLabels();
  if (sh.reperes) current.reperes.forEach(r => {
    const c = toC(r); g.save(); g.translate(c.x, c.y); g.rotate(Math.PI / 4);
    g.fillStyle = C_REP; g.strokeStyle = '#111'; g.lineWidth = 1.4 * u; g.fillRect(-5 * u, -5 * u, 10 * u, 10 * u); g.strokeRect(-5 * u, -5 * u, 10 * u, 10 * u); g.restore();
    shadowText(r.name ? `${r.name} · ${Math.round(repDist(r))} m` : (pdfRepLabs[r.id] || `${Math.round(repDist(r))} m`), c.x + 12 * u, c.y, C_REP, 13);
  });

  // ---- Flèche du nord (coin haut gauche) ----
  const nx = 85 * u, ny = 95 * u, na = pageAngle(0);
  g.save(); g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(nx, ny, 40 * u, 0, 2 * Math.PI); g.fill();
  g.translate(nx, ny); g.rotate(na);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -30 * u); g.lineTo(-12 * u, 12 * u); g.lineTo(0, 4 * u); g.lineTo(12 * u, 12 * u); g.closePath(); g.fill();
  g.restore();
  shadowText('N', nx + Math.sin(na) * 52 * u, ny - Math.cos(na) * 52 * u, '#fff', 13, 'center');

  // ---- Échelle graphique ----
  const by = H - band;
  /* max : largeur permise. Texte trop long (nom de zone surtout) : réduit jusqu'à 70 %, puis coupé par « … » ; avant, il passait par-dessus la colonne de droite */
  const tx = (s2, x, y, c, size, bold, align, max) => {
    const font = k => { g.font = `${bold ? 700 : 500} ${(size || fs) * k * u}px -apple-system, Helvetica, Arial, sans-serif`; };
    g.save(); font(1);
    if (max && g.measureText(s2).width > max) { font(Math.max(0.7, max / g.measureText(s2).width * 0.995)); if (g.measureText(s2).width > max) { let t = [...s2]; while (t.length > 1 && g.measureText(t.join('').trimEnd() + '…').width > max) t.pop(); s2 = t.join('').trimEnd() + '…'; } }
    g.fillStyle = c || '#eee'; g.textBaseline = 'middle'; g.textAlign = align || 'left'; g.fillText(s2, x, y); g.restore(); };
  const mppC = 1 / pxPerM(current.target);
  const target = W * 0.18 * mppC, nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].reduce((a, b) => (b <= target ? b : a), 5);
  const barW = nice / mppC, sx = 30 * u, sy = by - 28 * u;
  g.save(); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(sx - 10 * u, sy - 16 * u, barW + 90 * u, 32 * u);
  g.fillStyle = '#fff'; g.fillRect(sx, sy - 4 * u, barW, 8 * u); g.fillStyle = '#111'; g.fillRect(sx + barW / 2, sy - 3 * u, barW / 2 - 1 * u, 6 * u); g.restore();
  tx(`${nice} m`, sx + barW + 10 * u, sy, '#fff', 12, true);

  // ---- Bandeau d'informations ----
  g.save(); g.fillStyle = 'rgba(12,12,12,.82)'; g.fillRect(0, by, W, band); g.restore();
  const p = current.params, r0 = Math.round;
  const col1 = 30 * u, col2 = W * 0.5, cw1 = col2 - col1 - 14 * u, cw2 = W - col2 - 16 * u, l0 = by + lh * 1.1;
  tx(`${current.name}`, col1, l0, '#fff', fs * 1.3, true, null, cw1);
  tx(`${new Date().toLocaleDateString('fr-FR')} · secteur de finale ${p.sector}°`, col1, l0 + lh * 1.2, '#bbb', fs, false, null, cw1);
  if (fg) {
    tx(`Vent ${isForced() ? 'forcé' : 'Internet (' + Wind.fmtWhen(Wind.when) + ')'} du ${hdg(finalHeading())} (${cardOf(magOf(finalHeading()))}) · ${fmt1(windSpd())} m/s · finale au ${hdg(finalHeading())}`, col1, l0 + lh * 2.4, C_SECTOR, fs, true, null, cw1);
    tx(`Prépo ${current.side === 'D' ? 'à droite' : 'à gauche'} : ${r0(fg.cur.d)} m prof. · ${r0(fg.cur.s)} m déport · ${r0(fg.cur.h)} m haut.`, col1, l0 + lh * 3.4, C_PREPO, fs, true, null, cw1);
  }
  [
    `Prépo vent nul : ${p.d0} m prof. · ${p.s0} m déport · ${p.h0} m haut.`,
    `Prépo vent max (${p.vmax} m/s) : ${p.dM} m prof. · ${p.sM} m déport · ${p.hM} m haut.`,
    (+p.zoneFrac > 0) ? `Prépo : segment de ${r0(fg ? fg.segLen : 0)} m = largeur du secteur à ${fmt1(+p.zoneFrac)} × distance de la prépo` : 'Prépo : point',
    `Chemin jaune : prépos de 0 à ${p.vmax} m/s (chiffres = vent en m/s)`
  ].forEach((s2, i) => tx(s2, col2, l0 + i * lh, '#eee', fs, false, null, cw2));
  tx(`${bgCredit()} · prepo-PA v${VERSION}`, W - 20 * u, H - 10 * u, '#888', 8, false, 'right');

  return { canvas: cv, landscape, fails };
}

let pdfFile = null;
$('btnPdf').addEventListener('click', async () => {
  if (!hasTarget() || !hasWind()) return toast('Place d\'abord la cible (et il faut un vent : bouton 🌬)');
  const b = $('btnPdf'); b.disabled = true; const old = b.textContent; b.textContent = 'Préparation du PDF…';
  try {
    await loadJsPdf();
    const sig0 = pdfSig(), { canvas, landscape, fails } = await renderPdfCanvas(); if (pdfSig() !== sig0) { toast('Zone ou réglage changé pendant la préparation : PDF abandonné, relance-le'); return; }
    const doc = new window.jspdf.jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
    const wmm = landscape ? 297 : 210, hmm = landscape ? 210 : 297;
    doc.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, wmm, hmm);
    const name = `${dateStamp()}_Prepo_PA_${safeName(current.name)}.pdf`;
    pdfFile = new File([doc.output('blob')], name, { type: 'application/pdf' });
    $('pdfName').textContent = name + (fails ? ` (${fails} morceaux de photo manquants)` : '');
    $('pdfReady').classList.remove('hidden');
  } catch (e) {
    console.error(e); toast('Échec du PDF : ' + (e && e.message ? e.message : 'erreur'));
  } finally { b.disabled = false; b.textContent = old; }
});
$('pdfClose').addEventListener('click', () => $('pdfReady').classList.add('hidden'));
/* Aperçu du PDF dans l'appli (pdfview.js, 21 nov. 2026) */
$('pdfPreview').addEventListener('click', () => { if (pdfFile) PdfView.show(pdfFile); });
$('pdfShare').addEventListener('click', async () => {
  if (!pdfFile) return;
  try {
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) { await navigator.share({ files: [pdfFile] }); /* sans title : iOS en ferait un .txt en plus */ }
    else { const url = URL.createObjectURL(pdfFile); const a = document.createElement('a'); a.href = url; a.download = pdfFile.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    $('pdfReady').classList.add('hidden');
  } catch (e) { if (e && e.name !== 'AbortError') toast('Partage impossible'); }
});


// ---------- Sauvegarde (20 nov. 2026) : zones et manœuvre dans deux fichiers séparés ----------
// Donner ses zones à quelqu'un ne touche jamais à sa manœuvre : onglet Zones = fichier des zones, onglet Manœuvre = fichier de la manœuvre.
// Nom du fichier : AAAAMMJJ_Prepo_PA_<Zones|Manoeuvre>_<Prénom>.json — le prénom est demandé à l'export (le dernier est proposé).
async function shareJson(obj, name) {
  const file = new File([JSON.stringify(obj, null, 1)], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] }); /* sans title : iOS en ferait un .txt en plus */
    else { const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
  } catch (e) { if (e && e.name !== 'AbortError') toast('Export impossible'); }
}
async function exportKind(kind) { /* v (Henri, 25/11/2026) : kind 'zone' = seulement la zone ouverte (même format que « zones », réimportable pareil) */
  persist(); const one = kind === 'zone'; if (one && !(current.id && zones.some(z => z.id === current.id))) { toast('Donne d\'abord un nom à la zone ouverte (elle n\'est pas encore enregistrée)'); return; }
  const n = await ask('Ton prénom (il sera dans le nom du fichier, pour savoir de qui il vient) :', store.get('pa.author', ''));
  if (n === null) return;
  const who = String(n).trim(); store.set('pa.author', who);
  const obj = { app: 'prepo-pa', kind, v: 4, exported: new Date().toISOString(), author: who };
  if (one) obj.kind = 'zones';
  if (kind === 'zones' || one) obj.zones = one ? zones.filter(z => z.id === current.id) : zones; else obj.profile = profile;
  await shareJson(obj, `${dateStamp()}_Prepo_PA_${one ? 'Zone_' + safeName(current.name || 'zone') : kind === 'zones' ? 'Zones' : 'Manoeuvre'}${who ? '_' + safeName(who) : ''}.json`);
}
async function readJsonFile(input) {
  const f = input.files && input.files[0]; if (!f) return null;
  try { return JSON.parse(await f.text()); } catch (er) { toast('Fichier illisible'); return null; }
}
const fromWho = d => d && d.author ? ` de ${d.author}` : '';
$('btnExportZones').addEventListener('click', () => exportKind('zones'));
$('btnExportZone').addEventListener('click', () => exportKind('zone'));
$('btnExportProf').addEventListener('click', () => exportKind('profile'));
$('btnImportZones').addEventListener('click', () => { $('importZonesFile').value = ''; $('importZonesFile').click(); });
$('btnImportProf').addEventListener('click', () => { $('importProfFile').value = ''; $('importProfFile').click(); });
// Importer des zones : toujours une fusion, jamais d'écrasement. Une zone déjà présente (même zone) reste telle quelle.
// Les zones importées prennent TA manœuvre. Pour repartir d'un fichier, effacer d'abord les zones puis importer.
const APP_NAMES = { 'trace-isv': 'trace ISV', 'setup-psv': 'Setup PSV', 'prepo-pa': 'prépo PA', 'vecteur-largage': 'vecteur de largage' };
function otherApp(d) { if (!d.app || d.app === 'prepo-pa') return false; toast(`Ce fichier vient d'une autre appli (${APP_NAMES[d.app] || d.app}) : rien n'est importé`); return true; } /* 28/12/2026 : ses zones entraient vides, puis disparaissaient */
$('importZonesFile').addEventListener('change', async e => {
  const d = await readJsonFile(e.target); if (!d || otherApp(d)) return;
  if (!Array.isArray(d.zones)) { toast(d.profile ? 'Ce fichier contient une manœuvre : importe-le depuis l\'onglet Manœuvre' : 'Fichier illisible'); return; }
  let added = 0, kept = 0;
  d.zones.filter(z => z && typeof z === 'object' && z.center).map(upgrade).forEach(z => {
    if (!z.id) z.id = 'z' + Date.now() + Math.random().toString(36).slice(2, 6);
    if (zones.some(x => x.id === z.id)) { kept++; return; }
    z.offline = null; if ((z.photos || []).length || (z.files || []).length) { z.photos = []; z.files = []; z.bg = null; } /* 28/12/2026 : images hors-ligne, photos calées et fonds importés ne sont pas dans le fichier */
    applyProfile(z); zones.push(z); added++;
  });
  store.set('pa.zones', zones); renderZones(); redraw();
  toast(`Zones${fromWho(d)} : ${added} ajoutée(s)${kept ? `, ${kept} déjà présente(s) gardée(s) telles quelles` : ''}`);
});
// Importer une manœuvre : remplace ta manœuvre (on n'en a qu'une) ; les zones ne bougent pas.
$('importProfFile').addEventListener('change', async e => {
  const d = await readJsonFile(e.target); if (!d || otherApp(d)) return;
  if (!d.profile || typeof d.profile !== 'object') { toast(Array.isArray(d.zones) ? 'Ce fichier contient des zones : importe-le depuis l\'onglet Zones' : 'Fichier illisible'); return; }
  PROFILE_KEYS.forEach(k => { if (d.profile[k] !== undefined) profile[k] = d.profile[k]; }); store.set('pa.profile', profile);
  zones.forEach(applyProfile); store.set('pa.zones', zones); applyProfile(current); persist(); fillInputs(); redraw();
  toast(`Manœuvre${fromWho(d)} importée`);
});
// v1.18.0 (Henri, 28 nov. 2026) : revenir à la manœuvre par défaut (celle de l'appli à la première ouverture) ; les zones ne bougent pas.
$('btnResetProf').addEventListener('click', async () => {
  if (PROFILE_KEYS.every(k => +profile[k] === +DEFAULT_PARAMS[k])) { toast('Ta manœuvre est déjà celle par défaut'); return; }
  if (!(await ask('Remplacer ta manœuvre par la manœuvre par défaut de l\'appli ? Elle s\'applique à toutes tes zones ; les zones ne changent pas. Pense à exporter ta manœuvre avant si tu veux la garder.'))) return;
  PROFILE_KEYS.forEach(k => { profile[k] = DEFAULT_PARAMS[k]; }); store.set('pa.profile', profile);
  zones.forEach(applyProfile); store.set('pa.zones', zones); applyProfile(current); persist(); fillInputs(); redraw();
  toast('Manœuvre par défaut remise');
});
// Effacer : les zones seulement (et la zone en cours) — la manœuvre est gardée (pour la remettre par défaut : bouton de l'onglet Manœuvre).
$('btnWipe').addEventListener('click', async () => {
  if (!(await ask('Effacer TOUTES les zones enregistrées (et la zone en cours) ? C\'est définitif. Ta manœuvre est gardée. Pense à exporter les zones avant si besoin.'))) return;
  ['pa.zones', 'pa.current'].forEach(k => { try { localStorage.removeItem(k); } catch (er) {} });
  if ((typeof Photo !== 'undefined')) await Photo.clearAll();
  location.reload();
});

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- Démarrage ----------
$('ver').textContent = VERSION;
syncCompass();
fillInputs();
if (hasTarget()) fitFigure();
redraw();
if (!current.target && !current.id && current.zoom < 10) locate(true); else locate(false);
/* v1.24.3 : ce qu'un rechargement ferait perdre (repris de vecteur-largage). Avant, seule la fenêtre #dialog était surveillée : l'appli pouvait se recharger
   pendant « Nouvelle zone », le calage d'une photo, l'import d'un fond de carte… Toute nouvelle fenêtre ou tâche à ne pas couper s'ajoute ici. */
const BUSY_WINS = ['dialog', 'nzDlg', 'calBox', 'calChk', 'calChoose', 'calPanel', 'bgfBlack', 'pdfReady', 'pdfView'];
function busyNow() {
  const shown = id => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden') && e.style.display !== 'none'; }, a = document.activeElement;
  return BUSY_WINS.some(shown) || !!placing || repAddOpen || (typeof Calib !== 'undefined' && Calib.isActive()) || meas.active || bannerHeld() || (typeof LPMove !== 'undefined' && LPMove.active) // point attendu sur la carte
    || !!document.querySelector('.lifting') || Object.keys(dlProgress).length > 0 || !!$('btnPdf').disabled // glissement, hors-ligne, PDF en préparation
    || !!(a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox'); // saisie en cours
}
// Mise à jour automatique : vérifie une nouvelle version à chaque retour sur l'appli et recharge dès qu'elle est installée
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  // Nouvelle version installée : recharger, mais jamais pendant une question ou un travail en cours (busyNow), sinon il serait perdu
  const reloadWhenFree = () => { if (busyNow()) { setTimeout(reloadWhenFree, 400); return; } location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; reloadWhenFree(); } });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}

/* Titres de paragraphe (h3) collés sous les onglets quand on fait défiler le menu (21 nov. 2026, commun à toutes les applis) */
(function () {
  const s = document.getElementById('sheet'), t = s && s.querySelector('.tabs'); if (!t) return;
  const f = () => { if (t.offsetHeight) s.style.setProperty('--h3top', ((parseFloat(getComputedStyle(t).top) || 0) + t.offsetHeight) + 'px'); };
  if (window.ResizeObserver) new ResizeObserver(f).observe(t); window.addEventListener('resize', f); f();
})();

/* Zoom au pincement du trackpad (Mac) : le navigateur l'envoie en « wheel » avec ctrlKey, et Leaflet le divise
   tellement (deltaY / 6 sur Mac) que le zoom est très lent. On le traite ici, plus réactif (21 nov. 2026, commun aux applis carte).
   Sans effet sur iPhone (pincement tactile) ni sur la molette de la souris. */
(function () {
  const el = map.getContainer(); let acc = 0, pt = null, raf = 0;
  el.addEventListener('wheel', e => {
    if (!e.ctrlKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    acc += -e.deltaY * (e.deltaMode === 1 ? 0.25 : 0.012); pt = map.mouseEventToContainerPoint(e);
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0; const z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + acc)); acc = 0;
      if (Math.abs(z - map.getZoom()) > 1e-3) map.setZoomAround(pt, z, { animate: false });
    });
  }, { capture: true, passive: false });
})();

/* 26 nov. 2026 (Henri, toutes les applis carte) : boutons ↶ ↷ à côté de « Manœuvre » qui annule la dernière action (undo.js) */
$('btnUndo').innerHTML = Undo.ICON; $('btnRedo').innerHTML = Undo.ICON_REDO; /* et ↷ juste à côté pour rétablir l'action annulée */
/* 27/12/2026 (règle d'Henri) : ↶ annule la toute dernière petite action, y compris dans un travail en cours : pose ouverte, repères posés à la suite, points de la mesure.
   undoMode en donne l'état ; une pose mise de côté par 📏 compte comme ouverte. */
function undoMode() { const pl = placing || measSusp || null, ms = meas.active ? { a: meas.a, b: meas.b } : null; return pl || ms ? { pl, ms, su: !placing && !!measSusp, add: repAddOpen, card: repCard && repAddOpen } : null; }
function undoModeSet(m) { measRestore(m && m.ms); const p = (m && m.pl) || null, su = !!(m && m.su); placing = su ? null : p; measSusp = su ? p : null; repMenu = false; repAddOpen = !!(m && m.add); repCard = !!(m && m.card); syncPlaceBtn(); }
Undo.init({ toast, mode: undoMode, hold: () => ['dialog', 'nzDlg', 'calChoose'].some(id => { const e = document.getElementById(id); return !!e && !e.classList.contains('hidden'); }), ignore: ['offline'], state: () => ({ key: current.id || '', obj: current }),
  restore: (o, m) => {
    if (current.id && !o.id) Object.assign(o, { id: current.id, name: current.name }); /* photo d'avant le premier enregistrement de la zone */
    const off = current.offline;
    current = upgrade(Object.assign(o, { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing() })); if (off === undefined) delete current.offline; else current.offline = off;
    if (current.params) { PROFILE_KEYS.forEach(k => { if (k in current.params) profile[k] = current.params[k]; }); store.set('pa.profile', profile); zones.forEach(applyProfile); }
    resetMarkers(); undoModeSet(m); setBanner(null); placeBanner(); fillInputs(); if (window.BGF) BGF.render(); /* Henri : ni onglet, ni fenêtre, ni zoom ne changent */ redraw(); persist(); renderZones(); /* après persist, qui met la liste à jour */
  } });

/* ---------- v1.16.0 (Henri) : étalonner la manœuvre sur la carte (calib.js, commun avec Setup PSV) ----------
   Bouton de l'onglet Manœuvre → toucher la carte à l'endroit de sa prépo → vent (force, axe d'où il vient : axe orange passant
   par la cible, poignée ou −5 −1 +1 +5) et hauteur (proposée : celle de la manœuvre pour ce vent) → la manœuvre est recalculée :
   la prépo varie en ligne droite avec le vent, entre le vent nul et le vent max. Prépo posée par vent v > 0 : le point « vent nul »
   reste la référence et le point « vent max » est recalculé ; posée par vent nul : c'est le point « vent max » qui reste.
   v1.28.3 : sous calNul (1 m/s), vent compté comme nul ; à 0,3 m/s, l'écart avec le vent nul était multiplié par 23 pour le vent max.
   Le côté (prépo à droite / à gauche) prend le côté où la prépo a été posée. */
function setManeuver(k, v) { current.params[k] = v; profile[k] = v; }
function startCalib() {
  if (!hasTarget()) { toast('Place d\'abord la cible (☰ Zones)'); return; }
  closeSheet(); placing = null; repAddOpen = false; placeBanner(); syncPlaceBtn();
  const w = windNow(), net = netWind();
  Calib.start({ map, steps: [{ label: 'Touche la carte à l\'endroit de ta prépo.', color: '#ff2020' }], anchor: () => current.target, anchorName: 'la cible',
    decl: () => declHere(), title: 'Vent pendant ce saut', hLabel: 'Hauteur de prépo',
    wind: { dir: w ? w.dir : (net ? net.dir : 0), spd: w ? w.spd : (net ? net.spd : 0) },
    height: v => prepoAt(v).h, onOk: applyCalib });
}
function applyCalib(r) {
  const p = current.params, vm = Math.max(0.1, +p.vmax || 7), W = r.dir * Math.PI / 180, q = Geo.toLocal(current.target, r.pts[0]);
  const down = { x: -Math.sin(W), y: -Math.cos(W) }, right = { x: Math.cos(W), y: -Math.sin(W) };
  const d = q.x * down.x + q.y * down.y, ss = q.x * right.x + q.y * right.y, s = Math.abs(ss), h = r.h, v = Math.max(0, +r.spd || 0);
  current.side = ss >= 0 ? 'D' : 'G';
  const R = x => Math.round(x), nul = v < Math.max(0.05, Math.min(vm, +p.calNul || 0)), vt = String(Math.round(v * 10) / 10).replace('.', ',');
  if (nul) { setManeuver('d0', R(d)); setManeuver('s0', R(s)); setManeuver('h0', R(h)); }
  else { const k = vm / Math.min(v, vm) /* 28/12/2026 : au-dessus du vent max, la prépo est celle du vent max */, ex = (x0, x) => R(x0 + (x - x0) * k); setManeuver('dM', ex(+p.d0 || 0, d)); setManeuver('sM', ex(+p.s0 || 0, s)); setManeuver('hM', ex(+p.h0 || 0, h)); }
  store.set('pa.profile', profile); zones.forEach(applyProfile); store.set('pa.zones', zones);
  persist(); fillInputs(); redraw();
  toast(nul ? `${v < 0.05 ? 'Prépo par vent nul' : `Vent de ${vt} m/s compté comme nul. Prépo`} : ${R(d)} m de profondeur, ${R(s)} m de déport, ${R(h)} m` : `Prépo à ${vt} m/s gardée ; vent max recalculé : ${p.dM} m · ${p.sM} m · ${p.hM} m`);
}
$('btnCalib').addEventListener('click', startCalib);
