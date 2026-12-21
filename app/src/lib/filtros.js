// Motor de filtros: funciones puras sobre un objeto serializable `F`. Nada de
// DOM. La forma de F.multi/ranges/supRanges es la misma que los visores
// antiguos guardan en Firestore ('savedFilters') y en los .json exportados,
// así los filtros guardados sirven en ambas versiones.
import { findCol, fmtTipo, monthKeyToQuarter, norm, num, ordenTipologia, quarterSortKey } from './util.js';

export const FRESH_COL = 'Última Actualización';

/** Asocia cada filtro de la config con su columna real; descarta los que no existen en los datos. */
export function resolverFiltros(defs, columns) {
  return defs.map(d => ({ ...d, col: d.type === 'desde' ? FRESH_COL : findCol(columns, d.cands) }))
    .filter(d => d.col && columns.some(c => c.name === d.col));
}

const valorMulti = (def, v) => v === '' || v == null ? null : def.of ? def.of(v) : String(v);

export function opcionesMulti(def, rows) {
  const set = new Set(rows.map(r => valorMulti(def, r[def.col])).filter(v => v != null && v !== ''));
  // 'S' (studio) siempre se ofrece en Venta: los datos traen los studios como 1D.
  if (def.conStudio && set.size && ![...set].some(v => fmtTipo(v) === 'S')) set.add('S');
  const f = def.fmt ?? String;
  const orden = def.orden ?? ((a, b) => String(f(a)).localeCompare(String(f(b)), 'es', { numeric: true }));
  return [...set].sort((a, b) => orden(f(a), f(b)));
}

/** Filtros vacíos, con todas las claves presentes (así cargar uno guardado limpia las que no usa). */
export function filtrosVacios(defs) {
  return {
    multi:     Object.fromEntries(defs.filter(d => d.type === 'multi').map(d => [d.key, []])),
    ranges:    Object.fromEntries(defs.filter(d => d.type.startsWith('rango')).map(d => [d.key, { min: null, max: null }])),
    supRanges: {},
    excluidos: [],
    freshMin:  null,
  };
}

const fuera = (v, r) => r && (
  (r.min != null && (isNaN(v) || v < r.min)) || (r.max != null && (isNaN(v) || v > r.max)));

export function aplicarFiltros(rows, defs, F, { search = '', tipoCol, tipoDe, proyCol } = {}) {
  const q = search.trim().toLowerCase();
  const pasa = (d, sel, v) => sel.has(v) || (d.key === 'tipologia' && sel.has('S') && fmtTipo(v) === '1D');
  // Con todo marcado no hay nada que filtrar: las filas sin ese dato tampoco se pierden.
  const multis = defs.filter(d => d.type === 'multi' && F.multi[d.key]?.length)
    .map(d => [d, new Set(F.multi[d.key])])
    .filter(([d, sel]) => rows.some(r => { const v = valorMulti(d, r[d.col]); return v != null && v !== '' && !pasa(d, sel, v); }));
  const excluidos = new Set(F.excluidos);
  return rows.filter(row => {
    if (q && !Object.values(row).join(' ').toLowerCase().includes(q)) return false;
    if (excluidos.size && proyCol && excluidos.has(String(row[proyCol] ?? '').trim())) return false;
    for (const [d, sel] of multis) {
      if (!pasa(d, sel, valorMulti(d, row[d.col]))) return false;
    }
    for (const d of defs) {
      if (d.type === 'rango' && fuera(num(row[d.col]), F.ranges[d.key])) return false;
      if (d.type === 'rangoTipo') {
        const r = tipoCol ? F.supRanges[tipoDe(row[tipoCol])] : F.ranges[d.key];
        if (fuera(num(row[d.col]), r)) return false;
      }
    }
    if (F.freshMin) {
      const t = monthKeyToQuarter(row[FRESH_COL]);
      if (!t || quarterSortKey(t) < quarterSortKey(F.freshMin)) return false;
    }
    return true;
  });
}

export function limites(rows, col, decimales = 0) {
  let min = Infinity, max = -Infinity;
  for (const r of rows) {
    const v = num(r[col]);
    if (isNaN(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const k = 10 ** decimales;
  return min === Infinity ? null : { min: Math.floor(min * k) / k, max: Math.ceil(max * k) / k };
}

/** { '1D': {min,max}, … } con los límites reales de cada tipología. */
export function limitesPorTipo(rows, col, tipoCol, tipoDe) {
  const grupos = {};
  for (const r of rows) {
    const t = tipoDe(r[tipoCol]);
    if (t && num(r[col]) > 0) (grupos[t] ??= []).push(r);
  }
  return Object.fromEntries(Object.keys(grupos).sort(ordenTipologia).map(t => [t, limites(grupos[t], col)]));
}

// ── Guardar / cargar ──
export function serializar(F) {
  return {
    multi: F.multi, ranges: F.ranges, supRanges: F.supRanges,
    slider: F.ranges, // el mismo dato, con el nombre que leen los visores Multifamily y Oficinas antiguos
    excludedProyectos: F.excluidos.length ? F.excluidos : null,
    freshMin: F.freshMin ?? null, // "Actualizado desde"; los visores antiguos lo ignoran
  };
}

/** Aplica un filtro guardado sobre F, tolerando categorías o valores que ya no existen en los datos. */
export function cargar(F, data, defs, rows) {
  const out = { ...F, multi: { ...F.multi }, ranges: { ...F.ranges }, supRanges: {} };
  const rangos = data.ranges ?? data.slider;
  for (const d of defs) {
    if (d.type === 'multi' && data.multi?.[d.key]) {
      const guardados = new Set(data.multi[d.key].map(String));
      const ops = opcionesMulti(d, rows);
      const sel = ops.filter(o => guardados.has(String(o)));
      out.multi[d.key] = sel.length === ops.length ? [] : sel;
    }
    if (d.type.startsWith('rango') && rangos?.[d.key]) {
      const { min = null, max = null } = rangos[d.key];
      out.ranges[d.key] = { min, max };
    }
  }
  for (const [t, r] of Object.entries(data.supRanges ?? {})) out.supRanges[t] = { min: r.min ?? null, max: r.max ?? null };
  if ('excludedProyectos' in data) out.excluidos = (data.excludedProyectos ?? []).map(String);
  if ('freshMin' in data) out.freshMin = data.freshMin || null;
  return out;
}

/** Lista {label, value} de filtros activos, para los widgets del mapa y la dispersión. */
export function resumenFiltros(F, defs) {
  const n = v => v == null ? '—' : v.toLocaleString('es-CL');
  const items = [];
  for (const d of defs) {
    if (d.type === 'multi' && F.multi[d.key]?.length) {
      const sel = F.multi[d.key].map(d.fmt ?? String);
      items.push({ label: d.label, value: sel.length > 4 ? `${sel.length} seleccionados` : sel.join(', ') });
    }
    const r = F.ranges[d.key];
    if (d.type.startsWith('rango') && r && (r.min != null || r.max != null))
      items.push({ label: d.label, value: `${n(r.min)} – ${n(r.max)}` });
    if (d.type === 'rangoTipo') for (const [t, x] of Object.entries(F.supRanges))
      if (x.min != null || x.max != null) items.push({ label: `m² ${t}`, value: `${n(x.min)} – ${n(x.max)}` });
  }
  if (F.freshMin) items.push({ label: 'Actualizado desde', value: F.freshMin });
  if (F.excluidos.length) items.push({ label: 'Excluidos en mapa', value: String(F.excluidos.length) });
  return items;
}

// ── Fecha → trimestre ──
export function fechaATrimestre(val) {
  const s = String(val).trim();
  if (/^inmediat[ao]$/i.test(s)) return 'Inmediata';
  // 'YYYY-MM-DD' se lee como hora local: new Date('2027-01-01') es UTC y en
  // Chile cae en el 31 de diciembre, o sea en el trimestre anterior.
  const d = val instanceof Date ? val : new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00` : s);
  return isNaN(d) ? s : `Q${Math.ceil((d.getMonth() + 1) / 3)} ${d.getFullYear()}`;
}
export function ordenTrimestre(a, b) {
  const k = q => norm(q) === 'inmediata' ? -1 : Number(q.slice(3)) * 10 + Number(q[1]);
  return (k(a) - k(b)) || 0;
}
