// SimCraft — interface (estudo, árvore, PropertyManager, faixa de opções, resultados).
import { Viewer, rainbow } from './viewer.js';
import { loadModel } from './loaders.js';
import { meshVolume } from './fea.js';
import { MATERIALS } from './materials.js';
import { snCurve, evaluatePoint, SURFACES, RELIABILITY, MEAN_CORRECTIONS, sizeFactor } from './fatigue.js';

// ================================================================= utilidades
const $ = s => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
};
const fmt = (v, dig = 4) => {
  if (v === Infinity) return '∞';
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (Number.isInteger(v) && a < 1e12) return v.toLocaleString('pt-BR');
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential(3).replace('.', ',');
  return v.toLocaleString('pt-BR', { maximumSignificantDigits: dig });
};
const status = t => { $('#status').textContent = t; };
let uid = 1; const nid = () => uid++;
const surfaceArea = m => { const v = m.verts, t = m.tris; let A = 0; for (let i = 0; i < t.length; i += 3) { const a = 3 * t[i], b = 3 * t[i + 1], c = 3 * t[i + 2]; const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2]; A += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2; } return A; };
const minFinite = a => { let m = Infinity; for (const v of a) if (v < m) m = v; return m; };

// ícones simples (traço), desenhados aqui
const I = {
  open: '<path d="M3 7h7l2 2h9v10H3z" fill="#f2c45a" stroke="#8a6a12"/><path d="M3 10h18" stroke="#8a6a12"/>',
  study: '<rect x="4" y="3" width="16" height="18" rx="2" fill="#fff" stroke="#2f6fdb"/><path d="M7 15l3-4 3 3 4-6" stroke="#d23a3a" fill="none" stroke-width="1.8"/>',
  static: '<path d="M4 18h16" stroke="#555"/><path d="M6 18V9l6-4 6 4v9" fill="#9cc2f5" stroke="#2f6fdb"/><path d="M12 2v6" stroke="#9b30d9" stroke-width="2"/><path d="M10 6l2 3 2-3" fill="#9b30d9"/>',
  fatigue: '<path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0" fill="none" stroke="#d98a1f" stroke-width="2"/><path d="M2 20h20" stroke="#555"/>',
  material: '<rect x="4" y="5" width="16" height="14" fill="#b7bcc6" stroke="#555"/><path d="M4 9h16M4 13h16" stroke="#8a9099"/>',
  fixed: '<path d="M12 4v11" stroke="#2fa84f" stroke-width="2.2"/><path d="M8 11l4 5 4-5" fill="#2fa84f"/><path d="M5 19h14" stroke="#2fa84f" stroke-width="2.4"/><path d="M6 22l2-3M10 22l2-3M14 22l2-3" stroke="#2fa84f"/>',
  roller: '<path d="M12 4v8" stroke="#2fa84f" stroke-width="2.2"/><path d="M8 9l4 5 4-5" fill="#2fa84f"/><circle cx="8" cy="18" r="2.2" fill="none" stroke="#2fa84f" stroke-width="1.6"/><circle cx="16" cy="18" r="2.2" fill="none" stroke="#2fa84f" stroke-width="1.6"/><path d="M4 21h16" stroke="#2fa84f" stroke-width="1.6"/>',
  fixtures: '<path d="M12 3v10" stroke="#2fa84f" stroke-width="2.2"/><path d="M8 10l4 5 4-5" fill="#2fa84f"/><path d="M5 18h14" stroke="#2fa84f" stroke-width="2.4"/>',
  force: '<path d="M12 2v14" stroke="#9b30d9" stroke-width="2.4"/><path d="M7 12l5 7 5-7" fill="#9b30d9"/><path d="M4 22h16" stroke="#555"/>',
  pressure: '<path d="M6 3v10M12 3v10M18 3v10" stroke="#d23a3a" stroke-width="1.8"/><path d="M4 11l2 4 2-4M10 11l2 4 2-4M16 11l2 4 2-4" fill="#d23a3a"/><path d="M3 19h18" stroke="#555" stroke-width="2"/>',
  gravity: '<circle cx="12" cy="8" r="5" fill="#f2b65a" stroke="#a46a12"/><path d="M12 13v7" stroke="#a46a12" stroke-width="2"/><path d="M9 18l3 4 3-4" fill="#a46a12"/>',
  loads: '<path d="M12 2v13" stroke="#9b30d9" stroke-width="2.2"/><path d="M8 11l4 6 4-6" fill="#9b30d9"/><path d="M4 21h16" stroke="#555"/>',
  mesh: '<path d="M3 4h18v16H3zM3 9.3h18M3 14.6h18M9 4v16M15 4v16M3 4l6 5.3M9 9.3l6 5.3M15 14.6L21 20" fill="#e6eefb" stroke="#2f6fdb" stroke-width="1"/>',
  run: '<rect x="3" y="4" width="18" height="16" rx="2" fill="#e6eefb" stroke="#2f6fdb"/><path d="M9 8v8l7-4z" fill="#2c9a4b"/>',
  results: '<rect x="3" y="3" width="18" height="18" fill="url(#g)" stroke="#555"/><defs><linearGradient id="g" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2040ff"/><stop offset=".33" stop-color="#20e0ff"/><stop offset=".55" stop-color="#30e030"/><stop offset=".78" stop-color="#ffe020"/><stop offset="1" stop-color="#ff2020"/></linearGradient></defs>',
  stress: '<path d="M4 20c3-14 13-14 16 0" fill="url(#g2)" stroke="#555"/><defs><linearGradient id="g2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2040ff"/><stop offset=".5" stop-color="#30e030"/><stop offset="1" stop-color="#ff2020"/></linearGradient></defs>',
  disp: '<path d="M3 16h14" stroke="#888" stroke-dasharray="2 2"/><path d="M3 16c6 0 10-2 14-8" stroke="#2f6fdb" stroke-width="2" fill="none"/><path d="M17 8v8" stroke="#d23a3a" stroke-width="1.4"/>',
  fos: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="#dff3e5" stroke="#2c9a4b"/><path d="M8 12l3 3 5-6" stroke="#2c9a4b" stroke-width="2" fill="none"/>',
  probe: '<path d="M4 20l7-7" stroke="#555" stroke-width="2"/><circle cx="15" cy="9" r="5" fill="#fffbe0" stroke="#b9a64d"/><path d="M13 9h4M15 7v4" stroke="#b9a64d"/>',
  deform: '<path d="M3 17h18" stroke="#888" stroke-dasharray="2 2"/><path d="M3 17c5 0 12-2 18-9" stroke="#d23a3a" stroke-width="2" fill="none"/>',
  report: '<path d="M6 2h9l4 4v16H6z" fill="#fff" stroke="#555"/><path d="M9 10h7M9 13h7M9 16h5" stroke="#2f6fdb"/>',
  event: '<path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0" fill="none" stroke="#9b30d9" stroke-width="2"/>',
  sn: '<path d="M4 3v17h17" stroke="#555" fill="none"/><path d="M5 6c4 1 7 6 10 9h5" stroke="#d23a3a" stroke-width="2" fill="none"/>',
  life: '<circle cx="12" cy="13" r="8" fill="#fff" stroke="#555"/><path d="M12 13V8M12 13l4 2" stroke="#d23a3a" stroke-width="1.8"/>',
  damage: '<path d="M12 3l9 17H3z" fill="#ffe08a" stroke="#a46a12"/><path d="M12 9v5M12 16.5v1" stroke="#a46a12" stroke-width="2"/>',
  part: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z" fill="#c8ccd2" stroke="#555"/><path d="M4 8l8 4 8-4M12 12v8" stroke="#555" fill="none"/>',
  iso: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z" fill="none" stroke="currentColor"/><path d="M4 8l8 4 8-4M12 12v8" stroke="currentColor" fill="none"/>',
  front: '<rect x="5" y="5" width="14" height="14" fill="#9cc2f5" stroke="currentColor"/>',
  top: '<path d="M4 9l8-4 8 4-8 4z" fill="#9cc2f5" stroke="currentColor"/><path d="M4 9v6l8 4 8-4V9" fill="none" stroke="currentColor"/>',
  right: '<path d="M8 4l8 4v12l-8-4z" fill="#9cc2f5" stroke="currentColor"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" stroke="currentColor" fill="none" stroke-width="1.8"/>',
  wire: '<path d="M3 4h18v16H3zM3 12h18M12 4v16M3 4l18 16" stroke="currentColor" fill="none"/>',
  del: '<path d="M6 6l12 12M18 6L6 18" stroke="#d23a3a" stroke-width="2"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19z" fill="#fff" stroke="#555"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z" fill="#f2c45a" stroke="#8a6a12"/>',
  save: '<path d="M4 4h13l3 3v13H4z" fill="#9cc2f5" stroke="#2f6fdb"/><rect x="7" y="4" width="9" height="6" fill="#fff" stroke="#2f6fdb"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">${I[name] || ''}</svg>`;
const icon = name => h('span', { html: svg(name), style: 'display:contents' });

// ================================================================= estado
const MESH_LEVELS = [
  { label: 'Grossa', target: 6000 }, { label: 'Média-grossa', target: 12000 }, { label: 'Média', target: 25000 },
  { label: 'Fina', target: 50000 }, { label: 'Muito fina', target: 100000 },
];
const S = {
  model: null, modelName: '', modelVolume: 0,
  material: null, studies: [], active: null,
  plot: null, probe: false, probes: [], showWire: false,
  workerMesh: null, // chave da malha atual no worker
};
const viewer = new Viewer($('#canvas-host'));
let worker = null;
function newWorker() {
  if (worker) worker.terminate();
  worker = new Worker('./fea-worker.js', { type: 'module' });
  S.workerMesh = null;
  if (S.model) worker.postMessage({ cmd: 'model', verts: S.model.verts, tris: S.model.tris, triFace: S.model.triFace });
}
function callWorker(msg, onProgress, transfer = []) {
  return new Promise((res, rej) => {
    worker.onmessage = ({ data }) => {
      if (data.cmd === 'progress') return onProgress && onProgress(data);
      if (data.cmd === 'error') return rej(new Error(data.message));
      res(data);
    };
    worker.onerror = e => rej(new Error(e.message || 'Falha no processo de cálculo.'));
    worker.postMessage(msg, transfer);
  });
}
newWorker();

const study = () => S.studies.find(s => s.id === S.active);
const staticStudies = () => S.studies.filter(s => s.type === 'static');
function newStaticStudy() {
  const n = staticStudies().length + 1;
  const st = { id: nid(), type: 'static', name: 'Estático ' + n, fixtures: [], loads: [], meshLevel: 2, result: null, meshInfo: null };
  S.studies.push(st); return st;
}
function newFatigueStudy() {
  const n = S.studies.filter(s => s.type === 'fatigue').length + 1;
  const base = staticStudies()[0];
  const st = {
    id: nid(), type: 'fatigue', name: 'Fadiga ' + n, staticId: base ? base.id : null,
    event: { cycles: 1e6, loadType: 'reversed', R: -1, factor: 1 }, mean: 'goodman', eqStress: 'vm',
    surface: 'machined', reliability: 50, kbAuto: true, kb: 1, kExtra: 1, result: null,
  };
  S.studies.push(st); return st;
}

// ---- salva a configuração por peça (sem os resultados)
const storeKey = () => S.model ? `simcraft:${S.modelName}:${S.model.nFaces}:${S.model.tris.length}` : null;
function persist() {
  const k = storeKey(); if (!k) return;
  const studies = S.studies.map(s => { const { result, meshInfo, ...rest } = s; return rest; });
  try { localStorage.setItem(k, JSON.stringify({ material: S.material, studies, active: S.active })); } catch { /* sem armazenamento */ }
}
function restore() {
  const k = storeKey(); let saved = null;
  try { saved = JSON.parse(localStorage.getItem(k) || 'null'); } catch { saved = null; }
  if (saved && saved.studies && saved.studies.length) {
    S.material = saved.material; S.studies = saved.studies.map(s => ({ ...s, result: null, meshInfo: null }));
    uid = Math.max(...S.studies.flatMap(s => [s.id, ...(s.fixtures || []).map(x => x.id), ...(s.loads || []).map(x => x.id)])) + 1;
    S.active = S.studies.some(s => s.id === saved.active) ? saved.active : S.studies[0].id;
    return true;
  }
  return false;
}

// ================================================================= abrir peça
$('#open-btn').onclick = () => $('#file').click();
$('#demo-btn').onclick = () => openDemo();
$('#file').onchange = e => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = ''; };
const view = $('#view');
view.addEventListener('dragover', e => { e.preventDefault(); $('#drop-hint').classList.add('drag'); $('#drop-hint').hidden = false; });
view.addEventListener('dragleave', () => { $('#drop-hint').classList.remove('drag'); if (S.model) $('#drop-hint').hidden = true; });
view.addEventListener('drop', e => { e.preventDefault(); $('#drop-hint').classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

async function convertWithSolidCraft(name, buf) {
  let r;
  try { r = await fetch('api/convert?name=' + encodeURIComponent(name), { method: 'POST', body: buf }); } catch { r = null; }
  // Versão online (sem servidor): não há SolidCraft para converter.
  if (!r || [404, 405, 501].includes(r.status)) throw new Error('Na versão online não dá para abrir .sc ou .step. Exporte a peça para .3mf no SolidCraft (Arquivo → Exportar) e abra o .3mf aqui.');
  if (!r.ok) throw new Error((await r.text()) || 'O SolidCraft não conseguiu converter o arquivo.');
  return r.arrayBuffer();
}
async function openFile(file) {
  const ext = file.name.toLowerCase().split('.').pop();
  try {
    busy(`Abrindo ${file.name}…`);
    let buf = await file.arrayBuffer(), name = file.name;
    if (['sc', 'step', 'stp', 'iges', 'igs'].includes(ext)) { status('Convertendo com o SolidCraft…'); buf = await convertWithSolidCraft(file.name, buf); name = file.name.replace(/\.[^.]+$/, '') + '.3mf'; }
    const model = await loadModel(name, buf);
    setModel(model, file.name.replace(/\.[^.]+$/, ''));
  } catch (e) { alertBox('Não foi possível abrir', e.message); }
  finally { idle(); }
}
async function openDemo() {
  try {
    busy('Abrindo a cantoneira de exemplo…');
    // Usa a peça já pronta (demo.3mf); se faltar, pede ao servidor local para gerar.
    let r = await fetch('demo.3mf');
    if (!r.ok) r = await fetch('api/demo');
    if (!r.ok) throw new Error(await r.text());
    setModel(await loadModel('demo.3mf', await r.arrayBuffer()), 'Cantoneira (exemplo)');
  } catch (e) { alertBox('Exemplo indisponível', e.message); }
  finally { idle(); }
}

function setModel(model, name) {
  S.model = model; S.modelName = name; S.modelVolume = Math.abs(meshVolume(model.verts, model.tris));
  S.material = null; S.studies = []; S.plot = null; S.probes = [];
  $('#docname').textContent = name;
  $('#drop-hint').hidden = true;
  viewer.setModel(model);
  newWorker();
  if (!restore()) { const st = newStaticStudy(); S.active = st.id; }
  if (!model.tagged) status('Arquivo sem faces do CAD: as faces foram agrupadas por ângulo (25°).');
  else status(`${name}: ${model.nFaces} faces, ${fmt(S.modelVolume / 1000)} cm³. Comece aplicando o material.`);
  closePM(); refresh();
}

// ================================================================= faixa de opções (ribbon)
function rbtn(iconName, label, onclick, opts = {}) {
  return h('button', { class: 'rbtn' + (opts.on ? ' on' : ''), title: opts.title || label, disabled: !!opts.disabled, onclick },
    h('span', { html: svg(iconName), style: 'display:contents' }), h('span', {}, label), opts.menu ? h('span', { class: 'caret' }, '▼') : null);
}
function dropdown(iconName, label, items, opts = {}) {
  return rbtn(iconName, label, e => showMenu(e.currentTarget, items), { ...opts, menu: true });
}
let ribbonTab = 'sim';
document.querySelectorAll('.rtab').forEach(b => b.onclick = () => { ribbonTab = b.dataset.tab; document.querySelectorAll('.rtab').forEach(x => x.classList.toggle('active', x === b)); renderRibbon(); });
function renderRibbon() {
  const r = $('#ribbon'); r.innerHTML = '';
  const st = study(), has = !!S.model;
  const g = (...b) => h('div', { class: 'rgroup' }, ...b);
  if (ribbonTab === 'arquivo') {
    r.append(g(rbtn('open', 'Abrir peça', () => $('#file').click()), rbtn('part', 'Peça de exemplo', openDemo)),
      g(rbtn('save', 'Exportar estudo', exportSetup, { disabled: !has }), rbtn('folder', 'Importar estudo', importSetup, { disabled: !has })),
      g(rbtn('report', 'Relatório', report, { disabled: !st || !st.result })));
    return;
  }
  r.append(g(rbtn('open', 'Abrir peça', () => $('#file').click()),
    dropdown('study', 'Novo estudo', [
      { icon: 'static', label: 'Estático (tensão)', run: () => { const s = newStaticStudy(); activate(s.id); } },
      { icon: 'fatigue', label: 'Fadiga', run: () => { if (!staticStudies().length) newStaticStudy(); const s = newFatigueStudy(); activate(s.id); } }], { disabled: !has })));
  if (!st || st.type === 'static') {
    r.append(g(rbtn('material', 'Aplicar material', materialDialog, { disabled: !has })),
      g(dropdown('fixtures', 'Acessórios de fixação', [
        { icon: 'fixed', label: 'Geometria fixa', run: () => fixturePM() },
        { icon: 'roller', label: 'Rolete/deslizante', run: () => fixturePM(null, 'roller') }], { disabled: !has }),
        dropdown('loads', 'Cargas externas', [
          { icon: 'force', label: 'Força', run: () => loadPM(null, 'force') },
          { icon: 'pressure', label: 'Pressão', run: () => loadPM(null, 'pressure') },
          { icon: 'gravity', label: 'Gravidade', run: () => loadPM(null, 'gravity') }], { disabled: !has })),
      g(rbtn('mesh', 'Criar malha', meshPM, { disabled: !has }), rbtn('run', 'Executar este estudo', runStudy, { disabled: !has })),
      g(dropdown('results', 'Resultados', [
        { icon: 'stress', label: 'Tensão (von Mises)', run: () => setPlot('vm') },
        { icon: 'disp', label: 'Deslocamento', run: () => setPlot('ures') },
        { icon: 'fos', label: 'Fator de segurança', run: () => setPlot('fos') },
        { sep: true }, { icon: 'results', label: 'Outro gráfico…', run: () => plotPM() }], { disabled: !st || !st.result }),
        rbtn('deform', 'Forma deformada', toggleDeformed, { disabled: !st || !st.result, on: S.plot && S.plot.deformed }),
        rbtn('probe', 'Sonda', toggleProbe, { disabled: !st || !st.result, on: S.probe }),
        rbtn('report', 'Relatório', report, { disabled: !st || !st.result })));
  } else {
    r.append(g(rbtn('event', 'Evento de carga', () => eventPM()), rbtn('sn', 'Curva S-N', () => snPM())),
      g(rbtn('run', 'Executar este estudo', runStudy)),
      g(dropdown('results', 'Resultados', [
        { icon: 'damage', label: 'Dano', run: () => setPlot('damage') },
        { icon: 'life', label: 'Vida (ciclos)', run: () => setPlot('life') },
        { icon: 'fos', label: 'Fator de segurança à fadiga', run: () => setPlot('fsf') }], { disabled: !st.result }),
        rbtn('probe', 'Sonda', toggleProbe, { disabled: !st.result, on: S.probe }),
        rbtn('report', 'Relatório', report, { disabled: !st.result })));
  }
}

function showMenu(anchor, items, at) {
  const m = $('#menu'); m.innerHTML = '';
  for (const it of items) {
    if (it.sep) { m.append(h('div', { class: 'msep' })); continue; }
    m.append(h('div', { class: 'mi', onclick: () => { hideMenu(); it.run(); } }, it.icon ? icon(it.icon) : null, it.label));
  }
  m.hidden = false;
  const r = anchor ? anchor.getBoundingClientRect() : { left: at.x, bottom: at.y };
  m.style.left = Math.min(r.left, innerWidth - 220) + 'px'; m.style.top = Math.min(r.bottom + 2, innerHeight - m.offsetHeight - 8) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', hideMenuOutside), 0);
}
function hideMenuOutside(e) { if (!$('#menu').contains(e.target)) hideMenu(); }
function hideMenu() { $('#menu').hidden = true; document.removeEventListener('pointerdown', hideMenuOutside); }

// ================================================================= árvore
function tnode(iconName, label, opts = {}) {
  const el = h('div', { class: 'tnode' + (opts.cls ? ' ' + opts.cls : ''), title: opts.title || '' },
    h('span', { class: 'tw' }, opts.tw || ''), icon(iconName), h('span', { class: 'label' }, label), opts.sub ? h('span', { class: 'sub' }, opts.sub) : null);
  if (opts.click) el.onclick = opts.click;
  if (opts.dbl) el.ondblclick = opts.dbl;
  if (opts.menu) el.oncontextmenu = e => { e.preventDefault(); showMenu(null, opts.menu, { x: e.clientX, y: e.clientY }); };
  return el;
}
function renderTree() {
  const t = $('#tree'); t.innerHTML = '';
  const st = study();
  if (!S.model || !st) { t.append(h('div', { class: 'hint', style: 'padding:12px' }, 'Abra uma peça para começar.')); return; }
  t.append(tnode(st.type === 'static' ? 'static' : 'fatigue', st.name + (st.type === 'static' ? ' (-Padrão-)' : ''), { cls: 'title' }));
  const kids = h('div', { class: 'tchildren' }); t.append(kids);
  kids.append(tnode('part', S.modelName, {
    sub: S.material ? `(-${S.material.name}-)` : '(sem material)', cls: S.material ? '' : 'warn',
    click: materialDialog, title: 'Clique para aplicar ou editar o material',
    menu: [{ icon: 'material', label: 'Aplicar/editar material…', run: materialDialog }],
  }));
  if (st.type === 'static') {
    kids.append(tnode('fixtures', 'Acessórios de fixação', { tw: '▾', cls: st.fixtures.length ? '' : 'warn', menu: [{ icon: 'fixed', label: 'Geometria fixa…', run: () => fixturePM() }, { icon: 'roller', label: 'Rolete/deslizante…', run: () => fixturePM(null, 'roller') }] }));
    const fx = h('div', { class: 'tchildren' }); kids.append(fx);
    st.fixtures.forEach(f => fx.append(tnode(f.type, f.name, {
      sub: `${f.faces.length} face(s)`, click: () => highlight(f.faces, Viewer.COL.fix), dbl: () => fixturePM(f),
      menu: [{ icon: 'edit', label: 'Editar definição…', run: () => fixturePM(f) }, { icon: 'del', label: 'Excluir', run: () => { st.fixtures = st.fixtures.filter(x => x !== f); changed(st); } }],
    })));
    kids.append(tnode('loads', 'Cargas externas', { tw: '▾', cls: st.loads.length ? '' : 'warn', menu: [{ icon: 'force', label: 'Força…', run: () => loadPM(null, 'force') }, { icon: 'pressure', label: 'Pressão…', run: () => loadPM(null, 'pressure') }, { icon: 'gravity', label: 'Gravidade…', run: () => loadPM(null, 'gravity') }] }));
    const ld = h('div', { class: 'tchildren' }); kids.append(ld);
    st.loads.forEach(l => ld.append(tnode(l.type, l.name, {
      sub: loadSummary(l), click: () => l.faces && highlight(l.faces, Viewer.COL.load), dbl: () => loadPM(l),
      menu: [{ icon: 'edit', label: 'Editar definição…', run: () => loadPM(l) }, { icon: 'del', label: 'Excluir', run: () => { st.loads = st.loads.filter(x => x !== l); changed(st); } }],
    })));
    kids.append(tnode('mesh', 'Malha', { sub: st.meshInfo ? `${st.meshInfo.ne.toLocaleString('pt-BR')} elementos` : MESH_LEVELS[st.meshLevel].label, click: meshPM, menu: [{ icon: 'mesh', label: 'Criar malha…', run: meshPM }, { icon: 'wire', label: 'Mostrar/ocultar malha', run: toggleWire }] }));
    kids.append(tnode('results', 'Resultados', { tw: '▾', cls: st.result ? '' : 'sub' }));
    if (st.result) {
      const rs = h('div', { class: 'tchildren' }); kids.append(rs);
      const P = [['vm', 'stress', 'Tensão1', '(-von Mises-)'], ['ures', 'disp', 'Deslocamento1', '(-Desl. resultante-)'], ['fos', 'fos', 'Fator de segurança1', '(-Máx. von Mises-)']];
      for (const [k, ic, label, sub] of P) rs.append(tnode(ic, label, { sub, cls: S.plot && S.plot.kind === k ? 'sel' : '', click: () => setPlot(k), dbl: () => plotPM(k), menu: [{ icon: 'results', label: 'Mostrar', run: () => setPlot(k) }, { icon: 'edit', label: 'Editar definição…', run: () => plotPM(k) }] }));
      if (S.plot && !['vm', 'ures', 'fos'].includes(S.plot.kind)) rs.append(tnode('results', PLOTS[S.plot.kind].label, { cls: 'sel', dbl: () => plotPM(S.plot.kind) }));
    }
  } else {
    const base = S.studies.find(s => s.id === st.staticId);
    kids.append(tnode('event', 'Carregamento', { tw: '▾' }));
    const ev = h('div', { class: 'tchildren' }); kids.append(ev);
    ev.append(tnode('event', 'Evento-1', { sub: `${fmt(st.event.cycles)} ciclos, ${LOAD_TYPES[st.event.loadType].label}`, click: () => eventPM(), dbl: () => eventPM() }));
    ev.append(tnode('static', base ? base.name : 'sem estudo estático', { sub: base && base.result ? '(resultados ok)' : '(precisa executar)', cls: base && base.result ? '' : 'warn', click: () => base && activate(base.id) }));
    kids.append(tnode('sn', 'Curva S-N', { sub: `${SURFACES[st.surface].label}, ${st.reliability}%`, click: () => snPM() }));
    kids.append(tnode('results', 'Resultados', { tw: '▾', cls: st.result ? '' : 'sub' }));
    if (st.result) {
      const rs = h('div', { class: 'tchildren' }); kids.append(rs);
      for (const [k, ic, label] of [['damage', 'damage', 'Dano1'], ['life', 'life', 'Vida1'], ['fsf', 'fos', 'Fator de segurança à fadiga1']])
        rs.append(tnode(ic, label, { cls: S.plot && S.plot.kind === k ? 'sel' : '', click: () => setPlot(k) }));
    }
  }
}
const loadSummary = l => l.type === 'gravity' ? `${fmt(l.g)} m/s² ${l.axis}` : l.type === 'pressure' ? `${fmt(l.value)} MPa` : `${fmt(l.value)} N`;
function highlight(faces, col) {
  if (S.plot && study().result) return;
  const m = new Map(); faces.forEach(f => m.set(f, col)); viewer.paintFaces(m);
  clearTimeout(highlight.t); highlight.t = setTimeout(() => !$('#pm').hidden || paintSetup(), 1600);
}

function renderTabs() {
  const t = $('#study-tabs'); t.innerHTML = '';
  for (const s of S.studies) {
    const tab = h('div', { class: 'stab' + (s.id === S.active ? ' active' : ''), onclick: () => activate(s.id) }, icon(s.type === 'static' ? 'static' : 'fatigue'), s.name);
    tab.oncontextmenu = e => {
      e.preventDefault();
      showMenu(null, [
        { icon: 'edit', label: 'Renomear', run: () => { const n = prompt('Nome do estudo', s.name); if (n) { s.name = n; refresh(); persist(); } } },
        { icon: 'study', label: 'Duplicar', run: () => { const c = JSON.parse(JSON.stringify({ ...s, result: null, meshInfo: null })); c.id = nid(); c.name = s.name + ' (cópia)'; S.studies.push(c); activate(c.id); } },
        { icon: 'del', label: 'Excluir', run: () => { if (S.studies.length < 2) return; S.studies = S.studies.filter(x => x !== s); if (S.active === s.id) S.active = S.studies[0].id; refresh(); persist(); } }], { x: e.clientX, y: e.clientY });
    };
    t.append(tab);
  }
  if (S.model) t.append(h('div', { class: 'stab add', title: 'Novo estudo', onclick: e => showMenu(e.currentTarget, [
    { icon: 'static', label: 'Estático (tensão)', run: () => activate(newStaticStudy().id) },
    { icon: 'fatigue', label: 'Fadiga', run: () => { if (!staticStudies().length) newStaticStudy(); activate(newFatigueStudy().id); } }]) }, '+'));
}

function activate(id) { S.active = id; S.probes = []; closePM(); const st = study(); S.plot = st.result ? { kind: st.type === 'static' ? 'vm' : 'damage', deformed: st.type === 'static', scaleMode: 'auto' } : null; refresh(); persist(); }
function changed(st) { st.result = null; S.plot = null; S.probes = []; S.studies.filter(s => s.type === 'fatigue' && s.staticId === st.id).forEach(s => s.result = null); refresh(); persist(); }

// ================================================================= barra da vista
function renderViewBar() {
  const b = $('#view-toolbar'); b.innerHTML = '';
  const vb = (ic, title, fn, on) => h('button', { title, onclick: fn, class: on ? 'on' : '', html: svg(ic) });
  b.append(vb('iso', 'Isométrica', () => viewer.fit('iso')), vb('front', 'Frente', () => viewer.fit('front')), vb('top', 'Superior', () => viewer.fit('top')), vb('right', 'Direita', () => viewer.fit('right')), vb('fit', 'Ajustar à tela (F)', () => viewer.fit('iso')),
    h('span', { class: 'sep' }), vb('wire', 'Mostrar malha', toggleWire, S.showWire));
  b.hidden = !S.model;
}
function toggleWire() { S.showWire = !S.showWire; viewer.showWire(S.showWire); if (S.showWire && !viewer.groups.wire.children.length) status('Crie a malha para vê-la (Criar malha).'); renderViewBar(); }
addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === 'f' || e.key === 'F') viewer.fit('iso');
  if (e.key === 'Escape' && !$('#pm').hidden) cancelPM();
  if (e.key === 'Enter' && !$('#pm').hidden && PM && PM.ok) okPM();
});

// ================================================================= PropertyManager
let PM = null;
function openPM({ title, iconName, build, onOK, onCancel, select = null, okLabel }) {
  closePM(false);
  PM = { onOK, onCancel, select, ok: !!onOK };
  const pm = $('#pm'); pm.innerHTML = '';
  pm.append(h('div', { class: 'pm-head' }, icon(iconName), h('span', { class: 't' }, title),
    onOK ? h('button', { class: 'pm-ok', title: okLabel || 'OK (Enter)', onclick: okPM }, '✔') : null,
    h('button', { class: 'pm-x', title: 'Cancelar (Esc)', onclick: cancelPM }, '✖')));
  const body = h('div'); pm.append(body); build(body);
  $('#tree').hidden = true; pm.hidden = false;
  viewer.pickEnabled = !!select;
  if (select) paintSelection();
}
function okPM() { if (!PM) return; const r = PM.onOK && PM.onOK(); if (r === false) return; closePM(); }
function cancelPM() { if (PM && PM.onCancel) PM.onCancel(); closePM(); }
function closePM(redraw = true) {
  PM = null; viewer.pickEnabled = false; viewer.setHover(-1);
  $('#pm').hidden = true; $('#tree').hidden = false;
  if (redraw) refresh();
}
const section = (title, ...kids) => h('div', { class: 'pm-sec' }, h('div', { class: 'h' }, title), h('div', { class: 'b' }, ...kids));
const msg = text => h('div', { class: 'pm-msg' }, text);
function numRow(label, value, unit, onchange, attrs = {}) {
  const inp = h('input', { type: 'number', value, step: 'any', ...attrs, oninput: e => onchange(parseFloat(e.target.value)) });
  return h('div', { class: 'row' }, h('label', {}, label), inp, h('span', { class: 'u' }, unit || ''));
}
function selectRow(label, value, options, onchange) {
  const sel = h('select', { onchange: e => onchange(e.target.value) }, ...Object.entries(options).map(([k, v]) => h('option', { value: k, selected: String(k) === String(value) }, v)));
  return h('div', { class: 'row' }, h('label', {}, label), sel);
}
function optList(options, value, onchange) {
  const wrap = h('div', { class: 'opts' });
  const draw = () => { wrap.innerHTML = ''; for (const o of options) wrap.append(h('div', { class: 'opt' + (o.value === value ? ' on' : ''), onclick: () => { value = o.value; draw(); onchange(o.value); } }, icon(o.icon), h('div', {}, h('div', {}, o.label), o.hint ? h('div', { class: 'hint' }, o.hint) : null))); };
  draw(); return wrap;
}
function selBox(list) {
  const box = h('div', { class: 'selbox' });
  const draw = () => {
    box.innerHTML = ''; box.classList.toggle('empty', !list.length);
    list.forEach(f => box.append(h('div', { class: 'it' }, `Face<${f + 1}>`, h('button', { title: 'Remover', onclick: () => { list.splice(list.indexOf(f), 1); draw(); paintSelection(); } }, '✕'))));
  };
  draw(); box.redraw = draw; return box;
}
function paintSelection() {
  if (!PM || !PM.select) return;
  const m = new Map(); PM.select.list.forEach(f => m.set(f, Viewer.COL.sel)); viewer.paintFaces(m);
}
viewer.onPick = (hit, e) => {
  if (PM && PM.select) {
    if (!hit) return;
    const L = PM.select.list, i = L.indexOf(hit.face);
    if (i >= 0) L.splice(i, 1); else { if (PM.select.single) L.length = 0; L.push(hit.face); }
    PM.select.box.redraw(); paintSelection(); if (PM.select.onChange) PM.select.onChange();
    return;
  }
  if (S.probe && study() && study().result && S.plot && hit) addProbe(hit);
};
viewer.onHover = f => { if (PM && PM.select) status(f >= 0 ? `Face<${f + 1}> — clique para ${PM.select.list.includes(f) ? 'remover' : 'selecionar'}` : 'Selecione faces no modelo.'); };
viewer.onFrame = () => drawProbeLabels(S.plotVals);

// ---- acessório de fixação
function fixturePM(existing = null, type = 'fixed') {
  const st = study(); if (!st || st.type !== 'static') return;
  const draft = existing ? { ...existing, faces: [...existing.faces] } : { type, faces: [] };
  openPM({
    title: 'Acessório de fixação', iconName: draft.type, select: { list: draft.faces },
    build: b => {
      b.append(msg('Escolha o tipo e clique nas faces da peça que ficam presas.'));
      b.append(section('Tipo', optList([
        { value: 'fixed', icon: 'fixed', label: 'Geometria fixa', hint: 'Engastada: não se move em nenhuma direção.' },
        { value: 'roller', icon: 'roller', label: 'Rolete/deslizante', hint: 'Desliza no plano da face; não sai dela (face plana em X, Y ou Z).' }], draft.type, v => { draft.type = v; })));
      const box = selBox(draft.faces); PM.select.box = box;
      b.append(section('Faces selecionadas', box));
    },
    onOK: () => {
      if (!draft.faces.length) { status('Selecione pelo menos uma face.'); return false; }
      if (existing) Object.assign(existing, draft); else { const n = st.fixtures.filter(f => f.type === draft.type).length + 1; st.fixtures.push({ ...draft, id: nid(), name: (draft.type === 'fixed' ? 'Fixo-' : 'Rolete-') + n }); }
      changed(st);
    },
  });
}

// ---- cargas
const AXES = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
function loadPM(existing = null, type = 'force') {
  const st = study(); if (!st || st.type !== 'static') return;
  type = existing ? existing.type : type;
  const draft = existing ? { ...existing, faces: existing.faces ? [...existing.faces] : [] } :
    type === 'gravity' ? { type, axis: 'Z', reverse: true, g: 9.81, faces: [] } :
    { type, faces: [], value: type === 'force' ? 1000 : 1, mode: 'normal', axis: 'Z', reverse: false };
  const titles = { force: 'Força', pressure: 'Pressão', gravity: 'Gravidade' };
  openPM({
    title: titles[type], iconName: type, select: type === 'gravity' ? null : { list: draft.faces },
    build: b => {
      if (type === 'gravity') {
        b.append(msg('Peso próprio da peça (usa a densidade do material).'));
        b.append(section('Direção', selectRow('Eixo', draft.axis, { X: 'X', Y: 'Y', Z: 'Z' }, v => draft.axis = v),
          h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: draft.reverse, onchange: e => draft.reverse = e.target.checked }), 'Sentido negativo (−)')));
        b.append(section('Aceleração', numRow('g', draft.g, 'm/s²', v => draft.g = v)));
        return;
      }
      b.append(msg(type === 'force' ? 'Clique nas faces onde a força atua. O valor é o total, dividido entre as faces.' : 'Clique nas faces onde a pressão atua. Ela empurra a face para dentro da peça.'));
      const box = selBox(draft.faces); PM.select.box = box;
      b.append(section('Faces selecionadas', box));
      if (type === 'force') {
        const dirBox = h('div', { class: 'b', style: 'padding:0' });
        const drawDir = () => {
          dirBox.innerHTML = '';
          const seg = h('div', { class: 'seg' }, ...[['normal', 'Normal à face'], ['dir', 'Eixo X/Y/Z']].map(([k, l]) => h('button', { class: draft.mode === k ? 'on' : '', onclick: () => { draft.mode = k; drawDir(); } }, l)));
          dirBox.append(seg);
          if (draft.mode === 'dir') dirBox.append(selectRow('Eixo', draft.axis, { X: 'X', Y: 'Y', Z: 'Z' }, v => draft.axis = v));
        };
        drawDir();
        b.append(section('Direção', dirBox, h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: draft.reverse, onchange: e => draft.reverse = e.target.checked }), 'Inverter direção')));
        b.append(section('Valor', numRow('Força total', draft.value, 'N', v => draft.value = v, { min: 0 })));
      } else {
        b.append(section('Valor', numRow('Pressão', draft.value, 'MPa', v => draft.value = v, { min: 0 }), h('div', { class: 'hint' }, '1 MPa = 1 N/mm² = 10 bar'),
          h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: draft.reverse, onchange: e => draft.reverse = e.target.checked }), 'Inverter (sucção)')));
      }
    },
    onOK: () => {
      if (type !== 'gravity' && !draft.faces.length) { status('Selecione pelo menos uma face.'); return false; }
      if (type !== 'gravity' && !(draft.value > 0)) { status('Informe um valor maior que zero.'); return false; }
      if (existing) Object.assign(existing, draft); else { const n = st.loads.filter(l => l.type === type).length + 1; st.loads.push({ ...draft, id: nid(), name: titles[type] + '-' + n }); }
      changed(st);
    },
  });
}

// ---- material
function materialDialog() {
  if (!S.model) return;
  let cur = S.material ? { ...S.material } : { ...MATERIALS[2] };
  const fields = [['E', 'Módulo de elasticidade', 'MPa'], ['nu', 'Coeficiente de Poisson', ''], ['rho', 'Massa específica', 'g/cm³'], ['Sy', 'Limite de escoamento', 'MPa'], ['Su', 'Resistência à tração', 'MPa'], ['Se', 'Limite de fadiga (Se′)', 'MPa']];
  const list = h('div', { class: 'mat-list' }), props = h('div');
  const drawProps = () => {
    props.innerHTML = '';
    props.append(h('div', { style: 'font-weight:600;margin-bottom:6px' }, cur.name));
    const tb = h('table', { class: 'props' });
    for (const [k, label, u] of fields) {
      const v = k === 'Se' && !cur.Se ? '' : cur[k];
      tb.append(h('tr', {}, h('td', {}, label), h('td', {}, h('input', { type: 'number', step: 'any', value: v ?? '', placeholder: k === 'Se' ? 'auto (0,5·Su)' : '', oninput: e => { const x = parseFloat(e.target.value); cur[k] = Number.isFinite(x) ? x : undefined; if (!cur.name.endsWith('(editado)')) { cur.name += ' (editado)'; props.firstChild.textContent = cur.name; } } })), h('td', {}, u)));
    }
    props.append(tb);
    props.append(h('div', { class: 'hint', style: 'margin-top:8px' }, cur.note || 'Valores típicos. Para projeto, use os dados do seu fornecedor ou norma.'));
  };
  let group = '';
  for (const m of MATERIALS) {
    if (m.group !== group) { group = m.group; list.append(h('div', { class: 'g' }, group)); }
    const el = h('div', { class: 'm' + (cur.name.startsWith(m.name) ? ' on' : ''), onclick: () => { cur = { ...m }; list.querySelectorAll('.m').forEach(x => x.classList.toggle('on', x === el)); drawProps(); }, ondblclick: () => apply() }, m.name);
    list.append(el);
  }
  drawProps();
  const apply = () => {
    if (!(cur.E > 0 && cur.nu > 0 && cur.nu < 0.5 && cur.Sy > 0 && cur.Su > 0 && cur.rho > 0)) { alert('Confira as propriedades: E, ν (0 a 0,5), densidade, Sy e Su precisam ser positivos.'); return; }
    S.material = cur; closeModal(); S.studies.forEach(s => s.result = null); S.plot = null; refresh(); persist();
    status(`Material aplicado: ${cur.name}.`);
  };
  modal('Material', icon('material'), h('div', { class: 'mat-grid' }, list, props), [h('button', { class: 'plain', onclick: closeModal }, 'Fechar'), h('button', { class: 'primary', onclick: apply }, 'Aplicar')]);
}

// ---- malha
function meshPM() {
  const st = study(); if (!st || st.type !== 'static') return;
  let level = st.meshLevel;
  const info = h('div', { class: 'kv' });
  const drawInfo = () => {
    const hEl = Math.cbrt(S.modelVolume / MESH_LEVELS[level].target);
    info.innerHTML = '';
    info.append(h('span', { class: 'k' }, 'Densidade'), h('b', {}, MESH_LEVELS[level].label), h('span', { class: 'k' }, 'Tamanho do elemento'), h('span', {}, `≈ ${fmt(hEl, 3)} mm`), h('span', { class: 'k' }, 'Elementos'), h('span', {}, `≈ ${MESH_LEVELS[level].target.toLocaleString('pt-BR')}`));
  };
  openPM({
    title: 'Malha', iconName: 'mesh', okLabel: 'Criar malha',
    build: b => {
      b.append(msg('Malha mais fina = resultado mais preciso, mas o cálculo demora mais. Para furos e cantos arredondados, use Fina.'));
      const range = h('input', { type: 'range', min: 0, max: MESH_LEVELS.length - 1, step: 1, value: level, oninput: e => { level = +e.target.value; drawInfo(); } });
      b.append(section('Densidade da malha', h('div', { class: 'row hint' }, h('span', {}, 'Grossa'), h('span', { style: 'flex:1' }), h('span', {}, 'Fina')), range, info));
      drawInfo();
      if (st.meshInfo) b.append(section('Malha atual', meshInfoKV(st.meshInfo)));
      b.append(h('div', { class: 'hint', style: 'padding:0 10px' }, 'Tipo: sólida, hexaedros de 8 nós com modos incompatíveis; nós da superfície ajustados à geometria do CAD.'));
    },
    onOK: () => { st.meshLevel = level; persist(); makeMesh(st, true); },
  });
}
function meshInfoKV(mi) {
  const d = mi.stats.meshVolume / mi.stats.cadVolume * 100 - 100;
  return h('div', { class: 'kv' },
    h('span', { class: 'k' }, 'Elementos'), h('span', {}, mi.ne.toLocaleString('pt-BR')),
    h('span', { class: 'k' }, 'Nós'), h('span', {}, mi.nn.toLocaleString('pt-BR')),
    h('span', { class: 'k' }, 'Tamanho'), h('span', {}, `${mi.hv.map(x => fmt(x, 3)).join(' × ')} mm`),
    h('span', { class: 'k' }, 'Volume da malha vs CAD'), h('span', {}, `${d >= 0 ? '+' : ''}${fmt(d, 2)}%`),
    h('span', { class: 'k' }, 'Nós ajustados à superfície'), h('span', {}, mi.stats.snappedNodes.toLocaleString('pt-BR')));
}
async function makeMesh(st, show) {
  const key = `${S.modelName}|${st.meshLevel}`;
  if (S.workerMesh === key && st.meshInfo) { if (show) { viewer.showWire(true); S.showWire = true; refresh(); } return st.meshInfo; }
  busy(`Criando malha (${MESH_LEVELS[st.meshLevel].label.toLowerCase()})…`);
  try {
    const r = await callWorker({ cmd: 'mesh', target: MESH_LEVELS[st.meshLevel].target, points: viewer.samplePoints() });
    S.workerMesh = key;
    st.meshInfo = { ne: r.ne, nn: r.nn, hv: r.hv, stats: r.stats, level: st.meshLevel };
    S.studies.filter(s => s.type === 'static' && s.meshLevel === st.meshLevel).forEach(s => s.meshInfo = st.meshInfo);
    viewer.setWire(r.wire); viewer.showWire(show || S.showWire); if (show) S.showWire = true;
    const d = Math.abs(r.stats.meshVolume / r.stats.cadVolume - 1);
    status(`Malha criada: ${r.ne.toLocaleString('pt-BR')} elementos em ${(r.ms / 1000).toFixed(1)} s.` + (d > 0.05 ? ' Atenção: partes finas podem ter sumido; use uma malha mais fina.' : ''));
    refresh();
    return st.meshInfo;
  } finally { idle(); }
}

// ================================================================= executar
async function runStudy() {
  const st = study(); if (!st) return;
  if (st.type === 'fatigue') return runFatigue(st);
  const problems = [];
  if (!S.material) problems.push('Aplique um material na peça.');
  if (!st.fixtures.length) problems.push('Adicione um acessório de fixação (ex.: Geometria fixa).');
  if (!st.loads.length) problems.push('Adicione uma carga externa (Força, Pressão ou Gravidade).');
  if (problems.length) { alertBox('Falta configurar o estudo', h('ul', {}, ...problems.map(p => h('li', {}, p)))); return; }
  try {
    await makeMesh(st, false);
  } catch (e) { alertBox('Erro na malha', e.message); return; }
  const prog = h('div', { class: 'progress' }, h('div')), txt = h('div', { class: 'hint' }, 'Montando o sistema…');
  let cancelled = false;
  modal(`Executando ${st.name}`, icon('run'), h('div', { style: 'display:grid;gap:8px;min-width:340px' }, txt, prog),
    [h('button', { class: 'plain', onclick: () => { cancelled = true; newWorker(); closeModal(); status('Execução cancelada.'); } }, 'Cancelar')]);
  const mat = { E: S.material.E, nu: S.material.nu, rho: S.material.rho };
  const loads = st.loads.map(l => l.type === 'gravity' ? { type: 'gravity', g: l.g, dir: AXES[l.axis].map(x => l.reverse ? -x : x) } :
    l.type === 'pressure' ? { type: 'pressure', faces: l.faces, value: l.value, reverse: l.reverse } :
    { type: 'force', faces: l.faces, value: l.value, mode: l.mode, dir: AXES[l.axis], reverse: l.reverse });
  try {
    const t0 = performance.now();
    const r = await callWorker({ cmd: 'solve', mat, fixtures: st.fixtures.map(f => ({ type: f.type, faces: f.faces })), loads }, p => {
      const pct = Math.min(99, Math.max(2, Math.log10(Math.max(p.res, 1e-12)) / -8 * 100));
      prog.firstChild.style.width = pct + '%';
      txt.textContent = `Resolvendo… iteração ${p.it.toLocaleString('pt-BR')}, resíduo ${p.res.toExponential(1)}`;
    });
    if (cancelled) return;
    closeModal();
    st.result = { U: r.U, S: r.S, VM: r.VM, P1: r.P1, P3: r.P3, summary: r.summary, time: (performance.now() - t0) / 1000, material: S.material, meshInfo: st.meshInfo };
    S.studies.filter(s => s.type === 'fatigue' && s.staticId === st.id).forEach(s => s.result = null);
    S.plot = { kind: 'vm', deformed: true, scaleMode: 'auto' }; S.probes = [];
    const sm = r.summary;
    status(`Concluído em ${st.result.time.toFixed(1)} s · von Mises máx ${fmt(sm.maxVM)} MPa · deslocamento máx ${fmt(sm.maxU)} mm · FS mín ${fmt(S.material.Sy / sm.maxVM, 3)}`);
    if (sm.warnings.length) alertBox('Avisos do cálculo', h('ul', {}, ...sm.warnings.map(w => h('li', {}, w))));
    refresh();
  } catch (e) { if (!cancelled) { closeModal(); alertBox('Não foi possível executar', e.message); } }
}

// ---- fadiga
const LOAD_TYPES = {
  reversed: { label: 'Totalmente reversível (LR = −1)', R: -1 },
  zero: { label: 'Base zero (LR = 0)', R: 0 },
  custom: { label: 'Razão de carga personalizada', R: null },
};
function fatigueCurve(st) {
  const mat = (st.staticId && S.studies.find(s => s.id === st.staticId)?.result?.material) || S.material;
  // diâmetro equivalente ≈ 4·V/A (barra redonda → d; chapa de espessura t → 2t, perto do 0,808·√(t·b) de Shigley)
  const area = S.model.faceArea || (S.model.faceArea = surfaceArea(S.model));
  const kb = st.kbAuto ? sizeFactor(4 * S.modelVolume / area) : st.kb;
  return { mat, curve: snCurve(mat, { surface: st.surface, kb, reliability: st.reliability, kExtra: st.kExtra }), kb };
}
function eventPM() {
  const st = study(); const draft = JSON.parse(JSON.stringify({ event: st.event, mean: st.mean, staticId: st.staticId, eqStress: st.eqStress }));
  openPM({
    title: 'Evento de carga', iconName: 'event',
    build: b => {
      b.append(msg('A carga do estudo estático se repete em ciclos. Defina quantas vezes e como ela varia.'));
      b.append(section('Estudo associado', selectRow('Estudo estático', draft.staticId, Object.fromEntries(staticStudies().map(s => [s.id, s.name])), v => draft.staticId = +v),
        numRow('Fator de escala da carga', draft.event.factor, '×', v => draft.event.factor = v)));
      const rRow = numRow('Razão de carga R = σmín/σmáx', draft.event.R, '', v => draft.event.R = v);
      rRow.hidden = draft.event.loadType !== 'custom';
      b.append(section('Tipo de carga', optList(Object.entries(LOAD_TYPES).map(([k, v]) => ({ value: k, icon: 'event', label: v.label })), draft.event.loadType, v => { draft.event.loadType = v; if (LOAD_TYPES[v].R !== null) draft.event.R = LOAD_TYPES[v].R; rRow.hidden = v !== 'custom'; }), rRow));
      b.append(section('Ciclos', numRow('Número de ciclos', draft.event.cycles, '', v => draft.event.cycles = v, { min: 1 })));
      b.append(section('Opções', selectRow('Correção da tensão média', draft.mean, MEAN_CORRECTIONS, v => draft.mean = v),
        selectRow('Tensão equivalente', draft.eqStress, { vm: 'von Mises', tresca: 'Intensidade (P1 − P3)' }, v => draft.eqStress = v)));
    },
    onOK: () => {
      if (!(draft.event.cycles >= 1)) { status('Número de ciclos inválido.'); return false; }
      if (!(draft.event.R >= -5 && draft.event.R < 1)) { status('R deve ser menor que 1.'); return false; }
      Object.assign(st, draft); st.result = null; S.plot = null; refresh(); persist();
    },
  });
}
function snPM() {
  const st = study(); const draft = { surface: st.surface, reliability: st.reliability, kbAuto: st.kbAuto, kb: st.kb, kExtra: st.kExtra };
  const canvas = h('canvas', { class: 'sn', width: 520, height: 300 }), info = h('div', { class: 'kv' });
  const redraw = () => {
    if (!S.material) { info.textContent = 'Aplique um material primeiro.'; return; }
    const { curve, kb } = fatigueCurve({ ...st, ...draft });
    info.innerHTML = '';
    for (const [k, v] of [['Su', `${fmt(curve.Su)} MPa`], ['Se′ (corpo de prova)', `${fmt(curve.Se / (curve.ka * curve.kb * curve.ke * curve.kx))} MPa`], ['ka (superfície)', fmt(curve.ka, 3)], ['kb (tamanho)', fmt(kb, 3)], ['ke (confiabilidade)', fmt(curve.ke, 3)], ['Se corrigido', `${fmt(curve.Se)} MPa a ${fmt(curve.Ne)} ciclos`], ['S a 10³ ciclos', `${fmt(curve.f * curve.Su)} MPa`], ['Vida infinita', curve.noLimit ? 'não (sem limite)' : 'abaixo de Se']])
      info.append(h('span', { class: 'k' }, k), h('span', {}, v));
    drawSN(canvas, curve, st.result && st.result.worst);
  };
  openPM({
    title: 'Curva S-N', iconName: 'sn',
    build: b => {
      b.append(msg('Curva S-N estimada a partir do material (método de Shigley). Ajuste o acabamento e a confiabilidade da sua peça.'));
      b.append(section('Fatores de Marin',
        selectRow('Acabamento', draft.surface, Object.fromEntries(Object.entries(SURFACES).map(([k, v]) => [k, v.label])), v => { draft.surface = v; redraw(); }),
        selectRow('Confiabilidade', draft.reliability, Object.fromEntries(Object.keys(RELIABILITY).map(k => [k, k + '%'])), v => { draft.reliability = +v; redraw(); }),
        h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: draft.kbAuto, onchange: e => { draft.kbAuto = e.target.checked; redraw(); } }), 'Fator de tamanho automático (diâmetro equivalente 4·V/A)'),
        numRow('kb manual', draft.kb, '', v => { draft.kb = v; redraw(); }),
        numRow('Fator extra (ex.: 1/Kf)', draft.kExtra, '', v => { draft.kExtra = v; redraw(); })));
      b.append(section('Curva', canvas, info));
      redraw();
    },
    onOK: () => { Object.assign(st, draft); st.result = null; S.plot = null; refresh(); persist(); },
  });
}
function drawSN(cv, curve, mark) {
  if (!cv.clientWidth) { requestAnimationFrame(() => cv.isConnected && drawSN(cv, curve, mark)); return; }
  const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d'), css = getComputedStyle(document.documentElement);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const text = css.getPropertyValue('--text'), line = css.getPropertyValue('--line');
  c.clearRect(0, 0, W, H);
  const L = 40, R = 8, T = 10, B = 30, n0 = 0, n1 = 9;
  const smax = curve.Su * 1.05, smin = Math.max(1, curve.Se * 0.4);
  const X = n => L + (Math.log10(n) - n0) / (n1 - n0) * (W - L - R), Y = s => T + (Math.log10(smax) - Math.log10(s)) / (Math.log10(smax) - Math.log10(smin)) * (H - T - B);
  c.font = '11px Segoe UI'; c.fillStyle = text; c.strokeStyle = line; c.lineWidth = 1;
  for (let e = n0; e <= n1; e++) { c.beginPath(); c.moveTo(X(10 ** e), T); c.lineTo(X(10 ** e), H - B); c.stroke(); if (e % 2 === 0 || e === 9) c.fillText('10' + '⁰¹²³⁴⁵⁶⁷⁸⁹'[e], X(10 ** e) - 8, H - B + 14); }
  for (const s of [10, 20, 50, 100, 200, 500, 1000, 2000]) if (s >= smin && s <= smax) { c.beginPath(); c.moveTo(L, Y(s)); c.lineTo(W - R, Y(s)); c.stroke(); c.fillText(String(s), 4, Y(s) + 4); }
  c.fillText('Ciclos (N)', W / 2 - 20, H - 4); c.fillText('MPa', 4, T + 2);
  c.strokeStyle = '#d23a3a'; c.lineWidth = 2; c.beginPath();
  for (let i = 0; i <= 200; i++) { const n = 10 ** (n0 + (n1 - n0) * i / 200); const s = curve.strength(n); i ? c.lineTo(X(n), Y(s)) : c.moveTo(X(n), Y(s)); }
  c.stroke();
  if (mark && Number.isFinite(mark.sar)) {
    const n = Math.min(1e9, mark.life === Infinity ? 1e9 : mark.life);
    c.fillStyle = '#2f6fdb'; c.beginPath(); c.arc(X(Math.max(1, n)), Y(Math.max(smin, Math.min(smax, mark.sar))), 5, 0, 7); c.fill();
    c.fillText('ponto crítico', X(Math.max(1, n)) + 7, Y(Math.max(smin, Math.min(smax, mark.sar))) - 6);
  }
}
async function runFatigue(st) {
  if (!S.material) { alertBox('Falta o material', 'Aplique um material na peça.'); return; }
  const base = S.studies.find(s => s.id === st.staticId);
  if (!base) { alertBox('Sem estudo estático', 'Crie e associe um estudo estático no Evento de carga.'); return; }
  if (!base.result) {
    const go = await confirmBox('Estudo estático sem resultados', `A fadiga usa as tensões de "${base.name}". Executar esse estudo agora?`);
    if (!go) return;
    S.active = base.id; await runStudy(); S.active = st.id;
    if (!base.result) { refresh(); return; }
  }
  busy('Calculando fadiga…');
  await new Promise(r => setTimeout(r, 30));
  const { curve, kb } = fatigueCurve(st), R = st.event.R, fac = st.event.factor;
  const VM = base.result.VM, P1 = base.result.P1, P3 = base.result.P3, n = VM.length;
  const life = new Float64Array(n), damage = new Float64Array(n), fsf = new Float64Array(n);
  const ev = { R, mean: st.mean, cycles: st.event.cycles };
  let worst = { damage: -1 };
  for (let i = 0; i < n; i++) {
    const s = (st.eqStress === 'tresca' ? P1[i] - P3[i] : VM[i]) * fac;
    const p = evaluatePoint(s, curve, ev);
    life[i] = p.life; damage[i] = p.damage; fsf[i] = p.fs;
    if (p.damage > worst.damage || (p.damage === worst.damage && p.fs < worst.fs)) worst = { ...p, i, s };
  }
  st.result = { life, damage, fsf, worst, curve, kb, base: base.id };
  S.plot = { kind: 'damage', deformed: false, scaleMode: 'auto' }; S.probes = [];
  idle();
  const lifeTxt = worst.life === Infinity ? 'vida infinita' : `${fmt(worst.life)} ciclos`;
  status(`Fadiga: dano máx ${fmt(worst.damage * 100)}% · ${lifeTxt} no ponto crítico · FS à fadiga mín ${fmt(minFinite(fsf), 3)}`);
  refresh();
}

// ================================================================= resultados
const PLOTS = {
  vm: { label: 'Tensão von Mises', unit: 'N/mm² (MPa)', title: 'Tensão estática nodal: von Mises' },
  p1: { label: 'Tensão principal P1', unit: 'N/mm² (MPa)', title: 'Tensão estática nodal: 1ª principal' },
  p3: { label: 'Tensão principal P3', unit: 'N/mm² (MPa)', title: 'Tensão estática nodal: 3ª principal' },
  sx: { label: 'Tensão normal X (SX)', unit: 'N/mm² (MPa)', c: 0 }, sy: { label: 'Tensão normal Y (SY)', unit: 'N/mm² (MPa)', c: 1 }, sz: { label: 'Tensão normal Z (SZ)', unit: 'N/mm² (MPa)', c: 2 },
  txy: { label: 'Cisalhamento XY (TXY)', unit: 'N/mm² (MPa)', c: 3 }, tyz: { label: 'Cisalhamento YZ (TYZ)', unit: 'N/mm² (MPa)', c: 4 }, tzx: { label: 'Cisalhamento ZX (TZX)', unit: 'N/mm² (MPa)', c: 5 },
  ures: { label: 'Deslocamento resultante (URES)', unit: 'mm', title: 'Deslocamento estático: URES' },
  ux: { label: 'Deslocamento X (UX)', unit: 'mm', u: 0 }, uy: { label: 'Deslocamento Y (UY)', unit: 'mm', u: 1 }, uz: { label: 'Deslocamento Z (UZ)', unit: 'mm', u: 2 },
  fos: { label: 'Fator de segurança', unit: '', title: 'Fator de segurança: von Mises máx. (Sy/σ)', reverse: true },
  damage: { label: 'Dano acumulado', unit: '%', title: 'Fadiga: porcentagem de dano' },
  life: { label: 'Vida', unit: 'ciclos', title: 'Fadiga: vida total (ciclos)', reverse: true, log: true },
  fsf: { label: 'Fator de segurança à fadiga', unit: '', title: 'Fadiga: fator de carga', reverse: true },
};
function plotValues(kind) {
  const st = study(), r = st.result, nv = viewer.dispFace.length;
  const out = new Float64Array(nv), P = PLOTS[kind];
  if (st.type === 'fatigue') {
    const src = kind === 'damage' ? r.damage : kind === 'life' ? r.life : r.fsf;
    for (let i = 0; i < nv; i++) out[i] = kind === 'damage' ? src[i] * 100 : src[i];
    return out;
  }
  for (let i = 0; i < nv; i++) {
    if (kind === 'vm') out[i] = r.VM[i];
    else if (kind === 'p1') out[i] = r.P1[i];
    else if (kind === 'p3') out[i] = r.P3[i];
    else if (P.c !== undefined) out[i] = r.S[6 * i + P.c];
    else if (kind === 'ures') out[i] = Math.hypot(r.U[3 * i], r.U[3 * i + 1], r.U[3 * i + 2]);
    else if (P.u !== undefined) out[i] = r.U[3 * i + P.u];
    else if (kind === 'fos') out[i] = r.VM[i] > 1e-9 ? r.material.Sy / r.VM[i] : Infinity;
  }
  return out;
}
function setPlot(kind, opts = {}) {
  const st = study(); if (!st || !st.result) return;
  S.plot = { ...(S.plot || {}), deformed: st.type === 'static' ? (S.plot ? S.plot.deformed : true) : false, scaleMode: 'auto', ...opts, kind };
  S.probes = []; refresh();
}
function toggleDeformed() { if (!S.plot) return; S.plot.deformed = !S.plot.deformed; refresh(); }
function toggleProbe() { S.probe = !S.probe; if (!S.probe) S.probes = []; status(S.probe ? 'Sonda: clique na peça para ler o valor do resultado.' : 'Sonda desligada.'); refresh(); }

function plotPM(kind) {
  const st = study(); if (!st || !st.result || st.type !== 'static') return;
  const draft = { ...(S.plot || {}), kind: kind || (S.plot && S.plot.kind) || 'vm' };
  openPM({
    title: 'Gráfico de resultados', iconName: 'results',
    build: b => {
      const groups = { 'Tensão': ['vm', 'p1', 'p3', 'sx', 'sy', 'sz', 'txy', 'tyz', 'tzx'], 'Deslocamento': ['ures', 'ux', 'uy', 'uz'], 'Segurança': ['fos'] };
      const sel = h('select', { onchange: e => { draft.kind = e.target.value; } }, ...Object.entries(groups).map(([g, ks]) => h('optgroup', { label: g }, ...ks.map(k => h('option', { value: k, selected: k === draft.kind }, PLOTS[k].label)))));
      b.append(section('Componente', h('div', { class: 'row' }, sel)));
      b.append(section('Forma deformada',
        h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: draft.deformed, onchange: e => draft.deformed = e.target.checked }), 'Mostrar deformada'),
        selectRow('Escala', draft.scaleMode || 'auto', { auto: 'Automática', true: 'Verdadeira (1:1)', user: 'Definida pelo usuário' }, v => draft.scaleMode = v),
        numRow('Fator definido', draft.userScale || 100, '×', v => draft.userScale = v)));
      b.append(section('Fator de segurança', numRow('Mostrar em vermelho abaixo de', draft.fosLimit || 0, '', v => draft.fosLimit = v), h('div', { class: 'hint' }, '0 = mapa contínuo de cores.')));
    },
    onOK: () => { S.plot = draft; S.probes = []; },
  });
}

function drawPlot() {
  const st = study();
  const legend = $('#legend'), info = $('#plot-info');
  if (!S.model || !st || !st.result || !S.plot) {
    legend.hidden = info.hidden = true; viewer.setDeformation(null, 0); paintSetup(); drawProbeLabels(); return;
  }
  const kind = S.plot.kind, P = PLOTS[kind];
  const vals = plotValues(kind); S.plotVals = vals;
  let min = Infinity, max = -Infinity;
  for (const v of vals) if (Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; }
  if (!Number.isFinite(min)) { min = 0; max = 1; }
  // limites práticos para FS e vida
  let lo = min, hi = max, map = null;
  if (kind === 'fos' || kind === 'fsf') { hi = Math.min(max, Math.max(lo * 10, 10)); }
  if (kind === 'life') {
    const cap = st.result.curve.noLimit ? 1e9 : Math.max(st.result.curve.Ne * 10, 1e7);
    lo = Math.log10(Math.max(1, min)); hi = Math.log10(Math.min(cap, Number.isFinite(max) ? max : cap));
    if (!(hi > lo)) hi = lo + 1;
    map = v => rainbow(1 - (Math.log10(Math.min(cap, Math.max(1, v))) - lo) / (hi - lo));
  } else if (P.reverse) {
    const limit = kind === 'fos' && S.plot.fosLimit > 0 ? S.plot.fosLimit : 0;
    map = limit ? v => (v < limit ? [0.85, 0.12, 0.12] : [0.2, 0.35, 0.9]) : v => rainbow(1 - (Math.min(hi, v) - lo) / (hi - lo || 1));
  }
  viewer.paintResult(vals, lo, hi, map);
  // deformada
  const r = st.result, U = st.type === 'static' ? r.U : S.studies.find(s => s.id === r.base)?.result?.U;
  const maxU = st.type === 'static' ? r.summary.maxU : 0;
  let scale = 0;
  if (S.plot.deformed && U && maxU > 0) scale = S.plot.scaleMode === 'true' ? 1 : S.plot.scaleMode === 'user' ? (S.plot.userScale || 1) : 0.06 * viewer.diag / maxU;
  viewer.setDeformation(scale ? U : null, scale);
  // legenda
  legend.hidden = false; legend.innerHTML = '';
  const stops = Array.from({ length: 11 }, (_, k) => k / 10);
  const grad = P.reverse || kind === 'life' ? stops.map(t => `rgb(${rainbow(t).map(x => Math.round(x * 255))}) ${(t * 100).toFixed(0)}%`).join(',') : stops.map(t => `rgb(${rainbow(1 - t).map(x => Math.round(x * 255))}) ${(t * 100).toFixed(0)}%`).join(',');
  const bar = h('div', { class: 'bar', style: `background:linear-gradient(${grad});height:${Math.min(320, view.clientHeight - 140)}px` });
  const ticks = h('div', { class: 'ticks' });
  for (let k = 0; k <= 10; k++) {
    const t = 1 - k / 10; let v = lo + t * (hi - lo);
    if (kind === 'life') v = 10 ** v;
    ticks.append(h('span', {}, (k === 0 && (kind === 'fos' || kind === 'fsf') && max > hi ? '> ' : '') + fmt(v)));
  }
  legend.append(h('div', { class: 'title' }, `${P.label}${P.unit ? ' (' + P.unit + ')' : ''}`), bar, ticks);
  if (kind === 'vm' && r.material && r.material.Sy > lo && r.material.Sy < hi) {
    const y = (1 - (r.material.Sy - lo) / (hi - lo)) * parseFloat(bar.style.height);
    legend.append(h('div', { class: 'yield', style: `top:${y - 7}px` }, `Escoamento: ${fmt(r.material.Sy)}`));
  }
  // cabeçalho do gráfico
  info.hidden = false; info.innerHTML = '';
  const lines = [`Nome do modelo: ${S.modelName}`, `Nome do estudo: ${st.name}`, `Tipo de gráfico: ${P.title || P.label}`];
  if (st.type === 'static') lines.push(scale ? `Escala de deformação: ${fmt(scale)}` : 'Forma não deformada');
  if (st.type === 'fatigue') lines.push(`${fmt(st.event.cycles)} ciclos · ${LOAD_TYPES[st.event.loadType].label} · ${MEAN_CORRECTIONS[st.mean]}`);
  lines.forEach(l => info.append(h('div', {}, l)));
  // máximo/mínimo
  if (!S.probes.some(p => p.auto)) {
    let iMax = 0, iMin = 0;
    for (let i = 0; i < vals.length; i++) { if (vals[i] > vals[iMax]) iMax = i; if (vals[i] < vals[iMin]) iMin = i; }
    const worstIdx = (P.reverse || kind === 'life') ? iMin : iMax;
    S.probes = S.probes.concat([{ auto: true, idx: worstIdx, label: (P.reverse || kind === 'life') ? 'Mín' : 'Máx' }]);
  }
  drawProbeLabels(vals);
}
function addProbe(hit) {
  if (!hit.display) return;
  S.probes.push({ verts: hit.verts, point: hit.point.clone() });
  drawProbeLabels();
}
function drawProbeLabels(vals) {
  const host = $('#probe-labels'); host.innerHTML = '';
  const st = study(); if (!S.plot || !st || !st.result) return;
  vals = vals || (S.plotVals = plotValues(S.plot.kind));
  const pos = viewer.mesh.geometry.attributes.position.array, P = PLOTS[S.plot.kind];
  for (const p of S.probes) {
    let x, val;
    if (p.auto) { const i = p.idx; x = { x: pos[3 * i], y: pos[3 * i + 1], z: pos[3 * i + 2] }; val = vals[i]; }
    else {
      const [a, b, c] = p.verts, A = [pos[3 * a], pos[3 * a + 1], pos[3 * a + 2]], B = [pos[3 * b], pos[3 * b + 1], pos[3 * b + 2]], C = [pos[3 * c], pos[3 * c + 1], pos[3 * c + 2]];
      const w = bary(p.point, A, B, C); val = w[0] * vals[a] + w[1] * vals[b] + w[2] * vals[c]; x = p.point;
    }
    const s = viewer.toScreen(x); if (!s.visible) continue;
    host.append(h('div', { class: 'plabel' + (p.auto ? ' max' : ''), style: `left:${s.x}px;top:${s.y}px` }, `${p.auto ? p.label + ': ' : ''}${fmt(val)}${P.unit && P.unit !== '%' ? ' ' + P.unit.split(' ')[0] : P.unit}`));
  }
}
function bary(p, A, B, C) {
  const v0 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v1 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], v2 = [p.x - A[0], p.y - A[1], p.z - A[2]];
  const d = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const d00 = d(v0, v0), d01 = d(v0, v1), d11 = d(v1, v1), d20 = d(v2, v0), d21 = d(v2, v1), den = d00 * d11 - d01 * d01 || 1;
  const v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den;
  return [1 - v - w, v, w];
}

function paintSetup() {
  const st = study(); if (!S.model) return;
  viewer.clearGlyphs();
  const m = new Map();
  if (st && st.type === 'static') {
    for (const f of st.fixtures) { f.faces.forEach(x => m.set(x, Viewer.COL.fix)); viewer.addGlyphs(f.faces, f.type); }
    for (const l of st.loads) {
      if (l.type === 'gravity') { viewer.addGravityGlyph(AXES[l.axis].map(x => l.reverse ? -x : x)); continue; }
      l.faces.forEach(x => m.set(x, Viewer.COL.load));
      viewer.addGlyphs(l.faces, l.type, { dir: l.type === 'force' && l.mode === 'dir' ? AXES[l.axis] : null, reverse: l.reverse });
    }
  }
  if (!(PM && PM.select)) viewer.paintFaces(m);
}

// ================================================================= relatório
async function report() {
  const st = study(); if (!st || !st.result) return;
  const shots = [];
  const keep = { ...S.plot };
  const kinds = st.type === 'static' ? ['vm', 'ures', 'fos'] : ['damage', 'life', 'fsf'];
  for (const k of kinds) { S.plot = { ...keep, kind: k }; S.probes = []; drawPlot(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); shots.push([PLOTS[k].label, viewer.screenshot()]); }
  S.plot = keep; S.probes = []; refresh();
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const rows = arr => arr.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
  const m = S.material; let body = '';
  body += `<h2>Material</h2><table>${rows([['Nome', m.name], ['Módulo de elasticidade', fmt(m.E) + ' MPa'], ['Poisson', fmt(m.nu)], ['Massa específica', fmt(m.rho) + ' g/cm³'], ['Limite de escoamento', fmt(m.Sy) + ' MPa'], ['Resistência à tração', fmt(m.Su) + ' MPa']])}</table>`;
  if (st.type === 'static') {
    const sm = st.result.summary, mi = st.result.meshInfo;
    body += `<h2>Acessórios de fixação</h2><table>${rows(st.fixtures.map(f => [f.name, `${f.type === 'fixed' ? 'Geometria fixa' : 'Rolete/deslizante'} em ${f.faces.length} face(s)`]))}</table>`;
    body += `<h2>Cargas</h2><table>${rows(st.loads.map(l => [l.name, loadSummary(l) + (l.faces && l.faces.length ? ` em ${l.faces.length} face(s)` : '')]))}</table>`;
    body += `<h2>Malha</h2><table>${rows([['Tipo', 'Sólida, hexaedros de 8 nós (modos incompatíveis)'], ['Elementos', mi.ne.toLocaleString('pt-BR')], ['Nós', mi.nn.toLocaleString('pt-BR')], ['Tamanho do elemento', mi.hv.map(x => fmt(x, 3)).join(' × ') + ' mm']])}</table>`;
    body += `<h2>Resultados</h2><table>${rows([['Tensão von Mises máxima', `${fmt(sm.maxVM)} MPa em (${sm.maxVMat.map(x => fmt(x, 4)).join('; ')}) mm`], ['Deslocamento máximo', `${fmt(sm.maxU)} mm em (${sm.maxUat.map(x => fmt(x, 4)).join('; ')}) mm`], ['Fator de segurança mínimo', fmt(m.Sy / sm.maxVM, 3)], ['Forças de reação (X; Y; Z)', sm.reaction.map(x => fmt(x)).join('; ') + ' N'], ['Iterações do solver', sm.iterations], ['Tempo', st.result.time.toFixed(1) + ' s']])}</table>`;
  } else {
    const w = st.result.worst, c = st.result.curve;
    body += `<h2>Evento</h2><table>${rows([['Ciclos', fmt(st.event.cycles)], ['Tipo de carga', LOAD_TYPES[st.event.loadType].label + ` (R = ${fmt(st.event.R)})`], ['Fator de escala', fmt(st.event.factor)], ['Correção da tensão média', MEAN_CORRECTIONS[st.mean]]])}</table>`;
    body += `<h2>Curva S-N</h2><table>${rows([['Acabamento', SURFACES[st.surface].label], ['Confiabilidade', st.reliability + '%'], ['ka; kb; ke', [c.ka, c.kb, c.ke].map(x => fmt(x, 3)).join('; ')], ['Se corrigido', fmt(c.Se) + ' MPa'], ['Resistência a 10³ ciclos', fmt(c.f * c.Su) + ' MPa']])}</table>`;
    body += `<h2>Resultados</h2><table>${rows([['Dano máximo', fmt(w.damage * 100) + ' %'], ['Vida no ponto crítico', w.life === Infinity ? 'Infinita' : fmt(w.life) + ' ciclos'], ['Tensão de pico no ponto crítico', fmt(w.s) + ' MPa'], ['Amplitude equivalente', fmt(w.sar) + ' MPa'], ['FS à fadiga mínimo', fmt(minFinite(st.result.fsf), 3)]])}</table>`;
  }
  body += shots.map(([t, src]) => `<h2>${esc(t)}</h2><img src="${src}">`).join('');
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório ${esc(st.name)}</title><style>body{font-family:Segoe UI,system-ui,sans-serif;max-width:900px;margin:24px auto;padding:0 16px;color:#1d2430}h1{margin-bottom:0}h2{border-bottom:2px solid #b5202c;padding-bottom:3px;margin-top:28px}table{border-collapse:collapse;width:100%}td{border:1px solid #ccd;padding:5px 8px}td:first-child{width:40%;background:#f4f6f9}img{width:100%;border:1px solid #ccd}.note{color:#667;font-size:12px}@media print{button{display:none}}</style></head><body><button onclick="print()">Imprimir / salvar PDF</button><h1>Relatório de simulação</h1><div>${esc(S.modelName)} — ${esc(st.name)} — ${new Date().toLocaleString('pt-BR')}</div>${body}<p class="note">Gerado pelo SimCraft. Modelo linear elástico (pequenas deformações). Confira os resultados com cálculos manuais ou ensaios antes de decisões de projeto.</p></body></html>`;
  const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); } else alertBox('Relatório', 'Permita janelas pop-up para ver o relatório.');
}

// ================================================================= exportar/importar estudo
function exportSetup() {
  const data = { app: 'SimCraft', model: S.modelName, nFaces: S.model.nFaces, material: S.material, studies: S.studies.map(s => { const { result, meshInfo, ...r } = s; return r; }) };
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: S.modelName + '.simcraft.json' });
  a.click();
}
function importSetup() {
  const inp = h('input', { type: 'file', accept: '.json', onchange: async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      if (d.nFaces !== S.model.nFaces) if (!await confirmBox('Peça diferente', 'O estudo foi feito para outra peça (número de faces diferente). Importar mesmo assim?')) return;
      S.material = d.material; S.studies = d.studies.map(s => ({ ...s, result: null, meshInfo: null }));
      uid = Math.max(...S.studies.flatMap(s => [s.id, ...(s.fixtures || []).map(x => x.id), ...(s.loads || []).map(x => x.id)])) + 1;
      S.active = S.studies[0].id; S.plot = null; refresh(); persist();
    } catch (err) { alertBox('Arquivo inválido', err.message); }
  } });
  inp.click();
}

// ================================================================= diálogos
function modal(title, ic, body, buttons) {
  const m = $('#modal'); m.innerHTML = '';
  m.append(h('div', { class: 'dlg' }, h('div', { class: 'dh' }, ic, title), h('div', { class: 'db' }, body), buttons && buttons.length ? h('div', { class: 'df' }, ...buttons) : null));
  m.hidden = false;
}
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
function alertBox(title, content) { modal(title, icon('damage'), typeof content === 'string' ? h('div', { style: 'max-width:460px;line-height:1.45' }, content) : content, [h('button', { class: 'primary', onclick: closeModal }, 'OK')]); }
function confirmBox(title, text) {
  return new Promise(res => modal(title, icon('study'), h('div', { style: 'max-width:460px' }, text), [h('button', { class: 'plain', onclick: () => { closeModal(); res(false); } }, 'Não'), h('button', { class: 'primary', onclick: () => { closeModal(); res(true); } }, 'Sim')]));
}
let busyCount = 0;
function busy(t) { busyCount++; status(t); document.body.style.cursor = 'progress'; }
function idle() { busyCount = Math.max(0, busyCount - 1); if (!busyCount) document.body.style.cursor = ''; }

// ================================================================= atualização geral
function refresh() {
  renderRibbon(); renderTree(); renderTabs(); renderViewBar();
  if (S.model) { if (!PM || !PM.select) drawPlot(); else { viewer.clearGlyphs(); paintSelection(); } }
}
refresh();
status('Abra uma peça do SolidCraft (.sc, .step, .3mf) ou use a peça de exemplo.');
window.SimCraft = { S, viewer }; // para depuração
