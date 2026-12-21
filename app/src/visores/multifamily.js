import { flattenEntities, queryArea } from '../../../js/multifamily/api.js';
import { extractDormitorios } from '../../../js/renta/utils.js';
import alias from '../../../data/multifamily/estrellas/aliases.json';
import estrellas from '../../../data/multifamily/estrellas/metrics.json';
import { dec, entero, findCol, norm, num, promedio } from '../lib/util.js';

const RENOMBRES = Object.fromEntries(Object.entries({
  'Vacancia Edificio (%)': 'Vacancia (%)', 'm² Útil': 'Útil (m²)', 'Arriendo UF/m²': 'UF/m²', 'Ocupación': 'Ocupación (%)',
  'Latitud': '__lat', 'Longitud': '__lng',
}).map(([k, v]) => [norm(k), v]));

const positivo = v => num(v) > 0;

export function normalizarInciti(filas) {
  return filas.map(r => {
    const out = {};
    for (const [k, v] of Object.entries(r)) out[RENOMBRES[norm(k).trim()] ?? k] = v;
    if (Number(out.__lat) && Number(out.__lng)) { out.__lat = Number(out.__lat); out.__lng = Number(out.__lng); }
    else { delete out.__lat; delete out.__lng; }
    return out;
  }).filter(r => positivo(r['Arriendo UF'] ?? r['Arriendo']) || positivo(r['Stock'])).map(r => {
    // Un programa 100% arrendado viene sin renta: es "sin dato", no 0. Su stock sí cuenta.
    for (const c of ['Arriendo UF', 'Arriendo', 'UF/m²']) if (c in r && !positivo(r[c])) r[c] = null;
    return r;
  });
}

// ── Estrellas de Google Maps (data/multifamily/estrellas), cruzadas por nombre ──
const clave = s => norm(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const ALIAS = Object.fromEntries(Object.entries(alias).map(([k, v]) => [clave(k), clave(v)]));
const ESTRELLAS = new Map(estrellas.map(m => [clave(m.edificio), m]));
const conEstrellas = filas => filas.map(r => {
  const k = clave(r['Proyecto']), m = ESTRELLAS.get(ALIAS[k] ?? k) ?? {};
  return Object.assign(r, {
    'Rating': m.calif_actual ?? null, 'Rating Anterior': m.calif_previo ?? null, 'Variación Rating': m.variacion ?? null,
    'Reseñas Total': m.resenastot ?? null, 'Reseñas Nuevas/Mes': m.nuevas_mes ?? null, '% Positivo': m.pos_pct ?? null, '% Negativo': m.neg_pct ?? null,
  });
});

const rentaMp = t => t.sup != null && t.ufm2 != null ? t.sup * t.ufm2 : null;
const pct = v => v.toLocaleString('es-CL', { maximumFractionDigits: 1 });
const M = {
  arriendo:  { id: 'arriendo', label: 'Arriendo UF', unidad: 'UF', cands: ['arriendo uf', 'arriendo'], fmt: v => dec(v, 1), mp: rentaMp },
  ufm2:      { id: 'ufm2', label: 'UF/m²', unidad: 'UF/m²', cands: ['uf/m', 'uf / m'], fmt: v => dec(v, 2), mp: t => t.ufm2 },
  util:      { id: 'util', label: 'Útil (m²)', unidad: 'm²', cands: ['util (m', 'm² util'], fmt: v => v.toLocaleString('es-CL', { maximumFractionDigits: 1 }), mp: t => t.sup },
  // Las métricas de edificio se repiten en cada programa: Distribución las cuenta una sola vez.
  vacancia:  { id: 'vacancia', label: 'Vacancia (%)', unidad: '%', cands: ['vacancia'], fmt: pct, porEdificio: true, mpProyecto: mp => mp.vacancia },
  ocupacion: { id: 'ocupacion', label: 'Ocupación (%)', unidad: '%', cands: ['ocupacion'], fmt: pct, porEdificio: true },
  stock:     { id: 'stock', label: 'Stock', unidad: 'un.', cands: ['stock'], fmt: entero, agg: 'suma', mp: t => t.cantidad },
  disponib:  { id: 'disponib', label: 'Disponibilidad', unidad: 'un.', cands: ['disponibilidad'], fmt: entero, agg: 'suma' },
  rating:    { id: 'rating', label: 'Rating Google', unidad: '★', cands: ['rating'], fmt: v => dec(v, 2), porEdificio: true },
};
const EJES = [M.util, M.arriendo, M.ufm2, M.vacancia, M.ocupacion, M.stock, M.disponib, M.rating];
const suma = (filas, col) => filas.reduce((s, r) => s + (Number(r[col]) || 0), 0);
const unicos = (filas, col) => new Set(filas.map(r => r[col]).filter(Boolean)).size;

export default {
  id: 'multifamily', mercado: 'multifamily', titulo: 'Visor Multifamily',
  api: {
    queryArea, flattenEntities: e => conEstrellas(flattenEntities(e)),
    previa: [['Propietario', 'Todos los propietarios', e => e.owner || ''], ['Administrador', 'Todos los administradores', e => e.administrator || '']],
  },
  pestanas: ['cruz', 'historico'],
  fuentes: [['inciti', 'Inciti', 'Hoja "Datos", o la primera']],
  leerExcel: async libro => ({ fuente: 'inciti', filas: conEstrellas(normalizarInciti(libro.leer(libro.hojas.includes('Datos') ? 'Datos' : libro.hojas[0]))) }),
  recalcular: filas => filas,

  // Igual que el visor antiguo: un 0 no entra en los promedios.
  // OJO: también deja fuera a los edificios con 0% de vacancia.
  num: v => { const n = num(v); return n > 0 ? n : NaN; },
  // Se compara por dormitorios: 2D1B y 2D2B son "2D"; estudio y loft, "S". El filtro sigue siendo por programa.
  tipoDe: v => /^(ESTUDIO|LOFT|S)$/i.test(String(v ?? '').trim()) ? 'S' : extractDormitorios(v) ?? String(v ?? '').trim(),
  claveTipo: 'programa',
  ufm2Proyecto: 'arriendoUfM2Mes',
  miProyecto: {
    id: 'visor_mp_mf_selected_id_v1', local: 'visor_mp_mf_local_v1', vacancia: true,
    nombreTipo: t => t.dormitorios === 'Estudio' ? 'S' : t.dormitorios ? `${t.dormitorios}D` : '',
    incluir: ['inComp', 'inMapa', 'inDistrib', 'inSvp', 'inCruz', 'inProy'],
  },

  roles: {
    proy: ['proyecto', 'edificio', 'nombre'], tipo: ['programa'], dueno: ['propietario'], admin: ['administrador'],
    estado: ['estado'], reporta: ['reporta'], stock: ['stock'], comuna: ['comuna'],
  },

  filtros: [
    { key: 'programa', type: 'multi', label: 'Programa', cands: ['programa'] },
    { key: 'estado', type: 'multi', label: 'Estado', cands: ['estado'] },
    { key: 'propietario', type: 'multi', label: 'Propietario', cands: ['propietario'] },
    { key: 'administrador', type: 'multi', label: 'Administrador', cands: ['administrador'] },
    { key: 'comuna', type: 'multi', label: 'Comuna', cands: ['comuna'] },
    { key: 'vacancia', type: 'rango', label: 'Vacancia (%)', cands: ['vacancia'], decimales: 1 },
    { key: 'arriendo', type: 'rango', label: 'Arriendo UF', cands: M.arriendo.cands, decimales: 1 },
    { key: 'ufm2', type: 'rango', label: 'UF/m²', cands: M.ufm2.cands, decimales: 2 },
    { key: 'stock', type: 'rango', label: 'Stock', cands: ['stock'] },
    { key: 'sup', type: 'rango', label: 'Superficie útil (m²)', cands: M.util.cands },
    { key: 'reporta', type: 'multi', label: 'Reporta', cands: ['reporta'] },
    { key: 'ocupacion', type: 'rango', label: 'Ocupación (%)', cands: ['ocupacion'], decimales: 1 },
    { key: 'rating', type: 'rango', label: 'Rating Google', cands: ['rating'], decimales: 1 },
  ],

  kpis(filas, { tiene }) {
    const prom = (col, n) => dec(promedio(filas.map(r => this.num(r[col]))), n);
    return [
      tiene('Proyecto') && { label: 'Proyectos', value: entero(unicos(filas, 'Proyecto')) },
      tiene('Stock') && { label: 'Stock total', value: entero(suma(filas, 'Stock')), sub: 'unidades' },
      tiene('Disponibilidad') && { label: 'Disponibilidad', value: entero(suma(filas, 'Disponibilidad')), sub: 'unidades' },
      tiene('Vacancia (%)') && { label: 'Vacancia prom.', value: prom('Vacancia (%)', 1), sub: '%' },
      tiene('Arriendo UF') && { label: 'Arriendo UF prom.', value: prom('Arriendo UF', 1), sub: 'UF/mes' },
      tiene('UF/m²') && { label: 'UF/m² prom.', value: prom('UF/m²', 2) },
      { label: 'Rating Google prom.', value: prom('Rating', 2) },
    ];
  },

  proyectos: [M.arriendo, M.ufm2, M.util, M.vacancia, M.ocupacion, M.stock, M.disponib, M.rating],
  medianaPorStock: true, // cada unidad pesa igual, no cada edificio
  dispersion: {
    x: EJES, y: [M.ufm2, M.arriendo, M.util, M.vacancia, M.ocupacion, M.stock, M.disponib, M.rating], tendencia: true,
    resumen(filas, columns) {
      const prom = m => { const c = findCol(columns, m.cands, true); return c ? m.fmt(promedio(filas.map(r => num(r[c]))) ?? 0) : '—'; };
      return [`Proyectos: ${entero(unicos(filas, 'Proyecto'))}`, `Stock: ${entero(suma(filas, 'Stock'))}`, `UF/m² prom.: ${prom(M.ufm2)}`, `Arriendo UF prom.: ${prom(M.arriendo)}`];
    },
  },
  cruz: { x: M.util, y: M.ufm2 },
  distribucion: {
    metricas: [M.arriendo, M.ufm2, M.util, M.vacancia, M.stock, M.rating],
    modos: [['cdf', 'Acumulada'], ['acum', 'Cuantil'], ['hist', 'Densidad'], ['logn', 'Log-normal']], enPorcentaje: true,
  },

  comparativa: {
    info: [
      { label: 'Propietario', rol: 'dueno', texto: true }, { label: 'Administrador', rol: 'admin', texto: true }, { label: 'Estado', rol: 'estado', texto: true },
      { label: 'Programas', valor: f => f.length, fmt: entero, sinPromedio: true },
    ],
    metricas: [
      { label: 'Stock', cands: ['stock'], fmt: entero, agg: 'suma', mp: M.stock.mp, ayuda: 'Unidades totales del programa.' },
      { label: 'Disponib.', cands: ['disponibilidad'], fmt: entero, agg: 'suma', ayuda: 'Unidades sin arrendar. El promedio no considera los edificios con 0.' },
      { label: 'Vacancia %', cands: ['vacancia'], fmt: v => dec(v, 1) + '%' },
      { label: 'Arriendo UF', cands: M.arriendo.cands, fmt: M.arriendo.fmt, mp: rentaMp },
      { label: 'UF/m²', cands: M.ufm2.cands, fmt: M.ufm2.fmt, mp: M.ufm2.mp },
      { label: 'Rating', cands: ['rating'], fmt: v => dec(v, 2), ayuda: 'Calificación del edificio en Google Maps.' },
      { label: 'Reseñas', cands: ['reseñas total'], fmt: entero },
    ],
  },

  mapa: {
    calor: [M.ufm2, M.arriendo, M.vacancia], metricas: [M.arriendo, M.ufm2, M.util, M.vacancia],
    popup: [{ label: 'Administrador', cands: ['administrador'] }, { label: 'Período', cands: ['periodo'] },
      { label: 'Stock', cands: ['stock'], suma: true }, { label: 'Disponibles', cands: ['disponibilidad'], suma: true }],
  },
  tabla: { ocultas: [], ayudas: {} },
};
