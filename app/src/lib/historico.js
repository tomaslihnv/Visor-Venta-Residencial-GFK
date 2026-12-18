// Series trimestrales de Multifamily. Puro, sin DOM ni Chart.js (ver app/test).
import { num, promedio } from './util.js';

export const programaDe = p => ['3D2B', '3D3B', '4D4B'].includes(p) ? 'OTROS' : p;
const ORDEN = ['ESTUDIO', 'LOFT', '1D1B', '1D2B', '2D1B', '2D2B', '3D1B', 'OTROS'];
export const ordenPrograma = (a, b) => (ORDEN.indexOf(a) + 1 || 99) - (ORDEN.indexOf(b) + 1 || 99);

const sumar = (filas, col) => { const v = filas.map(r => num(r[col])).filter(x => !isNaN(x)); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
export const stock = filas => sumar(filas, 'Stock');
export const arriendo = filas => promedio(filas.map(r => num(r['Arriendo UF'])).filter(v => v > 0)); // 0 = nada publicado, no un precio

/** Disponibles / stock. Promediar la vacancia de cada fila haría pesar igual a un edificio de 2 unidades que a uno de 500. */
export function vacancia(filas) {
  const f = filas.filter(r => !isNaN(num(r['Stock'])) && !isNaN(num(r['Disponibilidad']))), s = stock(f);
  return s ? Math.round(sumar(f, 'Disponibilidad') / s * 1000) / 10 : null;
}

const ocupadas = filas => { const s = stock(filas), d = sumar(filas, 'Disponibilidad'); return s == null || d == null ? null : s - d; };
/** Cambio en unidades ocupadas respecto del trimestre anterior. El primero no tiene con qué compararse. */
export function absorcion(filas, antes) {
  const a = antes && ocupadas(antes), b = ocupadas(filas);
  return a == null || b == null ? null : b - a;
}

export const periodosDe = filas => [...new Set(filas.map(r => r['Período Key']))].filter(Boolean).sort();
/** Map período → fn(filas del período, filas del período anterior). */
export function serie(filas, fn) {
  const por = Map.groupBy(filas, r => r['Período Key']), ps = periodosDe(filas);
  return new Map(ps.map((p, i) => [p, fn(por.get(p), i ? por.get(ps[i - 1]) : null)]));
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** Ocupación mensual ('ene-24', '17%') → { '2024-Q1': vacancia promedio del trimestre }. */
export function vacanciaPortfolio(filas) {
  const por = {};
  for (const r of filas) {
    const [mes, anio] = String(r['Fecha'] ?? '').trim().toLowerCase().split('-'), m = MESES.indexOf(mes);
    const ocup = parseFloat(String(r['Arriendos acumulados reales (%)'] ?? '').replace(',', '.'));
    if (m >= 0 && /^\d{2}$/.test(anio) && !isNaN(ocup)) (por[`20${anio}-Q${Math.floor(m / 3) + 1}`] ??= []).push(100 - ocup);
  }
  return Object.fromEntries(Object.entries(por).map(([k, v]) => [k, promedio(v)]));
}
