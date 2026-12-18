import { extractDormitorios } from '../../../js/renta/utils.js';
import { dec, entero, norm, num, ordenTipologia, promedio } from '../lib/util.js';

const RENOMBRES = Object.fromEntries(Object.entries({
  'Nombre': 'Proyecto', 'Tipo de Propiedad': 'Tipo', 'Precio (UF)': 'Renta UF', 'Precio por m² (UF)': 'UF/m²',
  'Metros Útiles': 'Útil (m²)', 'Metros Totales': 'Total (m²)', 'Metros Terraza': 'Terraza (m²)',
  'Gastos Comunes': 'Gastos Comunes (CLP)', 'Link Publicación': 'Link',
}).map(([k, v]) => [norm(k), v]));

// 2 dormitorios y 1 baño → '2D1B'; 0 dormitorios → 'Studio'
function tipologia(dorm, banos) {
  const s = String(dorm).trim(), d = parseInt(s);
  if (!(d >= 0 && d <= 10)) return s;
  if (!d) return 'Studio';
  const b = parseInt(banos);
  return `${d}D` + (b > 0 && b <= 10 ? `${b}B` : '');
}

export function normalizarInciti(filas) {
  return filas.filter(r => Number(r['Precio (UF)']) > 0).map(r => {
    const out = {};
    for (const [k, v] of Object.entries(r)) out[RENOMBRES[norm(k).trim()] ?? k] = v;
    const lat = Number(r['Latitud']), lng = Number(r['Longitud']);
    if (lat && lng) { out.__lat = lat; out.__lng = lng; }
    const dorm = r['Dormitorios'];
    if (dorm !== '' && dorm != null) out['Tipología'] = tipologia(dorm, r['Baños'] ?? r['Banos'] ?? r['Baño']);
    return out;
  });
}

const rentaMp = t => t.sup != null && t.ufm2 != null ? t.sup * t.ufm2 : null;
const M = {
  renta:  { id: 'renta', label: 'Renta UF', unidad: 'UF', cands: ['renta uf', 'precio (uf', 'precio uf', 'precio'], fmt: v => dec(v, 1), mp: rentaMp },
  ufm2:   { id: 'ufm2', label: 'UF/m²', unidad: 'UF/m²', cands: ['uf/m', 'uf / m'], fmt: v => dec(v, 2), mp: t => t.ufm2 },
  util:   { id: 'util', label: 'Útil (m²)', unidad: 'm²', cands: ['util (m', 'metros util', 'sup. util', 'superficie util', 'sup util'], fmt: entero, mp: t => t.sup },
  gastos: { id: 'gastos', label: 'Gastos Comunes (CLP)', unidad: 'CLP', cands: ['gastos comunes', 'ggcc'], fmt: entero },
  cant:   { id: 'count', label: 'N° Unidades', unidad: 'un.', cands: [], fmt: entero, agg: 'cuenta' },
};

export default {
  id: 'renta', titulo: 'Visor Renta Residencial',
  api: false, // Inciti aún no entrega arriendos individuales en su endpoint
  fuentes: [['inciti', 'Inciti', 'Listado de ofertas de arriendo'], ['gfk', 'GFK', 'Hoja "Datos"']],
  leerExcel: async (libro, fuente) => fuente === 'inciti'
    ? { fuente, filas: normalizarInciti(libro.leer(libro.hojas.includes('Datos') ? 'Datos' : libro.hojas[0])) }
    : { fuente, filas: libro.leer('Datos') },
  recalcular: filas => filas,

  // En publicaciones de arriendo un 0 es un campo sin llenar, no un valor.
  num: v => { const n = num(v); return n > 0 ? n : NaN; },
  tipoDe: extractDormitorios,
  ufm2Proyecto: 'arriendoUfM2Mes',

  roles: {
    proy: ['proyecto', 'edificio', 'nombre', 'building'],
    tipo: ['tipologia'],
    dueno: ['corredor', 'inmobiliaria', 'propietario'],
    direccion: ['direcci', 'address'],
    comuna: ['comuna'],
  },

  filtros: [
    { key: 'tipologia', type: 'multi', label: 'Tipología', cands: ['tipologia'], of: extractDormitorios, orden: ordenTipologia },
    { key: 'sup', type: 'rango', label: 'Superficie útil (m²)', cands: ['util (m', 'metros util'] },
    { key: 'renta', type: 'rango', label: 'Renta UF', cands: M.renta.cands, decimales: 1 },
    { key: 'ufm2', type: 'rango', label: 'UF/m²', cands: ['uf/m', 'uf / m'], decimales: 2 },
    { key: 'gastos', type: 'rango', label: 'Gastos comunes', cands: ['gastos comunes', 'ggcc'] },
    { key: 'corredor', type: 'multi', label: 'Corredor', cands: ['corredor', 'inmobiliaria', 'propietario'] },
    { key: 'tipo', type: 'multi', label: 'Tipo de propiedad', cands: ['tipo de propiedad', 'tipo'] },
    { key: 'comuna', type: 'multi', label: 'Comuna', cands: ['comuna'] },
  ],

  kpis(filas, { cols, tiene }) {
    const prom = col => promedio(filas.map(r => this.num(r[col])));
    const gastos = tiene('Gastos Comunes (CLP)') ? prom('Gastos Comunes (CLP)') : null;
    return [
      cols.proy && { label: 'Proyectos únicos', value: entero(new Set(filas.map(r => r[cols.proy]).filter(Boolean)).size) },
      tiene('Renta UF') && { label: 'Renta UF promedio', value: dec(prom('Renta UF'), 1), sub: 'UF/mes' },
      tiene('UF/m²') && { label: 'UF/m² promedio', value: dec(prom('UF/m²'), 2) },
      gastos && { label: 'Gastos Comunes prom.', value: entero(gastos), sub: 'CLP/mes' },
    ];
  },

  proyectos: [M.renta, M.ufm2, M.util, M.gastos, M.cant],
  dispersion: { x: [M.util], y: [M.renta, M.ufm2], grupo: ['tipologia'], tendencia: true },
  distribucion: { metricas: [M.renta, M.ufm2, M.util], modos: [['acum', 'Acumulada'], ['hist', 'Densidad'], ['logn', 'Log-normal']], enPorcentaje: true },

  comparativa: {
    info: [
      { label: 'Corredor', rol: 'dueno', texto: true, mp: '' },
      { label: 'Unidades', valor: (f, c) => f.filter(r => !c.tipo || extractDormitorios(r[c.tipo])).length || null, fmt: entero, sinPromedio: true },
    ],
    metricas: [
      { label: 'Útil m²', cands: M.util.cands, fmt: entero, mp: M.util.mp },
      { label: 'UF/m²', cands: M.ufm2.cands, fmt: M.ufm2.fmt, mp: M.ufm2.mp },
      { label: 'Renta UF', cands: M.renta.cands, fmt: M.renta.fmt, mp: rentaMp },
      { label: 'G.C. CLP', cands: M.gastos.cands, fmt: entero },
    ],
  },

  mapa: { calor: [M.ufm2, M.renta] },
  tabla: { ocultas: ['Dormitorios', 'Baños', 'Banos', 'Baño'], ayudas: {} },
};
