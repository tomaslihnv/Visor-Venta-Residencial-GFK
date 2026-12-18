import { flattenEntities, queryArea, velRate } from '../../../js/api.js';
import { SOMBRA_SHEET, adaptMercadoSombra, isMercadoSombra, sombraOperacion } from '../../../js/mercadoSombra.js';
import { fechaATrimestre, ordenTrimestre } from '../lib/filtros.js';
import { dec, entero, fmt, fmtTipo, norm, num, ordenTipologia, porcentaje, promedio, promedioPonderado } from '../lib/util.js';

// ── Lectura de Excel ──
const RENOMBRES = Object.fromEntries(Object.entries({
  'Proyecto': 'Edificio', 'Inmobiliaria': 'Propietario', 'Programa': 'Tipología',
  'Oferta Programa': 'Disponibles', 'Precio UF': 'Ticket UF', 'UF/m2': 'UF/m²',
  'M2 Útil': 'Interior (m²)', 'M2 Terraza': 'Terraza (m²)', 'm2 Vendible': 'Útil (m²)',
  'Fecha Inicio Construcción': 'Fecha inicio', 'Fecha Est. Entrega': 'Fecha entrega',
}).map(([k, v]) => [norm(k), v]));

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function mesAbsoluto(s) { // 'Mar 2024' → meses desde el año 0
  const [mes, anio] = String(s ?? '').trim().toLowerCase().split(/\s+/);
  const m = MESES.indexOf(mes?.slice(0, 3));
  return m < 0 || !Number(anio) ? null : Number(anio) * 12 + m;
}

const VEL = 'Vel. Venta (un./mes)';

export function normalizarInciti(filas) {
  return filas.map(r => {
    const out = {};
    for (const [k, v] of Object.entries(r)) out[RENOMBRES[norm(k).trim()] ?? k] = v;
    // '3D2B' → '3D': Venta agrupa solo por dormitorios.
    if (out['Tipología'] != null) out['Tipología'] = String(out['Tipología']).trim().replace(/^(\d+D)\d+B$/i, '$1');
    // Una tipología agotada viene sin precio: es "sin dato", no 0. Su stock sí cuenta.
    for (const c of ['Ticket UF', 'UF/m²']) if (c in out && !(Number(out[c]) > 0)) out[c] = null;
    const lat = Number(r['Latitud']), lng = Number(r['Longitud']);
    if (lat && lng) { out.__lat = lat; out.__lng = lng; }
    const stock = Number(r['Stock Programa']), oferta = Number(r['Oferta Programa']);
    if (stock > 0 && !isNaN(oferta)) out['% Vendido'] = (stock - oferta) / stock;
    if (mesAbsoluto(r['Periodo']) && mesAbsoluto(r['Fecha Inicio Ventas'])) out[VEL] = null; // la llena recalcular()
    return out;
  });
}

async function leerExcel(libro, fuente) {
  // El listado de mercado sombra se reconoce por sus columnas, sin importar la fuente marcada.
  const hoja = libro.hojas.includes(SOMBRA_SHEET) ? SOMBRA_SHEET : libro.hojas[0];
  let crudas = [];
  try { crudas = libro.leer(hoja); } catch { /* hoja vacía: sigue con la fuente elegida */ }
  if (isMercadoSombra(crudas)) {
    const op = sombraOperacion(crudas);
    if (op && norm(op) !== 'venta')
      throw new Error(`Este listado de mercado sombra es de "${op}", no de Venta. Cárgalo en el visor de Renta.`);
    return { fuente: 'sombra', filas: adaptMercadoSombra(crudas) };
  }
  return fuente === 'inciti'
    ? { fuente, filas: normalizarInciti(libro.leer('Proyectos')) }
    : { fuente, filas: libro.leer('Datos') };
}

/**
 * Vel. Venta por edificio + tipología, solo con las filas que pasan los filtros.
 *  - API: promedio mensual de ventas netas hasta vender `umbral`% del stock.
 *  - Excel Inciti: (stock − disponibles) / meses desde el inicio de ventas.
 * ponytail: escribe sobre las mismas filas (copiarlas perdería __velSerie, que
 * no es enumerable); por eso se llama dentro del mismo memo que filtra.
 */
function recalcular(filas, { fuente, umbral }) {
  const api = filas.length && '__velSerie' in filas[0];
  if (!api && !(fuente === 'inciti' && filas.length && VEL in filas[0])) return filas;
  const grupos = Map.groupBy(filas, r => `${String(r['Edificio'] ?? '').trim()}::${String(r['Tipología'] ?? '').trim()}`);
  for (const g of grupos.values()) {
    let vel = null;
    if (api) vel = +promedio(g.map(r => velRate(r.__velSerie, umbral / 100))).toFixed(2);
    else {
      const inicios = g.map(r => mesAbsoluto(r['Fecha Inicio Ventas'])).filter(Boolean);
      const corte = mesAbsoluto(g[0]['Periodo']);
      const vendidas = g.reduce((s, r) => s + (Number(r['Stock Programa']) || 0) - (Number(r['Disponibles']) || 0), 0);
      if (inicios.length && corte && vendidas > 0) vel = +(vendidas / Math.max(1, corte - Math.min(...inicios))).toFixed(2);
    }
    for (const r of g) r[VEL] = vel;
  }
  return filas;
}

// ── Métricas: se definen una vez y las usan todos los gráficos ──
const ticketMp = t => t.sup != null && t.ufm2 != null ? t.sup * t.ufm2 : null;
const M = {
  ticket: { id: 'ticket', label: 'Ticket UF', unidad: 'UF', cands: ['ticket'], fmt: entero, mp: ticketMp },
  ufm2:   { id: 'ufm2', label: 'UF/m²', unidad: 'UF/m²', cands: ['uf/m', 'uf / m'], fmt: v => dec(v, 1), mp: t => t.ufm2 },
  util:   { id: 'util', label: 'Útil (m²)', unidad: 'm²', cands: ['util (m', 'vendible', 'sup. util', 'sup util', 'superficie util', 'util'], fmt: entero, mp: t => t.sup },
  disp:   { id: 'disp', label: 'Disponibles', unidad: 'un.', cands: ['disponib'], fmt: entero, agg: 'suma' },
  vel:    { id: 'vel', label: VEL, unidad: 'un./mes', cands: ['vel. venta', 'vel venta'], fmt: v => fmt(+v.toFixed(2)) },
  oferta: { id: 'oferta', label: 'Oferta total proyecto', unidad: 'un.', cands: ['oferta total', 'oferta'], fmt: entero, agg: 'suma' },
  pct:    { id: 'pct', label: '% Vendido', unidad: '', cands: ['% vendido', 'vendido'], fmt: porcentaje },
};

const suma = (filas, col) => col ? filas.reduce((s, r) => s + (Number(r[col]) || 0), 0) : 0;

export default {
  id: 'venta', mercado: 'residencial', titulo: 'Visor Venta Residencial',
  api: { queryArea, flattenEntities, previa: [['Inmobiliaria', 'Todas las inmobiliarias', e => e.developer || e.owner || '']] },
  pestanas: ['actualizacion', 'absorcion'],
  fuentes: [['inciti', 'Inciti', 'Hoja "Proyectos"'], ['gfk', 'GFK', 'Hoja "Datos"']],
  leerExcel, recalcular,
  num,
  tipoDe: v => fmtTipo(v ?? '').toUpperCase(),
  ufm2Proyecto: 'ufm2', // campo de Mi Proyecto con el que se compara

  roles: {
    proy: ['edificio', 'proyecto', 'building'],
    tipo: ['tipolog', 'dormitor'],
    dueno: ['propietario', 'owner', 'inmobiliaria'],
    peso: ['disponib'],
    stock: ['oferta total', 'stock programa', 'stock prog', 'oferta prog'],
    vel: M.vel.cands,
    direccion: ['direcci', 'address'],
    comuna: ['comuna'],
  },

  filtros: [
    { key: 'tipologia', type: 'multi', label: 'Tipología', cands: ['tipolog', 'dormitor'], fmt: fmtTipo, orden: ordenTipologia, conStudio: true },
    { key: 'sup', type: 'rangoTipo', label: 'Superficie útil (m²)', cands: ['superficie', 'sup. ut', 'sup ut', 'm² ut', 'promedio util', 'util prom', 'prom util', 'util (m'] },
    { key: 'ufm2', type: 'rango', label: 'UF/m²', cands: ['uf/m', 'uf / m'] },
    { key: 'ticket', type: 'rango', label: 'Ticket UF', cands: ['ticket'] },
    { key: 'edificio', type: 'multi', label: 'Edificio', cands: ['edificio', 'proyecto', 'building'] },
    { key: 'propietario', type: 'multi', label: 'Propietario', cands: ['propietario', 'owner', 'inmobiliaria'] },
    { key: 'estado', type: 'multi', label: 'Estado', cands: ['estado'] },
    { key: 'fechaEntrega', type: 'multi', label: 'Fecha de entrega', cands: ['entrega'], of: fechaATrimestre, orden: ordenTrimestre },
    { key: 'freshMin', type: 'desde', label: 'Actualizado desde' },
  ],

  kpis(filas, { cols, tiene }) {
    const pond = col => promedioPonderado(filas.map(r => [num(r[col]), Number(r[cols.peso]) || 0]));
    return [
      tiene('Edificio') && { label: 'Edificios únicos', value: entero(new Set(filas.map(r => r['Edificio']).filter(Boolean)).size) },
      tiene('Disponibles') && { label: 'Disponibles', value: entero(suma(filas, 'Disponibles')), sub: 'unidades' },
      tiene('UF/m²') && { label: 'UF/m² prom. pond.', value: dec(pond('UF/m²'), 1) },
      tiene('Ticket UF') && { label: 'Ticket UF prom. pond.', value: entero(pond('Ticket UF')) },
      tiene('% Vendido') && { label: '% Vendido promedio', value: porcentaje(promedio(filas.map(r => num(r['% Vendido'])))) },
      tiene(VEL) && { label: 'Vel. Venta promedio', value: dec(promedio(filas.map(r => num(r[VEL]))), 2), sub: 'un./mes' },
    ];
  },

  proyectos: [M.ticket, M.ufm2, M.util, M.disp, M.vel, M.oferta, M.pct],
  dispersion: { x: [M.util], y: [M.ufm2], tendencia: false },
  distribucion: { metricas: [M.ticket, M.ufm2, M.util], modos: [['acum', 'Acumulada'], ['logn', 'Log-normal'], ['hist', 'Histograma']], enPorcentaje: false },

  comparativa: {
    info: [
      { label: 'Propietario', rol: 'dueno', texto: true, mp: '' },
      { label: 'Disponibles', rol: 'peso', valor: (f, c) => suma(f, c.peso) || null, fmt: entero, ayuda: 'Número de unidades aún disponibles para venta.' },
      { label: '% Stock disp.', rol: 'stock', fmt: v => dec(v, 0) + '%', ayuda: 'Porcentaje de unidades disponibles respecto al stock total del proyecto.',
        valor: (f, c) => suma(f, c.stock) > 0 && suma(f, c.peso) ? suma(f, c.peso) / suma(f, c.stock) * 100 : null },
      { label: 'Vel. Venta Proyecto', rol: 'vel', fmt: v => dec(v, 2), ayuda: 'Promedio de las velocidades de cada tipología del proyecto, ponderado por la cantidad de unidades (stock) de cada una — una tipología con más unidades pesa más en el número final.',
        valor: (f, c) => promedioPonderado([...Map.groupBy(f, r => fmtTipo(r[c.tipo] ?? '')).values()]
          .map(g => [promedio(g.map(r => num(r[c.vel]))), suma(g, c.stock)])) },
    ],
    metricas: [
      { label: 'Útil m²', cands: M.util.cands, fmt: entero, mp: M.util.mp, ayuda: 'Superficie útil promedio en metros cuadrados.' },
      { label: 'UF/m²', cands: M.ufm2.cands, fmt: v => dec(v, 1), mp: M.ufm2.mp, ayuda: 'Precio por metro cuadrado útil, promedio de las unidades de esa tipología.' },
      { label: 'Ticket UF', cands: M.ticket.cands, fmt: entero, mp: ticketMp, ayuda: 'Precio promedio de venta de las unidades de esa tipología.' },
      { label: 'Vel. Venta', cands: M.vel.cands, fmt: v => dec(v, 2), ayuda: 'Promedio de unidades vendidas por mes desde el inicio de venta hasta que se vende el % de stock elegido arriba en "Vel. Venta: corte al % vendido" (o hasta hoy si aún no llega), calculado de forma independiente para cada tipología.' },
    ],
  },

  mapa: { calor: [M.ufm2] },
  tabla: {
    ocultas: [],
    ayudas: {
      [VEL]: 'Promedio de unidades vendidas por mes de cada tipología, desde su inicio de venta hasta que se vende el % de stock elegido en la pestaña Resumen (o hasta hoy si aún no llega).',
      'Ticket UF': 'Precio promedio de venta.', 'UF/m²': 'Precio por metro cuadrado útil.',
      '% Vendido': 'Porcentaje de unidades vendidas respecto al stock total.',
      'Disponibles': 'Número de unidades aún disponibles para venta.',
      'Stock Programa': 'Número total de unidades del proyecto.',
    },
  },
};
