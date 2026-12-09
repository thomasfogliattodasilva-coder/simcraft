// Leitores de modelo: 3MF (com as tags de face do SolidCraft) e STL.
// Saída comum: { verts: Float64Array, tris: Uint32Array, triFace: Int32Array, faceNames: string[], tagged: bool }

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Lê um .zip simples (diretório central) e devolve { nome: Uint8Array } */
export async function unzip(buf) {
  const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Arquivo 3MF inválido (não é zip).');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = {};
  for (let n = 0; n < count; n++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    const lstart = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = b.subarray(lstart, lstart + csize);
    out[name] = method === 0 ? data : await inflateRaw(data);
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

const UNIT = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

export async function load3MF(buf) {
  const files = await unzip(buf);
  const key = Object.keys(files).find(k => k.toLowerCase().endsWith('.model'));
  if (!key) throw new Error('3MF sem modelo 3D.');
  const xml = new TextDecoder().decode(files[key]);
  const scale = UNIT[(xml.match(/<model[^>]*\bunit="(\w+)"/) || [])[1]] || 1;
  const verts = [], tris = [], triFace = [];
  let tagged = false, faceBase = 0;
  const objRe = /<object\b([^>]*)>([\s\S]*?)<\/object>/g;
  let m;
  while ((m = objRe.exec(xml))) {
    const body = m[2]; if (!body.includes('<mesh')) continue;
    const vb = verts.length / 3;
    for (const v of body.matchAll(/<vertex\b[^>]*?x="([^"]+)"[^>]*?y="([^"]+)"[^>]*?z="([^"]+)"/g)) verts.push(+v[1] * scale, +v[2] * scale, +v[3] * scale);
    let maxF = -1;
    for (const t of body.matchAll(/<triangle\b([^>]*)\/?>/g)) {
      const a = t[1];
      const g = k => +((a.match(new RegExp('\\b' + k + '="(\\d+)"')) || [])[1]);
      tris.push(vb + g('v1'), vb + g('v2'), vb + g('v3'));
      const f = a.match(/ft:face="(\d+)"/);
      if (f) { tagged = true; triFace.push(faceBase + +f[1]); maxF = Math.max(maxF, +f[1]); } else triFace.push(-1);
    }
    faceBase += maxF + 1;
  }
  if (!tris.length) throw new Error('3MF sem triângulos.');
  const model = { verts: Float64Array.from(verts), tris: Uint32Array.from(tris), triFace: Int32Array.from(triFace), tagged };
  if (!tagged) segmentByAngle(model);
  return finish(model);
}

export function loadSTL(buf) {
  const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const raw = [];
  const n = b.length >= 84 ? dv.getUint32(80, true) : 0;
  if (b.length === 84 + n * 50 && n > 0) {
    for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; for (let k = 0; k < 9; k++) raw.push(dv.getFloat32(o + 4 * k, true)); }
  } else {
    const txt = new TextDecoder().decode(b);
    for (const v of txt.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) raw.push(+v[1], +v[2], +v[3]);
  }
  if (!raw.length) throw new Error('STL vazio ou inválido.');
  // solda vértices iguais
  const map = new Map(), verts = [], tris = [];
  const q = x => Math.round(x * 1e5);
  for (let i = 0; i < raw.length; i += 3) {
    const k = q(raw[i]) + ',' + q(raw[i + 1]) + ',' + q(raw[i + 2]);
    let id = map.get(k); if (id === undefined) { id = verts.length / 3; verts.push(raw[i], raw[i + 1], raw[i + 2]); map.set(k, id); }
    tris.push(id);
  }
  const model = { verts: Float64Array.from(verts), tris: Uint32Array.from(tris), triFace: new Int32Array(tris.length / 3).fill(-1), tagged: false };
  segmentByAngle(model);
  return finish(model);
}

/** Sem tags de face: agrupa triângulos vizinhos com normais parecidas (< 25°) em "faces". */
export function segmentByAngle(model, deg = 25) {
  const { verts: v, tris: t } = model, nt = t.length / 3, cosL = Math.cos(deg * Math.PI / 180);
  const N = new Float64Array(nt * 3);
  for (let i = 0; i < nt; i++) {
    const a = 3 * t[3 * i], b = 3 * t[3 * i + 1], c = 3 * t[3 * i + 2];
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, L = Math.hypot(x, y, z) || 1;
    N[3 * i] = x / L; N[3 * i + 1] = y / L; N[3 * i + 2] = z / L;
  }
  const edge = new Map();
  for (let i = 0; i < nt; i++) for (let k = 0; k < 3; k++) {
    const p = t[3 * i + k], q = t[3 * i + (k + 1) % 3], key = p < q ? p + '_' + q : q + '_' + p;
    let l = edge.get(key); if (!l) edge.set(key, l = []); l.push(i);
  }
  const face = model.triFace; face.fill(-1);
  let nf = 0;
  for (let s = 0; s < nt; s++) {
    if (face[s] >= 0) continue;
    const stack = [s]; face[s] = nf;
    while (stack.length) {
      const i = stack.pop();
      for (let k = 0; k < 3; k++) {
        const p = t[3 * i + k], q = t[3 * i + (k + 1) % 3], key = p < q ? p + '_' + q : q + '_' + p;
        for (const j of edge.get(key)) if (face[j] < 0 && N[3 * i] * N[3 * j] + N[3 * i + 1] * N[3 * j + 1] + N[3 * i + 2] * N[3 * j + 2] > cosL) { face[j] = nf; stack.push(j); }
      }
    }
    nf++;
  }
}

function finish(model) {
  const nf = model.triFace.reduce((m, f) => Math.max(m, f), -1) + 1;
  model.nFaces = nf;
  return model;
}

export async function loadModel(name, buf) {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === '3mf') return load3MF(buf);
  if (ext === 'stl') return loadSTL(buf);
  throw new Error('Formato não suportado aqui: .' + ext);
}
