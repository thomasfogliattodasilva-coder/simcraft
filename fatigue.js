// Fadiga por tensão-vida (S-N), método clássico de Shigley:
//  - curva S-N de Basquin entre 10³ ciclos (f·Su) e Ne ciclos (Se corrigido)
//  - fatores de Marin: superfície (ka), tamanho (kb), confiabilidade (ke)
//  - correção de tensão média: Goodman, Gerber, Soderberg ou nenhuma
// Tensões em MPa.
import { enduranceOf } from './materials.js';

export const SURFACES = {
  polished: { label: 'Polida (corpo de prova)', a: 1, b: 0 },
  ground: { label: 'Retificada', a: 1.58, b: -0.085 },
  machined: { label: 'Usinada ou estirada a frio', a: 4.51, b: -0.265 },
  hotrolled: { label: 'Laminada a quente', a: 57.7, b: -0.718 },
  forged: { label: 'Forjada (bruta)', a: 272, b: -0.995 },
};
export const RELIABILITY = { 50: 1, 90: 0.897, 95: 0.868, 99: 0.814, 99.9: 0.753, 99.99: 0.702 };

/** Fator de tamanho kb a partir do diâmetro (ou espessura) equivalente em mm. */
export function sizeFactor(d) {
  if (d <= 2.79) return 1;
  if (d <= 51) return 1.24 * d ** -0.107;
  return Math.max(0.6, 1.51 * d ** -0.157);
}

/** Fração f da resistência a 10³ ciclos (aproximação da fig. 6-18 de Shigley). */
export function fFraction(Su) {
  if (Su <= 490) return 0.9;
  return Math.max(0.77, 0.9 - (Su - 490) * (0.13 / 910));
}

/** Monta a curva S-N corrigida. opts: {surface, kb, reliability, kExtra} */
export function snCurve(mat, opts = {}) {
  const s = SURFACES[opts.surface || 'machined'];
  const ka = Math.min(1, s.a * mat.Su ** s.b);
  const kb = opts.kb ?? 1, ke = RELIABILITY[opts.reliability ?? 50] ?? 1, kx = opts.kExtra ?? 1;
  const end = enduranceOf(mat);
  const Se = ka * kb * ke * kx * end.Se;
  const f = fFraction(mat.Su), S1e3 = f * mat.Su;
  const b = Math.log10(Se / S1e3) / Math.log10(end.Ne / 1e3); // expoente de Basquin (negativo)
  const a = S1e3 / 1e3 ** b;
  return {
    Su: mat.Su, Sy: mat.Sy, Se, Ne: end.Ne, noLimit: end.noLimit, f, a, b, ka, kb, ke, kx,
    /** resistência à fadiga para N ciclos */
    strength(N) {
      if (N <= 1) return mat.Su;
      if (N < 1e3) return mat.Su * (S1e3 / mat.Su) ** (Math.log10(N) / 3);
      if (N >= this.Ne && !this.noLimit) return Se;
      return a * N ** b;
    },
    /** vida (ciclos) para uma amplitude totalmente alternada equivalente */
    life(Sar) {
      if (!(Sar > 0)) return Infinity;
      if (Sar >= mat.Su) return 1;
      if (Sar > S1e3) return 10 ** (3 * Math.log10(Sar / mat.Su) / Math.log10(S1e3 / mat.Su));
      if (!this.noLimit && Sar <= Se) return Infinity;
      return (Sar / a) ** (1 / b);
    },
  };
}

export const MEAN_CORRECTIONS = { goodman: 'Goodman', gerber: 'Gerber', soderberg: 'Soderberg', none: 'Nenhuma' };

/** Amplitude e média a partir da tensão de pico e da razão de carga R = σmin/σmax. */
export function ampMean(smax, R) { return { sa: Math.abs(smax * (1 - R) / 2), sm: smax * (1 + R) / 2 }; }

/** Amplitude totalmente alternada equivalente (Infinity = falha estática). */
export function equivalentAmplitude(sa, sm, method, Su, Sy) {
  if (method === 'none' || sm <= 0) return sa; // média compressiva: conservador, ignora o benefício
  let den;
  if (method === 'goodman') den = 1 - sm / Su;
  else if (method === 'gerber') den = 1 - (sm / Su) ** 2;
  else den = 1 - sm / Sy;
  return den <= 0 ? Infinity : sa / den;
}

/**
 * Avalia fadiga num ponto. smax: tensão de pico do estudo estático (von Mises) × fator de carga.
 * Devolve vida (ciclos), dano para `cycles` e fator de segurança à fadiga (multiplicador da carga
 * que leva a vida exatamente a `cycles`).
 */
export function evaluatePoint(smax, curve, ev) {
  const { sa, sm } = ampMean(smax, ev.R);
  const sar = equivalentAmplitude(sa, sm, ev.mean, curve.Su, curve.Sy);
  const life = curve.life(sar);
  const damage = life === Infinity ? 0 : ev.cycles / life;
  // FS: maior λ com vida(λ·σ) >= ciclos  (busca binária; a vida cai com λ)
  let fs;
  if (smax <= 1e-12) fs = Infinity;
  else {
    const ok = l => { const p = ampMean(l * smax, ev.R); return curve.life(equivalentAmplitude(p.sa, p.sm, ev.mean, curve.Su, curve.Sy)) >= ev.cycles; };
    let lo = 0, hi = 1;
    while (ok(hi) && hi < 1e6) { lo = hi; hi *= 2; }
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
    fs = lo;
  }
  return { sa, sm, sar, life, damage, fs };
}
