import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

// Renderer, scene, camera, controls, HDRI environment, sun light with soft shadows, GTAO ambient occlusion.
export class Viewer {
  constructor(container, display, { hdri, mobile }) {
    this.container = container;
    this.display = display;
    this.mobile = mobile;
    this.updaters = [];
    this.needsRender = true;

    // WebGL may be refused on a busy tablet / phone (GPU memory taken by other tabs): fall back to lighter settings
    // before giving up (Avihai 08.11: "Error creating WebGL context")
    const tries = [{ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' },
      { antialias: false, preserveDrawingBuffer: true, powerPreference: 'default' },
      { antialias: false, preserveDrawingBuffer: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }];
    let r = null, lastErr = null;
    for (const [i, o] of tries.entries()) {
      try { r = new THREE.WebGLRenderer(o); this.lite = i > 0; break; } catch (e) { lastErr = e; }
    }
    if (!r) throw Object.assign(new Error('webgl'), { webgl: true, cause: lastErr });
    this.renderer = r;
    r.setPixelRatio(Math.min(window.devicePixelRatio, this.lite ? 1 : display.sharp[mobile ? 'mobilePixelRatio' : 'pixelRatio']));   // phones were drawn at 1.25 and looked blurred (Avihai 25.12.2026)
    r.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('house3d-glLost')); });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.localClippingEnabled = true;
    container.appendChild(r.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'label-layer';
    container.appendChild(this.labels.domElement);

    this.scene = new THREE.Scene();
    const c = display.camera;
    this.camera = new THREE.PerspectiveCamera(c.fov, 1, c.near, c.far);
    this.camera.position.set(-35, 32, 38);

    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(c.maxPolarAngle_deg ?? 89.1);   // display.json: 179 = the camera can go below ground (Avihai 11.12.2026)
    this.controls.target.set(0, 0, 0);
    this.controls.addEventListener('change', () => this.invalidate());

    // sun
    const s = display.sun;
    this.sun = new THREE.DirectionalLight(0xffffff, s.intensity);
    this.sun.castShadow = true;
    const sz = mobile ? Math.min(1024, s.shadowMapSize) : s.shadowMapSize;   // tablets / phones: less GPU memory (WebGL was blocked after GPU crashes, 08.11)
    this.sun.shadow.mapSize.set(sz, sz);
    const ext = s.shadowExtent_m;
    Object.assign(this.sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 600 });
    this.sun.shadow.radius = s.shadowRadius;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    // background: a soft light-blue gradient (display.json sky – Avihai 06.12.2026); the HDRI still lights the scene
    const sky = display.sky || { mode: 'hdri' };
    if (sky.mode !== 'hdri') {
      // the whole frame is tone-mapped (ACES, OutputPass): the gradient is stored pre-inverted, so the screen shows the colours given
      const exp = r.toneMappingExposure / 0.6;
      const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
      const aces = ([x, y, z]) => {
        const a = [0.59719 * x + 0.35458 * y + 0.04823 * z, 0.07600 * x + 0.90834 * y + 0.01566 * z, 0.02840 * x + 0.13383 * y + 0.83777 * z].map(v => fit(v * exp));
        return [1.60475 * a[0] - 0.53108 * a[1] - 0.07367 * a[2], -0.10208 * a[0] + 1.10813 * a[1] - 0.00605 * a[2], -0.00327 * a[0] - 0.07276 * a[1] + 1.07602 * a[2]];
      };
      const inv = (hex) => {   // linear input whose ACES output = the colour (fixed point, per channel)
        const t = new THREE.Color(hex), T = [t.r, t.g, t.b]; let x = [...T];
        for (let k = 0; k < 60; k++) { const o = aces(x); x = x.map((v, c) => Math.max(1e-4, v * Math.min(4, Math.max(0.25, T[c] / Math.max(o[c], 1e-5))))); }
        return x;
      };
      const A = inv(sky.top), B = inv(sky.horizon || sky.top), n = 128, d = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { const f = i / (n - 1); for (let c = 0; c < 3; c++) d[i * 4 + c] = B[c] + (A[c] - B[c]) * f; d[i * 4 + 3] = 1; }   // row 0 = bottom (horizon)
      const bg = new THREE.DataTexture(d, 1, n, THREE.RGBAFormat, THREE.FloatType);
      bg.colorSpace = THREE.LinearSRGBColorSpace; bg.magFilter = bg.minFilter = THREE.LinearFilter; bg.needsUpdate = true;
      this.scene.background = bg;
    }
    // environment (HDRI)
    const useEnv = (tex) => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(r);
      this.scene.environment = pmrem.fromEquirectangular(tex).texture;
      this.scene.environmentIntensity = s.ambientEnvIntensity;
      if (sky.mode === 'hdri') { this.scene.background = tex; this.scene.backgroundIntensity = 0.9; }
      pmrem.dispose();
      this.invalidate();
    };
    // hosts that do not serve .hdr files (e.g. the Claude artifact page) get the same bytes as base64 text: <hdri>.b64.txt
    const fromBase64 = async () => {
      const txt = await (await fetch(hdri + '.b64.txt')).text();
      const bin = atob(txt.trim()); const buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      const td = new HDRLoader().parse(buf.buffer);
      const tex = new THREE.DataTexture(td.data, td.width, td.height, THREE.RGBAFormat, td.type);
      tex.colorSpace = THREE.LinearSRGBColorSpace; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.flipY = true; tex.needsUpdate = true;
      return tex;
    };
    this.hdriReady = new Promise((resolve) => {
      new HDRLoader().load(hdri, (tex) => { useEnv(tex); resolve(); }, undefined,
        () => fromBase64().then(useEnv).catch((e) => console.error('HDRI', e)).finally(resolve));
    });

    // post-processing
    // a stencil buffer in the post-processing target: the section fill (js/tools/section.js) counts the cut solids in it
    { const sz = r.getSize(new THREE.Vector2()), pr = r.getPixelRatio();
      const rt = new THREE.WebGLRenderTarget(sz.x * pr, sz.y * pr, { type: THREE.HalfFloatType, stencilBuffer: true, samples: this.lite ? 0 : display.sharp[mobile ? 'mobileSamples' : 'samples'] });
      // samples: the picture goes through this target, so the smooth edges have to be asked for here – the renderer's own antialias does nothing for it
      rt.texture.name = 'EffectComposer.rt1';
      this.composer = new EffectComposer(r, rt); }
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const ao = display.ao;
    this.gtao = new GTAOPass(this.scene, this.camera, 512, 512);
    this.gtao.updateGtaoMaterial({ radius: ao.radius, distanceFallOff: ao.distanceFallOff, thickness: ao.thickness });
    this.gtao.blendIntensity = ao.blendIntensity;
    // the AO depth / normal pass draws every mesh with one override material: front faces only by default, so a thin
    // double-sided sheet (plaster, waterproofing) seen from its back was skipped and the blocks / beam edges behind it
    // showed through as dark lines (12.11.2026). Both sides, as the meshes themselves are drawn.
    this.gtao.normalMaterial.side = THREE.DoubleSide;
    // the section-fill stencil helpers draw nothing themselves: kept out of the AO normal / depth pass
    { const g = this.gtao, ov = g._overrideVisibility.bind(g);
      g._overrideVisibility = () => { ov(); this.scene.traverse(o => { if ((o.userData.sectionCap || o.userData.noAO) && o.visible) { o.visible = false; g._visibilityCache.push(o); } }); }; }
    this.gtao.enabled = ao.enabled && !mobile;
    this.composer.addPass(this.gtao);
    this.composer.addPass(new OutputPass());

    this.controls.addEventListener('start', () => { this.flying = null; });
    this.timer = new THREE.Timer();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      this.timer.update(); const dt = Math.min(this.timer.getDelta(), 0.1);
      let active = false;
      for (const u of this.updaters) active = u(dt) || active;
      if (this.controls.enabled && this.controls.update()) active = true;
      if ((this.needsRender || active) && !this.paused) {   // paused: a remote on a phone, where the house is not on the screen
        this.needsRender = false;
        this.composer.render();
        this.beforeLabels?.();
        this.labels.render(this.scene, this.camera);
        this.afterRender?.();
      }
    };
    loop();
  }
  invalidate() { this.needsRender = true; }
  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.camera.aspect = w / Math.max(h, 1);
    // the floating panel covers part of the picture (ui.js setPanel): shift the view so the model stays in the middle of the free part
    const d = this.dock || {}; if (d.right || d.bottom) this.camera.setViewOffset(w, h, (d.right || 0) / 2, (d.bottom || 0) / 2, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.labels.setSize(w, h);
    this.resolution = new THREE.Vector2(w, h);
    this.onResize?.(w, h);
    this.invalidate();
  }
  setAO(on) { this.gtao.enabled = on; this.invalidate(); }
  setShadows(on) {
    this.renderer.shadowMap.enabled = on;
    this.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
    this.invalidate();
  }
  fitShadowTo(center, radius) {
    const sc = this.sun.shadow.camera;
    sc.left = -radius; sc.right = radius; sc.top = radius; sc.bottom = -radius;
    sc.updateProjectionMatrix();
    this.shadowCenter = center.clone();
  }
  flyTo(target, position, ms = 700) {
    const t0 = performance.now(), id = this.flying = {};   // one flight at a time: a new one, or a drag, takes over
    const p0 = this.camera.position.clone(), q0 = this.controls.target.clone();
    const step = () => {
      if (this.flying !== id) return;
      const k = Math.min(1, (performance.now() - t0) / ms);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.camera.position.lerpVectors(p0, position, e);
      this.controls.target.lerpVectors(q0, target, e);
      this.invalidate();
      if (k < 1) requestAnimationFrame(step); else this.flying = null;
    };
    step();
  }
  screenshot() { this.composer.render(); return this.renderer.domElement.toDataURL('image/png'); }
}
