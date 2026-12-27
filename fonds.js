'use strict';
/* fonds.js — fonds de carte et photos géoréférencées, COMMUN aux applis carte d'Henri : trace-isv, Setup PSV, prepo-PA, vecteur-largage.
   Fichier IDENTIQUE dans les 4 applis : le modifier dans l'une = le recopier dans les autres.
   Chargé AVANT app.js : rien ici ne touche à la carte ni à la zone au chargement, seulement à l'appel (map, current, persist… sont
   ceux de l'appli). Les fonds importés (GeoTIFF, MBTiles) viennent d'un « fournisseur » : ZF (zfiles.js, trace-isv) ou BGF (bgfiles.js).

   Demandes d'Henri (09/12/2026) :
   - toutes les sources au même niveau : « Automatique » (fonds importés superposés, le plus précis dessus), fonds Internet (satellite
     Esri, photos IGN, carte topo = Plan IGN en France, OpenTopoMap ailleurs), chaque fond importé seul, chaque photo géoréférencée ;
   - toucher un fond le remplace ; « Superposer en transparence » puis un 2e fond : la feuille se ferme, un curseur sur la carte règle la
     part de chacun (50 % au départ, toujours affiché tant que les deux sont superposés) ; retoucher le bouton = retour au 1er fond ;
   - choix gardé PAR ZONE (current.bg) ; autour d'un fond qui ne couvre pas tout : le fond Internet choisi dans Affichage › Mes fonds de carte, sinon gris ;
   - « Géoréférencer une photo » : on cale la photo (2 points), on la vérifie posée en transparence sur la carte de son choix, puis l'appli
     demande son nom ; elle devient un fond comme les autres ; autant de photos qu'on veut par zone (current.photos) ;
   - calage (27/12/2026) : on pince pour zoomer sur la photo ; chaque point posé, sur la photo comme sur la carte, se déplace au doigt et n'est
     retenu qu'avec « Valider » ; photo en place, les points 1 et 2 restent sur la carte et la photo suit quand on les glisse ;
     sur la carte, appui long puis glisser, comme les autres objets (balayer = déplacer la carte) ; photo en place, appui long relâché = menu
     « Déplacer » : un autre détail sur la carte (photo toujours en transparence, réglable), puis le même sur la photo (cal.swap) ;
     ↶ ↷ : pendant le calage, une croix posée, déplacée ou remplacée à la fois (Undo.scope), aussi sur la photo plein écran ;
   - le PDF reprend ce qui est affiché, avec la mention des sources et de leurs parts (licences). */
(function (root) {
  const q = id => document.getElementById(id);
  /* styles du module (identiques dans les 4 applis) */
  { const st = document.createElement('style'); st.id = 'fondsCss'; st.textContent = `.bglist{display:flex;flex-direction:column;gap:6px;margin:6px 0} .bglist button{text-align:left;padding:9px 10px;font-size:14px;display:flex;align-items:center;gap:8px;overflow:hidden;text-overflow:ellipsis} .bglist button.on{background:#1f6fb2;border-color:#1f6fb2;color:#fff} .bglist button.on2{background:#2c2c2c;border-color:#ffd400;color:#fff;box-shadow:inset 0 0 0 1px #ffd400} .bglist button.bgimp{color:#aaa;font-size:13px} .bglist .bgn{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;border-radius:10px;background:#fff;color:#111;font-weight:800;font-size:12px} .bglist button.on2 .bgn{background:#ffd400} #bgMixBtn.on{background:#ffd400;border-color:#ffd400;color:#111;font-weight:700} #bgMix{position:fixed;right:10px;bottom:calc(150px + env(safe-area-inset-bottom));width:34px;height:130px;z-index:990;background:none;border:0;padding:0}
#bgMix.hidden{display:none}
#bgMix input{position:absolute;left:50%;top:50%;width:130px;height:34px;margin:0;transform:translate(-50%,-50%) rotate(-90deg);-webkit-appearance:none;appearance:none;background:transparent;border:0;outline:none;box-shadow:none;padding:0;border-radius:0;touch-action:none}
#bgMix input::-webkit-slider-runnable-track{height:3px;border-radius:2px;background:rgba(255,255,255,.6);box-shadow:0 0 2px rgba(0,0,0,.7)}
#bgMix input::-moz-range-track{height:3px;border-radius:2px;background:rgba(255,255,255,.6);box-shadow:0 0 2px rgba(0,0,0,.7)}
#bgMix input::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;margin-top:-7.5px;border-radius:50%;background:rgba(255,212,0,.9);border:1.5px solid rgba(0,0,0,.55);box-shadow:0 0 3px rgba(0,0,0,.5)}
#bgMix input::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:rgba(255,212,0,.9);border:1.5px solid rgba(0,0,0,.55)} .bgphotos{display:flex;flex-direction:column;gap:6px;margin:6px 0} .bgph{display:flex;align-items:center;gap:6px}.bgph span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:14px} .bgph button{min-width:40px;height:36px;padding:0 8px} #calChk{position:fixed;left:8px;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:1300;background:#121212;isolation:isolate;border:2px solid #ffd400;border-radius:14px;padding:10px 12px;color:#eee;display:flex;flex-direction:column;gap:7px;font-size:13px;max-width:520px;margin:0 auto} #calChk.hidden{display:none}#calChk b{font-size:15px;color:#fff}#calChk small{color:#aaa} #calChk label{display:flex;align-items:center;gap:10px;justify-content:space-between}#calChk label input[type=range]{flex:1;accent-color:#ffd400}#calChk select{flex:1;max-width:60%} #calScroll{position:relative;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none} #calWrap{display:none} #calCv{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.calpt,.calmark{width:64px;height:112px;background:none;border:0;border-radius:0} .calpt{pointer-events:auto!important;touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none} .calmark{position:absolute;margin:-32px 0 0 -32px;pointer-events:none;display:block} .calpt svg,.calmark svg{display:block;width:64px;height:112px;pointer-events:none;transform-origin:32px 32px}
#calUR{position:absolute;left:8px;top:8px;display:flex;gap:8px;z-index:2} #calUR button{width:44px;height:44px;padding:0;display:flex;align-items:center;justify-content:center;background:rgba(20,20,20,.8);color:#fff;border:1px solid #666;border-radius:10px} #calUR button:disabled{opacity:.4}
.calpt.lifting svg{transform:scale(1.15)} .calpt.frozen{pointer-events:none!important;opacity:.6} #calChk.swap>b,#calChk.swap>small,#calChk.swap .ccb{display:none}
.leaflet-container.calmode .leaflet-interactive{pointer-events:none!important} #banner .calbb{display:flex;gap:8px;justify-content:center;margin-top:7px} #banner .calbb button{background:#111;color:#ffd400;border:1px solid #111;padding:8px 14px;font-weight:700;border-radius:8px;font-size:14px;line-height:1.2} #banner .calbb button.ok{background:#1f7a2e;color:#fff;border-color:#1f7a2e} .calbtns button{white-space:nowrap;padding-left:4px;padding-right:4px} .calbtns button:disabled{opacity:.4} @media (max-height:500px){#banner .calbb{display:inline-flex;margin:0 0 0 10px;vertical-align:middle}}
#calChk .ccb{display:flex;gap:8px}#calChk .ccb button{flex:1;padding:9px 6px}
body.calchk #banner{display:none} body.calon #stepBar,body.calon #stepInfo,body.calon #sumWarn,body.calon #relWarn,body.calon #supBar,body.calon #capInfo{visibility:hidden} @media (max-height:500px){#calChk{flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:7px 10px;max-width:600px}#calChk>b,#calChk>small{display:none}#calChk label{flex:1 1 0;min-width:0}#calChk .ccb{flex:1 0 100%}#calChk .ccb button{padding:7px 6px}}`; document.head.append(st); }
  const uidF = p => (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ---------- sources Internet ----------
  const BASEMAPS = {
    esri: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attr: 'Imagerie © Esri, Maxar, Earthstar Geographics', maxNative: 19, name: 'Satellite Esri', credit: 'Esri, Maxar, Earthstar Geographics' },
    ign: { url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', attr: 'Photos aériennes © IGN – Géoplateforme', maxNative: 19, name: 'Photos IGN', credit: '© IGN – Géoplateforme' },
    planign: { url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}', attr: 'Plan IGN © IGN – Géoplateforme', maxNative: 18, name: 'Plan IGN', credit: '© IGN – Géoplateforme' },
    /* OpenTopoMap : en-têtes CORS pas garantis → affichée sans « crossOrigin » (sinon rien ne s'afficherait) ; le PDF essaie quand même ;
       téléchargement en masse interdit → jamais dans le hors-ligne */
    otm: { url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', attr: 'Carte © OpenTopoMap (CC-BY-SA), données © contributeurs OpenStreetMap, SRTM', maxNative: 17, name: 'OpenTopoMap', cors: false, credit: '© OpenTopoMap (CC-BY-SA), © contributeurs OpenStreetMap, SRTM' }
  };
  /* France métropolitaine (contour grossier, ~10 km) + Corse : le Plan IGN ne couvre que la France ; ailleurs, OpenTopoMap */
  const FR_POLY = [[51.09, 2.55], [50.95, 1.6], [50.2, 1.55], [49.7, 0.1], [49.4, -1.3], [49.75, -1.95], [48.65, -1.6], [48.85, -3], [48.6, -4.8], [47.8, -4.4], [47.2, -2.3], [46.2, -1.3], [45, -1.3], [43.4, -1.8], [43, -0.6], [42.7, 0.7], [42.4, 2.2], [42.45, 3.2], [43.1, 3.1], [43.5, 4.6], [43, 6], [43.7, 7.5], [44.15, 7.7], [44.5, 6.9], [45.1, 7.1], [45.9, 7], [46.4, 6.8], [46.2, 6.1], [46.6, 6.1], [47.5, 7], [47.6, 7.6], [48, 7.6], [48.95, 8.2], [49.2, 6.7], [49.5, 5.9], [50.15, 4.8], [50.3, 4.1], [50.8, 3.1]];
  function inFrance(c) { if (!c) return false; if (c.lat > 41.3 && c.lat < 43.1 && c.lng > 8.5 && c.lng < 9.65) return true;
    let inside = false; for (let i = 0, j = FR_POLY.length - 1; i < FR_POLY.length; j = i++) { const [yi, xi] = FR_POLY[i], [yj, xj] = FR_POLY[j];
      if ((yi > c.lat) !== (yj > c.lat) && c.lng < (xj - xi) * (c.lat - yi) / (yj - yi) + xi) inside = !inside; } return inside; }
  const zoneC = z => (z && (z.zmt || z.center || (z.gateA && z.gateB ? { lat: (z.gateA.lat + z.gateB.lat) / 2, lng: (z.gateA.lng + z.gateB.lng) / 2 } : null))) || null;
  const topoKey = () => inFrance(zoneC(current)) ? 'planign' : 'otm';
  const netSrc = k => k === 'topo' ? topoKey() : k; /* source → clé de BASEMAPS */
  const isNetSrc = k => k === 'esri' || k === 'ign' || k === 'topo';
  const bgPartial = k => k === 'auto' || /^[fp]:/.test(k || '');
  const tileUrl = (z, x, y, src) => BASEMAPS[netSrc(src || 'esri')].url.replace('{s}', 'abc'[Math.abs(x + y) % 3]).replace('{z}', z).replace('{x}', x).replace('{y}', y); /* {s} comme Leaflet : même adresse, même cache */
  /* sources téléchargées pour le hors-ligne d'une zone (jamais OpenTopoMap) */
  const offlineSrc = z => inFrance(zoneC(z)) ? ['esri', 'ign', 'planign'] : ['esri'];

  // ---------- fournisseur des fonds importés ----------
  const FP = () => root.ZF || root.BGF || null;
  const netBg = () => { const P = FP(); return P && P.netOk ? !!P.netOk('bg') : !root.ISV_STANDALONE; };
  function fileList() { try { const P = FP(); return P ? P.bgFiles() : []; } catch (e) { return []; } }
  const layerSig = () => { try { const P = FP(); return P && P.layerSig ? P.layerSig() : ''; } catch (e) { return ''; } };
  const hasPrm = () => { try { return typeof prm === 'object' && !!prm; } catch (e) { return false; } };
  function underPref() { const v = hasPrm() ? prm.bgUnder : null; if (isNetSrc(v)) return v; const s = store.get(APP_ID + '.bgUnder', 'esri'); return isNetSrc(s) ? s : 'esri'; }

  // ---------- photos géoréférencées (plusieurs par zone) ----------
  const PDB = () => APP_ID + '-photos'; /* APP_ID est déclaré par app.js, chargé après ce fichier */
  let pdb = null;
  const idb = () => pdb || (pdb = new Promise((res, rej) => { const r = indexedDB.open(PDB(), 1); r.onupgradeneeded = () => r.result.createObjectStore('img'); r.onsuccess = () => res(r.result); r.onerror = () => { pdb = null; rej(r.error); }; }));
  const ptx = async (mode, fn) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction('img', mode); const r = fn(t.objectStore('img')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  const getBlob = k => ptx('readonly', s => s.get(k));
  const putBlob = (k, b) => ptx('readwrite', s => s.put(b, k));
  const delBlob = k => ptx('readwrite', s => s.delete(k));
  /* 27/12/2026 : image d'une photo supprimée ou ajoutée, revue à l'ouverture suivante de l'appli (↶ ne peut plus la rappeler) : effacée si aucune zone ne s'en sert */
  const BIN = () => APP_ID + '.photosBin', binGet = () => { try { const v = JSON.parse(localStorage.getItem(BIN())); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const binAdd = k => { try { localStorage.setItem(BIN(), JSON.stringify(binGet().filter(x => x !== k).concat(k))); } catch (e) {} };
  async function binPurge() { const B = binGet(); if (!B.length) return; try { const used = new Set(); zones.concat([current]).forEach(z => { if (Array.isArray(z.photos)) z.photos.forEach(p => used.add(p.key)); else if (z.id) used.add(z.id); });
      for (const k of B) if (!used.has(k)) await delBlob(k); localStorage.setItem(BIN(), JSON.stringify(binGet().filter(x => !B.includes(x)))); } catch (e) { console.error(e); } }
  document.addEventListener('DOMContentLoaded', binPurge);
  const ready = ph => ph && ph.ll1 && ph.ll2 && ph.w;
  /* current.photos = [{ id, key (image dans IndexedDB), name, w, h, u1, v1, ll1, u2, v2, ll2, ver }] ; une zone d'avant : son unique
     « carte géoréférencée » (current.photo, image rangée sous l'identifiant de la zone) devient la photo « Photo calée » */
  function photosOf(z) { if (!z) return []; if (!Array.isArray(z.photos)) { z.photos = [];
      const ph = z.photo; if (z.id && ready(ph)) z.photos.push({ id: 'p' + z.id, key: z.id, name: 'Photo calée', w: ph.w, h: ph.h, u1: ph.u1, v1: ph.v1, ll1: ph.ll1, u2: ph.u2, v2: ph.v2, ll2: ph.ll2, ver: ph.ver || 1, old: ph.show !== false });
      z.photo = null; }
    return z.photos; }
  const photos = () => photosOf(current);
  const photoById = id => photos().find(p => p.id === id);
  function project(ph) { const m = Geo.toLocal(ph.ll1, ph.ll2), i = { x: ph.u2 - ph.u1, y: -(ph.v2 - ph.v1) };
    const s = Math.hypot(m.x, m.y) / (Math.hypot(i.x, i.y) || 1), th = Math.atan2(m.y, m.x) - Math.atan2(i.y, i.x), c = Math.cos(th) * s, sn = Math.sin(th) * s;
    return (u, v) => { const x = u - ph.u1, y = -(v - ph.v1); return Geo.fromLocal(ph.ll1, { x: x * c - y * sn, y: x * sn + y * c }); }; }
  /* l'inverse : point de la carte → pixel de la photo */
  function unproject(ph, ll) { const m = Geo.toLocal(ph.ll1, ph.ll2), i = { x: ph.u2 - ph.u1, y: -(ph.v2 - ph.v1) }, s = Math.hypot(m.x, m.y) / (Math.hypot(i.x, i.y) || 1) || 1;
    const th = Math.atan2(m.y, m.x) - Math.atan2(i.y, i.x), c = Math.cos(th) / s, sn = Math.sin(th) / s, d = Geo.toLocal(ph.ll1, ll); return { u: ph.u1 + d.x * c + d.y * sn, v: ph.v1 - (d.y * c - d.x * sn) }; }
  const corners = ph => { const p = project(ph); return [p(0, 0), p(ph.w, 0), p(0, ph.h), p(ph.w, ph.h)]; };

  // ---------- état du fond de la zone ----------
  function bgState() { const z = current;
    if (!z.bg || typeof z.bg !== 'object') { const P = photos(), oldNet = store.get(APP_ID + '.basemap', 'esri'), old = P.find(p => p.old);
      z.bg = { a: fileList().length ? 'auto' : old ? 'p:' + old.id : (oldNet === 'ign' ? 'ign' : 'esri'), b: null, mix: 0.5, seen: fileList().map(f => f.id) }; }
    const S = z.bg; if (!(S.mix >= 0 && S.mix <= 1)) S.mix = 0.5; if (!Array.isArray(S.seen)) S.seen = fileList().map(f => f.id);
    if (S.a === 'photo' || S.b === 'photo') { const p0 = photos()[0], k = p0 ? 'p:' + p0.id : null; if (S.a === 'photo') S.a = k; if (S.b === 'photo') S.b = k; } /* v0.67.0 de trace-isv */
    return S; }
  function bgSources() { const F = fileList(), out = [];
    if (F.length) out.push('auto');
    if (netBg()) out.push('esri', 'ign', 'topo');
    F.forEach(f => out.push('f:' + f.id));
    photos().filter(ready).forEach(p => out.push('p:' + p.id));
    return out; }
  function bgLabel(k, short) {
    if (k === 'auto') return short ? 'Automatique' : 'Automatique (fonds importés, le plus précis dessus)';
    if (k === 'topo') return short ? BASEMAPS[topoKey()].name : `Carte topo (${BASEMAPS[topoKey()].name})`;
    if (isNetSrc(k)) return BASEMAPS[k].name;
    if (/^p:/.test(k || '')) { const p = photoById(k.slice(2)); return p ? (p.name || 'Photo') : 'Photo'; }
    const f = fileList().find(x => 'f:' + x.id === k); return f ? (f.name || 'Fond importé') : 'Fond importé'; }
  let cal = null; /* calage d'une photo en cours */
  /* ce qui est réellement affiché : le choix de la zone, ramené à ce qui existe (Internet coupé, fichier retiré…) sans l'effacer ;
     pendant la vérification d'un calage : la carte choisie dessous, seule */
  function bgPick() { const S = bgState(), L0 = bgSources();
    if (cal && cal.step === 5) { const u = L0.includes(cal.under) ? cal.under : null; return { a: u, b: null, mix: S.mix }; }
    const a = L0.includes(S.a) ? S.a : (L0.includes('auto') ? 'auto' : L0.includes('esri') ? 'esri' : (L0.find(k => /^p:/.test(k)) || null));
    const b = S.b && S.b !== a && L0.includes(S.b) ? S.b : null; return { a, b, mix: S.mix }; }
  function bgUnderKey(P) { if (!P.a || !bgPartial(P.a) || !netBg()) return null; return underPref(); }

  // ---------- couches ----------
  const bgPanes = {}; let calPane = null;
  function panes() { if (bgPanes.bgA) return; const rp = map.getPane('rotatePane') || undefined;
    ['bgU', 'bgA', 'bgB'].forEach((n, i) => { const pn = map.createPane(n, rp); pn.style.zIndex = 150 + i * 10; pn.style.pointerEvents = 'none'; bgPanes[n] = pn; });
    calPane = map.createPane('bgCal', rp); calPane.style.zIndex = 185; calPane.style.pointerEvents = 'none';
    q('map').style.background = '#5b6168';
    map.on('zoomstart', () => IMG.forEach(o => { o.img.style.visibility = 'hidden'; }));
    map.on('zoomend viewreset rotate moveend resize', () => IMG.forEach(o => { posImg(o); o.img.style.visibility = ''; })); }
  const BGL = { U: [], A: [], B: [], sig: null, zone: null, ui: null };
  let bgArm = false, tileFails = 0;
  function netLayer(k, pane) { const B = BASEMAPS[netSrc(k)]; tileFails = 0;
    const l = L.tileLayer(B.url, Object.assign({ subdomains: 'abc', maxNativeZoom: B.maxNative, maxZoom: 22, attribution: B.attr, pane }, B.cors === false ? {} : { crossOrigin: 'anonymous' }));
    l.on('tileerror', () => { if (++tileFails === 12 && /^(ign|planign)$/.test(netSrc(k))) toast(`${B.name} indisponible ici (hors France ou pas de réseau)`); });
    return l.addTo(map); }
  function srcLayers(k, pane) { if (!k || /^p:/.test(k)) return []; if (isNetSrc(k)) return [netLayer(k, pane)]; const P = FP(); return P ? P.makeLayers(k === 'auto' ? null : k.slice(2), pane) : []; }
  const bgRole = k => { const P = bgPick(); return P.a === k ? 'bgA' : P.b === k ? 'bgB' : null; };
  function applyBg(force) { try { if (!map || !current) return; } catch (e) { return; } panes();
    const S = bgState(), F = fileList();
    /* un fond importé de plus dans la zone : on l'affiche (Automatique) */
    const fresh = F.filter(f => !S.seen.includes(f.id)); if (fresh.length) { S.seen = F.map(f => f.id); S.a = 'auto'; if (S.b === 'auto') S.b = null; try { persist(); } catch (e) {} }
    if (BGL.zone !== current.id) { BGL.zone = current.id; bgArm = false; }
    const P = bgPick(), U = bgUnderKey(P);
    const sig = JSON.stringify([current.id, P.a, P.b, U, [P.a, P.b, U].includes('topo') ? topoKey() : '', layerSig()]);
    if (force || sig !== BGL.sig) { BGL.sig = sig;
      [...BGL.U, ...BGL.A, ...BGL.B].forEach(l => { try { map.removeLayer(l); } catch (e) {} }); try { const Pv = FP(); if (Pv && Pv.forgetLayers) Pv.forgetLayers([...BGL.A, ...BGL.B]); } catch (e) {}
      BGL.U = U ? [netLayer(U, 'bgU')] : []; BGL.A = srcLayers(P.a, 'bgA'); BGL.B = P.b ? srcLayers(P.b, 'bgB') : []; }
    bgPanes.bgB.style.opacity = P.b ? String(P.mix) : '1';
    syncPhotos();
    const ui = JSON.stringify([P, bgSources(), bgArm, photos().map(p => [p.id, p.name]), cal ? cal.step : 0, (fileList() || []).map(f => f.name)]);
    if (force || ui !== BGL.ui) { BGL.ui = ui; renderBgUi(); } placeBottomBoxes(); }

  // ---------- photos sur la carte ----------
  const IMG = new Map(); let photoTok = 0;
  function posImg(o) { const ph = o.ph; if (!ready(ph)) return; const [a, b, c] = corners(ph).map(ll => map.latLngToLayerPoint([ll.lat, ll.lng]));
    const im = o.img; im.style.width = ph.w + 'px'; im.style.height = ph.h + 'px';
    im.style.transform = `matrix(${(b.x - a.x) / ph.w},${(b.y - a.y) / ph.w},${(c.x - a.x) / ph.h},${(c.y - a.y) / ph.h},${a.x},${a.y})`;
    im.style.opacity = o.cal ? String(cal ? cal.op : 0.6) : '1'; }
  async function syncPhotos() { if (!bgPanes.bgA) return; const tok = ++photoTok, want = new Map();
    photos().filter(ready).forEach(ph => { const r = bgRole('p:' + ph.id); if (r && !(cal && cal.step === 5 && cal.editId === ph.id)) want.set(ph.id, { pn: bgPanes[r], ph }); });
    if (cal && cal.step === 5 && cal.ph) want.set('__cal', { pn: calPane, ph: cal.ph, cal: true });
    for (const [id, o] of [...IMG]) { const w = want.get(id); if (!w || (!w.cal && o.ver !== (w.ph.ver || 0)) || (w.cal && o.blob !== cal.blob)) { URL.revokeObjectURL(o.img.src); o.img.remove(); IMG.delete(id); } }
    for (const [id, w] of want) { let o = IMG.get(id);
      if (!o) { const blob = w.cal ? cal.blob : await getBlob(w.ph.key).catch(() => null); if (tok !== photoTok || !blob || IMG.has(id)) continue;
        const img = document.createElement('img'); img.className = 'photoLayer'; img.alt = ''; img.src = URL.createObjectURL(blob); o = { img, ph: w.ph, ver: w.ph.ver || 0, blob, cal: !!w.cal }; IMG.set(id, o); }
      o.ph = w.ph; if (o.img.parentNode !== w.pn) w.pn.appendChild(o.img); posImg(o); } }

  // ---------- géoréférencer une photo : 2 points sur la photo, les mêmes sur la carte, vérification, nom ----------
  async function importFile(file) {
    if (!current.id && typeof askZoneName === 'function' && !(await askZoneName())) return;
    if (!current.id) return toast('Crée ou ouvre d\'abord une zone');
    try { const bm = await createImageBitmap(file), k = Math.min(1, 2400 / Math.max(bm.width, bm.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k); cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
      cal = { blob, zone: current.id, w: cv.width, h: cv.height, step: 1, pts: {}, editId: null, name: String(file.name || '').replace(/\.[a-z0-9]+$/i, ''), op: 0.6 }; startCal(); }
    catch (e) { toast('Image illisible'); } }
  async function recal(id) { const ph = photoById(id); if (!ph) return; const blob = await getBlob(ph.key).catch(() => null); if (!blob) return toast('Photo introuvable sur ce téléphone');
    /* photo déjà calée : on reprend ses deux points, tout de suite déplaçables sur la carte (« Recommencer » pour repartir de zéro) */
    cal = { blob, zone: current.id, w: ph.w, h: ph.h, step: 4, pts: { i1: { u: ph.u1, v: ph.v1 }, m1: { ...ph.ll1 }, i2: { u: ph.u2, v: ph.v2 }, m2: { ...ph.ll2 } }, editId: id, name: ph.name, op: 0.6 }; startCal(); }
  /* ↶ ↷ pendant le calage : état d'avant chaque geste (croix posée, déplacée, remplacée, « Recommencer ») ; l'historique de l'appli n'est pas touché */
  const calSnap = () => ({ step: cal.step, pts: { ...cal.pts }, swap: cal.swap ? { ...cal.swap } : null });
  function calSave() { cal.hist.push(calSnap()); cal.redo = []; calSync(); }
  const calSize = () => cal ? cal.hist.length + (cal.swap && cal.hist.length === cal.swap.base ? 1 : 0) : 0;
  function calSync() { try { Undo.scope(cal ? { undo: calUndo, redo: calRedo, size: calSize, redoSize: () => cal ? cal.redo.length : 0 } : null); } catch (e) {}
    const u = q('calUndo'), r = q('calRedo'); if (u) { u.disabled = !calSize(); r.disabled = !(cal && cal.redo.length); } }
  function calUndo() { if (!cal || document.querySelector('.calpt.lifting') || !calSize()) return; if (cal.swap && cal.hist.length === cal.swap.base) return swapEnd(false); /* « Déplacer » tout juste choisi : on y renonce */
    const p = cal.hist.pop(); cal.redo.push(p.after || calSnap()); calRestore(p); }
  /* on quitte l'étape où le dernier geste a été fait : ↷ y ramènera, et pas à l'étape suivante */
  function calLeave() { const h = cal.hist[cal.hist.length - 1]; if (h && !h.after) h.after = calSnap(); }
  function calRedo() { if (!cal || document.querySelector('.calpt.lifting') || !cal.redo.length) return; const n = cal.redo.pop(); cal.hist.push({ ...calSnap(), after: n }); calRestore(n); }
  function calRestore(o) { if (calOnImg()) calKeepView(); try { LPMove.close(); } catch (e) {}
    cal.step = o.step; cal.pts = { ...o.pts }; cal.swap = o.swap ? { ...o.swap } : null; cal.ph = cal.step === 5 ? phOf() : null;
    chkBar.classList.toggle('hidden', cal.step !== 5); chkBar.classList.toggle('swap', !!cal.swap); setBanner(null);
    if (calOnImg()) showCalImg(); else { q('calBox').classList.add('hidden'); if (cal.step !== 5 || cal.swap) calBanner(); }
    calPts(); applyBg(); calSync(); try { redraw(); } catch (e) {} }
  /* les menus d'où l'on vient (feuille du bas, Affichage) laissent la carte libre */
  function closeMenus() { try { closeSheet(); } catch (e) {} try { ShowMenu.close(); } catch (e) {} try { closeShowPop(); } catch (e) {} }
  function startCal() { cal.hist = []; cal.redo = []; calSync(); closeMenus(); try { measPause(true); } catch (e) {} chkBar.classList.add('hidden'); if (cal.step === 4) showCheck(); else showCalImg(); }
  let calUrl = null;
  /* 27/12/2026 (Henri) : poignée au bout de la tige du bas, pour glisser la croix en voyant son centre ; calNear = distance du doigt à la croix, tige comprise
     (dx, dy : du centre au doigt) */
  const CALH = 62, calNear = (dx, dy) => Math.hypot(dx, dy - Math.max(0, Math.min(CALH, dy)));
  /* croix à centre ouvert : le détail visé reste visible ; mêmes repères sur la photo et sur la carte */
  const CALCOL = { 1: '#ff3b30', 2: '#ffd400' };
  const calSvg = n => { const d = 'M32 4V25M32 39V84M4 32H25M39 32H60'; return `<svg viewBox="0 0 64 112"><path d="${d}" stroke="#000" stroke-width="5" opacity=".6"/><path d="${d}" stroke="${CALCOL[n]}" stroke-width="2.5"/><circle cx="32" cy="32" r="1.5" fill="${CALCOL[n]}" stroke="#000" stroke-width=".6"/><circle cx="32" cy="${32 + CALH}" r="12" fill="${CALCOL[n]}" stroke="#000" stroke-width="1.5"/><circle cx="50" cy="14" r="9" fill="${CALCOL[n]}" stroke="#000"/><text x="50" y="18.5" text-anchor="middle" font-size="13" font-weight="800" font-family="sans-serif" fill="#000">${n}</text></svg>`; };
  const calN = () => cal.swap ? cal.swap.n : cal.step <= 2 ? 1 : 2;
  const calOnImg = () => !!cal && (cal.step === 1 || cal.step === 3 || !!(cal.swap && cal.swap.img)); /* on est sur la photo, pas sur la carte */

  // ---- la photo, zoomable : dessinée dans un canvas de la taille de l'écran (une image agrandie 20 fois saturerait la mémoire de l'iPhone) ----
  const PV = { k: 1, x: 0, y: 0, W: 0, H: 0, raf: 0, ptr: new Map(), g: null }; /* pixel photo (u, v) → écran (x + u·k, y + v·k) */
  const pvBase = () => Math.min(PV.W / cal.w, PV.H / cal.h);
  function pvClamp() { const b = pvBase(); PV.k = Math.max(b, Math.min(Math.max(12, b * 8), PV.k));
    PV.x = Math.max(PV.W / 2 - cal.w * PV.k, Math.min(PV.W / 2, PV.x)); PV.y = Math.max(PV.H / 2 - cal.h * PV.k, Math.min(PV.H / 2, PV.y)); }
  function pvFit() { PV.k = pvBase(); PV.x = (PV.W - cal.w * PV.k) / 2; PV.y = (PV.H - cal.h * PV.k) / 2; }
  function pvSize() { const b = q('calScroll'), W = b.clientWidth, H = b.clientHeight; if (!cal || !W || !H) return false; if (W === PV.W && H === PV.H) return true;
    const c = PV.W ? { u: (PV.W / 2 - PV.x) / PV.k, v: (PV.H / 2 - PV.y) / PV.k, f: PV.k / pvBase() } : null, cv = q('calCv'), r = Math.min(3, window.devicePixelRatio || 1);
    PV.W = W; PV.H = H; cv.width = Math.round(W * r); cv.height = Math.round(H * r);
    if (!c || c.f < 1.01) pvFit(); else { PV.x = W / 2 - c.u * PV.k; PV.y = H / 2 - c.v * PV.k; pvClamp(); } return true; }
  function pvDraw() { cancelAnimationFrame(PV.raf); PV.raf = requestAnimationFrame(() => { if (!cal || !pvSize()) return; const cv = q('calCv'), g = cv.getContext('2d'), r = cv.width / PV.W, im = q('calImg');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(r * PV.k, 0, 0, r * PV.k, r * PV.x, r * PV.y);
      if (im.complete && im.naturalWidth) g.drawImage(im, 0, 0, cal.w, cal.h); drawCalMarks(); }); }
  function pvZoom(f, sx, sy) { if (!cal) return; const k0 = PV.k; PV.k *= f; const b = pvBase(); PV.k = Math.max(b, Math.min(Math.max(12, b * 8), PV.k)); PV.x = sx - (sx - PV.x) * PV.k / k0; PV.y = sy - (sy - PV.y) * PV.k / k0; pvClamp(); pvDraw(); }
  const calZoom = f => { const p = cal && cal.pts['i' + calN()]; let sx = PV.W / 2, sy = PV.H / 2; /* － ＋ : autour du point s'il est à l'écran */
    if (p) { const a = PV.x + p.u * PV.k, b = PV.y + p.v * PV.k; if (a > 0 && a < PV.W && b > 0 && b < PV.H) { sx = a; sy = b; } } pvZoom(f, sx, sy); };
  function showCalImg() { const n = calN();
    q('calText').innerHTML = cal.swap ? `<b>Nouveau point ${n} sur la photo</b> : touche le même détail que sur la carte. Pince pour zoomer, fais glisser la croix par sa poignée ronde pour l'ajuster, puis «\u00a0Valider\u00a0».`
      : `<b>Point ${n} / 2 sur la photo</b> : touche un détail bien net et facile à retrouver sur la carte (angle de bâtiment, croisement, coin de piste…)${n === 2 ? ', <b>loin du premier</b>' : ''}. Pince pour zoomer, fais glisser la croix par sa poignée ronde pour l'ajuster, puis «\u00a0Valider\u00a0».`;
    const im = q('calImg'); if (!calUrl) { calUrl = URL.createObjectURL(cal.blob); im.onload = pvDraw; im.src = calUrl; }
    q('calBack').classList.toggle('hidden', n === 1 && !cal.swap); q('calBox').classList.remove('hidden'); PV.ptr.clear(); PV.g = null; PV.W = 0; pvSize();
    const v = cal.view && cal.view[n]; if (v) { PV.k = v.k; PV.x = PV.W / 2 - v.u * v.k; PV.y = PV.H / 2 - v.v * v.k; pvClamp(); } /* retour sur la photo : même vue qu'avant */
    else if (cal.swap && cal.ph) { const e = unproject(cal.ph, cal.pts['m' + n]); /* nouveau point : la photo s'ouvre autour de l'endroit que donne le calage actuel */
      if (e.u >= 0 && e.v >= 0 && e.u <= cal.w && e.v <= cal.h) { PV.k = pvBase() * 2.5; PV.x = PV.W / 2 - e.u * PV.k; PV.y = PV.H / 2 - e.v * PV.k; pvClamp(); } }
    calPts(); pvDraw(); }
  function drawCalMarks() { const box = q('calScroll');
    [1, 2].forEach(n => { const p = cal && cal.pts['i' + n]; let m = box.querySelector(`.calmark[data-n="${n}"]`); if (!p) { if (m) m.remove(); return; }
      if (!m) { m = document.createElement('span'); m.className = 'calmark'; m.dataset.n = n; m.innerHTML = calSvg(n); box.appendChild(m); }
      m.style.left = (PV.x + p.u * PV.k) + 'px'; m.style.top = (PV.y + p.v * PV.k) + 'px'; });
    q('calNext').disabled = !(cal && cal.pts['i' + calN()]); }
  /* un doigt : appui = poser le point, glisser le point = l'ajuster (il garde son écart au doigt, qui ne le cache pas), glisser ailleurs = déplacer
     la photo ; deux doigts : zoomer. Le point à placer d'abord, l'autre reste ajustable. */
  function pvWire() { const b = q('calScroll'), at = e => { const r = b.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const two = () => { const [a, c] = [...PV.ptr.values()]; return { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, d: Math.hypot(a.x - c.x, a.y - c.y) || 1 }; };
    const put = (n, x, y) => { cal.pts['i' + n] = { u: Math.max(0, Math.min(cal.w, (x - PV.x) / PV.k)), v: Math.max(0, Math.min(cal.h, (y - PV.y) / PV.k)) }; };
    b.addEventListener('pointerdown', e => { if (!cal || PV.ptr.size > 1) return; const p = at(e); try { b.setPointerCapture(e.pointerId); } catch (er) {} PV.ptr.set(e.pointerId, p);
      if (PV.ptr.size === 2) { PV.g = { mode: 'pinch', last: two() }; return; }
      const n0 = calN(), near = (cal.swap ? [n0] : [n0, 3 - n0]).map(n => { const m = cal.pts['i' + n]; return m && { n, dx: PV.x + m.u * PV.k - p.x, dy: PV.y + m.v * PV.k - p.y }; }).filter(o => o && calNear(-o.dx, -o.dy) < 34).sort((o, r) => calNear(-o.dx, -o.dy) - calNear(-r.dx, -r.dy))[0];
      PV.g = { mode: near ? 'pt' : 'pan', near, p0: p, last: p, moved: false }; });
    b.addEventListener('pointermove', e => { if (!cal || !PV.g || !PV.ptr.has(e.pointerId)) return; const p = at(e), g = PV.g; PV.ptr.set(e.pointerId, p);
      if (g.mode === 'pinch') { if (PV.ptr.size < 2) return; const t = two(); PV.x += t.x - g.last.x; PV.y += t.y - g.last.y; pvZoom(t.d / g.last.d, t.x, t.y); g.last = t; return; }
      if (!g.moved && Math.hypot(p.x - g.p0.x, p.y - g.p0.y) < 6) return;
      if (!g.moved) { g.moved = true; if (g.mode === 'pt') { g.near.dx -= p.x - g.p0.x; g.near.dy -= p.y - g.p0.y; } } /* pas de saut au départ */
      if (g.mode === 'pt') { if (!g.saved) { g.saved = true; calSave(); } put(g.near.n, p.x + g.near.dx, p.y + g.near.dy); } else { PV.x += p.x - g.last.x; PV.y += p.y - g.last.y; pvClamp(); }
      g.last = p; pvDraw(); });
    const end = e => { if (!PV.ptr.delete(e.pointerId) || !cal || !PV.g) return; const g = PV.g;
      if (g.mode === 'pinch') { const l = [...PV.ptr.values()][0]; PV.g = l ? { mode: 'pan', p0: l, last: l, moved: true } : null; return; }
      PV.g = null; if (g.moved || e.type === 'pointercancel' || (g.near && g.near.n === calN() && (Math.hypot(g.near.dx, g.near.dy) < 12 || Math.hypot(g.near.dx, g.near.dy + CALH) < 22))) return;
      const u = (g.p0.x - PV.x) / PV.k, v = (g.p0.y - PV.y) / PV.k; if (u < 0 || v < 0 || u > cal.w || v > cal.h) return; calSave(); put(calN(), g.p0.x, g.p0.y); pvDraw(); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
    b.addEventListener('wheel', e => { if (!cal) return; e.preventDefault(); const p = at(e); pvZoom(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.012 : 0.003)), p.x, p.y); }, { passive: false });
    window.addEventListener('resize', () => { if (calOnImg()) pvDraw(); }); }
  /* « Valider » sur la photo : on passe au même point sur la carte */
  function calNext() { if (!calOnImg()) return; const n = calN(), P = cal.pts; if (!P['i' + n]) return;
    if (P.i1 && P.i2 && Math.hypot(P.i1.u - P.i2.u, P.i1.v - P.i2.v) < 0.03 * Math.max(cal.w, cal.h)) return toast('Les deux points sont trop proches sur la photo : éloigne-les');
    if (cal.swap) return swapEnd(true);
    calLeave();
    calKeepView(); q('calBox').classList.add('hidden'); cal.step++; calPts(); calBanner(); }
  function calKeepView() { (cal.view = cal.view || {})[calN()] = { k: PV.k, u: (PV.W / 2 - PV.x) / PV.k, v: (PV.H / 2 - PV.y) / PV.k }; }
  function calBack() { if (cal && cal.swap) { if (cal.swap.img) { calKeepView(); q('calBox').classList.add('hidden'); cal.swap.img = false; calPts(); calBanner(); } return; }
    if (!cal || cal.step < 2 || cal.step > 4) return; if (cal.step === 3) { calKeepView(); q('calBox').classList.add('hidden'); cal.step = 2; calPts(); calBanner(); return; } cal.step--; setBanner(null); showCalImg(); }

  /* photo en place, « Déplacer » un point = en prendre un autre : sur la carte d'abord, puis sur la photo. Le calage actuel (cal.ph) reste affiché
     jusqu'au bout ; annuler rend l'ancien point */
  function swapStart(n) { if (!cal || cal.step !== 5 || cal.swap) return; cal.swap = { n, img: false, i: cal.pts['i' + n], m: cal.pts['m' + n], base: cal.hist.length, s0: calSnap() }; cal.pts['i' + n] = null; cal.pts['m' + n] = null;
    if (cal.view) cal.view[n] = null; chkBar.classList.add('swap'); calPts(); calBanner(); placeBottomBoxes(); calSync(); }
  function swapEnd(ok) { if (!cal || !cal.swap) return; const w = cal.swap, P = cal.pts; if (!ok) { P['i' + w.n] = w.i; P['m' + w.n] = w.m; } cal.swap = null;
    cal.hist.length = w.base; if (ok) cal.hist.push(w.s0); cal.redo = []; calSync(); /* le remplacement entier compte pour une action */
    q('calBox').classList.add('hidden'); chkBar.classList.remove('swap'); setBanner(null); cal.ph = phOf(); calPts(); applyBg(); try { redraw(); } catch (e) {} if (!ok) toast(`Point ${w.n} inchangé`); }
  const phOf = () => { const P = { ...cal.pts }, w = cal.swap; if (w) { P['i' + w.n] = w.i; P['m' + w.n] = w.m; } /* remplacement en cours : l'ancien point tient encore */ return { w: cal.w, h: cal.h, u1: P.i1.u, v1: P.i1.v, ll1: P.m1, u2: P.i2.u, v2: P.i2.v, ll2: P.m2 }; };

  // ---- les points sur la carte : appui long puis glisser, comme les autres objets, qui ne répondent pas pendant le calage ----
  const CM = {};
  function calPts() { const on = !!cal && (cal.step === 2 || cal.step >= 4) && !calOnImg(); map.getContainer().classList.toggle('calmode', on);
    document.body.classList.toggle('calon', !!cal); /* barre d'étape, alertes et cartouche des caps couvriraient les points */
    document.body.classList.toggle('calchk', !!cal && cal.step === 5 && !cal.swap); /* vérification : les consignes de l'appli (« Pas de vent »…) cacheraient les points */
    [1, 2].forEach(n => { const ll = on && cal.pts['m' + n]; if (!ll) { if (CM[n]) { CM[n].remove(); delete CM[n]; } return; }
      if (CM[n]) CM[n].setLatLng([ll.lat, ll.lng]); else CM[n] = calMarker(n, ll);
      CM[n].getElement().classList.toggle('frozen', !!cal.swap && cal.swap.n !== n); }); } /* nouveau point en cours : l'autre croix laisse passer les appuis */
  function calMarker(n, ll) {
    const m = L.marker([ll.lat, ll.lng], { interactive: false, keyboard: false, zIndexOffset: 5000, icon: L.divIcon({ className: 'calpt', iconSize: [64, 112], iconAnchor: [32, 32], html: calSvg(n) }) }).addTo(map), el = m.getElement();
    /* même délai et même tolérance que longPressDrag (app.js), mais le point garde son écart au doigt, qui ne le cache pas */
    const hold = () => typeof holdMs === 'function' ? holdMs() : typeof HOLD_MS === 'number' ? HOLD_MS : 450, tol = typeof MOVE_TOL === 'number' ? MOVE_TOL : 10;
    let d = null, tm = null; const at = e => { const t = e.touches && e.touches[0] || e; return { x: t.clientX, y: t.clientY }; };
    const T = [['touchmove', e => move(e)], ['mousemove', e => move(e)], ['touchend', () => up()], ['mouseup', () => up()], ['touchcancel', () => up(true)], ['touchstart', e => { if (e.touches.length > 1) up(true); }]];
    const off = () => T.forEach(([t, f]) => document.removeEventListener(t, f, true));
    const up = quit => { clearTimeout(tm); tm = null; off(); const g = d; d = null; if (!g || !g.held) return; el.classList.remove('lifting'); map.dragging.enable();
      try { suppressClickUntil = Date.now() + 400; } catch (e) {}
      if (!quit && !g.moved && cal && cal.step === 5 && !cal.swap && typeof LPMove !== 'undefined') LPMove.open(g.p0.x, g.p0.y, [{ label: '✥ Déplacer (prendre un autre point)', fn: () => swapStart(n) }]); };
    const move = e => { if (!d) return; const p = at(e);
      if (!d.held) { if (Math.hypot(p.x - d.p0.x, p.y - d.p0.y) > tol) up(true); return; } /* balayage : c'est la carte qui bouge */
      e.preventDefault(); e.stopPropagation(); if (!cal) return up(true);
      if (!d.moved) { if (Math.hypot(p.x - d.p0.x, p.y - d.p0.y) <= tol) return; d.moved = true; d.dx -= p.x - d.p0.x; d.dy -= p.y - d.p0.y; }
      const r = map.getContainer().getBoundingClientRect(), q1 = map.containerPointToLatLng([p.x - r.left + d.dx, p.y - r.top + d.dy]), nl = { lat: q1.lat, lng: q1.lng }, o = cal.pts['m' + (3 - n)], live = cal.step === 5 && !cal.swap;
      if (live && o && map.distance([o.lat, o.lng], [nl.lat, nl.lng]) < 15) return; /* points confondus : la photo n'aurait plus de taille */
      if (!d.saved) { d.saved = true; calSave(); } cal.pts['m' + n] = nl; m.setLatLng(q1); if (live && cal.ph) { cal.ph['ll' + n] = nl; const im = IMG.get('__cal'); if (im) posImg(im); } };
    const down = e => { up(true); if (!cal || (e.touches && e.touches.length > 1) || (e.button || 0) > 0 || (cal.swap && cal.swap.n !== n)) return;
      { const o = CM[3 - n], r = map.getContainer().getBoundingClientRect(), p = at(e), far = k => { const c = map.latLngToContainerPoint(k.getLatLng()); return calNear(p.x - c.x - r.left, p.y - c.y - r.top); };
        if (o && !o.getElement().classList.contains('frozen') && far(o) < far(m)) return o.calDown(e); } /* croix qui se chevauchent : la plus proche du doigt */
      d = { p0: at(e), held: false, moved: false };
      T.forEach(([t, f]) => document.addEventListener(t, f, { capture: true, passive: false }));
      tm = setTimeout(() => { tm = null; if (!d || !cal) return; const r = map.getContainer().getBoundingClientRect(), c = map.latLngToContainerPoint(m.getLatLng()); d.held = true; d.dx = c.x - (d.p0.x - r.left); d.dy = c.y - (d.p0.y - r.top);
        const g = map.dragging && map.dragging._draggable; try { if (g && g.finishDrag) g.finishDrag(true); } catch (er) {} map.dragging.disable(); el.classList.add('lifting'); if (navigator.vibrate) try { navigator.vibrate(25); } catch (er) {} }, hold()); };
    m.calDown = down; el.addEventListener('touchstart', down, { passive: true }); el.addEventListener('mousedown', down);
    /* appui simple : sur le centre ou la poignée de la croix attendue, rien ; à côté, ou sur l'autre croix, il pose le point comme ailleurs sur la carte */
    ['click', 'dblclick'].forEach(t => el.addEventListener(t, e => { const r = map.getContainer().getBoundingClientRect(), c = map.latLngToContainerPoint(m.getLatLng()), x = e.clientX - r.left - c.x, y = e.clientY - r.top - c.y;
      if (!cal || (n === calN() && (Math.hypot(x, y) < 12 || Math.hypot(x, y - CALH) < 22))) e.stopPropagation(); }));
    el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); });
    return m; }
  /* 26/12/2026 : consigne du point à toucher sur la carte, avec sa propre croix : elle annule le calage (celle de l'appli fermait seulement le texte,
     ou n'existait pas, et le calage prenait quand même l'appui suivant) */
  function calBanner() { const n = calN(), set = !!cal.pts['m' + n];
    setBanner(set ? `Point ${n} : zoome, ajuste par la poignée ronde (appui long, puis glisse) et valide.` : cal.swap ? `Touche le nouveau point ${n} sur la carte : un détail bien net, visible aussi sur la photo.` : `Touche maintenant le point ${n} sur la carte (le même endroit que sur la photo).`);
    const b = q('banner'), c = document.createElement('button'); b.querySelectorAll('.bcancel').forEach(x => x.remove());
    const r = document.createElement('div'); r.className = 'calbb'; const bt = (t, k, fn) => { const x = document.createElement('button'); x.textContent = t; x.className = k; x.onclick = e => { e.stopPropagation(); fn(); }; r.append(x); };
    if (!cal.swap) bt('◀ Photo', '', calBack); if (set) bt('Valider', 'ok', calMapOk); if (r.firstChild) b.append(r);
    c.className = 'bcancel'; c.textContent = '✕'; c.title = cal.swap ? 'Garder l\'ancien point' : 'Annuler le calage'; c.onclick = e => { e.stopPropagation(); if (cal && cal.swap) swapEnd(false); else endCal('Calage annulé'); }; b.classList.add('hasx'); b.append(c); }
  /* à chaque dessin : autre zone ouverte = calage annulé (la photo irait dans la mauvaise zone) ; consigne effacée par ↶ ou ↷ = remise */
  function calGuard() { if (!cal) return; if (cal.zone !== current.id) return endCal('Calage annulé');
    if ((cal.step === 2 || cal.step === 4 || (cal.swap && !cal.swap.img)) && q('banner').classList.contains('hidden')) calBanner(); }
  /* appui sur la carte : pose le point attendu, ou l'y déplace ; rien n'est retenu avant « Valider ». Pendant la vérification, l'appui ne fait rien. */
  function onMapClick(e) { if (!cal) return false; if (cal.step !== 2 && cal.step !== 4 && !(cal.swap && !cal.swap.img)) return true;
    calSave(); cal.pts['m' + calN()] = { lat: e.latlng.lat, lng: e.latlng.lng }; calPts(); calBanner(); return true; }
  function calMapOk() { if (!cal || !cal.pts['m' + calN()]) return; const P = cal.pts;
    calLeave(); if (cal.step === 2) { cal.step = 3; setBanner(null); showCalImg(); return; }
    if (map.distance([P.m1.lat, P.m1.lng], [P.m2.lat, P.m2.lng]) < 15) return toast('Les deux points sont trop proches sur la carte : éloigne-les');
    setBanner(null); if (cal.swap) { cal.swap.img = true; showCalImg(); return; } showCheck(); }
  /* photo posée sur la carte, points 1 et 2 déplaçables */
  function showCheck() { cal.ph = phOf();
    const cur = bgPick().a; cal.under = cur && !(cal.editId && cur === 'p:' + cal.editId) ? cur : (bgSources().find(k => k !== 'p:' + cal.editId) || null);
    cal.step = 5; chkFill(); chkBar.classList.remove('hidden'); applyBg(); calPts();
    try { map.fitBounds(L.latLngBounds(corners(cal.ph).map(ll => [ll.lat, ll.lng])), { paddingTopLeft: innerHeight < 500 ? [190, 60] : [100, 120], paddingBottomRight: [innerHeight < 500 ? 70 : 20, chkBar.offsetHeight + 30] }); } catch (err) {} }
  function endCal(msg) { if (cal) cal.swap = null; chkBar.classList.remove('swap'); if (typeof LPMove !== 'undefined') LPMove.close(); q('calBox').classList.add('hidden'); try { setBanner(null); } catch (e) {} chkBar.classList.add('hidden');
    if (calUrl) { URL.revokeObjectURL(calUrl); calUrl = null; } if (msg && cal) toast(msg); cal = null; calPts(); calSync(); try { measPause(false); } catch (e) {} applyBg(); try { redraw(); } catch (e) {} }
  /* barre de vérification : la photo posée en transparence sur la carte choisie dessous */
  const chkBar = document.createElement('div'); chkBar.id = 'calChk'; chkBar.className = 'hidden';
  chkBar.innerHTML = '<b>Vérifie le calage</b><small>La photo est posée sur la carte, en transparence : les détails doivent se superposer. Sinon, zoome, puis appui long sur la poignée ronde du point 1 ou 2 : glisse pour l\'ajuster (la photo suit), ou relâche pour en prendre un autre.</small>'
    + '<label>Transparence de la photo <input type="range" id="ccOp" min="10" max="100" step="5"></label>'
    + '<label>Carte dessous <select id="ccUnder"></select></label>'
    + '<div class="ccb"><button id="ccRedo">Recommencer</button><button id="ccCancel">Annuler</button><button id="ccOk" class="primary">Valider</button></div>';
  document.body.append(chkBar);
  function chkFill() { q('ccOp').value = Math.round((cal ? cal.op : 0.6) * 100); const s = q('ccUnder'); s.innerHTML = '';
    bgSources().filter(k => !(cal && cal.editId && k === 'p:' + cal.editId)).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = bgLabel(k, true); s.append(o); });
    if (cal && cal.under) s.value = cal.under; }
  q('ccOp').addEventListener('input', e => { if (!cal) return; cal.op = Math.max(0.1, Math.min(1, (+e.target.value) / 100)); IMG.forEach(o => { if (o.cal) o.img.style.opacity = String(cal.op); }); });
  q('ccUnder').addEventListener('change', e => { if (!cal) return; cal.under = e.target.value; applyBg(); });
  q('ccRedo').addEventListener('click', () => { if (!cal) return; calSave(); cal.pts = {}; cal.view = null; cal.step = 1; cal.ph = null; chkBar.classList.add('hidden'); applyBg(); showCalImg(); });
  q('ccCancel').addEventListener('click', () => endCal('Calage annulé'));
  q('ccOk').addEventListener('click', async () => { if (!cal || cal.step !== 5) return; const c = cal;
    const nm = await ask('Nom de cette photo ? Elle apparaîtra sous ce nom dans la liste des fonds de carte.', c.name || 'Photo'); if (nm == null) return; const name = String(nm).trim() || 'Photo';
    let id = c.editId;
    if (id) { const ph = photoById(id); if (ph) Object.assign(ph, c.ph, { name, ver: (ph.ver || 0) + 1 }); }
    else { id = uidF('p'); binAdd(id); try { await putBlob(id, c.blob); } catch (e) { toast('Photo non enregistrée : plus de place sur le téléphone ?'); return; } photos().push(Object.assign({ id, key: id, name, ver: 1 }, c.ph)); }
    const edit = !!c.editId; cal = c; endCal(); if (!edit) { const S = bgState(); S.a = 'p:' + id; S.b = null; bgArm = false; } persist(); applyBg(); /* recalage : l'affichage choisi reste tel quel */ try { redraw(); } catch (e) {}
    toast(`« ${name} » ajoutée aux fonds de carte`); });
  async function renamePhoto(id) { const ph = photoById(id); if (!ph) return; const nm = await ask('Nouveau nom de la photo ?', ph.name || ''); if (nm == null || !String(nm).trim()) return; ph.name = String(nm).trim(); persist(); applyBg(); }
  async function delPhoto(id) { const ph = photoById(id); if (!ph) return; if (!(await ask(`Supprimer la photo « ${ph.name} » ?`))) return;
    current.photos = photos().filter(p => p.id !== id); binAdd(ph.key); /* image gardée jusqu'à la prochaine ouverture : ↶ peut la rappeler */ persist(); applyBg(); try { redraw(); } catch (e) {} }

  // ---------- écran : liste des fonds, superposition, photos ----------
  function renderBgUi() { try { const Pv = FP(); if (Pv && Pv.render && Pv !== root.ZF) Pv.render(); } catch (e) {} const box = q('bgList'); if (!box) return; const P = bgPick(), L0 = bgSources(); box.innerHTML = '';
    L0.forEach(k => { const bt = document.createElement('button'); bt.dataset.k = k; bt.textContent = bgLabel(k);
      bt.classList.toggle('on', k === P.a); bt.classList.toggle('on2', k === P.b);
      if (P.b && (k === P.a || k === P.b)) { const t = document.createElement('span'); t.className = 'bgn'; t.textContent = k === P.a ? '1' : '2'; bt.prepend(t); }
      bt.addEventListener('click', () => bgTap(k)); box.append(bt); });
    if (!L0.length) { const p = document.createElement('p'); p.className = 'hint'; p.textContent = 'Aucun fond de carte : autorise Internet pour le fond de carte, charge un fichier ou géoréférence une photo.'; box.append(p); }
    const mb = q('bgMixBtn'); if (mb) { mb.classList.toggle('on', !!P.b || bgArm); mb.disabled = L0.length < 2 && !P.b; mb.textContent = bgArm ? 'Touche maintenant le 2e fond…' : 'Superposer en transparence'; }
    const pl = q('bgPhotos'); if (pl) { pl.innerHTML = ''; photos().filter(ready).forEach(ph => { const r = document.createElement('div'); r.className = 'bgph';
        const n = document.createElement('span'); n.textContent = ph.name || 'Photo'; r.append(n);
        [['✎', 'Renommer', () => renamePhoto(ph.id)], ['🎯', 'Recaler', () => recal(ph.id)], ['🗑', 'Supprimer', () => delPhoto(ph.id)]].forEach(([t, ti, fn]) => { const b = document.createElement('button'); b.textContent = t; b.title = ti; b.setAttribute('aria-label', ti + ' ' + (ph.name || '')); b.addEventListener('click', fn); r.append(b); });
        pl.append(r); }); }
    const bar = mixBar(); bar.classList.toggle('hidden', !P.b || !!(cal && cal.step === 5));
    if (P.b) { q('bgMixR').value = Math.round(P.mix * 100); mixLabels(P, Math.round(P.mix * 100)); } }
  function mixBar() { let b = q('bgMix'); if (!b) { b = document.createElement('div'); b.id = 'bgMix'; b.className = 'hidden'; b.innerHTML = '<input type="range" id="bgMixR" min="0" max="100" step="1" aria-label="Part du 2e fond">'; /* v0.70.0 (Henri) : curseur seul, vertical, sans fond ni texte, au-dessus du zoom +/− ; en haut = 2e fond */ document.body.append(b); }
    if (!b.dataset.wired) { b.dataset.wired = '1';
      q('bgMixR').addEventListener('input', e => { const S = bgState(); S.mix = Math.max(0, Math.min(1, (+e.target.value) / 100)); bgPanes.bgB.style.opacity = String(S.mix); mixLabels(bgPick(), Math.round(S.mix * 100)); });
      q('bgMixR').addEventListener('change', () => persist());
      if (window.ResizeObserver) { const ro = new ResizeObserver(() => placeBottomBoxes()); BOTTOM.concat(['bgMix', 'quick']).forEach(id => { const e = q(id); if (e) ro.observe(e); }); }
      window.addEventListener('resize', () => placeBottomBoxes()); }
    return b; }
  function mixLabels(P, v) { if (!P.b) return; const t = `${bgLabel(P.a, true)} ${100 - v} % · ${bgLabel(P.b, true)} ${v} % (en haut)`; const R = q('bgMixR'); R.title = t; R.setAttribute('aria-valuetext', t); } /* plus de texte affiché (Henri) : seulement l'info-bulle et l'accessibilité */
  function bgTap(k) { const S = bgState(), P = bgPick();
    if (bgArm || P.b) { if (k === P.a) { toast('Choisis un autre fond que le premier'); return; }
      S.a = P.a; if (bgArm) S.mix = 0.5; S.b = k; bgArm = false; persist(); applyBg(); closeMenus(); return; }
    S.a = k; S.b = null; persist(); applyBg(); }
  function bgChoose(k) { const S = bgState(); S.a = k; S.b = null; bgArm = false; persist(); applyBg(); }
  function mixBtn() { const S = bgState(), P = bgPick();
    if (P.b || bgArm) { S.a = P.a; S.b = null; bgArm = false; persist(); applyBg(); renderBgUi(); return; } /* v0.91.1 (Henri, 22/12) : 2e appui = sortir de l'option ; sans renderBgUi le bouton restait sur « Touche maintenant le 2e fond… » */
    if (bgSources().length < 2) { toast('Il faut au moins deux fonds de carte'); return; }
    bgArm = true; renderBgUi(); }
  /* mention des sources (PDF) : noms, parts du mélange, crédits des fonds Internet */
  function bgCredit() { const P = bgPick(); if (!P.a) return 'Sans fond de carte';
    const nm = k => isNetSrc(k) ? `${BASEMAPS[netSrc(k)].name} (${BASEMAPS[netSrc(k)].credit})` : bgLabel(k, true);
    const v = Math.round(P.mix * 100), U = bgUnderKey(P);
    return (P.b ? `Fonds : ${nm(P.a)} ${100 - v} % + ${nm(P.b)} ${v} %` : `Fond : ${nm(P.a)}`) + (U ? ` ; autour : ${nm(U)}` : ''); }
  /* curseur de mélange (v0.70.0, Henri) : vertical, à droite, juste au-dessus du zoom +/− (centré sur lui) ; monte au-dessus de tout
     ce qui est visible dans sa colonne (bandeaux, fenêtres du bas, légende) */
  const BOTTOM = ['stepBar', 'sumWarn', 'cutBox', 'windBox', 'zxBar', 'zvBar', 'archBar', 'measureBox', 'calChk', 'recBar', 'liveBar'];
  function placeBottomBoxes() { try { placeMix(); } catch (e) {} try { if (typeof placeMeasBox === 'function') placeMeasBox(); } catch (e) {} }
  function placeMix() { const b = q('bgMix'); if (!b || b.classList.contains('hidden')) return;
    const vis = e => e && e !== b && !e.classList.contains('hidden') && !e.classList.contains('off') && e.offsetHeight && getComputedStyle(e).display !== 'none';
    const zc = document.querySelector('.leaflet-control-zoom'), Z = vis(zc) ? zc.getBoundingClientRect() : null, w = b.offsetWidth || 34;
    const right = Z ? Math.round(innerWidth - (Z.left + Z.right) / 2 - w / 2) : 10; b.style.right = right + 'px';
    const L0 = innerWidth - right - w, R0 = innerWidth - right;
    const tops = BOTTOM.map(q).concat([zc, q('legend')]).filter(vis).map(e => e.getBoundingClientRect()).filter(R => R.right > L0 && R.left < R0 && R.top > innerHeight / 3).map(R => R.top);
    b.style.bottom = tops.length ? `${Math.round(innerHeight - Math.min(...tops) + 6)}px` : ''; }

  // ---------- PDF : le fond tel qu'il est affiché ----------
  /* o = { W, H, tf(ctx) : repère « pixels monde au zoom Z0 », toC(ll) : point de la page, Z0, z : zoom des images, X0, X1, Y0, Y1 : étendue
     de la page en pixels monde au zoom Z0, getTileBlob } — fond autour, 1er fond, puis 2e fond dessiné à part et posé avec sa part (le
     mélange vaut pour le PLAN, pas pour chaque couche : deux fonds importés qui se recouvrent ne se mélangent pas entre eux). Rend le nombre
     d'images manquées. */
  async function paintPdf(g, o) { let fails = 0; const P = bgPick(), U = bgUnderKey(P);
    const net = async (ctx, k) => { const B = BASEMAPS[netSrc(k)], zl = Math.min(o.z, B.maxNative || 19), fz = Math.pow(2, o.Z0 - zl), size = 256 * fz, jobs = [];
      for (let tx = Math.floor(o.X0 / size); tx <= Math.floor(o.X1 / size); tx++) for (let ty = Math.floor(o.Y0 / size); ty <= Math.floor(o.Y1 / size); ty++) jobs.push({ tx, ty });
      if (jobs.length > 6000) return;
      const run = async () => { while (jobs.length) { const { tx, ty } = jobs.shift();
        try { const img = await createImageBitmap(await o.getTileBlob(tileUrl(zl, tx, ty, k))); ctx.drawImage(img, tx * size, ty * size, size + 0.5 * fz, size + 0.5 * fz); } catch (e) { fails++; } } };
      await Promise.all(Array.from({ length: 6 }, run)); };
    const paint = async (ctx, k) => { if (!k) return;
      if (/^p:/.test(k)) { try { await drawPhotoPdf(ctx, o.toC, k.slice(2)); } catch (e) {} return; }
      ctx.save(); o.tf(ctx);
      try { if (isNetSrc(k)) { if (netBg()) await net(ctx, k); } else { const Pv = FP(); if (Pv) await Pv.drawPdf(ctx, o.Z0, o.z, o.X0, o.X1, o.Y0, o.Y1, k === 'auto' ? null : k.slice(2)); } } catch (e) { console.error(e); }
      ctx.restore(); };
    await paint(g, U); await paint(g, P.a);
    if (P.b) { const off = document.createElement('canvas'); off.width = o.W; off.height = o.H; await paint(off.getContext('2d'), P.b);
      g.save(); g.globalAlpha = P.mix; g.drawImage(off, 0, 0); g.restore(); off.width = off.height = 0; }
    return fails; }
  async function drawPhotoPdf(g, toC, id) { const ph = photoById(id); if (!ready(ph)) return; const blob = await getBlob(ph.key).catch(() => null); if (!blob) return;
    const bm = await createImageBitmap(blob), [a, b, c] = corners(ph).map(toC);
    g.save(); g.transform((b.x - a.x) / ph.w, (b.y - a.y) / ph.w, (c.x - a.x) / ph.h, (c.y - a.y) / ph.h, a.x, a.y); g.drawImage(bm, 0, 0); g.restore(); }

  // ---------- zone supprimée, tout effacer ----------
  async function dropZone(z) { if (!z) return; for (const p of photosOf(z)) await delBlob(p.key).catch(() => {}); if (z.id) await delBlob(z.id).catch(() => {}); try { const Pv = FP(); if (Pv && Pv.dropZone && Pv !== root.ZF) await Pv.dropZone(z); } catch (e) {} }
  async function clearAll() { try { const d = await idb(); d.close(); } catch (e) {} pdb = null; try { indexedDB.deleteDatabase(PDB()); } catch (e) {} try { const Pv = FP(); if (Pv && Pv.clearAll && Pv !== root.ZF) await Pv.clearAll(); } catch (e) {} }

  // ---------- boutons ----------
  function wire() { if (wire.done) return; wire.done = true;
    const mb = q('bgMixBtn'); if (mb) mb.addEventListener('click', mixBtn);
    const gr = q('bgGeoref'), pf = q('photoFile'); if (gr && pf) gr.addEventListener('click', async () => { if (!current.id && typeof askZoneName === 'function' && !(await askZoneName())) return; pf.value = ''; pf.click(); });
    if (pf) pf.addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) importFile(f); });
    { const cv = document.createElement('canvas'); cv.id = 'calCv'; q('calScroll').append(cv); const row = q('calCancel').parentNode, mk = (id, t, k, fn) => { const b = document.createElement('button'); b.id = id; b.textContent = t; b.className = k; b.addEventListener('click', fn); return b; };
      row.insertBefore(mk('calBack', '◀ Carte', 'hidden', calBack), q('calCancel')); row.append(mk('calNext', 'Valider', 'primary', calNext)); pvWire();
      const ur = document.createElement('div'); ur.id = 'calUR'; ur.append(mk('calUndo', '↶', '', calUndo), mk('calRedo', '↷', '', calRedo)); q('calScroll').append(ur); ur.addEventListener('pointerdown', e => e.stopPropagation());
      try { q('calUndo').innerHTML = Undo.ICON; q('calRedo').innerHTML = Undo.ICON_REDO; } catch (e) {} q('calUndo').title = 'Annuler le dernier geste'; q('calRedo').title = 'Rétablir'; }
    q('calCancel').addEventListener('click', () => { if (cal && cal.swap) swapEnd(false); else endCal('Calage annulé'); });
    q('calZin').addEventListener('click', () => calZoom(2)); q('calZout').addEventListener('click', () => calZoom(0.5));
    const pu = q('p_bgUnder'); if (pu) { pu.value = underPref(); pu.addEventListener('change', e => { const v = isNetSrc(e.target.value) ? e.target.value : 'esri';
      if (hasPrm() && 'bgUnder' in prm) { prm.bgUnder = v; try { saveProfile(); } catch (er) {} } else store.set(APP_ID + '.bgUnder', v); applyBg(); }); } }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();

  /* Photo : nom gardé pour les applis (app.js l'appelle au clic sur la carte, à chaque dessin, au changement de zone) */
  root.Photo = { sync: () => { calGuard(); applyBg(); }, onMapClick, drawPdf: (g, toC, id) => drawPhotoPdf(g, toC, id), clearAll, remove: zid => { try { const z = (typeof zones !== 'undefined' ? zones : []).find(x => x.id === zid) || (current.id === zid ? current : null); return dropZone(z || { id: zid }); } catch (e) {} }, hide() {} };
  Object.assign(root, { BASEMAPS, inFrance, topoKey, netSrc, isNetSrc, tileUrlOf: tileUrl, applyBg, bgPick, bgSources, bgLabel, bgCredit, bgUnderKey, bgState, bgChoose, bgRole, bgPanes, BGL, placeBottomBoxes });
  root.Fonds = { paintPdf, offlineSrc, dropZone, photos, credit: bgCredit, apply: applyBg, BASEMAPS };
})(window);
