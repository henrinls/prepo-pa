'use strict';
// v0.64.0 (Henri, 08/12/2026) — import en une fois : fonds de carte importés.
// GTiff : lecture d'un GeoTIFF sans jamais le charger en entier (par lignes) ; Tiler : découpage en tuiles Web (256 px, Mercator) ;
// MBT : lecture d'un fichier MBTiles (base SQLite lue page par page, sans bibliothèque). Aucun accès à l'écran ici (testé avec node) :
// l'encodage des images (JPEG / PNG) et le rangement des tuiles sont fournis par l'appelant (codec, sink).
(function (root) {
  const RAD = Math.PI / 180;
  const rd = async (file, a, b) => new Uint8Array(await file.slice(a, b).arrayBuffer());

  // ====================================================================================================================
  // GeoTIFF
  // ====================================================================================================================
  const TSIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8 };
  async function open(file) {
    const h = await rd(file, 0, 16), le = h[0] === 0x49 && h[1] === 0x49; if (!le && !(h[0] === 0x4d && h[1] === 0x4d)) throw new Error('pas un fichier TIFF');
    const dv0 = new DataView(h.buffer), magic = dv0.getUint16(2, le), big = magic === 43; if (magic !== 42 && !big) throw new Error('pas un fichier TIFF');
    const u64 = (dv, o) => { const a = dv.getUint32(o, le), b = dv.getUint32(o + 4, le); return le ? b * 4294967296 + a : a * 4294967296 + b; };
    const ifd = big ? u64(dv0, 8) : dv0.getUint32(4, le), esz = big ? 20 : 12;
    const hd = await rd(file, ifd, ifd + (big ? 8 : 2)), n = big ? u64(new DataView(hd.buffer), 0) : new DataView(hd.buffer).getUint16(0, le); if (!(n > 0 && n < 4096)) throw new Error('TIFF illisible');
    const E = await rd(file, ifd + (big ? 8 : 2), ifd + (big ? 8 : 2) + n * esz), ed = new DataView(E.buffer), T = {};
    for (let k = 0; k < n; k++) { const o = k * esz, tag = ed.getUint16(o, le), typ = ed.getUint16(o + 2, le), cnt = big ? u64(ed, o + 4) : ed.getUint32(o + 4, le), sz = (TSIZE[typ] || 1) * cnt, vo = o + (big ? 12 : 8);
      T[tag] = { typ, cnt, inl: sz <= (big ? 8 : 4) ? E.slice(vo, vo + sz) : null, off: sz <= (big ? 8 : 4) ? 0 : (big ? u64(ed, vo) : ed.getUint32(vo, le)), sz }; }
    const val = async tag => { const t = T[tag]; if (!t) return null; const b = t.inl || await rd(file, t.off, t.off + t.sz), d = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Array(t.cnt);
      if (t.typ === 2) { let s = ''; for (let i = 0; i < b.length && b[i]; i++) s += String.fromCharCode(b[i]); return s; }
      for (let i = 0; i < t.cnt; i++) out[i] = t.typ === 3 ? d.getUint16(i * 2, le) : t.typ === 4 ? d.getUint32(i * 4, le) : t.typ === 12 ? d.getFloat64(i * 8, le) : t.typ === 11 ? d.getFloat32(i * 4, le) : t.typ === 16 ? u64(d, i * 8) : t.typ === 5 ? d.getUint32(i * 8, le) / (d.getUint32(i * 8 + 4, le) || 1) : t.typ === 8 ? d.getInt16(i * 2, le) : t.typ === 9 ? d.getInt32(i * 4, le) : b[i];
      return out; };
    const one = async (tag, def) => { const v = await val(tag); return v && v.length ? v[0] : def; };
    const I = { w: await one(256, 0), h: await one(257, 0), spp: await one(277, 1), comp: await one(259, 1), photo: await one(262, 1), rps: await one(278, 0), planar: await one(284, 1), pred: await one(317, 1), size: file.size, name: file.name || '' };
    const bps = (await val(258)) || [1]; if (!(I.w > 0 && I.h > 0)) throw new Error('TIFF illisible'); if (bps.some(b => b !== 8)) throw new Error(`image en ${bps[0]} bits par couleur : seules les images en 8 bits sont lues`);
    if (I.planar !== 1 && I.spp > 1) throw new Error('couleurs rangées par plans séparés : non géré');
    if (![1, 5, 8, 32946, 32773].includes(I.comp)) throw new Error(I.comp === 7 || I.comp === 6 ? 'compression JPEG dans le TIFF : non lue (exporter en LZW, PackBits ou sans compression)' : `compression TIFF n° ${I.comp} non lue`);
    if (![0, 1, 2, 3].includes(I.photo)) throw new Error(`type de couleurs n° ${I.photo} non géré`);
    if (I.photo === 3) { const cm = await val(320); if (!cm || cm.length < 768) throw new Error('palette de couleurs absente'); const nC = cm.length / 3; I.pal = new Uint8Array(nC * 3); for (let i = 0; i < nC; i++) { I.pal[i * 3] = cm[i] >> 8; I.pal[i * 3 + 1] = cm[nC + i] >> 8; I.pal[i * 3 + 2] = cm[2 * nC + i] >> 8; } }
    if (T[322]) { I.tw = await one(322, 0); I.th = await one(323, 0); I.off = await val(324); I.cnt = await val(325); I.tiled = true; }
    else { I.off = await val(273); I.cnt = await val(279); if (!I.rps || I.rps > I.h) I.rps = I.h; }
    if (!I.off || !I.cnt || I.off.length !== I.cnt.length) throw new Error('TIFF illisible (bandes)');
    const nd = await val(42113); if (nd != null && isFinite(parseFloat(nd))) I.nodata = parseFloat(nd);
    /* géoréférencement */
    const sc = await val(33550), tp = await val(33922), mt = await val(34264), gk = await val(34735), gd = (await val(34736)) || [], G = {};
    if (gk) for (let k = 1; k <= gk[3]; k++) { const id = gk[k * 4], loc = gk[k * 4 + 1], v = gk[k * 4 + 3]; G[id] = loc === 0 ? v : loc === 34736 ? gd[v] : undefined; }
    if (sc && tp && tp.length >= 6) I.geo = { sx: sc[0], sy: sc[1], x0: tp[3] - tp[0] * sc[0], y0: tp[4] + tp[1] * sc[1] };
    else if (mt && mt.length >= 12 && Math.abs(mt[1]) < 1e-9 && Math.abs(mt[4]) < 1e-9) I.geo = { sx: mt[0], sy: -mt[5], x0: mt[3], y0: mt[7] };
    if (!I.geo || !(I.geo.sx > 0) || !(I.geo.sy > 0)) throw new Error('image TIFF sans géoréférencement (ce n\'est pas un GeoTIFF)');
    if (G[1025] === 2) { I.geo.x0 -= I.geo.sx / 2; I.geo.y0 += I.geo.sy / 2; } /* coordonnées données au centre des pixels */
    I.gkeys = G; const P = root.GeoProj.fromGeoKeys(G); if (!P || P.err) throw new Error(P ? P.err : 'système de coordonnées non reconnu'); I.projName = P.name;
    const g = I.geo, C = []; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) C.push(P.inv(g.x0 + g.sx * I.w * a / 4, g.y0 - g.sy * I.h * b / 4));
    I.bounds = { s: Math.min(...C.map(c => c[0])), n: Math.max(...C.map(c => c[0])), w: Math.min(...C.map(c => c[1])), e: Math.max(...C.map(c => c[1])) };
    const mid = (I.bounds.s + I.bounds.n) / 2; I.res = P.geo ? Math.sqrt(g.sx * 111320 * Math.cos(mid * RAD) * g.sy * 110950) : Math.sqrt(g.sx * g.sy);
    return I; }
  const projOfTiff = I => root.GeoProj.fromGeoKeys(I.gkeys);
  function packbits(src, out, o, n) { let i = 0; const end = o + n; while (i < src.length && o < end) { let c = src[i++]; if (c < 128) { c++; for (let k = 0; k < c && o < end; k++) out[o++] = src[i++]; } else if (c > 128) { c = 257 - c; const v = src[i++]; for (let k = 0; k < c && o < end; k++) out[o++] = v; } } return o; }
  function lzw(src, out, o, n) { /* LZW du TIFF : codes de 9 à 12 bits, bit de poids fort d'abord */
    const end = o + n, pre = new Int32Array(4096), suf = new Uint8Array(4096), len = new Uint16Array(4096), stack = new Uint8Array(4096); let bits = 9, next = 258, old = -1, acc = 0, nb = 0, i = 0;
    for (let k = 0; k < 256; k++) { suf[k] = k; len[k] = 1; pre[k] = -1; }
    while (o < end) { while (nb < bits) { if (i >= src.length) return o; acc = ((acc << 8) | src[i++]) >>> 0; nb += 8; if (nb > 24) break; }
      if (nb < bits) return o; const code = (acc >>> (nb - bits)) & ((1 << bits) - 1); nb -= bits; acc &= (1 << nb) - 1;
      if (code === 257) break; if (code === 256) { bits = 9; next = 258; old = -1; continue; }
      let c = code, first; if (old < 0) { out[o++] = suf[code]; old = code; continue; }
      if (code < next) { let L = len[code], p = o + L - 1; if (o + L > end) { /* dernière suite coupée */ let t = code, s = 0; while (t >= 0) { stack[s++] = suf[t]; t = pre[t]; } while (s > 0 && o < end) out[o++] = stack[--s]; break; } while (c >= 0) { out[p--] = suf[c]; c = pre[c]; } first = out[o]; o += L; }
      else { let L = len[old], p = o + L - 1, t = old; if (o + L + 1 > end) { let s = 0; while (t >= 0) { stack[s++] = suf[t]; t = pre[t]; } const f = stack[s - 1]; while (s > 0 && o < end) out[o++] = stack[--s]; if (o < end) out[o++] = f; break; } while (t >= 0) { out[p--] = suf[t]; t = pre[t]; } first = out[o]; out[o + L] = first; o += L + 1; }
      if (next < 4096) { pre[next] = old; suf[next] = first; len[next] = len[old] + 1; next++; if (next === (1 << bits) - 1 && bits < 12) bits++; }
      old = code; }
    return o; }
  async function inflate(src) { if (typeof DecompressionStream === 'undefined') throw new Error('compression Deflate non lue par ce navigateur'); return new Uint8Array(await new Response(new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
  async function decode(I, src, out, o, n, rowLen) { /* décompresse un bloc (bande ou dalle) dans out[o … o+n) */
    if (I.comp === 1) out.set(src.subarray(0, Math.min(n, src.length)), o); else if (I.comp === 32773) packbits(src, out, o, n); else if (I.comp === 5) lzw(src, out, o, n); else { const r = await inflate(src); out.set(r.subarray(0, Math.min(n, r.length)), o); }
    if (I.pred === 2) for (let p = o; p < o + n; p += rowLen) for (let k = p + I.spp; k < p + rowLen; k++) out[k] = (out[k] + out[k - I.spp]) & 255; }
  /* Lecteur de lignes avec mémoire glissante : rows(r0, r1) rend un tableau win tel que win[r - r0] = octets de la ligne r */
  function rowReader(file, I) { const cache = new Map(), RL = I.w * I.spp;
    async function loadStrips(s0, s1) { /* bandes s0..s1 : lues en un seul morceau si elles se suivent dans le fichier */
      let a = Infinity, b = 0; for (let s = s0; s <= s1; s++) { a = Math.min(a, I.off[s]); b = Math.max(b, I.off[s] + I.cnt[s]); }
      const one = b - a < 96e6, blob = one ? await rd(file, a, b) : null;
      for (let s = s0; s <= s1; s++) { const rows = Math.min(I.rps, I.h - s * I.rps), src = one ? blob.subarray(I.off[s] - a, I.off[s] - a + I.cnt[s]) : await rd(file, I.off[s], I.off[s] + I.cnt[s]);
        if (rows * RL > 300e6) throw new Error('image TIFF rangée en une seule bande trop grande : exporter en bandes ou en dalles'); const buf = new Uint8Array(rows * RL); await decode(I, src, buf, 0, rows * RL, RL);
        for (let r = 0; r < rows; r++) cache.set(s * I.rps + r, rows === 1 ? buf : buf.subarray(r * RL, (r + 1) * RL)); } }
    async function loadTiles(t0, t1) { const nx = Math.ceil(I.w / I.tw), TL = I.tw * I.spp;
      for (let ty = t0; ty <= t1; ty++) { const rows = Math.min(I.th, I.h - ty * I.th), band = new Uint8Array(rows * RL), tb = new Uint8Array(I.th * TL);
        for (let tx = 0; tx < nx; tx++) { const k = ty * nx + tx; tb.fill(0); await decode(I, await rd(file, I.off[k], I.off[k] + I.cnt[k]), tb, 0, I.th * TL, TL); const cw = Math.min(I.tw, I.w - tx * I.tw) * I.spp;
          for (let r = 0; r < rows; r++) band.set(tb.subarray(r * TL, r * TL + cw), r * RL + tx * I.tw * I.spp); }
        for (let r = 0; r < rows; r++) cache.set(ty * I.th + r, band.subarray(r * RL, (r + 1) * RL)); } }
    return async function rows(r0, r1) { r0 = Math.max(0, r0); r1 = Math.min(I.h, r1);
      const unit = I.tiled ? I.th : I.rps, u0 = Math.floor(r0 / unit), u1 = Math.floor((r1 - 1) / unit);
      /* la mémoire se vide par bandes entières : « première ligne présente » veut donc dire « bande entière présente » */
      for (const k of cache.keys()) { const u = Math.floor(k / unit); if ((u + 1) * unit <= r0 - 64 || u * unit >= r1 + 64) cache.delete(k); }
      let a = -1;
      for (let u = u0; u <= u1 + 1; u++) { const have = u > u1 || cache.has(u * unit);
        if (!have) { if (a < 0) a = u; } else if (a >= 0) { if (I.tiled) await loadTiles(a, u - 1); else for (let s = a; s <= u - 1; s += 512) await loadStrips(s, Math.min(u - 1, s + 511)); a = -1; } }
      const win = new Array(r1 - r0); for (let r = r0; r < r1; r++) win[r - r0] = cache.get(r); return win; }; }

  // ====================================================================================================================
  // Découpage en tuiles
  // ====================================================================================================================
  const WORLD = 256;
  const tileLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) / RAD, tileLng = (x, z) => x / 2 ** z * 360 - 180;
  const lngX = (lng, z) => (lng + 180) / 360 * 2 ** z, latY = (lat, z) => { const r = lat * RAD; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
  /* Plan de découpage : zoom le plus fin (celui dont le pixel est au moins aussi fin que l'image, ramené si le nombre de tuiles dépasse
     maxTiles), zoom le plus large (image tenant sur 2 tuiles de côté), et nombre de tuiles par niveau. */
  function plan(I, maxTiles) { const B = I.bounds, mid = (B.s + B.n) / 2, m0 = 156543.03392 * Math.cos(mid * RAD); let Z = Math.max(1, Math.min(20, Math.ceil(Math.log2(m0 / I.res) - 0.25)));
    const range = z => ({ x0: Math.floor(lngX(B.w, z)), x1: Math.floor(lngX(B.e, z) - 1e-9), y0: Math.floor(latY(B.n, z)), y1: Math.floor(latY(B.s, z) - 1e-9) }), cnt = z => { const r = range(z); return (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1); };
    const zFull = Z; while (Z > 1 && cnt(Z) > (maxTiles || 60000)) Z--;
    let zMin = Z; while (zMin > 1) { const r = range(zMin); if (r.x1 - r.x0 + 1 <= 2 && r.y1 - r.y0 + 1 <= 2) break; zMin--; }
    let total = 0; const levels = []; for (let z = Z; z >= zMin; z--) { const r = range(z); levels.push(Object.assign({ z, n: cnt(z) }, r)); total += cnt(z); }
    return { zMax: Z, zFull, zMin, levels, total, range }; }
  /* codec = { encode(rgba Uint8ClampedArray 256×256×4, opaque bool) → ArrayBuffer, decode(ArrayBuffer) → rgba } ;
     sink = { put(z, x, y, buf), get(z, x, y) → buf | null, flush() } ; opts = { onProg(done, total, label), resume { z, y }, onRow(z, y), stop() } */
  async function run(file, I, sink, codec, opts) { opts = opts || {}; const P = projOfTiff(I), g = I.geo, pl = opts.plan || plan(I, opts.maxTiles), Z = pl.zMax, R = pl.levels[0], rows = rowReader(file, I);
    const GN = 8, NN = GN + 1, CH = 16, spp = I.spp, pal = I.pal, photo = I.photo, nod = I.nodata, w = I.w, h = I.h; let done = 0, made = 0; const res0 = opts.resume || null;
    const skipTo = res0 && res0.z === Z ? res0.y : null, inv = photo === 0;
    for (let ty = R.y0; ty <= R.y1; ty++) { if (opts.stop && opts.stop()) return { stopped: true };
      if ((res0 && res0.z < Z) || (skipTo != null && ty <= skipTo)) { done += R.x1 - R.x0 + 1; continue; }
      for (let c0 = R.x0; c0 <= R.x1; c0 += CH) { const c1 = Math.min(R.x1, c0 + CH - 1), nT = c1 - c0 + 1, U = new Float64Array(nT * NN * NN), V = new Float64Array(nT * NN * NN); let vmin = Infinity, vmax = -Infinity, any = false;
        for (let t = 0; t < nT; t++) for (let a = 0; a < NN; a++) { const lat = tileLat(ty + a / GN, Z); for (let b = 0; b < NN; b++) { const q = P.fwd(lat, tileLng(c0 + t + b / GN, Z)), u = (q[0] - g.x0) / g.sx, v = (g.y0 - q[1]) / g.sy, k = (t * NN + a) * NN + b; U[k] = u; V[k] = v;
          if (u > -64 && u < w + 64) { if (v < vmin) vmin = v; if (v > vmax) vmax = v; any = true; } } }
        if (!any || vmax < 0 || vmin > h) { done += nT; continue; }
        const r0 = Math.max(0, Math.floor(vmin) - 1), r1 = Math.min(h, Math.ceil(vmax) + 2); if (r1 <= r0) { done += nT; continue; } const win = await rows(r0, r1);
        for (let t = 0; t < nT; t++) { const px = new Uint8ClampedArray(WORLD * WORLD * 4); let op = 0; const S = WORLD / GN;
          for (let a = 0; a < GN; a++) for (let b = 0; b < GN; b++) { const k = (t * NN + a) * NN + b, u00 = U[k], u01 = U[k + 1], u10 = U[k + NN], u11 = U[k + NN + 1], v00 = V[k], v01 = V[k + 1], v10 = V[k + NN], v11 = V[k + NN + 1];
            if (Math.max(u00, u01, u10, u11) < 0 || Math.min(u00, u01, u10, u11) > w || Math.max(v00, v01, v10, v11) < 0 || Math.min(v00, v01, v10, v11) > h) continue;
            for (let j = 0; j < S; j++) { const fj = (j + 0.5) / S, ua = u00 + (u10 - u00) * fj, ub = u01 + (u11 - u01) * fj, va = v00 + (v10 - v00) * fj, vb = v01 + (v11 - v01) * fj; let o = ((a * S + j) * WORLD + b * S) * 4;
              for (let i = 0; i < S; i++, o += 4) { const fi = (i + 0.5) / S, su = Math.floor(ua + (ub - ua) * fi), sv = Math.floor(va + (vb - va) * fi); if (su < 0 || su >= w || sv < r0 || sv >= r1) continue; const row = win[sv - r0]; if (!row) continue;
                if (pal) { const ix = row[su]; if (ix === nod) continue; px[o] = pal[ix * 3]; px[o + 1] = pal[ix * 3 + 1]; px[o + 2] = pal[ix * 3 + 2]; px[o + 3] = 255; }
                else if (spp >= 3) { const q = su * spp; if (spp === 4 && row[q + 3] === 0) continue; px[o] = row[q]; px[o + 1] = row[q + 1]; px[o + 2] = row[q + 2]; px[o + 3] = 255; }
                else { const q = su * spp, gv = row[q]; if (gv === nod || (spp === 2 && row[q + 1] === 0)) continue; const y = inv ? 255 - gv : gv; px[o] = y; px[o + 1] = y; px[o + 2] = y; px[o + 3] = 255; }
                op++; } } }
          done++; if (op) { await sink.put(Z, c0 + t, ty, await codec.encode(px, op === WORLD * WORLD)); made++; } } }
      if (sink.flush) await sink.flush(); if (opts.onRow) await opts.onRow(Z, ty); if (opts.onProg) opts.onProg(done, pl.total, `niveau ${Z}`); }
    /* niveaux plus larges : chaque tuile = ses 4 tuiles filles réduites de moitié */
    for (let li = 1; li < pl.levels.length; li++) { const Lv = pl.levels[li], z = Lv.z;
      for (let ty = Lv.y0; ty <= Lv.y1; ty++) { if (opts.stop && opts.stop()) return { stopped: true };
        if (res0 && (res0.z < z || (res0.z === z && ty <= res0.y))) { done += Lv.x1 - Lv.x0 + 1; continue; }
        for (let tx = Lv.x0; tx <= Lv.x1; tx++) { done++; const kids = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(d => sink.get(z + 1, tx * 2 + d[0], ty * 2 + d[1]))); if (!kids.some(Boolean)) continue;
          const px = new Uint8ClampedArray(WORLD * WORLD * 4); let op = 0;
          for (let q = 0; q < 4; q++) { if (!kids[q]) continue; const src = await codec.decode(kids[q]), ox = (q & 1) * 128, oy = (q >> 1) * 128;
            for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { let r = 0, gg = 0, b = 0, n = 0; for (let d = 0; d < 4; d++) { const s = ((y * 2 + (d >> 1)) * WORLD + x * 2 + (d & 1)) * 4; if (src[s + 3] > 127) { r += src[s]; gg += src[s + 1]; b += src[s + 2]; n++; } }
              if (n >= 2) { const o = ((oy + y) * WORLD + ox + x) * 4; px[o] = r / n; px[o + 1] = gg / n; px[o + 2] = b / n; px[o + 3] = 255; op++; } } }
          if (op) { await sink.put(z, tx, ty, await codec.encode(px, op === WORLD * WORLD)); made++; } }
        if (sink.flush) await sink.flush(); if (opts.onRow) await opts.onRow(z, ty); if (opts.onProg) opts.onProg(done, pl.total, `niveau ${z}`); } }
    return { made, zMin: pl.zMin, zMax: pl.zMax }; }
  root.GTiff = { open, rowReader, projOf: projOfTiff, lzw, packbits };
  root.Tiler = { plan, run, tileLat, tileLng, lngX, latY };

  // ====================================================================================================================
  // MBTiles (SQLite en lecture seule, page par page)
  // ====================================================================================================================
  async function sqlite(file) {
    const h = await rd(file, 0, 100), hs = String.fromCharCode.apply(null, h.subarray(0, 15)); if (hs !== 'SQLite format 3') throw new Error('pas un fichier SQLite');
    let ps = (h[16] << 8) | h[17]; if (ps === 1) ps = 65536; const U = ps - h[20], enc = new DataView(h.buffer).getUint32(56), td = new TextDecoder(enc === 2 ? 'utf-16le' : enc === 3 ? 'utf-16be' : 'utf-8');
    const CHUNK = Math.max(1, Math.floor(1048576 / ps)); let cb = null, c0 = -1;
    const page = async n => { const c = Math.floor((n - 1) / CHUNK); if (c !== c0) { cb = await rd(file, c * CHUNK * ps, Math.min(file.size, (c + 1) * CHUNK * ps)); c0 = c; } const o = (n - 1 - c * CHUNK) * ps; return cb.subarray(o, o + ps); };
    const varint = (b, o) => { let v = 0; for (let i = 0; i < 8; i++) { const c = b[o + i]; v = v * 128 + (c & 127); if (c < 128) return [v, i + 1]; } return [v * 256 + b[o + 8], 9]; };
    async function payload(pg, o, P, maxLocalX) { /* contenu complet d'une cellule (avec ses pages de débordement) */
      const M = Math.floor((U - 12) * 32 / 255) - 23, K = M + (P - M) % (U - 4), loc = P <= maxLocalX ? P : (K <= maxLocalX ? K : M);
      if (loc === P) return pg.slice(o, o + P); const out = new Uint8Array(P); out.set(pg.subarray(o, o + loc)); let got = loc, nx = new DataView(pg.buffer, pg.byteOffset + o + loc, 4).getUint32(0);
      while (got < P && nx) { const p2 = await page(nx), take = Math.min(P - got, U - 4), nn = new DataView(p2.buffer, p2.byteOffset, 4).getUint32(0); out.set(p2.subarray(4, 4 + take), got); got += take; nx = nn; }
      return out; }
    function record(b) { const [hl, n0] = varint(b, 0); let p = n0, d = hl; const out = [];
      while (p < hl) { const [t, n] = varint(b, p); p += n; let v = null;
        if (t === 0) v = null; else if (t >= 1 && t <= 6) { const L = [0, 1, 2, 3, 4, 6, 8][t]; let x = 0; for (let i = 0; i < L; i++) x = x * 256 + b[d + i]; if (b[d] & 128) x -= 2 ** (8 * L); v = x; d += L; }
        else if (t === 7) { v = new DataView(b.buffer, b.byteOffset + d, 8).getFloat64(0); d += 8; } else if (t === 8) v = 0; else if (t === 9) v = 1;
        else if (t >= 12 && t % 2 === 0) { const L = (t - 12) / 2; v = b.subarray(d, d + L); d += L; } else if (t >= 13) { const L = (t - 13) / 2; v = td.decode(b.subarray(d, d + L)); d += L; }
        out.push(v); } return out; }
    /* parcours de toutes les lignes d'une table (arbre B de table) ; fn(colonnes, rowid) peut être asynchrone */
    async function scan(rootPage, fn) { const stack = [rootPage];
      while (stack.length) { const n = stack.pop(), pg0 = await page(n), pg = pg0.slice(), hd = n === 1 ? 100 : 0, type = pg[hd], nc = (pg[hd + 3] << 8) | pg[hd + 4], dv = new DataView(pg.buffer);
        if (type === 5) { const kids = []; for (let i = 0; i < nc; i++) { const co = dv.getUint16(hd + 12 + i * 2); kids.push(dv.getUint32(co)); } kids.push(dv.getUint32(hd + 8)); for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]); }
        else if (type === 13) { for (let i = 0; i < nc; i++) { const co = dv.getUint16(hd + 8 + i * 2), [P, n1] = varint(pg, co), [rowid, n2] = varint(pg, co + n1); const r = fn(record(await payload(pg, co + n1 + n2, P, U - 35)), rowid); if (r && r.then) await r; } }
        else throw new Error('base SQLite illisible (page ' + n + ')'); } }
    const master = []; await scan(1, r => { master.push({ type: r[0], name: r[1], tbl: r[2], root: r[3], sql: r[4] || '' }); });
    const cols = sql => { const a = sql.indexOf('('), b = sql.lastIndexOf(')'); if (a < 0) return []; let depth = 0, cur = '', out = []; for (const ch of sql.slice(a + 1, b)) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur);
      return out.map(s => s.trim().split(/\s+/)[0].replace(/["'`\[\]]/g, '').toLowerCase()).filter(s => s && !/^(primary|unique|constraint|foreign|check)$/.test(s)); };
    return { master, scan, cols, pageSize: ps }; }
  async function mbOpen(file) { const db = await sqlite(file), tbl = n => db.master.find(m => m.type === 'table' && String(m.name).toLowerCase() === n), meta = {}, mt = tbl('metadata');
    if (mt) await db.scan(mt.root, r => { if (r[0] != null) meta[String(r[0]).toLowerCase()] = r[1]; });
    const fmt = String(meta.format || '').toLowerCase(); if (fmt === 'pbf' || fmt === 'mvt') throw new Error('MBTiles vectoriel : seules les tuiles en images (JPEG, PNG) sont lues');
    const tiles = tbl('tiles'), map = tbl('map'), images = tbl('images'); if (!tiles && !(map && images)) throw new Error('pas un fichier MBTiles (table « tiles » absente)');
    if ([tiles, map, images].some(t => t && /without\s+rowid/i.test(t.sql))) throw new Error('MBTiles rangé « sans rowid » : non géré');
    const info = { name: meta.name || '', format: fmt, minzoom: meta.minzoom != null ? +meta.minzoom : null, maxzoom: meta.maxzoom != null ? +meta.maxzoom : null, bounds: null, size: file.size };
    if (meta.bounds) { const b = String(meta.bounds).split(',').map(Number); if (b.length === 4 && b.every(isFinite)) info.bounds = { w: b[0], s: b[1], e: b[2], n: b[3] }; }
    /* each(fn) : fn(z, x, y, octets) pour chaque tuile, y compté depuis le haut (convention Web ; MBTiles compte depuis le bas) */
    async function each(fn) { let n = 0; const idx = (t, names) => { const c = db.cols(t.sql); return names.map(nm => c.indexOf(nm)); };
      if (tiles) { const [iz, ix, iy, id] = idx(tiles, ['zoom_level', 'tile_column', 'tile_row', 'tile_data']); if ([iz, ix, iy, id].some(i => i < 0)) throw new Error('table « tiles » inattendue');
        await db.scan(tiles.root, async r => { const z = r[iz], d = r[id]; if (d && d.length) { await fn(z, r[ix], 2 ** z - 1 - r[iy], d); n++; } }); }
      else { const [iz, ix, iy, it] = idx(map, ['zoom_level', 'tile_column', 'tile_row', 'tile_id']), [jt, jd] = idx(images, ['tile_id', 'tile_data']); if ([iz, ix, iy, it, jt, jd].some(i => i < 0)) throw new Error('tables « map / images » inattendues');
        const M = new Map(); await db.scan(map.root, r => { const k = String(r[it]); (M.get(k) || M.set(k, []).get(k)).push([r[iz], r[ix], r[iy]]); });
        await db.scan(images.root, async r => { const L = M.get(String(r[jt])), d = r[jd]; if (!L || !d || !d.length) return; for (const c of L) { await fn(c[0], c[1], 2 ** c[0] - 1 - c[2], d); n++; } }); }
      return n; }
    return { info, each }; }
  root.MBT = { open: mbOpen, sqlite };
})(typeof window !== 'undefined' ? window : globalThis);
