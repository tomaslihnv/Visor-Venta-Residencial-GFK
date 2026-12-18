// Bodegas, Parques Industriales, Strip Centers y Suelos: una fila por propiedad,
// sin tipologías. Comparten todo menos sus métricas y los nombres de columna del Excel.
import * as apiBodegas from '../../../js/bodegas/api.js';
import * as apiParques from '../../../js/parquesindustriales/api.js';
import * as apiStrip from '../../../js/stripcenters/api.js';
import * as apiSuelos from '../../../js/suelos/api.js';
import { normalizar } from '../lib/excel.js';
import { dec, entero, findCol, num, promedio } from '../lib/util.js';

const metrica = (id, label, unidad, cands, decimales, extra) => ({ id, label, unidad, cands, decimales, fmt: v => dec(v, decimales), ...extra });
const deMp = { mp: t => t.ufm2 };
const UFM2 = metrica('ufm2', 'UF/m²', 'UF/m²', ['uf/m'], 2, deMp);
const USDM2 = metrica('usdm2', 'USD/m²', 'USD/m²', ['usd/m'], 2);
const VACANCIA = metrica('vacancia', 'Vacancia (%)', '%', ['vacancia (%)'], 1);
const superficie = (id, label, cands) => metrica(id, label, 'm²', cands, 0, { mp: t => t.sup });

/**
 * nombre: cómo se llaman las propiedades (KPI y conteos); sup: métrica de superficie;
 * valores: precios y vacancia, en el orden en que se ofrecen; local: clave de Mi Proyecto del visor antiguo.
 */
function visorComercial({ id, titulo, nombre, api: { queryArea, flattenEntities }, local, renombres, sup, supTotal, valores, calor, filtros = [], popup = [] }) {
  // Igual que los visores antiguos: un 0 no entra en los promedios.
  // OJO: también deja fuera a las propiedades con 0% de vacancia.
  const positivo = v => { const n = num(v); return n > 0 ? n : NaN; };
  const prom = (filas, col) => promedio(filas.map(r => positivo(r[col])));
  const total = { ...sup, label: supTotal, agg: 'suma', mp: undefined };
  const cuenta = { id: 'count', label: nombre, unidad: '', cands: [], fmt: entero, agg: 'cuenta' };
  const enKpis = valores.includes(VACANCIA) ? valores : [...valores, sup];
  return {
    id, mercado: id, titulo,
    api: { queryArea, flattenEntities, previa: [['Estado', 'Todos los estados', e => e.status || '']] },
    fuentes: [['inciti', 'Inciti', 'La primera hoja']],
    leerExcel: async libro => ({ fuente: 'inciti', filas: normalizar(libro.leer(libro.hojas[0]), renombres) }),
    recalcular: filas => filas,
    num: positivo,
    tipoDe: v => String(v ?? '').trim(),
    // Los proyectos compartidos no tienen estos datos: se escriben a mano, como en el visor antiguo.
    miProyecto: { local, incluir: ['inMapa', 'inDistrib', 'inSvp'], campos: [[sup.id, sup.label], ['ufm2', 'UF/m²']] },

    roles: { proy: ['nombre'], dueno: ['propietario', 'corredor'], direccion: ['direcci'], comuna: ['comuna'] },
    filtros: [
      { key: 'estado', type: 'multi', label: 'Estado', cands: ['estado'] },
      { key: 'comuna', type: 'multi', label: 'Comuna', cands: ['comuna'] },
      ...filtros,
      ...[...valores, sup].map(m => ({ key: m.id, type: 'rango', label: m.label, cands: m.cands, decimales: m.decimales })),
    ],
    kpis: (filas, { tiene }) => enKpis.map(m => [m, findCol(Object.keys(filas[0] ?? {}).map(name => ({ name })), m.cands)])
      .filter(([, c]) => c && tiene(c)).map(([m, c]) => ({ label: `${m.label} prom.`, value: dec(prom(filas, c), m.decimales) })),

    proyectos: [...valores, total, cuenta],
    agruparPor: [['comuna', 'Comuna'], ['estado', 'Estado'], ['nombre', 'Nombre']],
    dispersion: {
      x: [sup], y: valores, grupo: ['estado', 'comuna'], tendencia: true,
      resumen: (filas, columns) => [`${nombre}: ${entero(filas.length)}`, ...calor.map(m => {
        const c = findCol(columns, m.cands, true);
        return `${m.label} prom.: ${c ? dec(prom(filas, c), m.decimales) : '—'}`;
      })],
    },
    distribucion: {
      metricas: [...valores, sup],
      modos: [['cdf', 'Acumulada'], ['acum', 'Cuantil'], ['hist', 'Densidad'], ['logn', 'Log-normal']], enPorcentaje: true,
    },
    comparativa: {
      por: ['comuna'],
      info: [{ label: nombre, valor: f => f.length, fmt: entero }],
      metricas: [...valores.map(m => ({ label: m.label, cands: m.cands, fmt: m.fmt })), { label: supTotal, cands: sup.cands, fmt: entero, agg: 'suma' }],
    },
    mapa: { calor, popup: [['Comuna', 'comuna'], ...popup, ['Período', 'periodo']].map(([label, c]) => ({ label, cands: [c] })) },
    tabla: { ocultas: [], ayudas: {} },
  };
}

export const bodegas = visorComercial({
  id: 'bodegas', titulo: 'Visor Bodegas', nombre: 'Bodegas', api: apiBodegas, local: 'visor_mp_bd_v1',
  renombres: { 'Área (m²)': 'Útil (m²)', 'Área Total (m²)': 'Totales (m²)', 'Precio UF/m²': 'UF/m²', 'Precio USD/m²': 'USD/m²' },
  sup: superficie('util', 'Área (m²)', ['util (m']), supTotal: 'Área total (m²)',
  valores: [UFM2, USDM2, VACANCIA], calor: [UFM2, VACANCIA],
});

export const parquesindustriales = visorComercial({
  id: 'parquesindustriales', titulo: 'Visor Parques Industriales', nombre: 'Parques', api: apiParques, local: 'visor_mp_pi_v1',
  renombres: { 'Área Total (m²)': 'Superficie (m²)', 'Precio UF/m²': 'UF/m²', 'Precio USD/m²': 'USD/m²' },
  sup: superficie('sup', 'Superficie (m²)', ['superficie (m']), supTotal: 'Superficie total (m²)',
  valores: [USDM2, UFM2, VACANCIA], calor: [USDM2, VACANCIA], popup: [['Lotes', 'lotes']],
});

const UFM2_TOTAL = metrica('ufm2', 'UF/m² Total', 'UF/m²', ['uf/m² total'], 2, deMp);
export const stripcenters = visorComercial({
  id: 'stripcenters', titulo: 'Visor Strip Centers', nombre: 'Strip Centers', api: apiStrip, local: 'visor_mp_sc_v1',
  renombres: { 'Área Total (m²)': 'GLA (m²)', 'Precio UF/m²': 'UF/m² Total', 'UF/m²': 'UF/m² Total' },
  sup: superficie('gla', 'GLA (m²)', ['gla (m']), supTotal: 'GLA total (m²)',
  valores: [UFM2_TOTAL, metrica('ufm2p1', 'UF/m² Piso 1', 'UF/m²', ['uf/m² piso'], 2), VACANCIA], calor: [UFM2_TOTAL, VACANCIA],
  popup: [['Tenant Mix', 'tenant mix']],
});

const PRECIO_TOTAL = metrica('total', 'Precio Total (UF)', 'UF', ['precio total'], 1);
export const suelos = visorComercial({
  id: 'suelos', titulo: 'Visor Suelos', nombre: 'Suelos', api: apiSuelos, local: 'visor_mp_su_v1',
  renombres: { 'Área (m²)': 'Superficie (m²)', 'Precio UF/m²': 'UF/m²', 'Precio Total': 'Precio Total (UF)' },
  sup: superficie('sup', 'Superficie (m²)', ['superficie (m']), supTotal: 'Superficie total (m²)',
  valores: [UFM2, PRECIO_TOTAL], calor: [UFM2, PRECIO_TOTAL],
  filtros: [{ key: 'zonificacion', type: 'multi', label: 'Zonificación', cands: ['zonific'] }], popup: [['Zonificación', 'zonific']],
});
