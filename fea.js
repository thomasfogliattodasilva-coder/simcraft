// SimCraft — núcleo de elementos finitos (análise estática linear).
// Malha: voxels hexaédricos de 8 nós com modos incompatíveis (Wilson/Taylor),
// que corrigem o travamento por cisalhamento em flexão. Todos os elementos são
// cubos iguais, então a matriz de rigidez é calculada uma vez só e o sistema
// é resolvido sem montar a matriz global (gradiente conjugado + Jacobi).
// Unidades: mm, N, MPa (N/mm²), g/cm³.

// ---------------------------------------------------------------- elemento
const SGN = [];
for (let a = 0; a < 8; a++) SGN.push([(a & 1) ? 1 : -1, (a & 2) ? 1 : -1, (a & 4) ? 1 : -1]);

function dMat(E, nu) {
  const l = E * nu / ((1 + nu) * (1 - 2 * nu)), m = E / (2 * (1 + nu));
  return [
    [l + 2 * m, l, l, 0, 0, 0], [l, l + 2 * m, l, 0, 0, 0], [l, l, l + 2 * m, 0, 0, 0],
    [0, 0, 0, m, 0, 0], [0, 0, 0, 0, m, 0], [0, 0, 0, 0, 0, m]];
}

// B (6 x 3k) a partir das derivadas cartesianas dN[k] = [dx, dy, dz]
function bMat(dN) {
  const n = dN.length * 3, B = Array.from({ length: 6 }, () => new Float64Array(n));
  dN.forEach(([dx, dy, dz], k) => {
    const u = 3 * k, v = u + 1, w = u + 2;
    B[0][u] = dx; B[3][u] = dy; B[5][u] = dz;
    B[1][v] = dy; B[3][v] = dx; B[4][v] = dz;
    B[2][w] = dz; B[4][w] = dy; B[5][w] = dx;
  });
  return B;
}

function invert(A, n) {
  const M = A.map(r => Float64Array.from(r)), I = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n); r[i] = 1; return r; });
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; [I[c], I[p]] = [I[p], I[c]];
    const d = M[c][c];
    for (let j = 0; j < n; j++) { M[c][j] /= d; I[c][j] /= d; }
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = M[r][c]; if (!f) continue;
      for (let j = 0; j < n; j++) { M[r][j] -= f * M[c][j]; I[r][j] -= f * I[c][j]; }
    }
  }
  return I;
}

function inv3(J) {
  const [a, b, c, d, e, f, g, h, i] = J;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  const r = 1 / det;
  return { det, inv: [A * r, -(b * i - c * h) * r, (b * f - c * e) * r, B * r, (a * i - c * g) * r, -(a * f - c * d) * r, C * r, -(a * h - b * g) * r, (a * e - b * d) * r] };
}

/**
 * Matrizes de um hexaedro de 8 nós qualquer (nós na ordem a = ix + 2·iy + 4·iz),
 * com 9 modos incompatíveis condensados (forma de Taylor, passa no "patch test").
 * X: 24 coordenadas. Devolve Ke (24x24) e, se pedido, Sc: tensões nos 8 cantos (8·6x24).
 * null se o elemento estiver invertido.
 */
export function hexMatrices(D, X, withStress = false) {
  const N = 33, g = 1 / Math.sqrt(3);
  const local = (x, y, z) => SGN.map(([a, b, c]) => [a * (1 + b * y) * (1 + c * z) / 8, b * (1 + a * x) * (1 + c * z) / 8, c * (1 + a * x) * (1 + b * y) / 8]);
  const jacobian = dl => {
    const J = new Array(9).fill(0);
    for (let a = 0; a < 8; a++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) J[3 * i + j] += dl[a][i] * X[3 * a + j];
    return inv3(J);
  };
  const J0 = jacobian(local(0, 0, 0));
  if (!(J0.det > 0)) return null;
  const bAt = (x, y, z) => {
    const dl = local(x, y, z), J = jacobian(dl);
    if (!(J.det > 0)) return null;
    const v = J.inv, v0 = J0.inv, s = J0.det / J.det;
    const dN = dl.map(([p, q, r]) => [v[0] * p + v[1] * q + v[2] * r, v[3] * p + v[4] * q + v[5] * r, v[6] * p + v[7] * q + v[8] * r]);
    for (const [m, xi] of [[0, x], [1, y], [2, z]]) { const d = -2 * xi * s; dN.push([v0[m] * d, v0[3 + m] * d, v0[6 + m] * d]); }
    return { B: bMat(dN), det: J.det };
  };
  const K = Array.from({ length: N }, () => new Float64Array(N));
  for (const gx of [-g, g]) for (const gy of [-g, g]) for (const gz of [-g, g]) {
    const r = bAt(gx, gy, gz); if (!r) return null;
    const { B, det: w } = r;
    const DB = D.map(row => { const o = new Float64Array(N); for (let k = 0; k < 6; k++) if (row[k]) for (let j = 0; j < N; j++) o[j] += row[k] * B[k][j]; return o; });
    for (let i = 0; i < N; i++) for (let k = 0; k < 6; k++) { const b = B[k][i]; if (!b) continue; const o = DB[k]; for (let j = 0; j < N; j++) K[i][j] += w * b * o[j]; }
  }
  const ii = [24, 25, 26, 27, 28, 29, 30, 31, 32];
  const inv = invert(ii.map(r => ii.map(c => K[r][c])), 9);
  const Ke = new Float64Array(576);
  for (let i = 0; i < 24; i++) {
    const t = new Float64Array(9);
    for (let a = 0; a < 9; a++) { let x = 0; for (let b = 0; b < 9; b++) x += K[i][24 + b] * inv[b][a]; t[a] = x; }
    for (let j = 0; j < 24; j++) { let x = K[i][j]; for (let a = 0; a < 9; a++) x -= t[a] * K[24 + a][j]; Ke[i * 24 + j] = x; }
  }
  for (let i = 0; i < 24; i++) for (let j = i + 1; j < 24; j++) { const m = (Ke[i * 24 + j] + Ke[j * 24 + i]) / 2; Ke[i * 24 + j] = Ke[j * 24 + i] = m; }
  if (!withStress) return { Ke };
  // modos internos recuperados: α = A·ue, A = -Kii⁻¹·Kic; tensão no canto = D·(Bc + Bi·A)·ue
  const A = Array.from({ length: 9 }, (_, a) => { const r = new Float64Array(24); for (let j = 0; j < 24; j++) { let x = 0; for (let b = 0; b < 9; b++) x -= inv[a][b] * K[24 + b][j]; r[j] = x; } return r; });
  const Sc = new Float64Array(8 * 6 * 24);
  for (let corner = 0; corner < 8; corner++) {
    const [ga, gb, gc] = SGN[corner];
    const r = bAt(ga * 0.999, gb * 0.999, gc * 0.999) || bAt(0, 0, 0);
    const Bf = r.B.map(row => { const o = new Float64Array(24); for (let j = 0; j < 24; j++) { let x = row[j]; for (let a = 0; a < 9; a++) x += row[24 + a] * A[a][j]; o[j] = x; } return o; });
    for (let r6 = 0; r6 < 6; r6++) for (let j = 0; j < 24; j++) { let x = 0; for (let k = 0; k < 6; k++) x += D[r6][k] * Bf[k][j]; Sc[(corner * 6 + r6) * 24 + j] = x; }
  }
  return { Ke, Sc };
}

export const boxCoords = hv => { const X = new Float64Array(24); SGN.forEach(([a, b, c], k) => { X[3 * k] = (a + 1) / 2 * hv[0]; X[3 * k + 1] = (b + 1) / 2 * hv[1]; X[3 * k + 2] = (c + 1) / 2 * hv[2]; }); return X; };

/** Rigidez de um tijolo hx·hy·hz (compatibilidade com testes). */
export function buildKe(E, nu, hv, withStress = false) {
  if (typeof hv === 'number') hv = [hv, hv, hv];
  const r = hexMatrices(dMat(E, nu), boxCoords(hv), withStress);
  return withStress ? r : r.Ke;
}
export { dMat };

// ---------------------------------------------------------------- geometria
export function meshVolume(v, t) {
  let V = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = 3 * t[i], b = 3 * t[i + 1], c = 3 * t[i + 2];
    V += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) - v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]);
  }
  return V / 6;
}

function closestOnTri(px, py, pz, v, ia, ib, ic, out) {
  const ax = v[ia], ay = v[ia + 1], az = v[ia + 2], bx = v[ib], by = v[ib + 1], bz = v[ib + 2], cx = v[ic], cy = v[ic + 1], cz = v[ic + 2];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const set = (x, y, z) => { out[0] = x; out[1] = y; out[2] = z; };
  if (d1 <= 0 && d2 <= 0) return set(ax, ay, az);
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return set(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const t = d1 / (d1 - d3); return set(ax + t * abx, ay + t * aby, az + t * abz); }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return set(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const t = d2 / (d2 - d6); return set(ax + t * acx, ay + t * acy, az + t * acz); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const t = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return set(bx + t * (cx - bx), by + t * (cy - by), bz + t * (cz - bz)); }
  const dn = 1 / (va + vb + vc), vv = vb * dn, ww = vc * dn;
  return set(ax + abx * vv + acx * ww, ay + aby * vv + acy * ww, az + abz * vv + acz * ww);
}

/**
 * Gera a malha de voxels.
 * verts: Float64Array xyz, tris: Uint32Array, triFace: Int32Array (face B-rep de cada triângulo)
 * opts.target: nº aproximado de elementos  | opts.h: tamanho do elemento (mm)
 */
export function buildMesh(verts, tris, triFace, opts = {}) {
  const nt = tris.length / 3;
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < verts.length; i += 3) for (let d = 0; d < 3; d++) { min[d] = Math.min(min[d], verts[i + d]); max[d] = Math.max(max[d], verts[i + d]); }
  const V = Math.abs(meshVolume(verts, tris));
  // Elementos em forma de tijolo: o tamanho em cada eixo é ajustado para que a caixa
  // envolvente da peça caiba num número inteiro de elementos (faces externas exatas).
  const h0 = opts.h || Math.cbrt(V / (opts.target || 30000));
  const n = [0, 1, 2].map(d => Math.max(1, Math.round((max[d] - min[d]) / h0)));
  const hv = [0, 1, 2].map(d => (max[d] - min[d]) > 0 ? (max[d] - min[d]) / n[d] : h0);
  const [hx, hy, hz] = hv, h = Math.cbrt(hx * hy * hz), hmax = Math.max(hx, hy, hz);
  const origin = min.slice();
  const [nx, ny, nz] = n;
  if (nx * ny * nz > 60e6) throw new Error('Malha fina demais para esta peça. Use um elemento maior.');

  // --- dentro/fora: raio ao longo de +X em cada coluna (y,z)
  const cols = Array.from({ length: ny * nz }, () => null);
  const jy = hy * 1.234567e-5, jz = hz * 7.654321e-6; // desvio para não acertar arestas em cheio
  for (let t = 0; t < nt; t++) {
    const a = 3 * tris[3 * t], b = 3 * tris[3 * t + 1], c = 3 * tris[3 * t + 2];
    const y0 = Math.min(verts[a + 1], verts[b + 1], verts[c + 1]), y1 = Math.max(verts[a + 1], verts[b + 1], verts[c + 1]);
    const z0 = Math.min(verts[a + 2], verts[b + 2], verts[c + 2]), z1 = Math.max(verts[a + 2], verts[b + 2], verts[c + 2]);
    const j0 = Math.max(0, Math.ceil((y0 - origin[1]) / hy - 0.5 - 1e-9)), j1 = Math.min(ny - 1, Math.floor((y1 - origin[1]) / hy - 0.5 + 1e-9));
    const k0 = Math.max(0, Math.ceil((z0 - origin[2]) / hz - 0.5 - 1e-9)), k1 = Math.min(nz - 1, Math.floor((z1 - origin[2]) / hz - 0.5 + 1e-9));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) {
      const py = origin[1] + (j + 0.5) * hy + jy, pz = origin[2] + (k + 0.5) * hz + jz;
      const ay = verts[a + 1] - py, az = verts[a + 2] - pz, by = verts[b + 1] - py, bz = verts[b + 2] - pz, cy = verts[c + 1] - py, cz = verts[c + 2] - pz;
      const w0 = by * cz - bz * cy, w1 = cy * az - cz * ay, w2 = ay * bz - az * by;
      if ((w0 < 0 || w1 < 0 || w2 < 0) && (w0 > 0 || w1 > 0 || w2 > 0)) continue;
      const s = w0 + w1 + w2; if (s === 0) continue;
      const x = (w0 * verts[a] + w1 * verts[b] + w2 * verts[c]) / s;
      const ci = j + ny * k; (cols[ci] || (cols[ci] = [])).push(x);
    }
  }
  const cells = new Uint8Array(nx * ny * nz);
  let oddCols = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    const xs = cols[j + ny * k]; if (!xs) continue;
    xs.sort((p, q) => p - q);
    if (xs.length % 2) oddCols++;
    for (let m = 0; m + 1 < xs.length; m += 2) {
      const i0 = Math.max(0, Math.ceil((xs[m] - origin[0]) / hx - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[m + 1] - origin[0]) / hx - 0.5));
      for (let i = i0; i <= i1; i++) cells[i + nx * (j + ny * k)] = 1;
    }
  }

  // --- mantém só o maior pedaço ligado por faces (pedaços soltos não têm rigidez)
  const comp = new Int32Array(cells.length).fill(-1), queue = new Int32Array(cells.length);
  let best = -1, bestSize = 0, nComp = 0;
  for (let s0 = 0; s0 < cells.length; s0++) {
    if (!cells[s0] || comp[s0] >= 0) continue;
    let qh = 0, qt = 0; queue[qt++] = s0; comp[s0] = nComp;
    while (qh < qt) {
      const c = queue[qh++], i = c % nx, j = ((c / nx) | 0) % ny, k = (c / (nx * ny)) | 0;
      const nb = [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, j > 0 ? c - nx : -1, j < ny - 1 ? c + nx : -1, k > 0 ? c - nx * ny : -1, k < nz - 1 ? c + nx * ny : -1];
      for (const q of nb) if (q >= 0 && cells[q] && comp[q] < 0) { comp[q] = nComp; queue[qt++] = q; }
    }
    if (qt > bestSize) { bestSize = qt; best = nComp; }
    nComp++;
  }
  let dropped = 0;
  for (let c = 0; c < cells.length; c++) if (cells[c] && comp[c] !== best) { cells[c] = 0; dropped++; }

  // --- nós e elementos
  const NX = nx + 1, NY = ny + 1, NZ = nz + 1;
  const nodeOf = new Int32Array(NX * NY * NZ).fill(-1);
  const elemCell = [];
  for (let c = 0; c < cells.length; c++) if (cells[c]) elemCell.push(c);
  const ne = elemCell.length;
  if (!ne) throw new Error('A malha ficou vazia: a peça é fechada (sólida)? Tente um elemento menor.');
  const elems = new Int32Array(ne * 8);
  let nn = 0;
  const nodeGrid = [];
  for (let e = 0; e < ne; e++) {
    const c = elemCell[e], i = c % nx, j = ((c / nx) | 0) % ny, k = (c / (nx * ny)) | 0;
    for (let a = 0; a < 8; a++) {
      const g = (i + (a & 1)) + NX * ((j + ((a >> 1) & 1)) + NY * (k + ((a >> 2) & 1)));
      if (nodeOf[g] < 0) { nodeOf[g] = nn++; nodeGrid.push(g); }
      elems[e * 8 + a] = nodeOf[g];
    }
  }
  const nodeXYZ = new Float64Array(nn * 3);
  nodeGrid.forEach((g, id) => {
    const i = g % NX, j = ((g / NX) | 0) % NY, k = (g / (NX * NY)) | 0;
    nodeXYZ[3 * id] = origin[0] + i * hx; nodeXYZ[3 * id + 1] = origin[1] + j * hy; nodeXYZ[3 * id + 2] = origin[2] + k * hz;
  });

  // --- áreas e normais verdadeiras de cada face (do CAD)
  const nFaces = triFace.reduce((m, f) => Math.max(m, f), -1) + 1;
  const faceArea = new Float64Array(nFaces), faceNormal = new Float64Array(nFaces * 3), triN = new Float64Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = 3 * tris[3 * t], b = 3 * tris[3 * t + 1], c = 3 * tris[3 * t + 2];
    const ux = verts[b] - verts[a], uy = verts[b + 1] - verts[a + 1], uz = verts[b + 2] - verts[a + 2];
    const vx = verts[c] - verts[a], vy = verts[c + 1] - verts[a + 1], vz = verts[c + 2] - verts[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, L = Math.hypot(cx, cy, cz) || 1;
    triN[3 * t] = cx / L; triN[3 * t + 1] = cy / L; triN[3 * t + 2] = cz / L;
    const f = triFace[t]; faceArea[f] += L / 2;
    faceNormal[3 * f] += cx / 2; faceNormal[3 * f + 1] += cy / 2; faceNormal[3 * f + 2] += cz / 2;
  }

  // --- grade auxiliar de triângulos para "qual face está mais perto"
  const B = 2 * hmax, bn = [0, 1, 2].map(d => Math.max(1, Math.ceil((max[d] - min[d] + 4 * B) / B)));
  const bo = [0, 1, 2].map(d => min[d] - 2 * B);
  const buckets = new Map();
  for (let t = 0; t < nt; t++) {
    const ids = [3 * tris[3 * t], 3 * tris[3 * t + 1], 3 * tris[3 * t + 2]];
    const lo = [0, 1, 2].map(d => Math.max(0, Math.floor((Math.min(...ids.map(x => verts[x + d])) - 1.5 * hmax - bo[d]) / B)));
    const hi = [0, 1, 2].map(d => Math.min(bn[d] - 1, Math.floor((Math.max(...ids.map(x => verts[x + d])) + 1.5 * hmax - bo[d]) / B)));
    for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) {
      const key = x + bn[0] * (y + bn[1] * z); let l = buckets.get(key); if (!l) buckets.set(key, l = []); l.push(t);
    }
  }
  const tmp = [0, 0, 0];
  function nearestTri(px, py, pz, nxq, nyq, nzq) {
    const key = [0, 1, 2].map(d => Math.min(bn[d] - 1, Math.max(0, Math.floor(([px, py, pz][d] - bo[d]) / B))));
    let list = buckets.get(key[0] + bn[0] * (key[1] + bn[1] * key[2]));
    if (!list) list = Array.from({ length: nt }, (_, i) => i);
    let bt = -1, bs = Infinity;
    for (const t of list) {
      closestOnTri(px, py, pz, verts, 3 * tris[3 * t], 3 * tris[3 * t + 1], 3 * tris[3 * t + 2], tmp);
      const d = Math.hypot(tmp[0] - px, tmp[1] - py, tmp[2] - pz);
      const align = nxq * triN[3 * t] + nyq * triN[3 * t + 1] + nzq * triN[3 * t + 2];
      const score = d + 0.6 * hmax * (1 - align);
      if (score < bs) { bs = score; bt = t; }
    }
    return bt;
  }

  // --- faces de voxel expostas (a "pele" da malha), cada uma ligada a uma face do CAD
  const DIRS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
  const QUAD = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]]; // nós locais por lado
  const SIDE_AREA = [hy * hz, hy * hz, hx * hz, hx * hz, hx * hy, hx * hy];
  const qNodes = [], qTri = [], qFace = [], qArea = [];
  for (let e = 0; e < ne; e++) {
    const c = elemCell[e], i = c % nx, j = ((c / nx) | 0) % ny, k = (c / (nx * ny)) | 0;
    for (let d = 0; d < 6; d++) {
      const [di, dj, dk] = DIRS[d], ii = i + di, jj = j + dj, kk = k + dk;
      const inside = ii >= 0 && jj >= 0 && kk >= 0 && ii < nx && jj < ny && kk < nz && cells[ii + nx * (jj + ny * kk)];
      if (inside) continue;
      const px = origin[0] + (i + 0.5 + di / 2) * hx, py = origin[1] + (j + 0.5 + dj / 2) * hy, pz = origin[2] + (k + 0.5 + dk / 2) * hz;
      const t = nearestTri(px, py, pz, di, dj, dk);
      for (const a of QUAD[d]) qNodes.push(elems[e * 8 + a]);
      // peso = área do quadrado projetada na superfície real (corrige a "escada" em faces inclinadas)
      const dot = t >= 0 ? Math.abs(di * triN[3 * t] + dj * triN[3 * t + 1] + dk * triN[3 * t + 2]) : 1;
      qTri.push(t); qFace.push(t >= 0 ? triFace[t] : -1); qArea.push(SIDE_AREA[d] * dot);
    }
  }

  // --- "encosta" os nós da superfície na geometria real do CAD (tira a escada dos voxels)
  const distorted = [];
  let snapped = 0;
  if (opts.snap !== false) {
    const hmin = Math.min(hx, hy, hz), limit = 0.75 * hmin;
    const surf = new Uint8Array(nn); for (const q of qNodes) surf[q] = 1;
    const base = Float64Array.from(nodeXYZ), move = new Float64Array(nn * 3);
    const cp = [0, 0, 0];
    for (let id = 0; id < nn; id++) {
      if (!surf[id]) continue;
      const px = base[3 * id], py = base[3 * id + 1], pz = base[3 * id + 2];
      const key = [px, py, pz].map((x, d) => Math.min(bn[d] - 1, Math.max(0, Math.floor((x - bo[d]) / B))));
      const list = buckets.get(key[0] + bn[0] * (key[1] + bn[1] * key[2])); if (!list) continue;
      let bd = Infinity, bx = 0, by = 0, bz = 0;
      for (const t of list) {
        closestOnTri(px, py, pz, verts, 3 * tris[3 * t], 3 * tris[3 * t + 1], 3 * tris[3 * t + 2], cp);
        const d = (cp[0] - px) ** 2 + (cp[1] - py) ** 2 + (cp[2] - pz) ** 2;
        if (d < bd) { bd = d; bx = cp[0]; by = cp[1]; bz = cp[2]; }
      }
      if (Math.sqrt(bd) > limit || bd < 1e-18) continue;
      move[3 * id] = bx - px; move[3 * id + 1] = by - py; move[3 * id + 2] = bz - pz;
    }
    const scale = new Float64Array(nn).fill(1);
    const X = new Float64Array(24), refDet = hx * hy * hz / 8;
    const quality = e => { // menor det(J) nos cantos, relativo ao tijolo regular
      for (let a = 0; a < 8; a++) { const id = elems[8 * e + a]; for (let k = 0; k < 3; k++) X[3 * a + k] = base[3 * id + k] + scale[id] * move[3 * id + k]; }
      let worst = Infinity;
      for (const [x, y, z] of SGN) {
        const J = new Array(9).fill(0);
        SGN.forEach(([a, b, c], k) => {
          const dl = [a * (1 + b * y) * (1 + c * z) / 8, b * (1 + a * x) * (1 + c * z) / 8, c * (1 + a * x) * (1 + b * y) / 8];
          for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) J[3 * i + j] += dl[i] * X[3 * k + j];
        });
        worst = Math.min(worst, inv3(J).det / refDet);
      }
      return worst;
    };
    const touched = [];
    for (let e = 0; e < ne; e++) for (let a = 0; a < 8; a++) { const id = elems[8 * e + a]; if (move[3 * id] || move[3 * id + 1] || move[3 * id + 2]) { touched.push(e); break; } }
    for (let pass = 0; pass < 5; pass++) {
      let bad = 0;
      for (const e of touched) if (quality(e) < (opts.minQuality ?? 0.3)) { bad++; for (let a = 0; a < 8; a++) { const id = elems[8 * e + a]; scale[id] = pass < 4 ? scale[id] * 0.5 : 0; } }
      if (!bad) break;
    }
    for (let id = 0; id < nn; id++) if (scale[id] > 0 && (move[3 * id] || move[3 * id + 1] || move[3 * id + 2])) {
      snapped++; for (let k = 0; k < 3; k++) nodeXYZ[3 * id + k] = base[3 * id + k] + scale[id] * move[3 * id + k];
    }
    for (const e of touched) for (let a = 0; a < 8; a++) { const id = elems[8 * e + a]; if (scale[id] > 0 && (move[3 * id] || move[3 * id + 1] || move[3 * id + 2])) { distorted.push(e); break; } }
  }

  return {
    distorted: Int32Array.from(distorted), elemCell: Int32Array.from(elemCell), nodeGrid: Int32Array.from(nodeGrid),
    h, hv, origin, n, ne, nn, elems, nodeOf, nodeXYZ, cells,
    quads: Int32Array.from(qNodes), quadTri: Int32Array.from(qTri), quadFace: Int32Array.from(qFace), quadArea: Float64Array.from(qArea),
    triN, faceArea, faceNormal, nFaces,
    stats: { cadVolume: V, meshVolume: ne * hx * hy * hz, droppedCells: dropped, openColumns: oddCols, pieces: nComp, snappedNodes: snapped, distortedElems: distorted.length },
  };
}

// ---------------------------------------------------------------- solução
function principal(s) { // s = [sx, sy, sz, txy, tyz, tzx] → [s1, s2, s3]
  const [a, b, c, d, e, f] = s;
  const p1 = d * d + e * e + f * f;
  if (p1 < 1e-30) return [a, b, c].sort((x, y) => y - x);
  const q = (a + b + c) / 3;
  const p2 = (a - q) ** 2 + (b - q) ** 2 + (c - q) ** 2 + 2 * p1, p = Math.sqrt(p2 / 6);
  const B = [(a - q) / p, d / p, f / p, d / p, (b - q) / p, e / p, f / p, e / p, (c - q) / p];
  const r = (B[0] * (B[4] * B[8] - B[5] * B[7]) - B[1] * (B[3] * B[8] - B[5] * B[6]) + B[2] * (B[3] * B[7] - B[4] * B[6])) / 2;
  const phi = r <= -1 ? Math.PI / 3 : r >= 1 ? 0 : Math.acos(r) / 3;
  const e1 = q + 2 * p * Math.cos(phi), e3 = q + 2 * p * Math.cos(phi + 2 * Math.PI / 3);
  return [e1, 3 * q - e1 - e3, e3];
}
export const vonMises = s => Math.sqrt(0.5 * ((s[0] - s[1]) ** 2 + (s[1] - s[2]) ** 2 + (s[2] - s[0]) ** 2) + 3 * (s[3] ** 2 + s[4] ** 2 + s[5] ** 2));

/**
 * mat: {E, nu, rho}
 * fixtures: [{type:'fixed'|'roller', faces:[ids]}]
 * loads: [{type:'force', faces, value(N), mode:'normal'|'dir', dir:[x,y,z], reverse}
 *         {type:'pressure', faces, value(MPa), reverse}
 *         {type:'gravity', dir:[x,y,z], g(m/s²)}]
 */
export function solveStatic(mesh, mat, fixtures, loads, opts = {}) {
  const { ne, nn, elems, quads, quadTri, quadFace, quadArea, triN, faceArea, hv } = mesh;
  const ndof = nn * 3, Ke = buildKe(mat.E, mat.nu, hv), D = dMat(mat.E, mat.nu);
  // elementos deformados (nós encostados na superfície) têm rigidez própria
  const dist = mesh.distorted || new Int32Array(0), keIdx = new Int32Array(ne).fill(-1), keStore = new Float64Array(dist.length * 576);
  const Xe = new Float64Array(24);
  const coordsOf = e => { const o = 3 * elems[8 * e]; for (let a = 0; a < 8; a++) { const id = 3 * elems[8 * e + a]; for (let k = 0; k < 3; k++) Xe[3 * a + k] = mesh.nodeXYZ[id + k] - mesh.nodeXYZ[o + k]; } return Xe; };
  dist.forEach((e, k) => { const r = hexMatrices(D, coordsOf(e)); if (!r) return; keStore.set(r.Ke, k * 576); keIdx[e] = k; });
  const f = new Float64Array(ndof), fixed = new Uint8Array(ndof);
  const nq = quadFace.length;
  const warnings = [];

  const quadsOn = faces => { const s = new Set(faces); const r = []; for (let q = 0; q < nq; q++) if (s.has(quadFace[q])) r.push(q); return r; };
  const faceAxis = faces => {
    const v = [0, 0, 0]; for (const fc of faces) for (let d = 0; d < 3; d++) v[d] += mesh.faceNormal[3 * fc + d];
    const L = Math.hypot(...v) || 1, n = v.map(x => x / L), ax = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
    return { ax, ok: Math.abs(n[ax]) > 0.97 };
  };

  for (const fx of fixtures) {
    const qs = quadsOn(fx.faces);
    if (!qs.length) { warnings.push('Um acessório de fixação não encontrou faces na malha.'); continue; }
    if (fx.type === 'fixed') { for (const q of qs) for (let a = 0; a < 4; a++) { const nd = quads[4 * q + a]; fixed[3 * nd] = fixed[3 * nd + 1] = fixed[3 * nd + 2] = 1; } }
    else if (fx.type === 'roller') {
      const { ax, ok } = faceAxis(fx.faces);
      if (!ok) warnings.push('Rolete/deslizante: a face não está alinhada com X, Y ou Z; foi usado o eixo mais próximo.');
      for (const q of qs) for (let a = 0; a < 4; a++) fixed[3 * quads[4 * q + a] + ax] = 1;
    }
  }
  if (!fixed.some(x => x)) throw new Error('Sem acessórios de fixação: a peça ficaria solta. Adicione uma "Geometria fixa".');

  const applied = [0, 0, 0];
  const addQuad = (q, fx, fy, fz) => { for (let a = 0; a < 4; a++) { const nd = quads[4 * q + a]; f[3 * nd] += fx / 4; f[3 * nd + 1] += fy / 4; f[3 * nd + 2] += fz / 4; } applied[0] += fx; applied[1] += fy; applied[2] += fz; };
  for (const ld of loads) {
    if (ld.type === 'gravity') {
      const d = ld.dir, L = Math.hypot(...d) || 1, m = mat.rho * 1e-6 * hv[0] * hv[1] * hv[2] * (ld.g ?? 9.81) / 8;
      for (let e = 0; e < ne; e++) for (let a = 0; a < 8; a++) { const nd = elems[8 * e + a]; for (let k = 0; k < 3; k++) f[3 * nd + k] += m * d[k] / L; }
      for (let k = 0; k < 3; k++) applied[k] += m * 8 * ne * d[k] / L;
      continue;
    }
    const qs = quadsOn(ld.faces);
    if (!qs.length) { warnings.push('Uma carga não encontrou faces na malha.'); continue; }
    const sgn = ld.reverse ? -1 : 1;
    const trueArea = ld.faces.reduce((s, fc) => s + faceArea[fc], 0);
    if (ld.type === 'force' && ld.mode === 'dir') {
      const d = ld.dir, L = Math.hypot(...d) || 1, A = qs.reduce((s, q) => s + quadArea[q], 0);
      for (const q of qs) { const per = ld.value * quadArea[q] / A; addQuad(q, sgn * per * d[0] / L, sgn * per * d[1] / L, sgn * per * d[2] / L); }
    } else { // normal à face, entrando na peça: força total ou pressão × área
      const total = ld.type === 'pressure' ? ld.value * trueArea : ld.value;
      const A = qs.reduce((s, q) => s + quadArea[q], 0);
      for (const q of qs) { const t = quadTri[q], per = total * quadArea[q] / A; addQuad(q, -sgn * per * triN[3 * t], -sgn * per * triN[3 * t + 1], -sgn * per * triN[3 * t + 2]); }
    }
  }
  for (let i = 0; i < ndof; i++) if (fixed[i]) f[i] = 0;

  // --- K·x sem montar K
  const ue = new Float64Array(24), dof = new Int32Array(24);
  function matvec(x, y) {
    y.fill(0);
    for (let e = 0; e < ne; e++) {
      const o = 8 * e, ki = keIdx[e], KK = ki < 0 ? Ke : keStore, kb = ki < 0 ? 0 : ki * 576;
      for (let a = 0; a < 8; a++) { const b = 3 * elems[o + a]; dof[3 * a] = b; dof[3 * a + 1] = b + 1; dof[3 * a + 2] = b + 2; ue[3 * a] = x[b]; ue[3 * a + 1] = x[b + 1]; ue[3 * a + 2] = x[b + 2]; }
      for (let i = 0; i < 24; i++) { let s = 0; const r = kb + i * 24; for (let j = 0; j < 24; j++) s += KK[r + j] * ue[j]; y[dof[i]] += s; }
    }
  }
  const diag = new Float64Array(ndof);
  for (let e = 0; e < ne; e++) for (let a = 0; a < 8; a++) for (let c = 0; c < 3; c++) diag[3 * elems[8 * e + a] + c] += keIdx[e] < 0 ? Ke[(3 * a + c) * 25] : keStore[keIdx[e] * 576 + (3 * a + c) * 25];
  const Minv = new Float64Array(ndof); for (let i = 0; i < ndof; i++) Minv[i] = fixed[i] ? 0 : 1 / diag[i];

  const u = new Float64Array(ndof), r = Float64Array.from(f), z = new Float64Array(ndof), p = new Float64Array(ndof), Ap = new Float64Array(ndof);
  const fn = Math.sqrt(f.reduce((s, x) => s + x * x, 0));
  if (fn === 0) throw new Error('Nenhuma carga aplicada.');
  const keOf = e => keIdx[e] < 0 ? [Ke, 0] : [keStore, keIdx[e] * 576];
  const mg = opts.multigrid === false ? null : buildMultigrid(mesh, keOf, fixed, diag, matvec);
  const precond = (rv, zv) => { if (mg) mg.apply(rv, zv); else for (let i = 0; i < ndof; i++) zv[i] = Minv[i] * rv[i]; };
  precond(r, z);
  p.set(z);
  let rz = 0; for (let i = 0; i < ndof; i++) rz += r[i] * z[i];
  const tol = opts.tol ?? 1e-8, maxIt = opts.maxIter ?? 30000;
  let it = 0, res = 1;
  for (; it < maxIt; it++) {
    matvec(p, Ap);
    let pAp = 0; for (let i = 0; i < ndof; i++) { if (fixed[i]) Ap[i] = 0; pAp += p[i] * Ap[i]; }
    if (!(pAp > 0)) throw new Error('A peça não está presa o suficiente (pode girar ou deslizar). Adicione mais fixações.');
    const al = rz / pAp;
    let rr = 0;
    for (let i = 0; i < ndof; i++) { u[i] += al * p[i]; r[i] -= al * Ap[i]; rr += r[i] * r[i]; }
    res = Math.sqrt(rr) / fn;
    if (opts.onProgress && it % 25 === 0) opts.onProgress(it, res);
    if (res < tol) break;
    precond(r, z);
    let rzn = 0; for (let i = 0; i < ndof; i++) rzn += r[i] * z[i];
    const be = rzn / rz; rz = rzn;
    for (let i = 0; i < ndof; i++) p[i] = z[i] + be * p[i];
  }
  if (res > 1e-4) warnings.push(`O solver parou antes de convergir (resíduo ${res.toExponential(1)}). Verifique as fixações.`);

  // --- reações nos apoios
  const Ku = new Float64Array(ndof); matvec(u, Ku);
  const reaction = [0, 0, 0]; for (let i = 0; i < ndof; i++) if (fixed[i]) reaction[i % 3] += Ku[i];

  // --- tensões nos cantos de cada elemento (com os modos internos) e média nos nós
  const { Sc: ScReg } = buildKe(mat.E, mat.nu, hv, true);
  const elemS = new Float64Array(ne * 6), nodeS = new Float64Array(nn * 6), cnt = new Uint8Array(nn);
  for (let e = 0; e < ne; e++) {
    for (let a = 0; a < 8; a++) { const b = 3 * elems[8 * e + a]; ue[3 * a] = u[b]; ue[3 * a + 1] = u[b + 1]; ue[3 * a + 2] = u[b + 2]; }
    const Sc = keIdx[e] < 0 ? ScReg : (hexMatrices(D, coordsOf(e), true) || { Sc: ScReg }).Sc;
    for (let a = 0; a < 8; a++) {
      const nd = elems[8 * e + a]; cnt[nd]++;
      for (let r6 = 0; r6 < 6; r6++) {
        let s = 0; const o = (a * 6 + r6) * 24; for (let j = 0; j < 24; j++) s += Sc[o + j] * ue[j];
        nodeS[6 * nd + r6] += s; elemS[6 * e + r6] += s / 8;
      }
    }
  }
  const nodeVM = new Float64Array(nn), nodeP1 = new Float64Array(nn), nodeP3 = new Float64Array(nn);
  let maxVM = 0, maxVMnode = 0, maxU = 0, maxUnode = 0;
  for (let i = 0; i < nn; i++) {
    const s = nodeS.subarray(6 * i, 6 * i + 6); for (let k = 0; k < 6; k++) s[k] /= cnt[i];
    const vm = vonMises(s), pr = principal(s);
    nodeVM[i] = vm; nodeP1[i] = pr[0]; nodeP3[i] = pr[2];
    if (vm > maxVM) { maxVM = vm; maxVMnode = i; }
    const um = Math.hypot(u[3 * i], u[3 * i + 1], u[3 * i + 2]); if (um > maxU) { maxU = um; maxUnode = i; }
  }
  const at = i => [mesh.nodeXYZ[3 * i], mesh.nodeXYZ[3 * i + 1], mesh.nodeXYZ[3 * i + 2]];
  return {
    u, nodeS, nodeVM, nodeP1, nodeP3, elemS, iterations: it, residual: res, reaction, applied, warnings,
    maxVM, maxVMat: at(maxVMnode), maxU, maxUat: at(maxUnode),
  };
}

// ---------------------------------------------------------------- amostragem
/** Interpola campos nodais em pontos quaisquer (trilinear na grade, só com nós existentes). */
export function sampler(mesh) {
  const { origin, hv, n, nodeOf } = mesh, NX = n[0] + 1, NY = n[1] + 1;
  return function weights(px, py, pz) {
    const t = [(px - origin[0]) / hv[0], (py - origin[1]) / hv[1], (pz - origin[2]) / hv[2]];
    const i0 = t.map((x, d) => Math.min(n[d] - 1, Math.max(0, Math.floor(x))));
    const fr = t.map((x, d) => Math.min(1, Math.max(0, x - i0[d])));
    const ids = [], ws = []; let sw = 0;
    for (let a = 0; a < 8; a++) {
      const di = a & 1, dj = (a >> 1) & 1, dk = (a >> 2) & 1;
      const id = nodeOf[(i0[0] + di) + NX * ((i0[1] + dj) + NY * (i0[2] + dk))];
      if (id < 0) continue;
      const w = (di ? fr[0] : 1 - fr[0]) * (dj ? fr[1] : 1 - fr[1]) * (dk ? fr[2] : 1 - fr[2]) + 1e-6;
      ids.push(id); ws.push(w); sw += w;
    }
    if (!ids.length) { // procura o nó mais próximo em volta
      let bd = Infinity, bid = -1;
      for (let r = 1; r <= 3 && bid < 0; r++) for (let dk = -r; dk <= r + 1; dk++) for (let dj = -r; dj <= r + 1; dj++) for (let di = -r; di <= r + 1; di++) {
        const gi = i0[0] + di, gj = i0[1] + dj, gk = i0[2] + dk;
        if (gi < 0 || gj < 0 || gk < 0 || gi > n[0] || gj > n[1] || gk > n[2]) continue;
        const id = nodeOf[gi + NX * (gj + NY * gk)]; if (id < 0) continue;
        const d = (gi - t[0]) ** 2 + (gj - t[1]) ** 2 + (gk - t[2]) ** 2; if (d < bd) { bd = d; bid = id; }
      }
      return bid < 0 ? { ids: [], ws: [] } : { ids: [bid], ws: [1] };
    }
    return { ids, ws: ws.map(w => w / sw) };
  };
}
// ---------------------------------------------------------------- multigrid
// Precondicionador multigrid geométrico (ciclo V). Cada nível junta 2x2x2 células.
// Operador grosso de Galerkin (Pᵀ·K·P) montado célula a célula: como a interpolação
// trilinear é local a cada célula grossa, Pᵀ·K·P também é uma soma de matrizes 24x24
// por célula, e tudo continua sem matriz global. Suavizador: Jacobi amortecido.
// Nível mais grosso: Cholesky denso.
function buildMultigrid(mesh, keOf, fixed0, diag0, matvec0) {
  const omega = 0.6, sweeps = 2;
  const levels = [{ n: mesh.n, ne: mesh.ne, nn: mesh.nn, elems: mesh.elems, cells: mesh.elemCell, nodeGrid: mesh.nodeGrid, fixed: fixed0, diag: diag0, matvec: matvec0, keOf }];
  // peso da interpolação para posição p ∈ {0,1,2} (em passos finos) dentro da célula grossa: [peso canto 0, peso canto 1]
  const W1 = [[1, 0], [0.5, 0.5], [0, 1]];
  while (levels.length < 8) {
    const F = levels[levels.length - 1];
    if (F.nn <= 500) break;
    const nf = F.n, nc = nf.map(x => Math.max(1, Math.ceil(x / 2)));
    const cmap = new Map();
    for (let e = 0; e < F.ne; e++) {
      const c = F.cells[e], i = c % nf[0], j = ((c / nf[0]) | 0) % nf[1], k = (c / (nf[0] * nf[1])) | 0;
      const cc = (i >> 1) + nc[0] * ((j >> 1) + nc[1] * (k >> 1));
      if (!cmap.has(cc)) cmap.set(cc, cmap.size);
    }
    const ne = cmap.size; if (ne >= F.ne) break;
    const cells = new Int32Array(ne); cmap.forEach((idx, cc) => { cells[idx] = cc; });
    const NX = nc[0] + 1, NY = nc[1] + 1, nodeOf = new Map(), nodeGrid = [], elems = new Int32Array(ne * 8);
    for (let e = 0; e < ne; e++) {
      const c = cells[e], i = c % nc[0], j = ((c / nc[0]) | 0) % nc[1], k = (c / (nc[0] * nc[1])) | 0;
      for (let a = 0; a < 8; a++) {
        const g = (i + (a & 1)) + NX * ((j + ((a >> 1) & 1)) + NY * (k + ((a >> 2) & 1)));
        let id = nodeOf.get(g); if (id === undefined) { id = nodeGrid.length; nodeOf.set(g, id); nodeGrid.push(g); }
        elems[8 * e + a] = id;
      }
    }
    const nn = nodeGrid.length;
    // Kc por célula grossa = Σ Peᵀ (M Ke M) Pe  + parcela dos apoios
    const KC = new Float64Array(ne * 576);
    const Pe = new Float64Array(8 * 8); // nó fino local a → canto grosso b
    const T = new Float64Array(24 * 24);
    const pIds = new Int32Array(F.nn * 8).fill(-1), pW = new Float64Array(F.nn * 8), seen = new Uint8Array(F.nn);
    const fixedDone = new Uint8Array(F.nn);
    for (let e = 0; e < F.ne; e++) {
      const c = F.cells[e], i = c % nf[0], j = ((c / nf[0]) | 0) % nf[1], k = (c / (nf[0] * nf[1])) | 0;
      const ce = cmap.get((i >> 1) + nc[0] * ((j >> 1) + nc[1] * (k >> 1))), cb = ce * 576;
      for (let a = 0; a < 8; a++) {
        const px = (i & 1) + (a & 1), py = (j & 1) + ((a >> 1) & 1), pz = (k & 1) + ((a >> 2) & 1);
        for (let b = 0; b < 8; b++) Pe[8 * a + b] = W1[px][b & 1] * W1[py][(b >> 1) & 1] * W1[pz][(b >> 2) & 1];
        const nd = F.elems[8 * e + a];
        if (!seen[nd]) { // guarda a prolongação deste nó fino
          seen[nd] = 1; let m = 0;
          for (let b = 0; b < 8; b++) if (Pe[8 * a + b] > 0) { pIds[8 * nd + m] = elems[8 * ce + b]; pW[8 * nd + m] = Pe[8 * a + b]; m++; }
        }
      }
      const [K, ko] = F.keOf(e);
      // T = (M Ke M) · P  (24 x 24grosso), com P em blocos 3x3 diagonais
      for (let r = 0; r < 24; r++) {
        const rn = F.elems[8 * e + (r / 3 | 0)], rf = F.fixed[3 * rn + r % 3];
        for (let cb2 = 0; cb2 < 8; cb2++) for (let d = 0; d < 3; d++) {
          let s = 0;
          if (!rf) for (let a = 0; a < 8; a++) { const p = Pe[8 * a + cb2]; if (!p) continue; const col = 3 * a + d; if (F.fixed[3 * F.elems[8 * e + a] + d]) continue; s += K[ko + r * 24 + col] * p; }
          T[r * 24 + 3 * cb2 + d] = s;
        }
      }
      // Kc += Pᵀ T
      for (let ca = 0; ca < 8; ca++) for (let d = 0; d < 3; d++) {
        const row = 3 * ca + d;
        for (let col = 0; col < 24; col++) {
          let s = 0; for (let a = 0; a < 8; a++) { const p = Pe[8 * a + ca]; if (p) s += p * T[(3 * a + d) * 24 + col]; }
          KC[cb + row * 24 + col] += s;
        }
      }
      // apoios: (I−M)·diag projetado (uma vez por nó fino)
      for (let a = 0; a < 8; a++) {
        const nd = F.elems[8 * e + a]; if (fixedDone[nd]) continue; fixedDone[nd] = 1;
        for (let d = 0; d < 3; d++) {
          if (!F.fixed[3 * nd + d]) continue;
          const dv = F.diagRaw ? F.diagRaw[3 * nd + d] : F.diag[3 * nd + d];
          for (let ca = 0; ca < 8; ca++) { const pa = Pe[8 * a + ca]; if (!pa) continue; for (let cb2 = 0; cb2 < 8; cb2++) { const pb = Pe[8 * a + cb2]; if (pb) KC[cb + (3 * ca + d) * 24 + 3 * cb2 + d] += dv * pa * pb; } }
        }
      }
    }
    const fixed = new Uint8Array(nn * 3);
    const L = { n: nc, ne, nn, elems, cells, nodeGrid: Int32Array.from(nodeGrid), fixed, keOf: e => [KC, e * 576] };
    const ue = new Float64Array(24);
    L.matvec = (x, y) => {
      y.fill(0);
      for (let e = 0; e < ne; e++) {
        const o = 8 * e, kb = e * 576;
        for (let a = 0; a < 8; a++) { const b = 3 * elems[o + a]; ue[3 * a] = x[b]; ue[3 * a + 1] = x[b + 1]; ue[3 * a + 2] = x[b + 2]; }
        for (let i = 0; i < 24; i++) { let v = 0; const r = kb + i * 24; for (let j = 0; j < 24; j++) v += KC[r + j] * ue[j]; y[3 * elems[o + (i / 3 | 0)] + i % 3] += v; }
      }
    };
    L.diag = new Float64Array(nn * 3);
    for (let e = 0; e < ne; e++) for (let a = 0; a < 24; a++) L.diag[3 * elems[8 * e + (a / 3 | 0)] + a % 3] += KC[e * 576 + a * 25];
    for (let i = 0; i < L.diag.length; i++) if (!(L.diag[i] > 0)) L.diag[i] = 1;
    F.P = { ids: pIds, w: pW };
    levels.push(L);
  }
  if (levels.length < 2) return null;
  // nível mais grosso: Cholesky denso
  const C = levels[levels.length - 1], m = C.nn * 3;
  let chol = null;
  if (m <= 2400) {
    const A = new Float64Array(m * m);
    for (let e = 0; e < C.ne; e++) { const [K, ko] = C.keOf(e); for (let r = 0; r < 24; r++) { const gr = 3 * C.elems[8 * e + (r / 3 | 0)] + r % 3; for (let q = 0; q < 24; q++) A[gr * m + 3 * C.elems[8 * e + (q / 3 | 0)] + q % 3] += K[ko + r * 24 + q]; } }
    let maxd = 0; for (let i = 0; i < m; i++) maxd = Math.max(maxd, A[i * m + i]);
    for (let i = 0; i < m; i++) A[i * m + i] += 1e-9 * maxd;
    let ok = true;
    for (let j = 0; j < m && ok; j++) {
      let s = A[j * m + j]; for (let k = 0; k < j; k++) s -= A[j * m + k] ** 2;
      if (!(s > 0)) { ok = false; break; }
      const d = Math.sqrt(s); A[j * m + j] = d;
      for (let i = j + 1; i < m; i++) { let t = A[i * m + j]; for (let k = 0; k < j; k++) t -= A[i * m + k] * A[j * m + k]; A[i * m + j] = t / d; }
    }
    if (ok) chol = A;
  }
  const tmp = levels.map(L => new Float64Array(L.nn * 3));
  function smooth(l, b, x, n, fromZero) {
    const L = levels[l], r = tmp[l];
    for (let s = 0; s < n; s++) {
      if (fromZero && s === 0) { for (let i = 0; i < x.length; i++) x[i] = L.fixed[i] ? 0 : omega * b[i] / L.diag[i]; continue; }
      L.matvec(x, r);
      for (let i = 0; i < x.length; i++) if (!L.fixed[i]) x[i] += omega * (b[i] - r[i]) / L.diag[i];
    }
  }
  function solveCoarse(b, x) {
    if (!chol) { smooth(levels.length - 1, b, x, 40, true); return; }
    for (let i = 0; i < m; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= chol[i * m + k] * x[k]; x[i] = s / chol[i * m + i]; }
    for (let i = m - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < m; k++) s -= chol[k * m + i] * x[k]; x[i] = s / chol[i * m + i]; }
  }
  function vcycle(l, b, x) {
    if (l === levels.length - 1) { solveCoarse(b, x); return; }
    const L = levels[l], N = levels[l + 1], r = tmp[l];
    smooth(l, b, x, sweeps, true);
    L.matvec(x, r);
    for (let i = 0; i < r.length; i++) r[i] = L.fixed[i] ? 0 : b[i] - r[i];
    const bc = new Float64Array(N.nn * 3), xc = new Float64Array(N.nn * 3), { ids, w } = L.P;
    for (let id = 0; id < L.nn; id++) for (let q = 0; q < 8; q++) { const c = ids[8 * id + q]; if (c < 0) break; const wq = w[8 * id + q]; for (let k = 0; k < 3; k++) bc[3 * c + k] += wq * r[3 * id + k]; }
    vcycle(l + 1, bc, xc);
    for (let id = 0; id < L.nn; id++) for (let q = 0; q < 8; q++) { const c = ids[8 * id + q]; if (c < 0) break; const wq = w[8 * id + q]; for (let k = 0; k < 3; k++) if (!L.fixed[3 * id + k]) x[3 * id + k] += wq * xc[3 * c + k]; }
    smooth(l, b, x, sweeps, false);
  }
  return { levels: levels.length, coarseDirect: !!chol, apply(rv, zv) { zv.fill(0); vcycle(0, rv, zv); } };
}