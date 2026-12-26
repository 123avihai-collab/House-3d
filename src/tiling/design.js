import * as THREE from 'three';
import { loadTexture } from '../../js/core/texload.js';
import { TilePlan } from './plan.js';
import { frameOf, area, clipRect, fallAt } from './layout.js';
import { cutList } from './coping.js';

// The tiles in the model (3D) and what is kept of the design. The design itself – which tile in which space, the layouts, the quantities – is
// src/tiling/plan.js; it is changed only in the tile plans (the "תוכניות" button, js/ui/tilePlans.js; Avihai 25.12.2026), here it is only shown.
// Kept in the artifact database (collection "tiling", document "design") and in this browser. No dimension is written here.
const LS = 'house3d.tileDesign';
const FLOOR_HE = { unit: 'יחידת דיור', ground: 'קרקע', first: "קומה א'", roof: 'גג' };
const f2 = (v) => (Math.round(v * 100) / 100).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hash = (s) => { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return 't' + (x >>> 0).toString(36); };
export const rnd = (i, j) => { let x = Math.imul(i * 73856093 ^ j * 19349663, 2654435761) >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return ((x >>> 0) % 10000) / 10000; };

export class TilingDesign extends TilePlan {
  constructor(F) {
    super(F.ctx.data); this.F = F; this.D = F.ctx.data.display.tiling || {}; this.items = []; this.mats = {}; this.state = 'local';
    try { this.load(JSON.parse(localStorage.getItem(LS) || 'null')); } catch {}
  }
  load(p) { this.patch = { sets: { ...(p?.sets || {}) }, shift: { ...(p?.shift || {}) } }; for (const k of Object.keys(this.patch.sets)) if (!this.setBy[k]) delete this.patch.sets[k]; this.clear(); }

  // ---- what is kept: this browser and the artifact database
  async connect(app) {
    this.app = app; const db = window.claude?.use ? await window.claude.use('db').catch(() => null) : null; if (!db) return;
    this.doc = db.collection('tiling').doc('design'); this.state = 'online';
    db.collection('tiling').onSnapshot((snap) => { const d = snap.docs.map(x => x.data()).find(x => x.kind === 'design'); if (!d || JSON.stringify(d.patch) === JSON.stringify(this.patch)) return; this.load(d.patch); this.local(); if (app.ui.tilePlans?.on) { app.ui.tilePlans.dirty = true; app.ui.tilePlans.draw(); } else this.rebuild(); }, () => { this.state = 'local'; });
  }
  local() { try { localStorage.setItem(LS, JSON.stringify(this.patch)); } catch {} }
  // after a change in the plans: kept. The model is drawn again when the plans are closed (js/ui/tilePlans.js)
  async save() { this.local(); if (this.doc) try { await this.doc.set({ kind: 'design', patch: JSON.parse(JSON.stringify(this.patch)), at: new Date().toISOString() }); } catch { this.app?.ui.toast('השמירה במסד נכשלה, נשמר בדפדפן'); } }

  // ---- materials
  // finish colour × vertex colour (a light shade per tile), with its picture. The joints are drawn in the shader from the position inside the
  // tile (attribute tileXY: u, v from the tile corner, tile L, W; tileJ: half a joint): about a pixel wide from afar, their real width up close.
  matOf(fin) {
    const k = fin.id;
    if (this.mats[k]) return this.mats[k];
    const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: fin.roughness ?? 0.5, metalness: 0, side: THREE.DoubleSide,
      envMapIntensity: this.D.envMapIntensity ?? 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    if (fin.slab) m.map = this.slab();   // the large wall slab: drawn once (src/finishes)
    else if (fin.faceTexture) {   // a real product: an atlas of whole tile faces (one face per tile – catalog look.faces)
      const tx = loadTexture(fin.faceTexture, { onLoad: () => this.F.ctx.viewer?.invalidate() });
      tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; m.map = tx;
    } else if (fin.texture) {
      const ld = (f, srgb) => { const tx = loadTexture(`${fin.texture}/${f}`, { kind: srgb ? 'color' : f.startsWith('normal') ? 'normal' : 'data', set: fin.texture, onLoad: () => this.F.ctx.viewer?.invalidate() });
        tx.wrapS = tx.wrapT = THREE.RepeatWrapping; if (srgb) tx.colorSpace = THREE.SRGBColorSpace; tx.repeat.set(1 / fin.texSize_m, 1 / fin.texSize_m); return tx; };
      m.map = ld('color.webp', true);
      if (fin.pbr) { m.normalMap = ld('normal.jpg', false); m.roughnessMap = ld('roughness.webp', false); m.normalScale.set(0.6, 0.6); }
    }
    const px = this.D.jointMinPx ?? 1.1;
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tileXY;\nattribute float tileJ;\nattribute vec3 groutC;\nvarying vec4 vTile;\nvarying float vJ;\nvarying vec3 vGrout;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTile = tileXY; vJ = tileJ; vGrout = groutC;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTile;\nvarying float vJ;\nvarying vec3 vGrout;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= ${(this.D.interiorSun ?? 1).toFixed(3)}; reflectedLight.directSpecular *= ${(this.D.interiorSun ?? 1).toFixed(3)};
        { vec3 irr = reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(1e-3));   // interior: neutral light from the ceiling / walls, not the blue sky
          reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(dot(irr, vec3(0.2126, 0.7152, 0.0722))) * diffuseColor.rgb, ${(this.D.neutralAmbient ?? 0).toFixed(3)}) * ${(this.D.ambientScale ?? 1).toFixed(3)}; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // derivatives outside any branch (undefined in non-uniform control flow); top faces only (sides: tileXY = 0)
          float isTop = step(0.0001, vTile.z);
          vec2 q = vTile.xy;
          vec2 dd = min(q, vTile.zw - q) + vec2(vJ);   // distance from the joint centre line (tiles drawn up to it)
          vec2 fw = max(fwidth(q), vec2(1e-5));
          vec2 jw = max(vec2(vJ), fw * ${(px / 2).toFixed(2)});
          vec2 fade = smoothstep(vec2(2.0), vec2(6.0), vTile.zw / fw);
          vec2 ln = (1.0 - smoothstep(jw - 0.5 * fw, jw + 0.5 * fw, dd)) * fade;   // anti-aliased edge one pixel wide
          float line = max(ln.x, ln.y) * isTop;
          float d = min(dd.x, dd.y);
          float bevel = 1.0 - 0.07 * isTop * min(fade.x, fade.y) * (1.0 - smoothstep(vJ, vJ + 0.003, d));   // the rectified edge – a hair of shade
          diffuseColor.rgb = mix(diffuseColor.rgb * bevel, vGrout, line);   // grout flush with the tile, a hair darker (the joint's shade)
        }`);
    };
    m.customProgramCacheKey = () => 'tileJoints';
    return (this.mats[k] = m);
  }
  // the picture of one tile: another cut of the texture on every tile, so nothing repeats; a product shows one of its photographed faces
  uvOf(fin, i, j, L, W) {
    const a = rnd(j, i), b = rnd(i + 11, j);
    const S = fin.slab ? this.data.wallTiling.slab : fin.faceTexture ? { w_m: fin.faceSize_m || L, h_m: fin.faceSize_m || W } : null;
    if (S) { const n = fin.faces || 1, fw = Math.max(S.w_m, L), fh = Math.max(S.h_m, W), x = a * (1 - L / fw), y = b * (1 - W / fh), face = Math.min(n - 1, Math.floor(rnd(i * 7 + 3, j * 5 + 1) * n)), c = (v) => Math.min(1, Math.max(0, v)); return (u, v) => [(face + c(x + u / fw)) / n, c(y + v / fh)]; }
    const ou = a * 7, ov = b * 7; return fin.grainAlongLength && L >= W ? (u, v) => [v + ou, u + ov] : (u, v) => [u + ou, v + ov];
  }
  // a mesh of tile faces: quads or triangles given as { p: [x, y, z], uv, xy: [u, v, L, W] }
  tileMesh(V, fin, grout, joint, shade = 1) {
    const g = new THREE.BufferGeometry(), set = (n, k, f) => g.setAttribute(n, new THREE.Float32BufferAttribute(V.flatMap(f), k)), c = new THREE.Color(fin.color).multiplyScalar(shade), gr = new THREE.Color(grout.color);
    set('position', 3, v => v.p); set('uv', 2, v => v.uv); set('tileXY', 4, v => v.xy); set('tileJ', 1, () => [joint / 2]); set('color', 3, v => { const k = v.k || 1; return [c.r * k, c.g * k, c.b * k]; }); set('groutC', 3, () => [gr.r, gr.g, gr.b]); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.matOf(fin)); m.receiveShadow = true; m.userData.keep = true; return m;
  }
  // the interior stairs: a thin tile on every tread, riser and landing (the concrete has no allowance for it: open-issues #383)
  buildStairs() {
    const R = this.stairs(), gr = this.groutOf(R.c, R.fin), j = R.c.joint_mm / 1000, P3 = (E, N, z) => this.F.V(E, N, z);
    for (const { st, pieces, thick, q } of R.list) for (const change of [false, true]) {
      const V = [], tri = (...a) => V.push(...a), use = pieces.filter(p => !!p.change === change); if (!use.length) continue;
      use.forEach((p, i) => {
        const k = 1 + (rnd(i, 3) - 0.5) * 2 * (R.fin.vary || 0), L = p.l, W = p.w, uv = p.lay ? null : this.uvOf(R.fin, i, 5, L, W);
        if (p.lay) { for (const t of p.lay.pieces) { const f = this.uvOf(R.fin, t.i, t.j, t.L, t.W), at = ([u, v]) => ({ p: P3(...p.lay.frame.toWorld([u, v]), p.z + thick), uv: f(u - t.x0, v - t.y0), xy: [u - t.x0, v - t.y0, t.L, t.W], k }); for (const T of THREE.ShapeUtils.triangulateShape(t.poly.map(a => new THREE.Vector2(...a)), [])) tri(...T.map(n => at(t.poly[n]))); } return; }
        if (p.kind === 'riser') { const o = p.out.map(v => v * thick), at = (e, u, z) => ({ p: P3(e[0] + o[0], e[1] + o[1], z), uv: uv(u, z - p.z0), xy: [u, z - p.z0, L, W], k }), z0 = p.n === 1 ? p.z0 : p.z0 + thick, z1 = p.z1 + thick, A = at(p.a, 0, z0), B = at(p.b, L, z0), C = at(p.b, L, z1), D = at(p.a, 0, z1); tri(A, B, C, A, C, D); return; }
        const o = p.ring[0], d = [(p.ring[1][0] - o[0]) / Math.hypot(p.ring[1][0] - o[0], p.ring[1][1] - o[1]), (p.ring[1][1] - o[1]) / Math.hypot(p.ring[1][0] - o[0], p.ring[1][1] - o[1])], at = (e, z) => { const u = (e[0] - o[0]) * d[0] + (e[1] - o[1]) * d[1], v = Math.abs((e[0] - o[0]) * -d[1] + (e[1] - o[1]) * d[0]); return { p: P3(e[0], e[1], z), uv: uv(u, v), xy: [u, v, L, W], k }; };
        for (const T of THREE.ShapeUtils.triangulateShape(p.ring.map(a => new THREE.Vector2(...a)), [])) tri(...T.map(n => at(p.ring[n], p.z + thick)));
        for (let n = 0; n < p.ring.length; n++) { const a = p.ring[n], b = p.ring[(n + 1) % p.ring.length], e = (x, z) => ({ ...at(x, z), xy: [0, 0, 0, 0] }), A = e(a, p.z), B = e(b, p.z), C = e(b, p.z + thick), D = e(a, p.z + thick); tri(A, B, C, A, C, D); }   // the edge of the tile
      });
      const g = new THREE.Group(); g.add(this.tileMesh(V, R.fin, gr, j)); const cm = (v) => `${f2(v * 100)} ס"מ`;
      this.items.push(this.F.add(g, { floor: st.floor, step: 'tiling', layer: 'floorTile' }, { name: `ריצוף ${change ? 'רומים' : 'מדרגות'}, ${st.name}`, kind: 'stairTiles', zone: 'stairs', id: `stairTiles-${st.id}${change ? '-risers' : ''}`, pickable: true, status: 'provisional', ...(change ? { variant: { change: use[0].change, show: 'changed' } } : {}),
        rows: [['אריח', `${R.size.label} ס"מ, ${R.fin.label}`], ['מדרכים', `${f2(q.treads)} מ"ר`], ['רומים', `${f2(q.risers)} מ"ר`], ['עובי עם הדבק', cm(thick)], ['מצב', 'בתוכנית הבטון הוא המדרך הגמור. הריצוף מוסיף גובה לכל מדרגה (open-issues #383)']], source: `${st.source || 'data/structure/stairs.json'}`, onClick: () => this.app?.ui.openTiles('stairs') }));
    }
  }
  build3D() {
    this.built = true; this.buildStairs();
    const F = this.F, V = (E, N, z) => F.V(E, N, z);
    for (const z of [...this.zones, ...this.followers]) {
      const c = this.choice[z.follow || z.key]; if (!c) continue;
      const lay = this.layout(z.key); if (!lay) continue; const fin = this.finBy[c.finish] || this.C.finishes[0];
      const pos = [], col = [], uv = [], map = [], txy = [], tj = [], gc = [];
      const jh = lay.tile.j / 2;
      const base = new THREE.Color(fin.color), tmp = new THREE.Color(), gr = this.groutOf(c, fin), grc = new THREE.Color(gr.color);
      let fall = null; const W = (u, v) => { const [E, N] = lay.frame.toWorld([u, v]); return V(E, N, z.zTop(E, N) + (fall ? fallAt(fall, E, N) : 0)); };   // on the (sloped) finish surface
      const wet = F.ctx.data.fixtures?.wetFloors?.[z.key], partsLoc = (wet ? wet.map(p => [p.ringITM, ...(p.holesITM || [])]) : z.parts).map(pt => pt.map(r => r.map(lay.frame.toLocal)));   // a bathroom: the tiles are cut along the shower, its floor falls to the drain
      for (const p of lay.pieces) {
        const k = 1 + (rnd(p.i, p.j) - 0.5) * 2 * (fin.vary || 0);
        tmp.copy(base).multiplyScalar(k);
        const L = p.L, Wd = p.W, uvOf = this.uvOf(fin, p.i, p.j, L, Wd);
        // drawn shape = the tile grown by half a joint on every side, clipped by the zone: neighbouring tiles meet at the
        // joint centre line – no real 2 mm gap (thinner than a pixel, it let the layer below show through as dots); the
        // joint itself is painted in the grout colour by the shader. Counts / areas stay on p.poly (the real tile).
        const polys = [];
        for (const [pi, pl] of partsLoc.entries()) {
          const o = clipRect(pl[0], p.x0 - jh, p.y0 - jh, p.x0 + L + jh, p.y0 + Wd + jh);
          if (o.length < 3 || Math.abs(area(o)) < 1e-7) continue;
          const hs = pl.slice(1).map(hh => clipRect(hh, p.x0 - jh, p.y0 - jh, p.x0 + L + jh, p.y0 + Wd + jh)).filter(hh => hh.length >= 3 && Math.abs(area(hh)) > 1e-7);
          polys.push([o, hs, wet?.[pi]?.fall]);
        }
        // top face: uv in metres (+ offset per tile; wood – grain along the tile length), tileXY = place inside the tile
        const push = (u, v) => { pos.push(...W(u, v)); col.push(tmp.r, tmp.g, tmp.b);
          const lu = u - p.x0, lv = v - p.y0; uv.push(...uvOf(lu, lv));
          txy.push(lu, lv, L, Wd); tj.push(jh); gc.push(grc.r, grc.g, grc.b); };
        for (const [o, hs, fl] of polys) { fall = fl;
          const pts = o.filter((q, i, a) => { const n = a[(i + 1) % a.length]; return Math.hypot(n[0] - q[0], n[1] - q[1]) > 1e-6; });
          if (pts.length < 3) continue;
          const C2 = pts.map(([u, v]) => new THREE.Vector2(u, v)), Hs = hs.map(hh => hh.map(([u, v]) => new THREE.Vector2(u, v)));
          if (THREE.ShapeUtils.isClockWise(C2)) C2.reverse();
          Hs.forEach(hh => { if (!THREE.ShapeUtils.isClockWise(hh)) hh.reverse(); });
          const all = [...C2, ...Hs.flat()];
          for (const tr of THREE.ShapeUtils.triangulateShape(C2, Hs)) { for (const i of tr) push(all[i].x, all[i].y); map.push(z.key); }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('tileXY', new THREE.Float32BufferAttribute(txy, 4));
      g.setAttribute('tileJ', new THREE.Float32BufferAttribute(tj, 1));
      g.setAttribute('groutC', new THREE.Float32BufferAttribute(gc, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.matOf(fin)); m.receiveShadow = true; m.userData.keep = true; m.userData.faceMap = map;
      const grp = new THREE.Group(); grp.add(m);
      const q = lay.q, sz = lay.size;
      const it = F.add(grp, { floor: z.floor, step: 'tiling', layer: z.r.outdoor || z.tileLayer?.id === 'extTile' ? 'extTile' : 'floorTile' }, {
        name: `ריצוף ${sz.label} ${fin.label}, ${z.name}`, kind: 'tiles', zone: z.follow || z.key, id: 'TL-' + hash(z.key), pickable: true,
        ...(z.r.variant ? { variant: z.r.variant, status: 'provisional' } : {}),
        rows: [...(z.follow ? [['המשך', `אותו אריח ואותן פוגות כמו ${this.zoneBy[z.follow]?.name || z.follow} (הצעה ${z.r.variant?.change}, לא בכמויות)`]] : [['חלל', this.setOf[z.key].label]]), ['אריח', `\u2066${sz.label}\u2069 ס"מ, ${fin.label}, ${lay.pat.label}`], ['פוגה', `${c.joint_mm} מ"מ, רובה ${gr.label}`],
          ['שטח', `${f2(q.area_m2)} מ"ר`], ['אריחים', `${q.full} שלמים, ${q.cut} חתוכים`], ['ניצול חומר', `${Math.round(q.use_pct)}%`]],
        source: 'data/finishes/tiling/design.json, src/tiling', note: 'נקודת פתיחה עד שהחומר נבחר בתוכניות הריצוף. מידות, אריזה ומקדמי צריכה זמניים (open-issues #178).',
        onClick: () => { if (z.r.hatch && this.F.hatches) { this.F.hatches.toggle(z.r.hatch); return; } this.app?.ui.openTiles(this.setOf[z.follow || z.key].id); } });   // a lid's tiles: open / close it
      this.items.push(it);
      if (z.r.hatch) this.F.hatches?.attach(z.r.hatch, grp);   // a hatch lid: the tiles open with it (src/tiling/hatches.js)
    }
  }
  slab() { return this.slabMap ||= this.F.slabTexture(this.F.D.wetTile, this.data.wallTiling); }
  rebuild() { if (this.built) this.F.rebuildFloors(); this.F.rebuildWetTile?.(); this.app?.viewer.invalidate(); }

  // ---- the space in the model: its floor only, a horizontal cut above the floor, the camera above it
  show(id, wall = false) {
    const app = this.app, s = this.setBy[id]; if (!app) return; const st = app.store.get(), zs = s.zones.map(k => this.zoneBy[k]), z = zs.reduce((a, b) => (!a || b.r.area > a.r.area ? b : a), null);
    const on = { floorTile: true, extTile: true, poolTile: true, poolCoping: true, poolHatches: true, ...(wall || s.walls ? { wetTile: true } : {}) }, stage = app.data.tags.sequence.length - 1, F = app.ui.unblock ? app.ui.unblock(Object.keys(on), st) : {};
    let fl, c, R, top;
    if (z) { const f = frameOf(this.bigPart(z), {}, null, null); fl = z.floor; c = [f.cx, f.cy]; R = Math.max(...f.size) * (this.D.viewDistance ?? 1.1) + 2; top = z.zTop(...c); }
    else { const p = this.stairs(id).list[0].pieces.find(q => q.kind === 'tread' && q.n === 4), r = p.ringITM || p.ring; fl = 'unit'; c = [0, 1].map(i => r.reduce((m, q) => m + q[i], 0) / r.length); R = 7; top = p.z; }
    const floors = Object.fromEntries(Object.entries(st.floors).map(([k, v]) => [k, { ...v, visible: z ? k === fl || (z.r.outdoor && /site|unit/.test(k)) : k !== 'roof' }]));
    app.store.set({ ...F, floors, systemFilter: null, layers: { ...st.layers, ...on }, stageIndex: stage, section: { ...st.section, hOn: true, hideBeams: true, hLevel: +(top + this.F.D.interiorCutAbove_m).toFixed(2) } }, { label: 'tiles' });
    const t = new THREE.Vector3(...this.F.V(c[0], c[1], top)); app.viewer.flyTo(t, t.clone().add(new THREE.Vector3(R * 0.25, R, R * 0.35)));
  }

  // ---- the workbook: spaces, walls, stairs, the order, the layers, the pool
  async exportXlsx() {
    let X; try { X = await this.F.loadXlsx(); } catch { this.app.ui.toast('טעינת ספריית האקסל נכשלה'); return; }
    const T = this.totals(), wb = X.utils.book_new();
    const sheet = (name, rows) => { const ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((_, i) => ({ wch: i < 2 ? 26 : 13 })); X.utils.book_append_sheet(wb, ws, name); };
    sheet('חללים', [['חלל', 'חדר', 'קומה', 'שטח מ"ר', 'אריח (ס"מ)', 'חומר', 'דוגמה', 'כיוון', 'פוגה מ"מ', 'רובה', 'שלמים', 'חתוכים', 'חיתוך צר ביותר ס"מ', 'אריחים, עם ניצול שאריות', 'אריחים, בלי ניצול', 'ניצול %', 'אריחים לפנלים', "פנלים מ'", 'דבק ק"ג', 'רובה ק"ג'],
      ...this.sets.flatMap(s => s.zones.map(k => { const z = this.zoneBy[k], L = this.layout(k), q = L.q; return [s.label, z.name, FLOOR_HE[z.floor], +q.area_m2.toFixed(2), L.size.label, this.finBy[L.choice.finish].label, L.pat.label, L.dir.label, L.choice.joint_mm, this.groutOf(L.choice, this.finBy[L.choice.finish]).label, q.full, q.cut, q.minCut_m != null ? +(q.minCut_m * 100).toFixed(1) : '', q.layTiles, q.noReuse, +q.use_pct.toFixed(1), q.skirtingTiles, +(z.r.skirting_m || 0).toFixed(2), +q.adhesive_kg.toFixed(1), +q.grout_kg.toFixed(2)]; }))]);
    sheet('חיפוי קירות', [['חדר', 'אריח (ס"מ)', 'חומר', 'גובה מ\'', 'שטח מ"ר', 'שלמים', 'חתוכים', 'להזמנה', 'ניצול %'], ...this.sets.filter(s => s.walls).map(s => this.wallLayout(s.id)).filter(Boolean).map(w => [w.label, w.size.label, w.fin.label, +(w.z1 - w.z0).toFixed(2), +w.q.area.toFixed(2), w.q.whole, w.q.cut, w.q.order, +w.q.use_pct.toFixed(1)])]);
    sheet('מדרגות פנים', [['גרם', 'חלק', 'מספר', 'אורך ס"מ', 'רוחב ס"מ'], ...this.stairs().list.flatMap(({ st, pieces }) => pieces.filter(p => p.l).map(p => [st.name, p.kind === 'riser' ? 'רום' : 'מדרך', p.n, +(p.l * 100).toFixed(1), +(p.w * 100).toFixed(1)]))]);
    sheet('הזמנה', [['סוג', 'אריח', 'חומר', 'מ"ר', 'אריחים', 'להזמנה', 'קרטונים', 'דבק ק"ג', 'רובה ק"ג', 'חללים'], ...T.map(o => [o.kind === 'wall' ? 'קיר' : 'רצפה', o.size, o.finish, +o.area.toFixed(2), o.tiles, o.order, o.boxes, +o.adhesive_kg.toFixed(1), +o.grout_kg.toFixed(2), o.where.join(', ')]),
      [], ['מידות, אריזה ומקדמי צריכה זמניים (data/finishes/tiling/catalog.json, open-issues #178)']]);
    sheet('שכבות רצפה', [['קומה', 'אזור', 'שטח מ"ר', ...this.F.BU.layers.map(l => `${l.short || l.label} (ס"מ)`), ...this.F.BU.layers.filter(l => l.id !== 'floorTile').map(l => `${l.short || l.label} מ"ק`)],
      ...this.zones.filter(z => !z.r.outdoor).map(z => [FLOOR_HE[z.floor], z.name, +z.r.area.toFixed(3), ...this.F.BU.layers.map(l => +((z.r.layers.find(x => x.id === l.id)?.thickness_m || 0) * 100).toFixed(1)),
        ...this.F.BU.layers.filter(l => l.id !== 'floorTile').map(l => +(z.r.area * (z.r.layers.find(x => x.id === l.id)?.thickness_m || 0)).toFixed(3))])]);
    const EX = this.F.EX;
    if (EX) sheet('שכבות חוץ', [['אזור', 'רצפה', 'שטח מ"ר', 'פני בטון', 'פני ריצוף מינ\'', 'פני ריצוף מקס\'', 'שיפוע %', ...EX.buildUp.layers.map(l => `${l.short} (ס"מ)`), 'בטון שיפועים מינ\' ס"מ', 'בטון שיפועים מקס\' ס"מ', 'בטון שיפועים מ"ק', 'איטום מ"ר', 'סתירה'],
      ...EX.rooms.map(r => [r.roomName, r.slab, r.area, r.slabTop, r.finishMin, r.finishMax, r.planeSlope_pct, ...EX.buildUp.layers.map(l => +((r.layers.find(x => x.id === l.id)?.thickness_m || 0) * 100).toFixed(1)),
        +(r.check.fillMin_m * 100).toFixed(1), +(r.check.fillMax_m * 100).toFixed(1), r.fillVolume_m3, r.area, r.check.ok ? '' : 'פני הריצוף נמוכים מהבטון + השכבות (#201)']),
      [], ['זמני – אין פרט ריצוף / איטום חוץ במקורות (open-issues #170, #200). פני הריצוף – גבהי הפיתוח בהיתר (data/finishes/tiling/exterior.json).']]);
    if (this.F.pool) { const P = this.F.pool, q = P.quantities(), c = P.c;
      sheet('בריכה', [['פריט', 'כמות', 'יחידה', 'פירוט'],
        ['רצפת הבריכה (נטו)', +q.floor.toFixed(2), 'מ"ר', `${q.tile.label} · ${P.surfColor('floor').label}`],
        ['קירות הבריכה', +q.walls.toFixed(2), 'מ"ר', `${P.surfColor('walls').label} · גובה ${q.wallH.toFixed(2)} מ'`],
        ['מדרגות ומשטח רביצה', +q.steps.toFixed(2), 'מ"ר', P.surfColor('steps').label],
        ['מתוכם פס בשפת המדרגות', +q.edge_m.toFixed(2), 'מ"א', c.stepEdge ? P.colBy[c.stepEdgeColor]?.label : 'ללא'],
        ['סה"כ ריצוף בריכה', +q.total.toFixed(2), 'מ"ר', ''], ['להזמנה', q.units, q.unitLabel, `${q.order_m2.toFixed(2)} מ"ר, רזרבה ${c.spare_pct}%`],
        ['דבק לבריכות', +q.adhesive_kg.toFixed(1), 'ק"ג', ''], ['רובה אפוקסי', +q.epoxy_kg.toFixed(2), 'ק"ג', ''],
        ['קופינג', +q.coping.len_m.toFixed(2), 'מ"א', `${q.coping.mat.label} · ${Math.round(q.coping.width_m * 100)}×${Math.round(c.coping.thick_m * 100)} ס"מ · ${q.coping.runs.map(r => `${r.k}×${(r.piece_m * 100).toFixed(1)}`).join(' / ')} ס"מ`],
        ['קופינג – יחידות להזמנה', q.coping.order, 'יח\'', `${q.coping.pieces} בפריסה`], ['דבק לקופינג', +q.coping.mortar_kg.toFixed(1), 'ק"ג', ''],
        [], [P.chosen() ? 'בחירת אביחי' : 'ברירת מחדל – טרם נבחר'], ['מידות אריח, אריזה, חתך קופינג ומקדמי צריכה – זמניים (data/finishes/pool/catalog.json, open-issues #194)']]);
      const L = q.coping.lay, TY = { full: 'שלמה', cut: 'חתוכה', miterStart: 'מיטר בתחילת הצלע', miterEnd: 'מיטר בסוף הצלע', miter2: 'מיטר משני הצדדים' };
      sheet('קופינג – פריסה', [['צלע', 'יחידה', 'סוג', 'אורך חוץ ס"מ', 'אורך צד מים ס"מ', 'רוחב ס"מ', 'עובי ס"מ', 'מתחילת הצלע (חוץ) ס"מ', 'חיתוכים', 'תפר התפשטות אחריה'],
        ...L.runs.flatMap(r => r.pieces.map((p, i) => [r.side + 1, i + 1, TY[p.type], +(p.outer_m * 100).toFixed(1), +(p.inner_m * 100).toFixed(1), +(L.W * 100).toFixed(1), +(c.coping.thick_m * 100).toFixed(1), +((p.s0 - r.S0) * 100).toFixed(1), p.cuts.join(' + '), r.joints[i]?.movement ? 'כן' : ''])),
        [], ['אורך חוץ = הצלע הפונה לתעלת הגלישה; צד מים = השפה מעל הבריכה. פוגה ' + c.coping.joint_mm + ' מ"מ. כללי פריסה מקובלים – זמני (open-issues #194).']]);
      sheet('קופינג – חיתוכים', [['סוג', 'אורך חוץ ס"מ', 'צד מים ס"מ', 'רוחב ס"מ', 'חיתוכים', 'כמות', 'מיקום (צלע.יחידה)'],
        ...cutList(L).map(x => [TY[x.type], +(x.outer_m * 100).toFixed(1), +(x.inner_m * 100).toFixed(1), +(L.W * 100).toFixed(1), x.cuts.join(' + '), x.qty, x.where.join(' ')]),
        [], ['יחידות מלאי', L.stock.units, `${(c.coping.length_m * 100).toFixed(0)}×${(c.coping.stockW_m * 100).toFixed(0)} ס"מ`], ['להזמנה (רזרבה)', q.coping.order], ['תפרי התפשטות', q.coping.movement, `${q.coping.sealant_m.toFixed(2)} מ"א מילוי גמיש`]]); }
    const name = 'tiling-5187.xlsx';
    const buf = X.write(wb, { type: 'array', bookType: 'xlsx' });
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const dl = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
    if (dl) { try { await dl.save({ filename: name, data: blob }); } catch (e) { this.app.ui.toast(e?.code === 'declined' ? 'הייצוא בוטל' : 'הייצוא נכשל'); } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
}
