// Biblioteca de materiais (valores típicos de referência; confira com o fornecedor).
// E, Sy, Su, Se em MPa; rho em g/cm³. Se = limite de fadiga do corpo de prova
// polido (Se') e Ne = número de ciclos em que ele vale. Fontes: Shigley (tabelas
// A-20/A-22), ASM Handbook e fichas MatWeb de materiais comuns.
export const MATERIALS = [
  { group: 'Aço', name: 'Aço ASTM A36', E: 200000, nu: 0.26, rho: 7.85, Sy: 250, Su: 400 },
  { group: 'Aço', name: 'Aço AISI 1020 laminado a frio', E: 205000, nu: 0.29, rho: 7.87, Sy: 390, Su: 470 },
  { group: 'Aço', name: 'Aço AISI 1045 laminado a frio', E: 205000, nu: 0.29, rho: 7.85, Sy: 530, Su: 630 },
  { group: 'Aço', name: 'Aço AISI 4140 recozido', E: 205000, nu: 0.29, rho: 7.85, Sy: 417, Su: 655 },
  { group: 'Aço', name: 'Aço AISI 4340 temperado e revenido', E: 205000, nu: 0.29, rho: 7.85, Sy: 1080, Su: 1160 },
  { group: 'Aço inoxidável', name: 'Inox AISI 304 recozido', E: 193000, nu: 0.29, rho: 8.0, Sy: 215, Su: 505, Se: 240 },
  { group: 'Aço inoxidável', name: 'Inox AISI 316 recozido', E: 193000, nu: 0.3, rho: 8.0, Sy: 205, Su: 515, Se: 250 },
  { group: 'Alumínio', name: 'Alumínio 6061-T6', E: 68900, nu: 0.33, rho: 2.7, Sy: 276, Su: 310, Se: 96.5, Ne: 5e8, noLimit: true },
  { group: 'Alumínio', name: 'Alumínio 7075-T6', E: 71700, nu: 0.33, rho: 2.81, Sy: 503, Su: 572, Se: 159, Ne: 5e8, noLimit: true },
  { group: 'Alumínio', name: 'Alumínio 5052-H32', E: 70300, nu: 0.33, rho: 2.68, Sy: 193, Su: 228, Se: 117, Ne: 5e8, noLimit: true },
  { group: 'Titânio', name: 'Titânio Ti-6Al-4V', E: 113800, nu: 0.342, rho: 4.43, Sy: 880, Su: 950, Se: 510, Ne: 1e7 },
  { group: 'Cobre', name: 'Latão C36000', E: 97000, nu: 0.31, rho: 8.5, Sy: 310, Su: 385, Se: 140, Ne: 1e8, noLimit: true },
  { group: 'Plástico', name: 'ABS', E: 2000, nu: 0.35, rho: 1.04, Sy: 40, Su: 42, Se: 12, Ne: 1e7, noLimit: true, note: 'Plásticos: fadiga muito sensível a temperatura e frequência; valores apenas indicativos.' },
  { group: 'Plástico', name: 'PLA (impresso 100%)', E: 3500, nu: 0.36, rho: 1.24, Sy: 50, Su: 55, Se: 15, Ne: 1e7, noLimit: true, note: 'Peças impressas são anisotrópicas; use fator de segurança alto.' },
  { group: 'Plástico', name: 'Nylon PA6', E: 2700, nu: 0.39, rho: 1.14, Sy: 70, Su: 80, Se: 22, Ne: 1e7, noLimit: true },
];

/** Limite de fadiga do corpo de prova (Se') e ciclos onde vale (Ne), quando o material não informa. */
export function enduranceOf(m) {
  if (m.Se) return { Se: m.Se, Ne: m.Ne || 1e6, noLimit: !!m.noLimit };
  return { Se: m.Su <= 1400 ? 0.5 * m.Su : 700, Ne: 1e6, noLimit: false }; // aços (Shigley eq. 6-8)
}
