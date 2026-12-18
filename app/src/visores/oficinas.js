import { flattenEntities, queryArea } from '../../../js/oficinas/api.js';
import { dec, entero, findCol, norm, num, promedio } from '../lib/util.js';

const RENOMBRES = Object.entries({
  'Link Publicación': 'Link', 'Nombre': 'Nombre', 'Tipo de Propiedad': 'Tipo', 'Operación': 'Operación', 'Precio (UF)': 'Precio UF',
  'Precio por m² (UF)': 'UF/m²', 'Dirección': 'Dirección', 'Comuna': 'Comuna', 'Región': 'Región', 'Metros Útiles': 'Útil (m²)',
  'Metros Totales': 'Totales (m²)', 'Metros Terraza': 'Terraza (m²)', 'Dormitorios': 'Dormitorios', 'Baños': 'Baños',
  'Estacionamientos': 'Estacionamientos', 'Bodegas': 'Bodegas', 'Orientación': 'Orientación', 'Gastos Comunes': 'Gastos Comunes',
  'Corredor': 'Corredor', 'Fecha Publicación': 'Fecha Publicación', 'Latitud': '__lat', 'Longitud': '__lng', 'Piso': 'Piso',
}).map(([k, v]) => [norm(k), v]);

/** Algunos exportadores truncan los encabezados ("Metros Total"): se acepta el prefijo común más largo. */
export function renombrar(col) {
  const k = norm(col).trim(), exacto = RENOMBRES.find(([n]) => n === k);
  if (exacto) return exacto[1];
  const parecidos = k.length < 5 ? [] : RENOMBRES.filter(([n]) => n.length >= 5 && (n.startsWith(k) || k.startsWith(n)));
  const largo = ([n]) => Math.min(n.length, k.length);
  return parecidos.sort((a, b) => largo(b) - largo(a))[0]?.[1] ?? col;
}

export const normalizarInciti = filas => filas.map(r => {
  const out = {};
  for (const [k, v] of Object.entries(r)) out[renombrar(k)] = v;
  if (Number(out.__lat) && Number(out.__lng)) { out.__lat = Number(out.__lat); out.__lng = Number(out.__lng); }
  else { delete out.__lat; delete out.__lng; } // queda fuera del mapa, pero sus precios sí cuentan
  return out;
});

const M = {
  precio:  { id: 'precio', label: 'Precio UF', unidad: 'UF', cands: ['precio uf', 'precio (uf'], fmt: v => dec(v, 1), mp: t => t.precio },
  ufm2:    { id: 'ufm2', label: 'UF/m²', unidad: 'UF/m²', cands: ['uf/m', 'precio por m'], fmt: v => dec(v, 2), mp: t => t.ufm2 },
  util:    { id: 'util', label: 'Útil (m²)', unidad: 'm²', cands: ['util (m'], fmt: v => v.toLocaleString('es-CL', { maximumFractionDigits: 1 }), mp: t => t.sup },
  totales: { id: 'totales', label: 'Totales (m²)', unidad: 'm²', cands: ['totales (m', 'metros totales'], fmt: entero },
  cant:    { id: 'count', label: 'Ofertas', unidad: '', cands: [], fmt: entero, agg: 'cuenta' },
};

export default {
  id: 'oficinas', mercado: 'oficinas', titulo: 'Visor Oficinas',
  api: {
    queryArea, flattenEntities,
    previa: [['Submercado', 'Todos los submercados', e => e.corridor || ''], ['Propietario', 'Todos los propietarios', e => e.owner || '']],
  },
  fuentes: [['inciti', 'Inciti', 'Hoja "Ofertas", o la primera']],
  leerExcel: async libro => ({ fuente: 'inciti', filas: normalizarInciti(libro.leer(libro.hojas.includes('Ofertas') ? 'Ofertas' : libro.hojas[0])) }),
  recalcular: filas => filas,

  num: v => { const n = num(v); return n > 0 ? n : NaN; },
  tipoDe: v => String(v ?? '').trim(),
  // Los proyectos compartidos no tienen datos de oficinas: acá se escriben a mano, como en el visor antiguo.
  miProyecto: {
    local: 'visor_mp_of_v1', incluir: ['inMapa', 'inDistrib', 'inSvp'],
    campos: [['util', 'Útil (m²)'], ['ufm2', 'UF/m²'], ['precio', 'Precio UF']],
  },

  roles: { proy: ['nombre'], dueno: ['propietario', 'corredor'], direccion: ['direcci'], comuna: ['comuna'] },

  filtros: [
    { key: 'comuna', type: 'multi', label: 'Comuna', cands: ['comuna'] },
    { key: 'tipo', type: 'multi', label: 'Tipo', cands: ['tipo'] },
    { key: 'submercado', type: 'multi', label: 'Submercado', cands: ['submercado'] },
    { key: 'propietario', type: 'multi', label: 'Propietario', cands: ['propietario'] },
    { key: 'clase', type: 'multi', label: 'Clase', cands: ['clase'] },
    { key: 'precio', type: 'rango', label: 'Precio UF', cands: M.precio.cands },
    { key: 'ufm2', type: 'rango', label: 'UF/m²', cands: M.ufm2.cands, decimales: 2 },
    { key: 'util', type: 'rango', label: 'Superficie útil (m²)', cands: M.util.cands },
    { key: 'pisos', type: 'rango', label: 'Pisos', cands: ['pisos'] },
    { key: 'antiguedad', type: 'rango', label: 'Antigüedad (años)', cands: ['antiguedad'] },
    { key: 'leed', type: 'multi', label: 'Certificación LEED', cands: ['certificacion leed', 'leed'] },
    { key: 'multiprop', type: 'multi', label: 'Multipropietario', cands: ['multipropietario'] },
    { key: 'corporativo', type: 'multi', label: 'Corporativo', cands: ['corporativo'] },
  ],

  kpis(filas, { tiene }) {
    const prom = (col, n) => tiene(col) && dec(promedio(filas.map(r => this.num(r[col]))), n);
    return [['Precio UF', 1], ['UF/m²', 2], ['Útil (m²)', 1]].filter(([c]) => tiene(c)).map(([c, n]) => ({ label: `${c} prom.`, value: prom(c, n) }));
  },

  proyectos: [M.precio, M.ufm2, M.util, M.cant],
  agruparPor: [['submercado', 'Submercado'], ['propietario', 'Propietario'], ['nombre', 'Edificio']],
  dispersion: {
    x: [M.util, M.precio, M.totales], y: [M.ufm2, M.precio, M.util], grupo: ['tipo', 'submercado'], tendencia: true,
    resumen(filas, columns) {
      const prom = m => { const c = findCol(columns, m.cands, true); return c ? m.fmt(promedio(filas.map(r => num(r[c]))) ?? 0) : '—'; };
      return [`Ofertas: ${entero(filas.length)}`, `Precio UF prom.: ${prom(M.precio)}`, `UF/m² prom.: ${prom(M.ufm2)}`];
    },
  },
  distribucion: {
    metricas: [M.precio, M.ufm2, M.util],
    modos: [['cdf', 'Acumulada'], ['acum', 'Cuantil'], ['hist', 'Densidad'], ['logn', 'Log-normal']], enPorcentaje: true,
  },

  comparativa: {
    por: ['submercado', 'comuna'], // el Excel de ofertas no trae submercado
    info: [{ label: 'Ofertas', valor: f => f.length, fmt: entero }],
    metricas: [
      { label: 'Precio UF', cands: M.precio.cands, fmt: M.precio.fmt }, { label: 'UF/m²', cands: M.ufm2.cands, fmt: M.ufm2.fmt },
      { label: 'Útil (m²)', cands: M.util.cands, fmt: v => dec(v, 1) },
    ],
  },

  mapa: {
    calor: [M.ufm2, M.precio],
    popup: [['Comuna', 'comuna'], ['Submercado', 'submercado'], ['Tipo', 'tipo'], ['Clase', 'clase'], ['Piso', 'piso']].map(([label, c]) => ({ label, cands: [c] })),
  },
  tabla: { ocultas: ['Dormitorios', 'Baños'], ayudas: {} },
};
