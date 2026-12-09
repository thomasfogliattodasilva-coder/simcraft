// Vista 3D: peça, seleção de faces, símbolos de fixação/carga, mapa de cores e sonda.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COL = { base: [0.78, 0.8, 0.83], hover: [1, 0.72, 0.3], sel: [0.24, 0.55, 0.99], fix: [0.3, 0.75, 0.38], load: [0.72, 0.3, 0.94] };

/** Mapa de cores arco-íris (azul → vermelho), t em 0..1 */
export function rainbow(t) {
  t = Math.min(1, Math.max(0, t));
  const stops = [[0, 0, 0, 1], [0.25, 0, 1, 1], [0.5, 0, 1, 0], [0.75, 1, 1, 0], [1, 1, 0, 0]];
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const a = stops[i - 1], b = stops[i], k = (t - a[0]) / (b[0] - a[0]);
    return [a[1] + k * (b[1] - a[1]), a[2] + k * (b[2] - a[2]), a[3] + k * (b[3] - a[3])];
  }
  return [1, 0, 0];
}

export class Viewer {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    host.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1e6);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    this.controls.zoomToCursor = true;
    this.controls.enableDamping = false;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.6));
    this.key = new THREE.DirectionalLight(0xffffff, 1.6); this.camera.add(this.key); this.key.position.set(1, 2, 3);
    this.scene.add(this.camera);
    this.groups = { model: new THREE.Group(), glyphs: new THREE.Group(), wire: new THREE.Group(), marks: new THREE.Group() };
    Object.values(this.groups).forEach(g => this.scene.add(g));
    this.raycaster = new THREE.Raycaster();
    this.onPick = null; this.onHover = null; this.pickEnabled = false;
    this.hoverFace = -1;
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.installPointer();
    this.onFrame = null; let lastCam = '';
    const loop = () => {
      this.renderer.render(this.scene, this.camera);
      const key = this.camera.matrixWorld.elements.join(',') + this.host.clientWidth + 'x' + this.host.clientHeight;
      if (key !== lastCam) { lastCam = key; if (this.onFrame) this.onFrame(); }
      requestAnimationFrame(loop);
    };
    loop();
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px'; this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  installPointer() {
    const el = this.renderer.domElement;
    let down = null, raf = 0;
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, b: e.button }; });
    el.addEventListener('pointerup', e => {
      if (down && down.b === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
        const hit = this.pick(e);
        if (this.onPick) this.onPick(hit, e);
      }
      down = null;
    });
    el.addEventListener('pointermove', e => {
      if (!this.pickEnabled || e.buttons) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { const hit = this.pick(e); this.setHover(hit ? hit.face : -1); });
    });
    el.addEventListener('pointerleave', () => this.setHover(-1));
  }

  pick(e) {
    if (!this.pickMesh) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(p, this.camera);
    const target = this.resultMode ? this.mesh : this.pickMesh;
    const hits = this.raycaster.intersectObject(target, false);
    if (!hits.length) return null;
    const h = hits[0];
    if (target === this.mesh) {
      const tri = h.faceIndex, idx = this.mesh.geometry.index.array;
      return { face: this.dispFace[idx[3 * tri]], point: h.point, tri, verts: [idx[3 * tri], idx[3 * tri + 1], idx[3 * tri + 2]], display: true };
    }
    return { face: this.model.triFace[h.faceIndex], point: h.point };
  }

  // ---------------------------------------------------------------- modelo
  /** Cria a malha de exibição: vértices duplicados por face (cantos vivos) e subdividida para o mapa de cores. */
  setModel(model) {
    for (const g of Object.values(this.groups)) g.clear();
    this.model = model;
    const { verts: v, tris: t, triFace } = model, nt = t.length / 3;
    const box = new THREE.Box3();
    for (let i = 0; i < v.length; i += 3) box.expandByPoint(new THREE.Vector3(v[i], v[i + 1], v[i + 2]));
    this.box = box; this.diag = box.getSize(new THREE.Vector3()).length();
    // normais suaves dentro de cada face
    const vn = new Map(); // chave face:vértice → normal
    const tn = [];
    for (let i = 0; i < nt; i++) {
      const a = 3 * t[3 * i], b = 3 * t[3 * i + 1], c = 3 * t[3 * i + 2];
      const n = new THREE.Vector3().crossVectors(new THREE.Vector3(v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]), new THREE.Vector3(v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]));
      tn.push(n);
      for (const k of [t[3 * i], t[3 * i + 1], t[3 * i + 2]]) { const key = triFace[i] + ':' + k; const m = vn.get(key); if (m) m.add(n); else vn.set(key, n.clone()); }
    }
    vn.forEach(n => n.normalize());
    // subdivisão
    const hd = this.diag / 140;
    let budget = 0; for (let i = 0; i < nt; i++) budget += this.subdivN(i, hd) ** 2;
    const sc = budget > 400000 ? Math.sqrt(budget / 400000) : 1;
    const pos = [], nor = [], fac = [], idx = [];
    const order = Array.from({ length: nt }, (_, i) => i).sort((p, q) => triFace[p] - triFace[q]);
    this.faceRange = new Map();
    for (const i of order) {
      const f = triFace[i], n = this.subdivN(i, hd * sc), base = pos.length / 3;
      const ids = [t[3 * i], t[3 * i + 1], t[3 * i + 2]];
      const P = ids.map(k => [v[3 * k], v[3 * k + 1], v[3 * k + 2]]), N = ids.map(k => vn.get(f + ':' + k));
      for (let r = 0; r <= n; r++) for (let s = 0; s <= n - r; s++) {
        const b1 = r / n, b2 = s / n, b0 = 1 - b1 - b2;
        for (let d = 0; d < 3; d++) pos.push(b0 * P[0][d] + b1 * P[1][d] + b2 * P[2][d]);
        nor.push(b0 * N[0].x + b1 * N[1].x + b2 * N[2].x, b0 * N[0].y + b1 * N[1].y + b2 * N[2].y, b0 * N[0].z + b1 * N[1].z + b2 * N[2].z);
        fac.push(f);
      }
      const row = r => base + r * (n + 1) - (r * (r - 1)) / 2; // início da linha r
      for (let r = 0; r < n; r++) for (let s = 0; s < n - r; s++) {
        const a = row(r) + s, b = row(r + 1) + s, c = a + 1;
        idx.push(a, b, c);
        if (s < n - r - 1) idx.push(c, b, b + 1);
      }
      const rg = this.faceRange.get(f); const end = pos.length / 3;
      if (rg) rg[1] = end; else this.faceRange.set(f, [base, end]);
    }
    this.dispFace = Int32Array.from(fac);
    const nv = pos.length / 3;
    const geo = new THREE.BufferGeometry();
    this.basePos = Float32Array.from(pos);
    geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nor), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    geo.setIndex(nv > 65535 ? new THREE.BufferAttribute(Uint32Array.from(idx), 1) : new THREE.BufferAttribute(Uint16Array.from(idx), 1));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    this.groups.model.add(this.mesh);
    // malha de seleção (triângulos originais)
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(v), 3));
    pg.setIndex(new THREE.BufferAttribute(Uint32Array.from(t), 1));
    this.pickMesh = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ visible: false }));
    this.pickMesh.visible = true; this.groups.model.add(this.pickMesh);
    // arestas entre faces
    const edges = new Map(), seg = [];
    for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) {
      const p = t[3 * i + k], q = t[3 * i + (k + 1) % 3], key = p < q ? p + '_' + q : q + '_' + p;
      const prev = edges.get(key);
      if (prev === undefined) edges.set(key, i); else { if (triFace[prev] !== triFace[i]) seg.push(p, q); edges.set(key, -2); }
    }
    edges.forEach((val, key) => { if (val >= 0) { const [p, q] = key.split('_').map(Number); seg.push(p, q); } });
    this.edgeIdx = seg;
    const ep = new Float32Array(seg.length * 3); seg.forEach((k, j) => { ep[3 * j] = v[3 * k]; ep[3 * j + 1] = v[3 * k + 1]; ep[3 * j + 2] = v[3 * k + 2]; });
    this.edgeBase = ep;
    const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep.slice(), 3));
    this.edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x1b1f26 }));
    this.groups.model.add(this.edges);
    this.deformed = false;
    this.paintFaces(new Map());
    this.fit('iso');
  }

  subdivN(i, hd) {
    const { verts: v, tris: t } = this.model;
    const a = 3 * t[3 * i], b = 3 * t[3 * i + 1], c = 3 * t[3 * i + 2];
    const L = Math.max(Math.hypot(v[a] - v[b], v[a + 1] - v[b + 1], v[a + 2] - v[b + 2]), Math.hypot(v[b] - v[c], v[b + 1] - v[c + 1], v[b + 2] - v[c + 2]), Math.hypot(v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]));
    return Math.min(40, Math.max(1, Math.ceil(L / hd)));
  }

  /** Pontos onde os resultados são amostrados: vértices de exibição + pontas das arestas. */
  samplePoints() {
    const a = this.basePos, b = this.edgeBase, out = new Float64Array(a.length + b.length);
    out.set(a); out.set(b, a.length); return out;
  }

  // ---------------------------------------------------------------- cores
  /** Pinta faces: colors = Map(face → [r,g,b]) sobre a cor base. */
  paintFaces(colors) {
    this.faceColors = colors; this.resultMode = false;
    const c = this.mesh.geometry.attributes.color.array;
    for (let i = 0; i < this.dispFace.length; i++) { const col = (this.dispFace[i] === this.hoverFace && this.pickEnabled) ? COL.hover : colors.get(this.dispFace[i]) || COL.base; c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2]; }
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
  setHover(f) {
    if (f === this.hoverFace) return;
    const old = this.hoverFace; this.hoverFace = f;
    if (this.resultMode) return;
    const c = this.mesh.geometry.attributes.color.array;
    for (const face of [old, f]) {
      const r = this.faceRange.get(face); if (!r) continue;
      const col = face === f && this.pickEnabled ? COL.hover : this.faceColors.get(face) || COL.base;
      for (let i = r[0]; i < r[1]; i++) { c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2]; }
    }
    this.mesh.geometry.attributes.color.needsUpdate = true;
    this.renderer.domElement.style.cursor = f >= 0 ? 'pointer' : '';
    if (this.onHover) this.onHover(f);
  }
  static get COL() { return COL; }

  /** Mapa de resultados: values por vértice de exibição; range [min,max]; colorFn opcional */
  paintResult(values, min, max, colorFn) {
    this.resultMode = true;
    const c = this.mesh.geometry.attributes.color.array, span = max - min || 1;
    for (let i = 0; i < this.dispFace.length; i++) {
      const col = colorFn ? colorFn(values[i]) : rainbow((values[i] - min) / span);
      c[3 * i] = col[0]; c[3 * i + 1] = col[1]; c[3 * i + 2] = col[2];
    }
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }

  /** Forma deformada: U (3 por ponto amostrado, na ordem de samplePoints). */
  setDeformation(U, scale) {
    const p = this.mesh.geometry.attributes.position.array, b = this.basePos, nv = b.length / 3;
    for (let i = 0; i < b.length; i++) p[i] = b[i] + (U ? scale * U[i] : 0);
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.computeBoundingSphere(); this.mesh.geometry.computeBoundingBox();
    const e = this.edges.geometry.attributes.position.array, eb = this.edgeBase;
    for (let i = 0; i < eb.length; i++) e[i] = eb[i] + (U ? scale * U[3 * nv + i] : 0);
    this.edges.geometry.attributes.position.needsUpdate = true;
    this.deformed = !!U && scale !== 0;
    this.groups.glyphs.visible = !this.deformed;
  }

  // ---------------------------------------------------------------- símbolos
  clearGlyphs() { this.groups.glyphs.clear(); }
  /** Setas sobre as faces. kind: fixed|roller|force|pressure ; dir opcional (força em direção fixa) */
  addGlyphs(faces, kind, opts = {}) {
    const { verts: v, tris: t, triFace } = this.model, set = new Set(faces), L = this.diag * 0.05;
    const cand = []; let total = 0;
    for (let i = 0; i < t.length / 3; i++) if (set.has(triFace[i])) {
      const a = 3 * t[3 * i], b = 3 * t[3 * i + 1], c = 3 * t[3 * i + 2];
      const u = new THREE.Vector3(v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]), w = new THREE.Vector3(v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]);
      const n = new THREE.Vector3().crossVectors(u, w), area = n.length() / 2; n.normalize();
      total += area; cand.push({ i, area, n, a, b, c });
    }
    if (!cand.length) return;
    let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const count = Math.min(24, Math.max(4, Math.round(cand.length / 2)));
    const color = kind === 'fixed' || kind === 'roller' ? 0x2fa84f : kind === 'pressure' ? 0xd9343a : 0x9b30d9;
    for (let k = 0; k < count; k++) {
      let r = rnd() * total, cnd = cand[0];
      for (const x of cand) { r -= x.area; if (r <= 0) { cnd = x; break; } }
      let s1 = rnd(), s2 = rnd(); if (s1 + s2 > 1) { s1 = 1 - s1; s2 = 1 - s2; }
      const P = new THREE.Vector3(...[0, 1, 2].map(d => v[cnd.a + d] + s1 * (v[cnd.b + d] - v[cnd.a + d]) + s2 * (v[cnd.c + d] - v[cnd.a + d])));
      let dir;
      if (kind === 'fixed' || kind === 'roller' || kind === 'pressure' || !opts.dir) dir = cnd.n.clone().negate();
      else dir = new THREE.Vector3(...opts.dir).normalize();
      if (opts.reverse) dir.negate();
      const from = P.clone().addScaledVector(dir, -L);
      const arrow = new THREE.ArrowHelper(dir, from, L, color, L * 0.35, L * 0.22);
      this.groups.glyphs.add(arrow);
      if (kind === 'fixed') { // disco na ponta, como "engastado"
        const disc = new THREE.Mesh(new THREE.CircleGeometry(L * 0.18, 16), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
        disc.position.copy(from); disc.lookAt(from.clone().add(dir)); this.groups.glyphs.add(disc);
      }
      if (kind === 'roller') {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(L * 0.14, 12, 8), new THREE.MeshBasicMaterial({ color }));
        ball.position.copy(from); this.groups.glyphs.add(ball);
      }
    }
  }
  addGravityGlyph(dir) {
    const c = this.box.getCenter(new THREE.Vector3()), d = new THREE.Vector3(...dir).normalize(), L = this.diag * 0.25;
    this.groups.glyphs.add(new THREE.ArrowHelper(d, c.clone().addScaledVector(d, -L / 2), L, 0xd98a1f, L * 0.2, L * 0.1));
  }

  // ---------------------------------------------------------------- malha e marcadores
  setWire(seg) {
    this.groups.wire.clear();
    if (!seg) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(seg, 3));
    this.groups.wire.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x0b1a3a, transparent: true, opacity: 0.55 })));
  }
  showWire(on) { this.groups.wire.visible = on; }
  clearMarks() { this.groups.marks.clear(); }
  addMark(p, color = 0xffffff) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(this.diag * 0.006, 12, 8), new THREE.MeshBasicMaterial({ color, depthTest: false }));
    s.position.copy(p); s.renderOrder = 10; this.groups.marks.add(s);
  }

  // ---------------------------------------------------------------- câmera
  fit(view = 'iso') {
    const c = this.box.getCenter(new THREE.Vector3()), d = this.diag;
    const dirs = { iso: [1, -1, 0.8], front: [0, -1, 0], back: [0, 1, 0], top: [0, 0, 1], bottom: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0] };
    const v = new THREE.Vector3(...(dirs[view] || dirs.iso)).normalize();
    if (view === 'top' || view === 'bottom') this.camera.up.set(0, 1, 0); else this.camera.up.set(0, 0, 1);
    const dist = d / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.15;
    this.camera.position.copy(c).addScaledVector(v, dist);
    this.camera.near = d / 1000; this.camera.far = d * 100; this.camera.updateProjectionMatrix();
    this.controls.target.copy(c); this.controls.update();
  }
  /** Projeta um ponto 3D em pixels da tela (para etiquetas). */
  toScreen(p) {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.camera);
    return { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight, visible: v.z < 1 };
  }
  screenshot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
}
