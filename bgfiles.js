'use strict';
/* bgfiles.js — fonds de carte importés (GeoTIFF, MBTiles, .zip qui en contient) pour Setup PSV, prepo-PA et vecteur-largage.
   Fichier IDENTIQUE dans ces 3 applis (trace-isv a les siens : zfiles.js, zfiles-ui.js). Fournisseur « BGF » de fonds.js.
   Demande d'Henri (09/12/2026) : dans toutes les applis, pouvoir importer soi-même un fond de carte, comme dans trace-isv.
   - la zone garde la liste de ses fonds (current.files : { id, type 'bg', fmt, name, size, bounds, res, zMin, zMax, n, state }) ;
   - les images (tuiles 256 px) sont dans IndexedDB (base « <appli>-files »), jamais dans la zone ;
   - un GeoTIFF est découpé sur le téléphone (écran noir gardé allumé) ; un MBTiles est rangé tel quel ;
   - plusieurs fonds se superposent : là où ils se recouvrent, le plus précis est dessus (« Automatique » de fonds.js).
   Chargé AVANT app.js (après terrain.js et tiles.js) : rien ici ne touche à l'appli au chargement. */
(function (root) {
  const q = id => document.getElementById(id);
  // ---------- IndexedDB ----------
  const DB = (() => { let p = null;
    const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open(APP_ID + '-files', 1); r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('tiles'); }; r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); }; }));
    const tx = (st, m, f) => open().then(db => new Promise((res, rej) => { const t = db.transaction(st, m), r = f(t.objectStore(st)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('stockage plein ?')); }));
    const range = pre => IDBKeyRange.bound(pre, pre + '￿');
    return { get: (st, k) => tx(st, 'readonly', s => s.get(k)), set: (st, k, v) => tx(st, 'readwrite', s => s.put(v, k)), del: (st, k) => tx(st, 'readwrite', s => s.delete(k)),
      putMany: (st, Lst) => tx(st, 'readwrite', s => { Lst.forEach(e => s.put(e[1], e[0])); }), delPrefix: (st, pre) => tx(st, 'readwrite', s => s.delete(range(pre))), count: (st, pre) => tx(st, 'readonly', s => s.count(range(pre))),
      close: async () => { if (p) { try { (await p).close(); } catch (e) {} p = null; } } }; })();
  const tileKey = (id, z, x, y) => `${id}/${z}/${x}/${y}`;
  function sinkFor(id) { let pend = []; const mem = new Map();
    const flush = async () => { if (!pend.length) return; const Lst = pend; pend = []; await DB.putMany('tiles', Lst); Lst.forEach(e => mem.delete(e[0])); };
    return { put: async (z, x, y, buf) => { const k = tileKey(id, z, x, y); pend.push([k, buf]); mem.set(k, buf); if (pend.length >= 40) await flush(); }, get: async (z, x, y) => { const k = tileKey(id, z, x, y); return mem.get(k) || (await DB.get('tiles', k)) || null; }, flush }; }
  const files = () => (Array.isArray(current.files) ? current.files : (current.files = []));
  const bgFiles = () => files().filter(f => f.type === 'bg' && f.zMax != null && (f.state === 'ok' || f.state === 'part')).sort((a, b) => b.res - a.res); /* le plus précis dessiné dessus */

  // ---------- couches de la carte ----------
  let IdbLayer = null;
  const layerClass = () => IdbLayer || (IdbLayer = L.GridLayer.extend({ createTile(c, done) { const img = document.createElement('img'); img.alt = ''; img.setAttribute('role', 'presentation');
    DB.get('tiles', tileKey(this.options.fid, c.z, c.x, c.y)).then(buf => { if (!buf) return done(null, img); const url = URL.createObjectURL(new Blob([buf], { type: new Uint8Array(buf, 0, 1)[0] === 0x89 ? 'image/png' : 'image/jpeg' }));
      img.onload = () => { URL.revokeObjectURL(url); done(null, img); }; img.onerror = () => { URL.revokeObjectURL(url); done(null, img); }; img.src = url; }).catch(() => done(null, img)); return img; } }));
  const LAY = new Map();
  const layerSig = () => (current.id || 'tmp') + '|' + bgFiles().map(f => f.id + ':' + f.zMin + '-' + f.zMax + ':' + f.state).join(',');
  function makeLayers(id, pane) { const C = layerClass();
    return bgFiles().filter(f => !id || f.id === id).map((f, k) => { const b = f.bounds, l = new C({ fid: f.id, minNativeZoom: f.zMin, maxNativeZoom: f.zMax, minZoom: Math.max(0, f.zMin - 5), maxZoom: 22, bounds: L.latLngBounds([b.s, b.w], [b.n, b.e]), zIndex: 5 + k, keepBuffer: 1, pane });
      l.addTo(map); if (!LAY.has(f.id)) LAY.set(f.id, new Set()); LAY.get(f.id).add(l); return l; }); }
  function forgetLayers(arr) { LAY.forEach((set, id) => { arr.forEach(l => set.delete(l)); if (!set.size) LAY.delete(id); }); }
  const refresh = id => { const set = LAY.get(id); if (set) set.forEach(l => l.redraw()); };
  /* PDF : images du fond dans le repère « pixels monde au zoom Z0 » du canevas g ; only = un seul fichier */
  async function drawPdf(g, Z0, z, X0, X1, Y0, Y1, only) {
    for (const f of bgFiles()) { if (f.state !== 'ok' || (only && f.id !== only)) continue; const zl = Math.max(f.zMin, Math.min(f.zMax, z)), fl = 2 ** (Z0 - zl), sz = 256 * fl, B = f.bounds;
      const bx0 = Math.floor(Tiler.lngX(B.w, zl)), bx1 = Math.floor(Tiler.lngX(B.e, zl)), by0 = Math.floor(Tiler.latY(B.n, zl)), by1 = Math.floor(Tiler.latY(B.s, zl));
      const tx0 = Math.max(bx0, Math.floor(X0 / sz)), tx1 = Math.min(bx1, Math.floor(X1 / sz)), ty0 = Math.max(by0, Math.floor(Y0 / sz)), ty1 = Math.min(by1, Math.floor(Y1 / sz)); if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 4000) continue;
      for (let x = tx0; x <= tx1; x++) for (let y = ty0; y <= ty1; y++) { const buf = await DB.get('tiles', tileKey(f.id, zl, x, y)).catch(() => null); if (!buf) continue;
        try { const bm = await createImageBitmap(new Blob([buf])); g.drawImage(bm, x * sz, y * sz, sz + 0.5 * fl, sz + 0.5 * fl); if (bm.close) bm.close(); } catch (e) {} } } }
  async function dropData(f) { try { await DB.delPrefix('tiles', f.id + '/'); await DB.del('data', 'prog:' + f.id); } catch (e) {} }
  const usedElse = (id, z) => { try { return (typeof zones !== 'undefined' ? zones : []).some(o => o.id !== z.id && Array.isArray(o.files) && o.files.some(f => f.id === id)); } catch (e) { return false; } };
  /* 27/12/2026 : fonds retirés ou importés, revus à l'ouverture suivante de l'appli (↶ ne peut plus les rappeler) : images effacées si aucune zone ne s'en sert */
  const BIN = () => APP_ID + '.filesBin', binGet = () => { try { const v = JSON.parse(localStorage.getItem(BIN())); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  function binAdd(id) { try { localStorage.setItem(BIN(), JSON.stringify(binGet().filter(x => x !== id).concat(id))); } catch (e) {} }
  async function binPurge() { const L0 = binGet(); if (!L0.length) return; try { const used = new Set(); zones.concat([current]).forEach(z => (z.files || []).forEach(f => used.add(f.id)));
      for (const id of L0) if (!used.has(id)) await dropData({ id }); localStorage.setItem(BIN(), JSON.stringify(binGet().filter(x => !L0.includes(x)))); } catch (e) { console.error(e); } }
  document.addEventListener('DOMContentLoaded', binPurge);
  async function dropZone(z) { for (const f of (z && Array.isArray(z.files) ? z.files : [])) if (!usedElse(f.id, z)) await dropData(f); }
  async function clearAll() { await DB.close(); try { indexedDB.deleteDatabase(APP_ID + '-files'); } catch (e) {} }

  // ---------- import ----------
  const fmt1 = v => (Math.round(v * 10) / 10).toLocaleString('fr-FR'), fInt = v => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); /* U+00A0 : l'espace fine de toLocaleString ne fait que 3 px sur iPhone */
  const km = v => (v >= 20 ? String(Math.round(v)) : fmt1(v)), ext = B => { const mid = (B.s + B.n) / 2; return `${km((B.e - B.w) * 111.32 * Math.cos(mid * Math.PI / 180))} × ${km((B.n - B.s) * 110.95)} km`; };
  const mo = n => (n >= 1073741824 ? fmt1(n / 1073741824) + ' Go' : n >= 1048576 ? Math.round(n / 1048576) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' ko');
  const resTxt = r => (r >= 100 ? Math.round(r) : fmt1(r)) + ' m';
  const uid = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const tick = () => new Promise(r => setTimeout(r, 0));
  const TILEQ = 85, TILEMAX = 60000; /* mêmes valeurs que trace-isv (Param) : qualité JPEG des images, nombre maximal d'images d'un GeoTIFF */
  let busy = false, stopFlag = false;
  const black = document.createElement('div'); black.id = 'bgfBlack'; black.className = 'hidden';
  black.innerHTML = '<div class="zb"><b id="bfT"></b><div id="bfBar"><i></i></div><small id="bfS"></small><button id="bfStop" class="hidden">Interrompre</button></div>'; document.body.append(black);
  { const st = document.createElement('style'); st.textContent = '#bgfBlack{position:fixed;inset:0;z-index:6000;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center}#bgfBlack.hidden{display:none}#bgfBlack.black{background:#000;color:#6a6a6a}#bgfBlack .zb{display:flex;flex-direction:column;gap:12px;align-items:center;max-width:340px;width:100%}#bgfBlack b{font-size:15px}#bgfBlack small{font-size:12px;line-height:1.4;word-break:break-word}#bfBar{width:100%;height:4px;border-radius:3px;background:#1c1c1c;overflow:hidden}#bfBar i{display:block;height:100%;width:0;background:#4a4a4a}#bfStop{margin-top:26px;background:transparent;border:1px solid #333;color:#555;padding:9px 20px;border-radius:10px;font-size:13px}#bfStop.hidden{display:none}.bgflist{list-style:none;margin:6px 0;padding:0;display:flex;flex-direction:column;gap:6px}.bgflist li{display:flex;align-items:center;gap:8px;font-size:13px}.bgflist li span{flex:1;min-width:0}.bgflist li small{display:block;color:#999;font-size:11px}.bgflist li button{min-width:40px;height:36px}'; document.head.append(st); }
  let lock = null, wantLock = false;
  async function keepAwake(on) { wantLock = on; try { if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else if (!on && lock) { const l = lock; lock = null; await l.release(); } } catch (e) { lock = null; } }
  document.addEventListener('visibilitychange', () => { if (wantLock && !document.hidden && !lock) keepAwake(true); });
  function show(title, sub, canStop) { black.className = 'black'; q('bfT').textContent = title; q('bfS').textContent = sub || ''; q('bfBar').firstChild.style.width = '0%'; q('bfStop').classList.toggle('hidden', !canStop); }
  const prog = (f, sub) => { q('bfBar').firstChild.style.width = `${Math.max(0, Math.min(100, f * 100)).toFixed(1)}%`; if (sub != null) q('bfS').textContent = sub; };
  const hide = () => { black.className = 'hidden'; };
  const head = async f => new Uint8Array(await f.slice(0, 16).arrayBuffer()), str = (u, a, b) => { let s = ''; for (let i = a; i < Math.min(b, u.length); i++) s += String.fromCharCode(u[i]); return s; };
  async function kindOf(f) { const u = await head(f); if (u.length < 4) return 'vide';
    if (u[0] === 0x50 && u[1] === 0x4b && (u[2] === 3 || u[2] === 5)) return 'zip';
    if ((u[0] === 0x49 && u[1] === 0x49 && (u[2] === 42 || u[2] === 43) && u[3] === 0) || (u[0] === 0x4d && u[1] === 0x4d && u[2] === 0 && (u[3] === 42 || u[3] === 43))) return 'geotiff';
    if (str(u, 0, 15) === 'SQLite format 3') return 'mbtiles';
    if ((u[0] === 0xff && u[1] === 0xd8) || (u[0] === 0x89 && u[1] === 0x50)) return 'photo';
    return 'inconnu'; }
  async function unzip(f, out, rep) { const n = Math.min(f.size, 66000), tail = new Uint8Array(await f.slice(f.size - n).arrayBuffer()), dv = new DataView(tail.buffer); let eo = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; } if (eo < 0) throw new Error('zip illisible');
    const cnt = dv.getUint16(eo + 10, true), csz = dv.getUint32(eo + 12, true), cof = dv.getUint32(eo + 16, true); if (cof === 0xffffffff || cnt === 0xffff) throw new Error('zip de plus de 4 Go : décompresse-le d\'abord');
    const cd = new Uint8Array(await f.slice(cof, cof + csz).arrayBuffer()), cv = new DataView(cd.buffer); let p = 0;
    for (let k = 0; k < cnt && p + 46 <= cd.length; k++) { if (cv.getUint32(p, true) !== 0x02014b50) break;
      const method = cv.getUint16(p + 10, true), cs = cv.getUint32(p + 20, true), us = cv.getUint32(p + 24, true), nl = cv.getUint16(p + 28, true), xl = cv.getUint16(p + 30, true), cl = cv.getUint16(p + 32, true), lo = cv.getUint32(p + 42, true);
      const name = new TextDecoder('utf-8').decode(cd.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      const base = name.split('/').pop(); if (!base || name.endsWith('/') || /^__MACOSX\//.test(name) || base.startsWith('._') || base === '.DS_Store') continue;
      if (!/\.(tif|tiff|mbtiles)$/i.test(base)) continue;
      if (cs === 0xffffffff || us === 0xffffffff || us > 200e6) { rep.push({ name: base, ok: false, txt: `${mo(us)} dans un zip : le téléphone n'a pas la mémoire pour le décompresser. Décompresse le zip dans l'app Fichiers, puis charge « ${base} » directement.` }); continue; }
      if (method !== 0 && method !== 8) { rep.push({ name: base, ok: false, txt: 'compression du zip non lue' }); continue; }
      const lh = new DataView(await f.slice(lo, lo + 30).arrayBuffer()), ds = lo + 30 + lh.getUint16(26, true) + lh.getUint16(28, true), raw = f.slice(ds, ds + cs);
      try { const blob = method === 0 ? raw : await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); out.push(new File([blob], base)); }
      catch (e) { rep.push({ name: base, ok: false, txt: 'décompression impossible' }); } } }
  const descr = m => `${ext(m.bounds)} · pixel ${resTxt(m.res)}${m.n ? ` · ${fInt(m.n)} images` : ''}${m.zMin != null ? ` · zooms ${m.zMin} à ${m.zMax}` : ''}${m.cut ? ' · détail réduit (trop d\'images)' : ''}`;
  async function impMbt(f, rep) { let m = null; try { show('Rangement du fond de carte…', f.name, false); await tick(); const M = await MBT.open(f);
      m = { id: uid(), type: 'bg', fmt: 'mbtiles', name: f.name, size: f.size, added: Date.now(), state: 'part' }; const sink = sinkFor(m.id), R = {}; let n = 0, first = null;
      await M.each(async (z, x, y, d) => { if (first == null) first = d[0]; await sink.put(z, x, y, d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); const r = R[z] || (R[z] = { x0: x, x1: x, y0: y, y1: y }); r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y); if (++n % 200 === 0) { prog(Math.min(0.99, n * 22000 / f.size), `${f.name} · ${fInt(n)} images`); await tick(); } });
      await sink.flush(); const zs = Object.keys(R).map(Number).sort((a, b) => a - b); if (!n || !zs.length) throw new Error('aucune image dans ce fichier');
      if (first === 0x1f || first === 0x78 || first === 0x1a) throw new Error('tuiles vectorielles : seules les images (JPEG, PNG) sont lues');
      const zx = zs[zs.length - 1], r = R[zx]; m.zMin = zs[0]; m.zMax = zx; m.n = n; m.bounds = { w: Tiler.tileLng(r.x0, zx), e: Tiler.tileLng(r.x1 + 1, zx), n: Tiler.tileLat(r.y0, zx), s: Tiler.tileLat(r.y1 + 1, zx) }; m.res = Math.round(156543.03392 * Math.cos((m.bounds.s + m.bounds.n) / 2 * Math.PI / 180) / 2 ** zx * 100) / 100; m.state = 'ok';
      binAdd(m.id); files().push(m); rep.push({ name: f.name, ok: true, m }); }
    catch (e) { console.error(e); if (m) await dropData(m); rep.push({ name: f.name, ok: false, txt: 'MBTiles : ' + (e.message || 'fichier illisible') }); } }
  const codec = (() => { let cv = null, cx = null; const get = () => { if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = 256; cx = cv.getContext('2d', { willReadFrequently: true }); } return cx; };
    return { async encode(px, full) { const c = get(); c.putImageData(new ImageData(px, 256, 256), 0, 0); const b = await new Promise(r => cv.toBlob(r, full ? 'image/jpeg' : 'image/png', TILEQ / 100)); return b.arrayBuffer(); },
      async decode(buf) { const c = get(), bmp = await createImageBitmap(new Blob([buf])); c.clearRect(0, 0, 256, 256); c.drawImage(bmp, 0, 0); if (bmp.close) bmp.close(); return c.getImageData(0, 0, 256, 256).data; } }; })();
  async function impTiff(f, rep) { let I, pl;
    try { show('Lecture du fond de carte…', f.name, false); await tick(); I = await GTiff.open(f); pl = Tiler.plan(I, TILEMAX); }
    catch (e) { console.error(e); rep.push({ name: f.name, ok: false, txt: 'GeoTIFF : ' + (e.message || 'fichier illisible') }); return; }
    const tr = 156543.03392 * Math.cos((I.bounds.s + I.bounds.n) / 2 * Math.PI / 180) / 2 ** pl.zMax;
    const m = { id: uid(), type: 'bg', fmt: 'geotiff', name: f.name, size: f.size, added: Date.now(), bounds: I.bounds, res: Math.round(Math.max(I.res, tr * 0.8) * 100) / 100, zMin: pl.zMin, zMax: pl.zMax, cut: pl.zMax < pl.zFull ? 1 : 0, state: 'part' };
    stopFlag = false; show('Découpage du fond de carte…', `${f.name} · ${fInt(pl.total)} images à fabriquer`, true); await tick(); const t0 = Date.now();
    try { const r = await Tiler.run(f, I, sinkFor(m.id), codec, { plan: pl, stop: () => stopFlag,
        onProg: (d, t) => { const e = (Date.now() - t0) / 1000, left = d > 50 ? e * (t - d) / Math.max(1, d) : null; prog(d / t, `${f.name} · ${Math.round(100 * d / t)} %${left != null && left > 20 ? ` · encore ${left > 90 ? Math.round(left / 60) + ' min' : Math.round(left) + ' s'}` : ''} · garde l'appli ouverte`); } });
      if (r.stopped) { await dropData(m); rep.push({ name: f.name, ok: false, txt: 'découpage interrompu : rien n\'est gardé, recharge le fichier pour recommencer' }); return; }
      m.state = 'ok'; try { m.n = await DB.count('tiles', m.id + '/'); } catch (e) { m.n = r.made; } binAdd(m.id); files().push(m); rep.push({ name: f.name, ok: true, m }); }
    catch (e) { console.error(e); await dropData(m); rep.push({ name: f.name, ok: false, txt: 'découpage arrêté : ' + (e && e.message || 'erreur') + (/quota|plein|space/i.test(String(e && e.message)) ? ' (plus de place sur le téléphone ?)' : '') }); } }
  async function importFiles(list) { if (busy) return; busy = true; stopFlag = false; const rep = [];
    /* tous les fichiers lus tout de suite, en même temps (sur iPhone, des fichiers choisis ensemble peuvent être retirés ensuite) */
    const copies = await Promise.all(list.map(async f => { try { return f.size <= 100 * 1048576 ? new File([await f.arrayBuffer()], f.name) : f; } catch (e) { return f; } }));
    await keepAwake(true);
    try { const todo = [];
      for (const f of copies) { const k = await kindOf(f).catch(() => 'inconnu');
        if (k === 'zip') { try { await unzip(f, todo, rep); } catch (e) { rep.push({ name: f.name, ok: false, txt: e.message || 'zip illisible' }); } }
        else todo.push(f); }
      for (const f of todo) { const k = await kindOf(f).catch(() => 'inconnu');
        if (k === 'geotiff') await impTiff(f, rep); else if (k === 'mbtiles') await impMbt(f, rep);
        else rep.push({ name: f.name, ok: false, txt: k === 'vide' ? 'fichier vide' : k === 'photo' ? 'simple image, sans géoréférencement : utilise « Importer une photo et la géoréférencer »' : 'ce n\'est pas un fond de carte (GeoTIFF ou MBTiles)' }); } }
    finally { await keepAwake(false); hide(); busy = false; }
    persist(); try { applyBg(true); } catch (e) {} render(); try { redraw(); } catch (e) {}
    const ok = rep.filter(r => r.ok); if (ok.length) { const B = ok.map(r => r.m.bounds); try { map.fitBounds(L.latLngBounds([[Math.min(...B.map(b => b.s)), Math.min(...B.map(b => b.w))], [Math.max(...B.map(b => b.n)), Math.max(...B.map(b => b.e))]]), { padding: [30, 30] }); } catch (e) {} }
    await ask(rep.map(r => `${r.ok ? '✓' : '✗'} ${r.name} : ${r.ok ? descr(r.m) : r.txt}`).join('\n') || 'Aucun fichier'); }
  async function removeFile(id) { const f = files().find(x => x.id === id); if (!f) return; if (!(await ask(`Retirer le fond « ${f.name} » de cette zone ?`))) return;
    current.files = files().filter(x => x.id !== id); binAdd(id); /* images gardées jusqu'à la prochaine ouverture : ↶ peut le rappeler */ persist(); try { applyBg(true); } catch (e) {} render(); try { redraw(); } catch (e) {} }
  function render() { const ul = q('bgfList'); if (!ul) return; ul.innerHTML = '';
    files().filter(f => f.type === 'bg').forEach(f => { const li = document.createElement('li'), sp = document.createElement('span'); sp.textContent = f.name; const sm = document.createElement('small'); sm.textContent = f.bounds ? descr(f) : ''; sp.append(sm);
      const del = document.createElement('button'); del.textContent = '🗑'; del.title = 'Retirer'; del.setAttribute('aria-label', 'Retirer ' + f.name); del.addEventListener('click', () => removeFile(f.id)); li.append(sp, del); ul.append(li); }); }
  function wire() { const bt = q('bgfImport'), inp = q('bgfFile'); if (!bt || !inp) return;
    bt.addEventListener('click', async () => { if (busy) return toast('Un import est déjà en cours'); if (!current.id && typeof askZoneName === 'function' && !(await askZoneName())) return; inp.value = ''; inp.click(); });
    inp.addEventListener('change', e => { const L0 = [...(e.target.files || [])]; if (L0.length) importFiles(L0); });
    q('bfStop').addEventListener('click', () => { stopFlag = true; q('bfS').textContent = 'Arrêt à la fin de la ligne en cours…'; }); }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', wire) : wire();
  root.BGF = { netOk: () => true, bgFiles, makeLayers, forgetLayers, layerSig, drawPdf, dropZone, clearAll, render, refresh, files, DB };
})(window);
