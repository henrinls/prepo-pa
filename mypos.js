/* mypos.js — commun à Setup PSV, prepo-PA, vecteur-largage et trace-isv (fichier identique dans les 4 dépôts).
   v. 29 nov. 2026 (Henri) : point bleu de ma position en permanence, comme dans les applis de carto, sans rien demander ;
   la position est suivie en continu, donc « 📡 Ma position » (pose, étalonnage) répond tout de suite avec un point déjà frais.
   Avant : chaque bouton demandait une position à froid, avec 15 s maximum → « Position GPS indisponible » si le téléphone
   n'avait pas encore de point satellite (sortie de sac, après un saut…).
   - MyPos.init(map) : suivi (watchPosition), point bleu + cercle de précision ; arrêt quand l'appli passe en arrière-plan.
   - MyPos.get(ok, err) : position fraîche (< 10 s, précision ≤ 50 m) tout de suite, sinon attente jusqu'à 30 s ;
     err(message) dit POURQUOI (refusée, pas de signal, délai dépassé).
   - MyPos.last() : dernière position connue ou null. */
(function (root) {
  const FRESH_MS = 10000, GOOD_ACC = 50, WAIT_MS = 30000;
  let lmap = null, watchId = null, last = null, dot = null, ring = null, denied = false;
  const geo = typeof navigator !== 'undefined' && navigator.geolocation, origGet = geo && geo.getCurrentPosition.bind(geo);
  const waiters = [];
  function why(e) {
    if (!navigator.geolocation) return 'Ce navigateur ne donne pas la position';
    if (e && e.code === 1) return 'Position refusée. Sur iPhone : ouvre la page de l\'appli dans Safari › « aA » › Réglages du site web › Position : Autoriser, puis ferme et rouvre l\'appli';
    if (e && e.code === 3) return 'Pas de position GPS au bout de 30 s : réessaie à découvert, téléphone hors de la poche';
    return 'Position GPS indisponible (pas de signal) : réessaie à découvert';
  }
  function draw() {
    if (!lmap || !last || !root.L) return;
    const ll = [last.lat, last.lng], r = Math.max(3, last.acc || 0);
    if (!ring) ring = L.circle(ll, { radius: r, color: '#2f80ff', weight: 1, opacity: 0.5, fillColor: '#2f80ff', fillOpacity: 0.12, interactive: false }).addTo(lmap);
    else { ring.setLatLng(ll); ring.setRadius(r); }
    if (!dot) {
      dot = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#2f80ff', fillOpacity: 1, interactive: false }).addTo(lmap);
    } else dot.setLatLng(ll);
    /* v. 29/11 (Henri : DEUX points bleus) : au démarrage, l'appli demande la position (locate) AVANT le chargement de mypos.js ;
       si sa réponse arrivait avant le premier point du suivi, l'appli créait son propre point bleu, ensuite figé là où il était.
       → un seul point bleu : celui de l'appli est retiré et remplacé par celui-ci. */
    try { if (typeof posMarker !== 'undefined' && posMarker && posMarker !== dot) { if (lmap.hasLayer(posMarker)) lmap.removeLayer(posMarker); } posMarker = dot; } catch (er) {}
    ring.bringToBack && ring.bringToBack();
  }
  function onFix(p) {
    last = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() }; denied = false;
    draw();
    for (let i = waiters.length - 1; i >= 0; i--) { const w = waiters[i]; if (last.acc <= GOOD_ACC || Date.now() - w.t0 > 8000) { waiters.splice(i, 1); clearTimeout(w.to); w.ok({ lat: last.lat, lng: last.lng, acc: last.acc }); } }
  }
  let told = false; /* v. 29/11 : un échec du suivi n'était dit nulle part (point bleu absent sans explication) → message une fois */
  function onErr(e) {
    if (e && e.code === 1) { denied = true; stop(); }
    if (!told && !last && e && (e.code === 1 || e.code === 2)) { told = true; setTimeout(() => { if (root.toast) try { root.toast('Point bleu : ' + why(e).charAt(0).toLowerCase() + why(e).slice(1)); } catch (er) {} }, 1500); }
    if (e && e.code === 1) waiters.splice(0).forEach(w => { clearTimeout(w.to); w.err(why(e)); });
  }
  function start() {
    if (!navigator.geolocation || watchId != null || denied) return;
    try { watchId = navigator.geolocation.watchPosition(onFix, onErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 60000 }); } catch (er) { watchId = null; }
  }
  function stop() { if (watchId != null) { try { navigator.geolocation.clearWatch(watchId); } catch (er) {} watchId = null; } }
  function fresh() { return last && Date.now() - last.t < FRESH_MS && last.acc <= GOOD_ACC ? { lat: last.lat, lng: last.lng, acc: last.acc } : null; }
  const MyPos = {
    init(m) {
      lmap = m; start();
      document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
    },
    last() { return last ? { lat: last.lat, lng: last.lng, acc: last.acc, t: last.t } : null; },
    get(ok, err) {
      if (!navigator.geolocation) { err(why(null)); return; }
      const f = fresh(); if (f) { ok(f); return; }
      denied = false; start();
      const w = { ok, err, t0: Date.now() };
      w.to = setTimeout(() => { const i = waiters.indexOf(w); if (i < 0) return; waiters.splice(i, 1);
        if (last && Date.now() - last.t < WAIT_MS + 5000) ok({ lat: last.lat, lng: last.lng, acc: last.acc }); else err(why({ code: 3 })); }, WAIT_MS);
      waiters.push(w);
      /* en plus du suivi : une demande directe (certains téléphones répondent plus vite à celle-ci, ou disent tout de suite « refusé ») */
      origGet(onFix, e => { if (e && e.code === 1) onErr(e); }, { enableHighAccuracy: true, maximumAge: FRESH_MS, timeout: WAIT_MS });
    },
    why
  };
  root.MyPos = MyPos;
  /* Tous les boutons « Ma position » des applis appellent navigator.geolocation.getCurrentPosition : on la fait passer par MyPos
     (réponse immédiate si le point bleu est frais, sinon jusqu'à 30 s), et on dit la vraie raison d'un échec. */
  if (geo && origGet) {
    try {
      geo.getCurrentPosition = function (ok, err) {
        MyPos.get(p => ok({ coords: { latitude: p.lat, longitude: p.lng, accuracy: p.acc }, timestamp: Date.now() }),
          msg => { if (err) try { err({ code: /refusée/.test(msg) ? 1 : 2, message: msg }); } catch (er) {} setTimeout(() => { if (root.toast) try { root.toast(msg); } catch (er) {} }, 50); });
      };
    } catch (er) {}
  }
  if (typeof map !== 'undefined' && map && map.on) MyPos.init(map); // carte de l'appli (app.js chargé avant)
})(typeof window !== 'undefined' ? window : globalThis);
