'use strict';
// v0.64.0 (Henri, 08/12/2026) — import en une fois : projections et cartes des altitudes importées.
// GeoProj : passage latitude / longitude <-> coordonnées d'une carte (UTM, Lambert, Mercator). Terrain : lecture d'un fichier
// d'altitudes (.dem au format USGS, DTED) et altitude en un point. Aucun accès à l'écran ici : testé hors navigateur (node).
(function (root) {
  const RAD = Math.PI / 180, A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), E = Math.sqrt(E2);
  // ---------- Mercator transverse (série de Krüger, précise au millimètre dans un fuseau UTM) ----------
  const n = F / (2 - F), n2 = n * n, n3 = n2 * n, AK = A / (1 + n) * (1 + n2 / 4 + n2 * n2 / 64);
  const AL = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240];
  const BE = [n / 2 - 2 * n2 / 3 + 37 * n3 / 96, n2 / 48 + n3 / 15, 17 * n3 / 480];
  const DE = [2 * n - 2 * n2 / 3 - 2 * n3, 7 * n2 / 3 - 8 * n3 / 5, 56 * n3 / 15];
  const C2 = 2 * Math.sqrt(n) / (1 + n);
  function tm(lon0, k0, fe, fn, lat0) {
    const l0 = lon0 * RAD, y0 = lat0 ? tmRaw(lat0 * RAD, 0)[1] * k0 * AK : 0;
    function tmRaw(phi, dl) { const s = Math.sin(phi), t = Math.sinh(Math.atanh(s) - C2 * Math.atanh(C2 * s)), xi = Math.atan2(t, Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
      let x = eta, y = xi; for (let j = 1; j <= 3; j++) { x += AL[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += AL[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); } return [x, y]; }
    return {
      fwd(lat, lng) { const r = tmRaw(lat * RAD, lng * RAD - l0); return [fe + k0 * AK * r[0], fn + k0 * AK * r[1] - y0]; },
      inv(x, y) { const xi = (y - fn + y0) / (k0 * AK), eta = (x - fe) / (k0 * AK); let xp = xi, ep = eta;
        for (let j = 1; j <= 3; j++) { xp -= BE[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); ep -= BE[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
        const chi = Math.asin(Math.sin(xp) / Math.cosh(ep)); let phi = chi; for (let j = 1; j <= 3; j++) phi += DE[j - 1] * Math.sin(2 * j * chi);
        return [phi / RAD, (l0 + Math.atan2(Math.sinh(ep), Math.cos(xp))) / RAD]; } };
  }
  const utm = (zone, south) => Object.assign(tm((zone - 1) * 6 - 180 + 3, 0.9996, 500000, south ? 1e7 : 0), { name: `UTM ${zone} ${south ? 'S' : 'N'}` });
  // ---------- Lambert conique conforme à deux parallèles (Lambert-93 : la carte officielle française) ----------
  function lcc(lat1, lat2, lat0, lon0, fe, fn) {
    const m = p => Math.cos(p) / Math.sqrt(1 - E2 * Math.sin(p) ** 2), t = p => Math.tan(Math.PI / 4 - p / 2) / Math.pow((1 - E * Math.sin(p)) / (1 + E * Math.sin(p)), E / 2);
    const p1 = lat1 * RAD, p2 = lat2 * RAD, nn = Math.abs(lat1 - lat2) < 1e-9 ? Math.sin(p1) : (Math.log(m(p1)) - Math.log(m(p2))) / (Math.log(t(p1)) - Math.log(t(p2)));
    const FF = m(p1) / (nn * Math.pow(t(p1), nn)), r0 = A * FF * Math.pow(t(lat0 * RAD), nn), l0 = lon0 * RAD;
    return {
      fwd(lat, lng) { const r = A * FF * Math.pow(t(lat * RAD), nn), th = nn * (lng * RAD - l0); return [fe + r * Math.sin(th), fn + r0 - r * Math.cos(th)]; },
      inv(x, y) { const dx = x - fe, dy = r0 - (y - fn), r = Math.sign(nn) * Math.hypot(dx, dy), tt = Math.pow(r / (A * FF), 1 / nn), th = Math.atan2(dx, dy);
        let phi = Math.PI / 2 - 2 * Math.atan(tt); for (let k = 0; k < 8; k++) phi = Math.PI / 2 - 2 * Math.atan(tt * Math.pow((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi)), E / 2));
        return [phi / RAD, (th / nn + l0) / RAD]; } };
  }
  const RM = 6378137;
  const merc = { name: 'Mercator (Web)', fwd: (lat, lng) => [RM * lng * RAD, RM * Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2))], inv: (x, y) => [(2 * Math.atan(Math.exp(y / RM)) - Math.PI / 2) / RAD, x / RM / RAD] };
  const geo = { name: 'latitude / longitude', geo: true, fwd: (lat, lng) => [lng, lat], inv: (x, y) => [y, x] };
  function fromEpsg(c) { c = +c;
    if (c >= 32601 && c <= 32660) return utm(c - 32600, false); if (c >= 32701 && c <= 32760) return utm(c - 32700, true);
    if (c >= 25828 && c <= 25838) return utm(c - 25800, false); /* ETRS89 : même chose que WGS84 à moins d'un mètre */
    if (c === 2154) return Object.assign(lcc(44, 49, 46.5, 3, 700000, 6600000), { name: 'Lambert-93' });
    if (c === 3857 || c === 900913 || c === 3785) return merc;
    if (c === 4326 || c === 4258 || c === 4171 || c === 4979) return geo;
    return null; }
  /* Clés GeoTIFF : G = { clé → valeur } (les nombres réels déjà remplacés par leur valeur) */
  function fromGeoKeys(G) {
    const pcs = G[3072], model = G[1024];
    if (pcs && pcs !== 32767) { const p = fromEpsg(pcs); return p || { err: `système de coordonnées EPSG:${pcs} non géré` }; }
    if (model === 2 || (!pcs && G[2048])) return geo;
    const ct = G[3075], lon = G[3080] != null ? G[3080] : G[3084] != null ? G[3084] : G[3088], lat = G[3081] != null ? G[3081] : G[3085] != null ? G[3085] : G[3089];
    const fe = G[3082] != null ? G[3082] : G[3086] || 0, fn = G[3083] != null ? G[3083] : G[3087] || 0;
    if (ct === 1 && lon != null) return Object.assign(tm(lon, G[3092] || 1, fe, fn, lat || 0), { name: 'Mercator transverse' });
    if (ct === 8 && lon != null && G[3078] != null) return Object.assign(lcc(G[3078], G[3079] != null ? G[3079] : G[3078], lat || 0, lon, fe, fn), { name: 'Lambert conique conforme' });
    return { err: 'système de coordonnées non reconnu' }; }
  root.GeoProj = { tm, utm, lcc, merc, geo, fromEpsg, fromGeoKeys };

  // ---------- Cartes des altitudes ----------
  /* Une carte lue = { name, kind: 'utm' | 'geo', zone, south, x0, y0, dx, dy, nx, ny, data (Int16Array ou Float32Array, colonne par
     colonne d'ouest en est, chaque colonne du sud au nord), k (valeur × k = mètres), nodata, res (taille moyenne d'une maille, m),
     bounds { s, w, n, e }, zmin, zmax }. La projection (fonction) n'est pas gardée : elle est refaite à la lecture (projOf). */
  const NOD = -32768;
  const num = s => { const v = parseFloat(String(s).replace(/[dD]/, 'E')); return isFinite(v) ? v : NaN; };
  const ascii = (u8, a, b) => { let s = ''; for (let i = a; i < b; i++) s += String.fromCharCode(u8[i]); return s; };
  const readAll = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());
  function sniff(u8, name) { /* u8 = début du fichier (au moins 1 100 octets si possible) */
    if (u8.length >= 4 && ascii(u8, 0, 3) === 'UHL') return 'dted';
    if (u8.length >= 1024) { const lvl = +ascii(u8, 144, 150), pat = +ascii(u8, 150, 156), ref = +ascii(u8, 156, 162), sides = +ascii(u8, 540, 546), cols = +ascii(u8, 858, 864);
      if (lvl >= 1 && lvl <= 4 && (pat === 1 || pat === 2) && ref >= 0 && ref <= 2 && sides === 4 && cols > 0) return 'usgs'; }
    return null; }
  async function parseUsgs(file, onProg) {
    const h = await readAll(file, 0, 1030), rl = h[1024] === 10 ? 1025 : (h[1024] === 13 && h[1025] === 10) ? 1026 : 1024;
    const ref = +ascii(h, 156, 162), zone = +ascii(h, 162, 168), gu = +ascii(h, 528, 534), eu = +ascii(h, 534, 540);
    const dx = num(ascii(h, 816, 828)), dy = num(ascii(h, 828, 840)), dz = num(ascii(h, 840, 852)) || 1, cols = +ascii(h, 858, 864);
    const zmin = num(ascii(h, 738, 762)), zmax = num(ascii(h, 762, 786));
    if (!(cols > 0) || !(dx > 0) || !(dy > 0)) throw new Error('en-tête illisible');
    if (ref !== 1 && ref !== 0) throw new Error('système de coordonnées non géré (ni UTM ni latitude / longitude)');
    const gk = ref === 0 ? (gu === 3 ? 1 / 3600 : gu === 0 ? 180 / Math.PI : NaN) : (gu === 2 ? 1 : gu === 1 ? 0.3048 : NaN); if (!isFinite(gk)) throw new Error('unité de coordonnées non gérée');
    const k = dz * (eu === 1 ? 0.3048 : 1);
    /* 1er passage sur les en-têtes de profil : position et longueur de chaque colonne (elles peuvent différer d'une colonne à l'autre) */
    const P = []; let off = rl, y0 = Infinity, y1 = -Infinity, x0 = Infinity;
    const big = Math.abs(zmax / k) > 32000 || Math.abs(zmin / k) > 32000;
    const nRec = Math.floor(file.size / rl);
    /* lecture par paquets de 4 096 enregistrements (4 Mo) pour ne jamais charger le fichier entier */
    const CH = 4096; let buf = null, b0 = -1;
    const rec = async r => { const c = Math.floor(r / CH); if (c !== b0) { buf = await readAll(file, c * CH * rl, Math.min(file.size, (c + 1) * CH * rl)); b0 = c; if (onProg) onProg(Math.min(1, (c * CH) / nRec)); } return (r - c * CH) * rl; };
    const prof = []; let r = 1;
    for (let j = 0; j < cols && r < nRec; j++) { const o = await rec(r), m = +ascii(buf, o + 12, o + 18), px = num(ascii(buf, o + 24, o + 48)) * gk, py = num(ascii(buf, o + 48, o + 72)) * gk;
      if (!(m > 0) || !isFinite(px) || !isFinite(py)) throw new Error(`profil ${j + 1} illisible`);
      prof.push({ r, m, x: px, y: py }); x0 = Math.min(x0, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py + (m - 1) * dy * gk);
      r += 1 + Math.ceil(Math.max(0, m - 146) / 170); }
    if (!prof.length) throw new Error('aucun profil');
    const DX = dx * gk, DY = dy * gk, nx = prof.length, ny = Math.round((y1 - y0) / DY) + 1; if (nx * ny > 60e6) throw new Error('carte trop grande pour le téléphone (plus de 60 millions de points)');
    const data = big ? new Float32Array(nx * ny).fill(NOD) : new Int16Array(nx * ny).fill(NOD);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < nx; j++) { const p = prof[j], i0 = Math.round((p.y - y0) / DY), col = Math.round((p.x - x0) / DX); let got = 0, rr = p.r, first = true;
      while (got < p.m) { const o = await rec(rr), a = first ? 144 : 0, cnt = Math.min(p.m - got, first ? 146 : 170);
        for (let q = 0; q < cnt; q++) { let v = 0, neg = false, any = false, s = o + a + q * 6;
          for (let c = 0; c < 6; c++) { const ch = buf[s + c]; if (ch === 45) neg = true; else if (ch >= 48 && ch <= 57) { v = v * 10 + ch - 48; any = true; } }
          if (any) { if (neg) v = -v; if (v > -32760 || big) { data[col * ny + i0 + got + q] = v; if (v < lo) lo = v; if (v > hi) hi = v; } } }
        got += cnt; rr++; first = false; } }
    const d = { kind: ref === 1 ? 'utm' : 'geo', zone: Math.abs(zone), south: zone < 0, x0, y0, dx: DX, dy: DY, nx, ny, data, k, nodata: NOD, zmin: lo * k, zmax: hi * k };
    return finish(d); }
  function parseDted(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf); if (ascii(u8, 0, 3) !== 'UHL') throw new Error('pas un fichier DTED');
    const dms = (s, h) => { const d = +s.slice(0, 3), m = +s.slice(3, 5), sec = +s.slice(5, 7); return (d + m / 60 + sec / 3600) * (/[SW]/.test(h) ? -1 : 1); };
    const lng0 = dms(ascii(u8, 4, 11), ascii(u8, 11, 12)), lat0 = dms(ascii(u8, 12, 19), ascii(u8, 19, 20));
    const dLng = +ascii(u8, 20, 24) / 36000, dLat = +ascii(u8, 24, 28) / 36000, nx = +ascii(u8, 47, 51), ny = +ascii(u8, 51, 55);
    if (!(nx > 1) || !(ny > 1) || !(dLng > 0) || !(dLat > 0)) throw new Error('en-tête DTED illisible');
    const data = new Int16Array(nx * ny).fill(NOD), rl = 12 + 2 * ny; let o = 3428, lo = Infinity, hi = -Infinity; if (u8.length < o + nx * rl) throw new Error('fichier DTED incomplet');
    for (let j = 0; j < nx; j++, o += rl) { if (u8[o] !== 0xAA) throw new Error('fichier DTED abîmé (colonne ' + (j + 1) + ')');
      for (let i = 0; i < ny; i++) { const w = dv.getUint16(o + 8 + 2 * i, false); let v = w & 0x7fff; if (w & 0x8000) v = -v; if (v <= -32767) continue; data[j * ny + i] = v; if (v < lo) lo = v; if (v > hi) hi = v; } }
    return finish({ kind: 'geo', x0: lng0, y0: lat0, dx: dLng, dy: dLat, nx, ny, data, k: 1, nodata: NOD, zmin: lo, zmax: hi }); }
  const projOf = d => d._p || (Object.defineProperty(d, '_p', { value: d.kind === 'utm' ? utm(d.zone, d.south) : geo, enumerable: false }), d._p);
  function finish(d) { const p = projOf(d), X1 = d.x0 + (d.nx - 1) * d.dx, Y1 = d.y0 + (d.ny - 1) * d.dy, C = [[d.x0, d.y0], [X1, d.y0], [d.x0, Y1], [X1, Y1], [(d.x0 + X1) / 2, d.y0], [(d.x0 + X1) / 2, Y1]].map(c => p.inv(c[0], c[1]));
    d.bounds = { s: Math.min(...C.map(c => c[0])), n: Math.max(...C.map(c => c[0])), w: Math.min(...C.map(c => c[1])), e: Math.max(...C.map(c => c[1])) };
    const mid = (d.bounds.s + d.bounds.n) / 2; d.res = d.kind === 'geo' ? Math.sqrt(d.dx * 111320 * Math.cos(mid * RAD) * d.dy * 110950) : Math.sqrt(d.dx * d.dy);
    return d; }
  /* Altitude (m) au point, ou null si la carte ne le couvre pas (ou trou dans la carte) : interpolation entre les 4 mailles voisines */
  function at(d, lat, lng) { const B = d.bounds; if (lat < B.s || lat > B.n || lng < B.w || lng > B.e) return null;
    const q = projOf(d).fwd(lat, lng), fx = (q[0] - d.x0) / d.dx, fy = (q[1] - d.y0) / d.dy; if (fx < 0 || fy < 0 || fx > d.nx - 1 || fy > d.ny - 1) return null;
    const j = Math.min(d.nx - 2, Math.floor(fx)), i = Math.min(d.ny - 2, Math.floor(fy)), a = fx - j, b = fy - i, D = d.data, ny = d.ny;
    const v00 = D[j * ny + i], v10 = D[(j + 1) * ny + i], v01 = D[j * ny + i + 1], v11 = D[(j + 1) * ny + i + 1];
    if (v00 === NOD || v10 === NOD || v01 === NOD || v11 === NOD) { /* bord ou trou : la maille la plus proche si elle existe */
      const v = D[Math.round(fx) * ny + Math.round(fy)]; return v === NOD || v === undefined ? null : v * d.k; }
    return (v00 * (1 - a) * (1 - b) + v10 * a * (1 - b) + v01 * (1 - a) * b + v11 * a * b) * d.k; }
  /* Plusieurs cartes : la plus précise qui couvre le point l'emporte (liste triée une fois par précision) */
  function sortByRes(list) { return list.slice().sort((a, b) => a.res - b.res); }
  function elev(list, lat, lng) { for (let k = 0; k < list.length; k++) { const v = at(list[k], lat, lng); if (v != null) return v; } return null; }
  root.Terrain = { sniff, parseUsgs, parseDted, at, elev, sortByRes, projOf, NOD };
})(typeof window !== 'undefined' ? window : globalThis);
