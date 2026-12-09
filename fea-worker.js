// Roda malha e solver fora da tela, para a interface não travar.
import { buildMesh, solveStatic, sampler } from './fea.js';

let model = null, mesh = null, samp = null; // samp: pesos de interpolação dos pontos de exibição

self.onmessage = ({ data: msg }) => {
  try {
    if (msg.cmd === 'model') { model = msg; mesh = null; samp = null; self.postMessage({ cmd: 'ok' }); return; }
    if (msg.cmd === 'mesh') {
      const t0 = performance.now();
      mesh = buildMesh(model.verts, model.tris, model.triFace, { target: msg.target });
      const pts = msg.points, np = pts.length / 3, w = sampler(mesh);
      const ids = new Int32Array(np * 8).fill(-1), ws = new Float32Array(np * 8);
      for (let i = 0; i < np; i++) { const r = w(pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]); r.ids.forEach((id, k) => { ids[8 * i + k] = id; ws[8 * i + k] = r.ws[k]; }); }
      samp = { ids, ws, np };
      // arestas da malha (pele) para "Mostrar malha"
      const q = mesh.quads, X = mesh.nodeXYZ, nq = q.length / 4, seg = new Float32Array(nq * 4 * 6);
      for (let k = 0; k < nq; k++) for (let e = 0; e < 4; e++) {
        const a = q[4 * k + e], b = q[4 * k + (e + 1) % 4], o = (k * 4 + e) * 6;
        seg[o] = X[3 * a]; seg[o + 1] = X[3 * a + 1]; seg[o + 2] = X[3 * a + 2]; seg[o + 3] = X[3 * b]; seg[o + 4] = X[3 * b + 1]; seg[o + 5] = X[3 * b + 2];
      }
      self.postMessage({ cmd: 'meshed', ne: mesh.ne, nn: mesh.nn, h: mesh.h, hv: mesh.hv, stats: mesh.stats, ms: performance.now() - t0, wire: seg }, [seg.buffer]);
      return;
    }
    if (msg.cmd === 'solve') {
      if (!mesh) throw new Error('Crie a malha antes de executar.');
      const t0 = performance.now();
      const r = solveStatic(mesh, msg.mat, msg.fixtures, msg.loads, { onProgress: (it, res) => self.postMessage({ cmd: 'progress', it, res }) });
      const { ids, ws, np } = samp;
      const U = new Float32Array(np * 3), S = new Float32Array(np * 6), VM = new Float32Array(np), P1 = new Float32Array(np), P3 = new Float32Array(np);
      for (let i = 0; i < np; i++) for (let k = 0; k < 8; k++) {
        const id = ids[8 * i + k]; if (id < 0) break; const w = ws[8 * i + k];
        for (let c = 0; c < 3; c++) U[3 * i + c] += w * r.u[3 * id + c];
        for (let c = 0; c < 6; c++) S[6 * i + c] += w * r.nodeS[6 * id + c];
        VM[i] += w * r.nodeVM[id]; P1[i] += w * r.nodeP1[id]; P3[i] += w * r.nodeP3[id];
      }
      self.postMessage({
        cmd: 'solved', U, S, VM, P1, P3, ms: performance.now() - t0,
        summary: { maxVM: r.maxVM, maxVMat: r.maxVMat, maxU: r.maxU, maxUat: r.maxUat, reaction: r.reaction, applied: r.applied, iterations: r.iterations, residual: r.residual, warnings: r.warnings },
      }, [U.buffer, S.buffer, VM.buffer, P1.buffer, P3.buffer]);
    }
  } catch (e) { self.postMessage({ cmd: 'error', message: e.message || String(e) }); }
};
