import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { layoutRule, layoutFull, skyline, anchorOf, stoneWeight } from './stoneLayout.js';

// Stone cladding on the street side of the front wall (data/finishes/cladding/stone.json + the claddingStone surfaces of
// data/finishes/cladding/surfaces.json). Two ways on the same wall: by the neighbourhood detail (stone up to 65 cm above the
// paving, plaster over it, layer claddingStone) and stone over the whole wall (claddingStoneFull, an alternative – the first
// yields to it). Plus the anchors (claddingAnchors) and the layers pulled apart (claddingDetail). Every size comes from the data.
export function buildStoneCladding(F, items) {
  const { ctx } = F, { coords, data, ground, materials } = ctx, S = data.claddingStone, st = S.stone, tile = st.tile, cp = st.coping, J = st.joint_m, A = S.anchor, HT = S.height, PL = S.plaster, DS = S.display;
  const H0 = coords.H0, X = (E) => E - coords.E0, Z = (N) => -(N - coords.N0), cm = (v, d = 1) => +(v * 100).toFixed(d);
  const back = S.backing.layers.reduce((a, l) => a + l.thickness_m, 0), face = back + tile.thickness_m;   // stone: back … face, from the concrete
  const pv = data.perimeter?.walls || [], half = (w) => S.copingPlacement.centered ? (cp.width_m - w.thickness_m) / 2 : 0;
  const tex = materials.get('curb');   // concrete_floor_01 – sawn grey stone look (stone.json display)
  const mk = (tint, vc = true) => { const m = tex.clone(); m.map = null; m.color.set(tint); m.vertexColors = vc; m.side = THREE.FrontSide; return m; };
  const plain = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const plasterMat = (() => { const m = (materials.get('plasterExterior') || tex).clone(); m.map = null; m.color.set(PL.tint); m.vertexColors = false; m.side = THREE.FrontSide; return m; })();
  const shade = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return 1 + (x - Math.floor(x) - 0.5) * 2 * DS.variation; };   // deterministic, per stone

  // walls from their low (west) end; the course levels are one for all
  const W = items.map(it => {
    const w = pv.find(x => x.id === it.owner), [a, b] = [it.b, it.a], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, [nx, ny] = it.normal;
    return { id: it.owner, w, a, L, ux, uy, nx, ny, top: H0 + (w ? w.topRel : it.z1), street: (u) => ground.heightAt(a[0] + ux * u + nx * (face + 0.01), a[1] + uy * u + ny * (face + 0.01), 'env') };
  }).sort((p, q) => p.a[0] - q.a[0]);
  for (const w of W) w.sOff = S.corner?.owner === w.id ? tile.length_m - w.L : 0;   // stones start whole: at the corner, else at the west end
  let low = Infinity; for (const w of W) for (let u = 0; u <= w.L; u += 0.05) low = Math.min(low, w.street(u));
  const datum = low + HT.rule_m;

  const pt = (w, u, z, d) => [X(w.a[0] + w.ux * u + w.nx * d), z - H0, Z(w.a[1] + w.uy * u + w.ny * d)];
  // block in the wall plane: u0…u1, bottom zb0 → zb1, top zt, from d0 to d1 outwards
  const block = (w, u0, u1, zb0, zb1, zt, d0, d1, c = 1) => {
    const f = [pt(w, u0, zb0, d1), pt(w, u1, zb1, d1), pt(w, u1, zt, d1), pt(w, u0, zt, d1)], b = [pt(w, u0, zb0, d0), pt(w, u1, zb1, d0), pt(w, u1, zt, d0), pt(w, u0, zt, d0)];
    const faces = [[f[0], f[1], f[2], f[3]], [b[1], b[0], b[3], b[2]], [f[3], f[2], b[2], b[3]], [b[0], b[1], f[1], f[0]], [b[0], f[0], f[3], b[3]], [f[1], b[1], b[2], f[2]]];
    const pos = [], uv = [], col = [], v = (p) => new THREE.Vector3(...p);
    for (const q of faces) {
      const L1 = v(q[1]).distanceTo(v(q[0])), L2 = v(q[3]).distanceTo(v(q[0]));
      for (const [p, s, t] of [[q[0], 0, 0], [q[1], L1, 0], [q[2], L1, L2], [q[0], 0, 0], [q[2], L1, L2], [q[3], 0, L2]]) { pos.push(...p); uv.push(s + u0, t + zb0); col.push(c, c, c); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  };
  const rod = (w, u, z, d0, d1, dia) => { const g = new THREE.CylinderGeometry(dia / 2, dia / 2, d1 - d0, 14);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(w.nx, 0, -w.ny).normalize()));
    return g.translate(...pt(w, u, z, (d0 + d1) / 2)); };
  const mesh = (geos, mat) => { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = m.receiveShadow = true; return m; };
  const tileMat = mk(DS.tint), copMat = mk(DS.copingTint), sealMat = plain(DS.sealTint), groutMat = plain(DS.groutTint), capMat = plain(DS.plugTint);

  // coping, centred on the wall; whole stone at the corner, then on along the parking side
  const cops = []; let nCop = 0, k = 0;
  for (const w of W) {
    const ov = half(w.w), corner = S.corner?.owner === w.id, runs = [{ w, L: w.L, from: corner ? w.L + ov : 0, dir: corner ? -1 : 1, len: w.L + (corner ? ov : 0) }];
    if (corner) { const [p, q] = [S.corner.legFrom, S.corner.legTo], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const lw = { a: p, ux: (q[0] - p[0]) / L, uy: (q[1] - p[1]) / L, nx: S.corner.normal[0], ny: S.corner.normal[1] }, skip = w.w.thickness_m + ov + J;
      runs.push({ w: lw, from: skip, dir: 1, len: L - skip }); }
    for (const r of runs) for (let t = 0; t < r.len - 1e-6; t += cp.length_m + J) {
      const e = Math.min(r.len, t + cp.length_m), [u0, u1] = r.dir > 0 ? [r.from + t, r.from + e] : [r.from - e, r.from - t];
      cops.push(block(r.w, u0, u1, w.top - cp.thickness_m, w.top - cp.thickness_m, w.top, ov - cp.width_m, ov, shade(k++))); nCop++;
    }
  }

  const kg = stoneWeight(tile), base = { floor: 'site', step: 'cladding' }, out = [];
  const common = [['אבן', `${st.name} · ${tile.type}`], ['אריח', `${tile.label} ס"מ · מק"ט ${tile.sku} · ${tile.maker} · כ-${kg.toFixed(1)} ק"ג`], ['קופינג', `${cp.label} · מק"ט ${cp.sku} · ${nCop} אבנים`],
    ['פוגה', st.jointNote], ['הנחה', st.bondSource], ['שכבות', `${S.backing.layers.map(l => `${l.name} ${cm(l.thickness_m)} ס"מ`).join(' + ')} + אבן ${cm(tile.thickness_m)} = ${cm(face)} ס"מ מהבטון`],
    ['עוגן', A.name], ['רשת', S.backing.mesh]];
  const make = (mode) => {
    const rule = mode === 'rule', tiles = [], grout = [], plaster = [], seal = [], caps = [], rows = [], anchors = []; let area = 0, plArea = 0, n = 0, whole = 0, req = 0, maxH = 0;
    for (const w of W) {
      const zc = w.top - cp.thickness_m, o = { L: w.L, sOff: w.sOff, street: w.street, tile, joint: J, bond: st.bond, embed: HT.embed_m };
      const ps = rule ? layoutRule({ ...o, datum, maxH: HT.rule_m }) : layoutFull({ ...o, top: zc });
      let vis = 0;
      for (const p of ps) {
        tiles.push(block(w, p.u0, p.u1, p.zb0, p.zb1, p.zt, back, face, shade(k++))); n++; whole += p.whole ? 1 : 0;
        grout.push(block(w, p.u0, Math.min(w.L, p.u1 + J), p.zb0 - J, p.zb1 - J, p.zt - 0.001, 0, face - DS.groutRecess_m));   // the bed behind the stone and the joints
        vis += (p.u1 - p.u0) * Math.max(0, p.zt - (Math.max(p.zb0, p.g0) + Math.max(p.zb1, p.g1)) / 2); maxH = Math.max(maxH, p.zt - Math.min(p.g0, p.g1));
        const a = anchorOf(p, A); if (a) { anchors.push({ w, ...a }); req += a.required ? 1 : 0; caps.push(rod(w, a.u, a.z, face - A.countersink_m, face + 0.0004, A.headHoleDia_m)); }
      }
      area += vis;
      if (rule) for (const s of skyline(ps, w.L)) {
        const g0 = w.street(s.u0), g1 = w.street(s.u1), z0 = s.z ?? g0, z1 = s.z ?? g1;
        plaster.push(block(w, s.u0, s.u1, z0, z1, zc, 0, PL.thickness_m)); plArea += (s.u1 - s.u0) * (zc - (z0 + z1) / 2);
        if (s.z != null) seal.push(block(w, s.u0, s.u1, s.z, s.z, s.z + DS.seal_m, PL.thickness_m, face));
      }
      rows.push([w.id, `${w.L.toFixed(2)} מ' · ראש ${coords.fmtH(w.top)} · רחוב ${coords.fmtH(w.street(0))} עד ${coords.fmtH(w.street(w.L))} · אבן ${vis.toFixed(2)} מ"ר`]);
    }
    const layer = rule ? 'claddingStone' : 'claddingStoneFull';
    const meta = (name, extra, more = {}) => ({ name, kind: 'cladding', id: layer, provisional: !rule, source: st.source, ...(rule ? { yieldsTo: 'claddingStoneFull' } : {}),
      rows: [...extra, ...rows, ...common], note: `${S.approval}. ${rule ? HT.decision : `חלופה: חורגת מהפרט (${HT.ruleSource}). דורשת אישור העירייה / אדריכל הנוף`}. קופינג: ${S.copingPlacement.rule} (זמני).`, ...more });
    const g = new THREE.Group(); g.add(mesh(tiles, tileMat), mesh(grout, groutMat), mesh(caps, capMat)); if (seal.length) g.add(mesh(seal, sealMat));
    const stat = { area: +area.toFixed(3), plaster: +plArea.toFixed(3), stones: n, whole, anchors: anchors.length, required: req, coping: nCop, maxHeight: +maxH.toFixed(3) };
    const title = rule ? 'חיפוי אבן באר שבע אפור – חומה לרחוב, לפי פרט השכונה' : 'חיפוי אבן באר שבע אפור – לכל גובה החומה (חלופה)';
    out.push([g, meta(title, [['שטח אבן גלוי', `${area.toFixed(2)} מ"ר`], ['אריחים', `${n} (${whole} שלמים, ${n - whole} חתוכים)`], ['עוגנים', `${anchors.length}, מהם חובה (מעל ${A.adhesiveOnlyBelow_m} מ'): ${req}`], ['גובה האבן מעל הרחוב', `עד ${cm(maxH, 0)} ס"מ`]], { stat }), { ...base, layer }]);
    out.push([mesh(cops, copMat), meta(`קופינג באר שבע אפור ${cp.label} – ראש החומה לרחוב`, [['אבני קופינג', `${nCop}`]]), { ...base, layer }]);
    if (plaster.length) out.push([mesh(plaster, plasterMat), { ...meta('טיח מעל האבן – חומה לרחוב', [['שטח טיח', `${plArea.toFixed(2)} מ"ר`], ['גוון', `לבחירתך: ${PL.options.join(' / ')} (${PL.maker}). טרם נבחר, הגוון במודל להמחשה`]]), provisional: true, source: PL.source }, { ...base, layer }]);
    // anchors, drawn through the stone
    const thru = (c, order) => { const m = plain(c, { depthTest: false, transparent: true, metalness: 0.3 }); m.userData.order = order; return m; }, d1 = face - A.countersink_m, d0 = d1 - A.length_m;
    const ny = mesh(anchors.map(a => rod(a.w, a.u, a.z, d0, d1, A.plugDia_m)), thru(DS.nylonTint)), sc = mesh(anchors.map(a => rod(a.w, a.u, a.z, d1 - 0.004, d1, A.headHoleDia_m * 0.9)), thru(DS.steelTint));
    ny.renderOrder = 20; sc.renderOrder = 21; const ag = new THREE.Group(); ag.add(ny, sc);
    out.push([ag, { name: `עוגני החיפוי – ${rule ? 'אבן 65 ס"מ' : 'אבן לכל הגובה (חלופה)'}`, kind: 'claddingAnchor', id: 'claddingAnchors', provisional: true, ...(rule ? { yieldsTo: 'claddingStoneFull' } : { onlyWith: 'claddingStoneFull' }), source: A.source,
      rows: [['כמות', `${anchors.length}`], ['חובה לפי התקן', `${req}`], ['עוגן', A.name], ['עומק בבטון', `${cm(-d0)} ס"מ (מינימום ${cm(A.minEmbed_m)})`], ['אורך', A.lengthWhy], ['כוח שליפה', `לפחות ${A.pullOut_N} ניוטון`], ['משקל אבן', `כ-${kg.toFixed(1)} ק"ג, צלע ${cm(tile.length_m, 0)} ס"מ: עוגן אחד מספיק (שני עוגנים: ${A.secondIf})`]], note: `${A.rule}. ${A.headWhy}.` }, { ...base, layer: 'claddingAnchors' }]);
  };
  make('rule'); make('full');

  // the layers pulled apart in front of the wall (display only)
  const D = DS.detail, w = W.find(x => x.id === D.owner);
  if (w) {
    const g = new THREE.Group(), P = tile.length_m + J, M = tile.height_m + J, zt = w.street(D.from_m) + HT.rule_m + 0.1, zb = zt - 2 * M + J; let d = face + D.gap_m, i = 0;
    const label = (t, u, z, dd) => { const el = document.createElement('div'); el.className = 'lbl'; el.style.direction = 'rtl'; el.textContent = t; const o = new CSS2DObject(el); o.position.set(...pt(w, u, z, dd)); o.userData.annotation = true; g.add(o); };
    const x0 = D.from_m, x1 = x0 + D.width_m, at = () => x0 + i * D.step_m;   // each layer starts a step further on, so the one behind it is seen
    const put = (name, t, geos, mat) => { g.add(mesh(geos(d, d + t), mat)); label(name, at() + D.step_m / 2, zt + 0.12 + (i % 2) * 0.14, d + t); d += t + D.gap_m; i++; };
    put('1 · בטון החומה, 28 יום, נקי', 0.02, (p, q) => [block(w, at(), x1, zb, zb, zt, p, q)], plain(D.colors.concrete));
    for (const [n, l] of S.backing.layers.entries()) put(`${n + 2} · ${l.name} – ${cm(l.thickness_m)} ס"מ`, l.thickness_m, (p, q) => [block(w, at(), x1, zb, zb, zt, p, q)], plain(D.colors[l.id]));
    const hs = []; const stones = (p, q) => { const o = [], X0 = at(), wd = x1 - X0;
      for (let r = 0; r < 2; r++) for (let s = r ? -P / 2 : 0; s < wd; s += P) { const u0 = Math.max(0, s), u1 = Math.min(wd, s + tile.length_m); if (u1 - u0 < 0.05) continue;
        o.push(block(w, X0 + u0, X0 + u1, zt - r * M - tile.height_m, zt - r * M - tile.height_m, zt - r * M, p, q, shade(k++))); if (u1 - u0 >= A.minPiece_m) hs.push([X0 + (u0 + u1) / 2, zt - r * M - tile.height_m / 2]); }
      return o; };
    put(`4 · אבן ${tile.label}, פוגה ${cm(J)} ס"מ, קידוח במרכז`, tile.thickness_m, stones, tileMat);
    const holes = d - D.gap_m; g.add(mesh(hs.map(([u, z]) => rod(w, u, z, holes - 0.001, holes + 0.0006, A.headHoleDia_m)), plain('#2a2a2a')));
    g.add(mesh(hs.map(([u, z]) => rod(w, u, z, d, d + A.length_m, A.plugDia_m)), plain(DS.nylonTint)), mesh(hs.map(([u, z]) => rod(w, u, z, d + A.length_m - 0.004, d + A.length_m + 0.012, A.screwDia_m * 1.9)), plain(DS.steelTint, { metalness: 0.7, roughness: 0.35 })));
    label(`5 · עוגן Ø${cm(A.plugDia_m) * 10}×${cm(A.length_m) * 10} עם בורג פלב"ם 316, אחד במרכז כל אבן`, x1 - 0.5, zb - 0.08, d + A.length_m);
    out.push([g, { name: 'פירוק שכבות החיפוי (להמחשה)', kind: 'claddingDetail', id: 'claddingDetail', provisional: true, source: `${st.source}; ${A.source}`,
      rows: A.steps.map((t, n) => [`שלב ${n + 1}`, t]), note: `תצוגה בלבד: השכבות מורחקות זו מזו מול החומה. ${S.backing.mesh}.` }, { ...base, layer: 'claddingDetail' }]);
  }
  return out;
}
