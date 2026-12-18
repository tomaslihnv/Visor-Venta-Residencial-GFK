// Las utilidades puras de Venta se reusan tal cual desde js/utils.js; se
// mueven para acá cuando se borren los visores antiguos.
import { norm, num, fmt, fmtTipo } from '../../../js/utils.js';
export { norm, num, fmt, fmtTipo };
export { detectColType, monthKeyToQuarter, quarterSortKey, debounce } from '../../../js/utils.js';

/** Nombre de la primera columna cuyo nombre contiene alguno de los candidatos (sin tildes). */
export function findCol(columns, candidates, soloNumericas = false) {
  return columns.find(c =>
    (!soloNumericas || c.type === 'number') && candidates.some(k => norm(c.name).includes(norm(k)))
  )?.name ?? null;
}

export const promedio = nums => {
  const v = nums.filter(x => x != null && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

/** pares [[valor, peso]]; sin ningún peso positivo cae a promedio simple. */
export function promedioPonderado(pares) {
  const validos = pares.filter(([v]) => v != null && !isNaN(v));
  const conPeso = validos.filter(([, w]) => w > 0);
  if (!conPeso.length) return promedio(validos.map(([v]) => v));
  const total = conPeso.reduce((s, [, w]) => s + w, 0);
  return conPeso.reduce((s, [v, w]) => s + v * w, 0) / total;
}

export const dec = (v, n = 1) => v == null || isNaN(v) ? '—'
  : Number(v).toLocaleString('es-CL', { minimumFractionDigits: n, maximumFractionDigits: n });
export const entero = v => v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('es-CL');
export const porcentaje = v => dec(Math.abs(v) <= 1.05 ? v * 100 : v, 1) + '%';

/** Menos decimales mientras más grande el número: 4.500 · 54,3 · 0,32 */
export const adaptativo = v =>
  v >= 100 ? dec(v, 0) : v >= 10 ? v.toLocaleString('es-CL', { maximumFractionDigits: 1 }) : dec(v, 2);

export const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const ORDEN_TIPO = ['S', '1D', '2D', '3D', '4D'];
export function ordenTipologia(a, b) {
  const ia = ORDEN_TIPO.indexOf(String(a)), ib = ORDEN_TIPO.indexOf(String(b));
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return String(a).localeCompare(String(b), 'es', { numeric: true });
}

export const plural = (n, palabra) => `${n} ${palabra}${n === 1 ? '' : 's'}`;

export function descargar(contenido, nombre, type) {
  const url = URL.createObjectURL(new Blob([contenido], { type }));
  Object.assign(document.createElement('a'), { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function leerLocal(key, def) {
  try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; }
}
export function guardarLocal(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* modo privado */ }
}
